/* ============================================================
 * engine/tutorial.js — 新手教程规则
 *
 * 教程状态归一化、自动完成条件、回答询问与完成指引。
 * ============================================================ */
(function (G) {
  'use strict';

  var E = G.Engine = G.Engine || {};
  var ELEMENTS = G.ELEMENTS;

  /* ================= 新手教程 ================= */

  var TUTORIAL_STEPS = 6;
  var TUTORIAL_WIND_TARGET = 10;
  var TUTORIAL_HEAL_TARGET = 1;

  function emptyTutorial() {
    return { asked: false, enabled: false, done: [0, 0, 0, 0, 0, 0] };
  }

  function normalizeTutorial(permanent) {
    var t = permanent.tutorial;
    if (!t || typeof t !== 'object' || Array.isArray(t)) t = E.emptyTutorial();
    if (typeof t.asked !== 'boolean') t.asked = !!t.asked;
    if (typeof t.enabled !== 'boolean') t.enabled = !!t.enabled;
    if (!Array.isArray(t.done)) t.done = [];
    var done = [];
    for (var i = 0; i < TUTORIAL_STEPS; i++) done.push(t.done[i] ? 1 : 0);
    t.done = done;
    permanent.tutorial = t;
    return t;
  }

  function tutorialRecord() {
    return E.normalizeTutorial(E.state.permanent);
  }

  function tutorialCloudUnlocked() {
    return ELEMENTS.some(function (el) {
      return E.levelInfo(E.state.permanent.cloudXp[el] || 0, 'cloud').level >= G.BAL.TUTORIAL_CLOUD_LEVEL;
    });
  }

  // 第 1、2 条靠进度自动完成；第 2 条完成时第 3 条也随之完成。
  function syncTutorial() {
    if (!E.state) return false;
    var t = E.tutorialRecord();
    if (!t.asked || !t.enabled) return false;
    var changed = false;
    function mark(index) {
      if (!t.done[index]) {
        t.done[index] = 1;
        changed = true;
      }
    }
    if (!t.done[0] && (E.state.run.inventory['风'] || 0) >= TUTORIAL_WIND_TARGET) mark(0);
    if (t.done[0] && !t.done[1] && E.mods().healPerSec >= TUTORIAL_HEAL_TARGET) mark(1);
    if (t.done[1] && !t.done[2]) mark(2);
    return changed;
  }

  function answerTutorial(accept) {
    if (!E.state) return false;
    var t = E.tutorialRecord();
    if (t.asked) return false;
    t.asked = true;
    t.enabled = !!accept;
    if (t.enabled) E.syncTutorial();
    return true;
  }

  function completeTutorial(step) {
    if (!E.state) return false;
    var t = E.tutorialRecord();
    var index = Number(step) - 1;
    if (index < 0 || index >= TUTORIAL_STEPS || !t.asked || !t.enabled) return false;
    if (t.done[index]) return false;
    t.done[index] = 1;
    return true;
  }

  // 第 5、6 条已显示过时，死亡也算完成；第 4 条由关闭窗口或离开这次死亡时结算。
  function markTutorialOnDeath() {
    if (!E.state) return;
    var t = E.tutorialRecord();
    if (!t.asked || !t.enabled) return;
    if (!t.done[4] && E.state.run.mainProgress >= 3) t.done[4] = 1;
    if (!t.done[5] && E.tutorialCloudUnlocked()) t.done[5] = 1;
  }

  function finishFirstDeathTutorial() {
    if (!E.state || !E.state.death) return;
    var t = E.tutorialRecord();
    if (!t.asked || !t.enabled) return;
    if (E.state.permanent.stats.generations === 1) t.done[3] = 1;
  }

  E.emptyTutorial = emptyTutorial;
  E.normalizeTutorial = normalizeTutorial;
  E.tutorialRecord = tutorialRecord;
  E.tutorialCloudUnlocked = tutorialCloudUnlocked;
  E.syncTutorial = syncTutorial;
  E.answerTutorial = answerTutorial;
  E.completeTutorial = completeTutorial;
  E.markTutorialOnDeath = markTutorialOnDeath;
  E.finishFirstDeathTutorial = finishFirstDeathTutorial;
})(typeof window !== 'undefined' ? window : globalThis);
