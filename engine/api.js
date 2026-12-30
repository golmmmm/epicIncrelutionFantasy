/* ============================================================
 * engine/api.js — 对外接口 G.Game
 *
 * 把各引擎模块的函数汇总为界面使用的 G.Game 门面。
 * ============================================================ */
(function (G) {
  'use strict';

  var E = G.Engine = G.Engine || {};

  /* ================= 对外 ================= */

  var Game = {
    // 状态
    state: null,
    log: null,

    init: E.init,
    tick: E.tick,
    reset: E.reset,
    reincarnate: E.reincarnate,
    toSave: E.toSave,
    totalPlaytime: E.totalPlaytime,
    totalNoOfflinePlaytime: E.totalNoOfflinePlaytime,

    // 新手教程
    answerTutorial: E.answerTutorial,
    completeTutorial: E.completeTutorial,
    tutorialCloudUnlocked: E.tutorialCloudUnlocked,

    // 队列
    startNow: E.startNow,
    enqueue: E.enqueue,
    enqueueOnce: E.enqueueOnce,
    removeQueued: E.removeQueued,
    togglePause: E.togglePause,
    setBattleConfigOpen: E.setBattleConfigOpen,
    automationUnlocked: E.automationUnlocked,
    bumpAutomation: E.bumpAutomation,
    isAutomationHeld: E.autoHeld,

    // 行动
    actionsOfKind: E.actionsOfKind,
    displayElements: E.displayElements,
    automationActions: E.automationActions,
    chapters: E.chapters,
    chapterCount: E.chapterCount,
    chapterIndexOfProgress: E.chapterIndexOfProgress,
    chapterIndexOfAction: E.chapterIndexOfAction,
    automationChapterIndexOfAction: E.automationChapterIndexOfAction,
    chapterOfAction: E.chapterOfAction,
    chapterRecords: E.chapterRecords,
    effectsOf: E.effectsOf,
    costStatusOf: E.costStatusOf,
    gainElementOf: E.gainElementOf,
    gainLevelOf: E.gainLevelOf,
    gainKeyOf: E.gainKeyOf,
    elementLevel: E.elementLevel,
    elementCap: E.elementCap,
    actionAmount: E.actionAmount,
    resourceCap: E.resourceCap,
    isVisible: E.isVisible,
    isRepeatable: E.isRepeatable,
    isBattleAction: E.isBattleAction,
    isFinished: E.isFinished,
    isBlocked: E.blockedByActive,
    countOf: E.countOf,
    remainingOf: E.remainingOf,
    canStart: E.canStart,
    canAttemptStart: E.canAttemptStart,
    canStartWithAutomation: E.canStartWithAutomation,
    isCapped: E.isCapped,
    activeKey: function () {
      return E.state && E.state.run.queue.length ? E.queueKey(E.state.run.queue[0]) : null;
    },
    activeEntry: function () { return E.state && E.state.run.queue.length ? E.state.run.queue[0] : null; },
    autoSchedule: E.autoSchedule,
    setCollectStrategy: E.setCollectStrategy,
    getCollectStrategy: E.getCollectStrategy,
    setDeathProtection: E.setDeathProtection,
    isDeathProtectionOn: E.isDeathProtectionOn,
    setAutoOfflineAfterFastForward: E.setAutoOfflineAfterFastForward,
    isAutoOfflineAfterFastForwardOn: E.isAutoOfflineAfterFastForwardOn,

    // 数值
    levelInfo: E.levelInfo,
    efficiency: E.efficiency,
    elementOf: E.elementOf,
    actionRate: E.actionRate,
    combatRate: E.combatRate,
    decayRate: E.decayRate,
    netRate: function () { return E.decayRate() + E.enemyLoss() - E.mods().healPerSec; },
    modifiers: E.mods,
    maxHealthGain: E.maxHealthGain,
    enemyLoss: E.enemyLoss,
    enemyLossOf: E.enemyLossOf,
    playerResistance: E.playerResistance,
    healthBarBackground: E.healthBarBackground,
    actorMood: E.actorMood,
    lastActionFinishDelta: E.lastActionFinishDelta,

    // 离线时间
    offlineState: E.offlineState,
    toggleOfflineBoost: E.toggleOfflineBoost,

    // 重启这一轮回 / 快进
    restartRun: E.restartRun,
    canRestartRun: E.canRestartRun,
    fastForwardState: E.fastForwardState,
    toggleFastForward: E.toggleFastForward,

    // 战斗预设
    setPreset: E.setPreset,
    getPreset: E.getPreset,
    presetInfo: E.presetInfo,
    ownsWeapon: E.ownsWeapon,

    // 技能
    toggleSkillStar: E.toggleSkillStar,
    isSkillStarred: E.isSkillStarred,
    hasUpgradableStarredSkill: E.hasUpgradableStarredSkill,
    investSkill: E.investSkill,
    canInvestSkill: E.canInvestSkill,
    needsSkillBackup: E.needsSkillBackup,
    markSkillBackupDone: E.markSkillBackupDone,

    // 行动完成 death：结局窗口与正式死亡
    isEnding: E.isEnding,
    takeEndingFresh: E.takeEndingFresh,
    confirmEnding: E.confirmEnding
  };

  G.Game = Game;


})(typeof window !== 'undefined' ? window : globalThis);
