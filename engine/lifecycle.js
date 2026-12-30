/* ============================================================
 * engine/lifecycle.js — 初始化、轮回与重开
 *
 * 新状态构造、本轮回备份、init / reincarnate / restartRun / reset。
 * ============================================================ */
(function (G) {
  'use strict';

  var E = G.Engine = G.Engine || {};
  var BAL = G.BAL;
  var A = G.ACTION_BY_KEY;

  /* ================= 本轮回开局备份 / 重开 ================= */

  // 快照只放 permanent + run，日志之类的内存数据不进备份
  function makeBackup() {
    return { permanent: E.clone(E.state.permanent), run: E.clone(E.state.run) };
  }

  function setBackup() {
    E.state.runBackup = E.makeBackup();
  }

  function restartRun() {
    if (!E.state || !E.state.runBackup) return false;
    // 离开首次死亡界面时，第 4 条指引已经显示过，按完成处理。
    E.finishFirstDeathTutorial();
    // 新手教程属于玩家进度，不随「重启这一轮回」回滚。
    var tutorial = E.clone(E.tutorialRecord());
    // 技能星标属于玩家配置，不随「重启这一轮回」回滚。
    var starredSkills = E.clone(E.state.permanent.starredSkills || []);
    // 还没用完的重开快进储备也并回这一轮用时，避免再次重开时凭空损失。
    var elapsed = (E.state.run.elapsed || 0) + (E.state.run.fastForward || 0);
    var automation = E.clone(E.state.run.automation || {});
    var offlineReserve = E.state.run.offlineReserve || 0;
    // 战斗搭配是玩家配置，和自动化一样不随「重启这一轮回」回滚。
    var permanentPresets = E.clone(E.state.permanent.battlePresets || {});
    var runPresets = E.clone(E.state.run.battlePresets || {});
    var backup = E.clone(E.state.runBackup);

    E.state.permanent = backup.permanent;
    E.state.permanent.tutorial = tutorial;
    E.state.permanent.starredSkills = starredSkills;
    E.state.run = backup.run;
    // 自动化优先级是玩家设定，不随「重启这一轮回」回滚
    E.state.run.automation = automation;
    // 离线时间储备也不随「重启这一轮回」回滚
    E.state.run.offlineReserve = offlineReserve;
    E.state.permanent.battlePresets = permanentPresets;
    E.state.run.battlePresets = runPresets;
    E.state.death = null;
    E.state.ending = false;
    E.state.endingFresh = false;
    E.state.paused = false;
    E.state.battleConfigOpen = false;
    E.state.log.length = 0;
    if (E.state.finishDeltas) E.state.finishDeltas = {};

    // 备份里开局已经完成，completeOpening 会跳过；这里补回开局剧情
    var opening = A['410-100'];
    if (opening && E.state.run.actionState[opening.key] && E.state.run.actionState[opening.key].done) {
      E.logStory(opening, false);
    }

    // 以恢复后的状态作为新的「本轮回开局」
    E.state.runBackup = E.makeBackup();

    // 重开前这一轮回的用时变成快进储备，用来迅速回到遗憾点
    E.state.run.fastForward = elapsed > 0 ? elapsed : 0;
    E.state.run.fastForwardOn = E.state.run.fastForward > 0;
    E.state.run.offlineBoost = false;   // 快进期间强制停掉离线时间消耗

    E.syncRefs();
    return true;
  }

  function canRestartRun() {
    return !!E.state && !!E.state.runBackup;
  }

  /* ================= 初始化 / 轮回 ================= */

  function init(saved) {
    var s;
    var hasSaved = !!(saved && typeof saved === 'object' && !Array.isArray(saved));
    var accrue = 0;
    if (hasSaved) {
      E.ensureSave(saved);
      accrue = E.offlineAccrual(saved, Date.now());
      s = {
        permanent: saved.permanent,
        run: saved.run,
        log: [],
        history: {},
        finishDeltas: {},
        paused: false,
        battleConfigOpen: false,
        death: null,
        ending: false,
        endingFresh: false,
        lastSavedAt: saved.savedAt || 0
      };
      // 死亡快照不进存档：在死亡界面读档时按 run / permanent 现重建一份内存快照。
      if (saved.run.ended) s.death = E.buildDeathSnapshot(saved.run, saved.permanent, 'loaded');
    } else {
      s = E.newState(G.Save.create().permanent);
    }
    // 离线时间：关页面期间累计，最多 8 小时
    if (hasSaved) {
      s.run.offlineReserve = Math.min(BAL.OFFLINE_CAP,
        (s.run.offlineReserve || 0) + accrue);
    }
    E.state = s;
    E.completeOpening();
    if (hasSaved && saved.run && saved.run.lastCompleted) E.restoreLastCompletion(saved.run);
    // 读档时看上次完成行动现在是否仍带 death；若游戏更新去掉了死亡效果，则继续游戏。
    if (hasSaved && saved.run && !saved.run.ended) {
      var last = saved.run.lastCompleted;
      var lastAct = last && last.key ? A[last.key] : null;
      if (lastAct && E.hasDeathEffect(lastAct)) {
        s.ending = true;
        s.endingFresh = false;
      }
    }
    E.syncRefs();
    // 读档沿用这一轮回开局备份（死亡界面读档也保留）；新开才重新备份
    if (hasSaved && saved.runBackup) {
      E.state.runBackup = E.clone(saved.runBackup);
    } else if (!(hasSaved && saved.run && saved.run.ended)) {
      E.setBackup();
    } else {
      E.state.runBackup = null;
    }
  }

  function syncRefs() {
    E.syncDiscoveredElements();
    E.recordChapterCompletions();
    G.Game.state = E.state;
    G.Game.log = E.state.log;
  }

  function reincarnate() {
    var p = E.state.permanent;
    var ended = !!(E.state.death && E.state.run.ended);
    // 死亡时尚未用完的重开快进：下一轮回不能再继续 30 倍速，但可触发自动离线加速。
    var leftoverFastForward = ended ? (E.state.run.fastForward || 0) : 0;
    var firstDeathBonus = false;
    if (ended) {
      E.finishFirstDeathTutorial();
      // 进入下一档时才轮转统计：死亡界面上「本轮回」仍是刚结束的一轮，「上一轮回」仍是再上一轮。
      p.stats.lastRunElapsed = E.state.run.elapsed || 0;
      p.stats.lastActionTimes = E.clone(E.state.run.actionTimes || {});
      p.stats.lastElementTimes = E.clone(E.state.run.elementTimes || {});
      p.stats.lastActionFinishes = E.clone(E.state.run.actionFinishTimes || {});
      if (!p.firstDeathOffline) {
        p.firstDeathOffline = true;
        firstDeathBonus = true;
      }
    }
    var automation = E.clone(E.state.run.automation || {});
    var offlineReserve = E.state.run.offlineReserve || 0;
    var offlineBoost = !!E.state.run.offlineBoost;
    E.state.run = E.blankRun(E.state.permanent.maxHealth, E.state.permanent.cloudXp);
    // 自动化优先级跨轮回保留
    E.state.run.automation = automation;
    // 离线时间储备与加速开关跨轮回保留
    E.state.run.offlineReserve = Math.min(BAL.OFFLINE_CAP,
      offlineReserve + (firstDeathBonus ? BAL.FIRST_DEATH_OFFLINE_BONUS : 0));
    E.state.run.offlineBoost = offlineBoost;
    if (ended && E.autoOfflineAfterFastForward && leftoverFastForward > 0 &&
        E.state.run.offlineReserve > 0) {
      E.state.run.offlineBoost = true;
    }
    E.state.death = null;
    E.state.ending = false;
    E.state.endingFresh = false;
    E.state.paused = false;
    E.state.battleConfigOpen = false;
    // 剧情记录按本轮清空；跨局对比数据（history）保留
    E.state.log.length = 0;
    if (E.state.finishDeltas) E.state.finishDeltas = {};
    E.completeOpening();
    E.syncRefs();
    E.setBackup();
  }

  function reset() {
    E.state = E.newState(G.Save.create().permanent);
    E.completeOpening();
    E.syncRefs();
    E.setBackup();
  }

  E.makeBackup = makeBackup;
  E.setBackup = setBackup;
  E.restartRun = restartRun;
  E.canRestartRun = canRestartRun;
  E.init = init;
  E.syncRefs = syncRefs;
  E.reincarnate = reincarnate;
  E.reset = reset;
})(typeof window !== 'undefined' ? window : globalThis);
