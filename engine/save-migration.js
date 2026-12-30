/* ============================================================
 * engine/save-migration.js — 存档迁移与写档
 *
 * 旧档兼容补全（ensureSave）、旧统计回退、toSave。
 * ============================================================ */
(function (G) {
  'use strict';

  var E = G.Engine = G.Engine || {};
  var BAL = G.BAL;
  var A = G.ACTION_BY_KEY;

  // 旧档只有逐行动用时：按行动元素汇总一份，供旧统计继续使用
  function deriveElementTimes(actionTimes) {
    var out = {};
    Object.keys(actionTimes || {}).forEach(function (key) {
      var act = A[key];
      var sec = actionTimes[key] || 0;
      if (!act || !act.element || !(sec > 0)) return;
      out[act.element] = (out[act.element] || 0) + sec;
    });
    return out;
  }

  function ensureSave(saved) {
    // 先检查版本并保留旧档“缺少某字段”的迁移判断，再补齐所有缺失 / null 的字段。
    saved = G.Save.migrate(saved);
    var p = saved.permanent;
    var run = saved.run;
    var hadMods = !!(run && run.mods);
    var hadDiscoveryRule = !!(p && p.discoveryRule != null);
    var hadBgmIntro = !!(run && run.bgmIntroDone != null);
    var hadBattlePresets = !!(run && run.battlePresets);
    var hadTutorial = !!(p && p.tutorial && typeof p.tutorial === 'object' && !Array.isArray(p.tutorial));
    var hadNoOfflineElapsed = !!(run && run.elapsedNoOffline != null);
    saved = G.Save.normalizeShape(saved);
    p = saved.permanent;
    run = saved.run;
    var d = G.Save.create();

    Object.keys(d.permanent).forEach(function (k) {
      if (p[k] === undefined) p[k] = d.permanent[k];
    });
    p.cloudXp = p.cloudXp || {};
    p.maxHealth = p.maxHealth == null ? 100 : p.maxHealth;
    p.gold = p.gold || 0;
    p.ap = p.ap || { available: 0, spent: 0 };
    p.ap.available = p.ap.available || 0;
    p.ap.spent = p.ap.spent || 0;
    p.skills = p.skills || {};
    var rawStarred = Array.isArray(p.starredSkills) ? p.starredSkills : [];
    var seenStarred = {};
    p.starredSkills = [];
    rawStarred.forEach(function (id) {
      id = Number(id);
      if (!G.SKILL_BY_ID[id] || seenStarred[id]) return;
      seenStarred[id] = true;
      p.starredSkills.push(id);
    });
    p.battlePresets = p.battlePresets || {};
    var tutorial = E.normalizeTutorial(p);
    // 修正前的老存档不弹「新游戏」询问，也不补发新手指引。
    if (!hadTutorial) {
      tutorial.asked = true;
      tutorial.enabled = false;
    }
    if (saved.runBackup && saved.runBackup.permanent) {
      saved.runBackup.permanent.tutorial = E.clone(tutorial);
    }
    p.discovered = p.discovered || { elements: ['无', '水', '风'], actions: [], skills: [], weapons: [] };
    p.discovered.elements = p.discovered.elements || [];
    p.discovered.actions = p.discovered.actions || [];
    p.discovered.seenActions = p.discovered.seenActions || [];
    p.discovered.skills = p.discovered.skills || [];
    p.discovered.weapons = p.discovered.weapons || [];
    // 旧档迁移：旧规则会把「可见行动用到的元素」提前解锁。
    // 这里重置成默认三元素 + 已学技能元素，随后 syncDiscoveredElements 再按当前主线补上。
    if (!hadDiscoveryRule) {
      p.discoveryRule = 2;
      var baseEls = ['无', '水', '风'];
      Object.keys(p.skills).forEach(function (id) {
        var sk = G.SKILL_BY_ID[id];
        if (sk && sk.element && sk.element !== '不定' && baseEls.indexOf(sk.element) < 0) {
          baseEls.push(sk.element);
        }
      });
      p.discovered.elements = baseEls;
    }
    p.stats = p.stats || { generations: 0, longestLife: 0, totalPlaytime: 0 };
    p.stats.longestLife = p.stats.longestLife || 0;
    p.stats.totalPlaytime = p.stats.totalPlaytime || 0;
    p.stats.generations = p.stats.generations || 0;
    p.stats.lastRunElapsed = p.stats.lastRunElapsed || 0;
    p.stats.lastActionTimes = p.stats.lastActionTimes || {};
    p.stats.lastElementTimes = p.stats.lastElementTimes || {};
    p.stats.lastActionFinishes = p.stats.lastActionFinishes || {};
    p.stats.totalNoOfflinePlaytime = p.stats.totalNoOfflinePlaytime || 0;
    p.stats.chapterRecords = p.stats.chapterRecords || {};
    p.stats.lastSkillBackupGeneration = p.stats.lastSkillBackupGeneration || 0;
    if (!Object.keys(p.stats.lastElementTimes).length && Object.keys(p.stats.lastActionTimes).length) {
      p.stats.lastElementTimes = E.deriveElementTimes(p.stats.lastActionTimes);
    }

    Object.keys(d.run).forEach(function (k) {
      if (run[k] === undefined) run[k] = d.run[k];
    });
    run.health = run.health == null ? p.maxHealth : run.health;
    run.baseXp = run.baseXp || {};
    run.inventory = run.inventory || {};
    run.actionState = run.actionState || {};
    run.actionTimes = run.actionTimes || {};
    run.elementTimes = run.elementTimes || {};
    run.actionFinishTimes = run.actionFinishTimes || {};
    if (!Object.keys(run.elementTimes).length && Object.keys(run.actionTimes).length) {
      run.elementTimes = E.deriveElementTimes(run.actionTimes);
    }
    E.normalizeQueue(run);
    if (saved.runBackup && saved.runBackup.run) {
      E.normalizeQueue(saved.runBackup.run);
      if (saved.runBackup.run.bgmIntroDone == null) saved.runBackup.run.bgmIntroDone = false;
      saved.runBackup.run.actionTimes = saved.runBackup.run.actionTimes || {};
      saved.runBackup.run.elementTimes = saved.runBackup.run.elementTimes || {};
      saved.runBackup.run.actionFinishTimes = saved.runBackup.run.actionFinishTimes || {};
      if (!saved.runBackup.run.elapsedNoOffline && saved.runBackup.run.elapsed) {
        saved.runBackup.run.elapsedNoOffline = saved.runBackup.run.elapsed;
      }
      saved.runBackup.run.newWeapons = saved.runBackup.run.newWeapons || [];
      saved.runBackup.run.autoHold = saved.runBackup.run.autoHold || {};
      if (!Object.keys(saved.runBackup.run.elementTimes).length && Object.keys(saved.runBackup.run.actionTimes).length) {
        saved.runBackup.run.elementTimes = E.deriveElementTimes(saved.runBackup.run.actionTimes);
      }
      if (saved.runBackup.permanent) {
        if (saved.runBackup.permanent.discovered) {
          saved.runBackup.permanent.discovered.seenActions =
            saved.runBackup.permanent.discovered.seenActions || [];
        }
        saved.runBackup.permanent.stats = saved.runBackup.permanent.stats || {};
        saved.runBackup.permanent.stats.totalNoOfflinePlaytime =
          saved.runBackup.permanent.stats.totalNoOfflinePlaytime ||
          saved.runBackup.permanent.stats.totalPlaytime || 0;
        saved.runBackup.permanent.stats.chapterRecords =
          saved.runBackup.permanent.stats.chapterRecords || {};
        saved.runBackup.permanent.stats.lastRunElapsed = saved.runBackup.permanent.stats.lastRunElapsed || 0;
        saved.runBackup.permanent.stats.lastActionTimes = saved.runBackup.permanent.stats.lastActionTimes || {};
        saved.runBackup.permanent.stats.lastElementTimes = saved.runBackup.permanent.stats.lastElementTimes || {};
        saved.runBackup.permanent.stats.lastActionFinishes =
          saved.runBackup.permanent.stats.lastActionFinishes || {};
        if (!Object.keys(saved.runBackup.permanent.stats.lastElementTimes).length &&
            Object.keys(saved.runBackup.permanent.stats.lastActionTimes).length) {
          saved.runBackup.permanent.stats.lastElementTimes =
            E.deriveElementTimes(saved.runBackup.permanent.stats.lastActionTimes);
        }
      }
    }
    run.automation = run.automation || {};
    run.items = run.items || [];
    run.cloudStartXp = run.cloudStartXp || E.clone(p.cloudXp);
    run.apEarned = run.apEarned || 0;
    run.newSkills = run.newSkills || [];
    run.newWeapons = run.newWeapons || [];
    run.battlePreset = run.battlePreset || { skill: null, weapon: null };
    run.battlePresets = run.battlePresets || {};
    // 旧档只有全局预设：迁移成每个战斗行动各自的预设
    if (!hadBattlePresets && (run.battlePreset.skill != null || run.battlePreset.weapon != null)) {
      G.ACTIONS.forEach(function (act) {
        if (E.isBattleAction(act)) run.battlePresets[act.key] = E.clone(run.battlePreset);
      });
    }
    run.subLines = run.subLines || {};
    // 旧档：subProgress 是数字，迁移成按支线 id 记
    if (typeof run.subProgress === 'number' && run.subProgress > 0 && run.subLines.slime == null) {
      run.subLines.slime = run.subProgress;
    }
    delete run.subProgress;
    run.offlineReserve = run.offlineReserve || 0;
    run.offlineBoost = !!run.offlineBoost;
    run.fastForward = run.fastForward || 0;
    run.fastForwardOn = !!run.fastForwardOn;
    // 旧档没有独立累计时，用已有轮回用时作为「无离线时间版」的回退。
    if (!hadNoOfflineElapsed) {
      run.elapsedNoOffline = run.elapsed || 0;
      p.stats.totalNoOfflinePlaytime = p.stats.totalPlaytime || 0;
    }
    run.elapsedNoOffline = run.elapsedNoOffline || 0;
    run.storedHealth = run.storedHealth > 0 ? run.storedHealth : 0;
    // 旧档没有开场 BGM 标记：按重新打开游戏时的规则，2 分钟内仍可重播开场曲
    if (!hadBgmIntro) run.bgmIntroDone = (run.elapsed || 0) >= BAL.BGM_INTRO_LOAD_LIMIT;
    run.ended = !!run.ended;
    if (run.lastCompleted == null || typeof run.lastCompleted !== 'object' ||
        Array.isArray(run.lastCompleted)) run.lastCompleted = null;

    // 旧存档没有 count：完成过就按 1 次算
    Object.keys(run.actionState).forEach(function (key) {
      var st = run.actionState[key];
      if (st && st.done && !st.count) st.count = 1;
      // 旧档一开始可能没有 discovered.actions：本轮完成过的行动补录为「历代完成过」
      if (st && st.done && p.discovered.actions.indexOf(key) < 0) {
        p.discovered.actions.push(key);
      }
    });

    // 旧存档没有 run.mods：按已完成行动重建（新存档直接用存下来的累计值）
    if (!hadMods) {
      E.rebuildRunMods(run);
    } else {
      if (run.mods.healPerSec == null) run.mods.healPerSec = 0;
      if (run.mods.decayMult == null) run.mods.decayMult = 1;
      if (!run.mods.actionEfficiency) run.mods.actionEfficiency = { all: 1 };
      if (run.mods.actionEfficiency.all == null) run.mods.actionEfficiency.all = 1;
      if (run.mods.damageTaken == null) run.mods.damageTaken = 1;
      if (run.mods.damage == null) run.mods.damage = 1;
      if (run.mods.enemyHit == null) run.mods.enemyHit = 1;
      if (run.mods.activeSkillPower == null) run.mods.activeSkillPower = 1;
    }
  }

  function toSave() {
    var p = E.state.permanent;
    return {
      version: G.Save.VERSION,
      savedAt: Date.now(),
      playtime: E.totalPlaytime(),
      permanent: p,
      run: E.state.run,
      runBackup: E.state.runBackup
    };
  }

  E.deriveElementTimes = deriveElementTimes;
  E.ensureSave = ensureSave;
  E.toSave = toSave;
})(typeof window !== 'undefined' ? window : globalThis);
