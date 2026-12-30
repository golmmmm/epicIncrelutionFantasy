/* ============================================================
 * engine/chapters.js — 章节与章节记录
 *
 * 章节配置读取、行动归章、章节完成记录。
 * ============================================================ */
(function (G) {
  'use strict';

  var E = G.Engine = G.Engine || {};
  var BAL = G.BAL;

  function chineseChapterNumber(n) {
    var digits = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
    if (n < 10) return digits[n] || String(n);
    if (n < 20) return '十' + (n % 10 ? digits[n % 10] : '');
    if (n < 100) return digits[Math.floor(n / 10)] + '十' + (n % 10 ? digits[n % 10] : '');
    if (n < 1000) {
      var rest = n % 100;
      return digits[Math.floor(n / 100)] + '百' +
        (rest ? (rest < 10 ? '零' + digits[rest] : E.chineseChapterNumber(rest)) : '');
    }
    return String(n);
  }

  // 章节区间：每 CHAPTER_PROGRESS 点主线进度为一章，闭区间 [0,99]、[100,199]…
  function chapterProgressSize() {
    var n = Number(BAL.CHAPTER_PROGRESS);
    return isFinite(n) && n > 0 ? Math.floor(n) : 100;
  }

  function chapterIndexOfProgress(progress) {
    var p = Number(progress);
    if (!isFinite(p) || p < 0) return -1;
    return Math.floor(p / chapterProgressSize());
  }

  // 章节数量由行动表的最大主线进度、当前轮回进度与已保存记录共同决定，至少保留第一章。
  function chapterCount() {
    var size = chapterProgressSize();
    var maxProgress = size - 1;
    (G.ACTIONS || []).forEach(function (act) {
      if (!act || !act.progress) return;
      var end = Number(act.progress[1]);
      if (isFinite(end)) maxProgress = Math.max(maxProgress, end);
    });
    if (E.state) {
      if (E.state.run && isFinite(Number(E.state.run.mainProgress))) {
        maxProgress = Math.max(maxProgress, Number(E.state.run.mainProgress));
      }
      var records = E.state.permanent && E.state.permanent.stats &&
        E.state.permanent.stats.chapterRecords;
      Object.keys(records || {}).forEach(function (key) {
        var index = Number(key);
        if (isFinite(index) && index >= 0) {
          maxProgress = Math.max(maxProgress, (index + 1) * size - 1);
        }
      });
    }
    return Math.floor(maxProgress / size) + 1;
  }

  // 章节不再配置截止点列表：按主线进度区间生成。
  function chapters() {
    var size = chapterProgressSize();
    var count = chapterCount();
    var out = [];
    for (var i = 0; i < count; i++) {
      out.push({
        index: i,
        name: '第' + E.chineseChapterNumber(i + 1) + '章',
        from: i * size,
        to: (i + 1) * size - 1,
        mainProgress: (i + 1) * size - 1
      });
    }
    return out;
  }

  // 行动按起始进度 progress[0] 所在的主线进度区间归章。
  function chapterIndexOfAction(act) {
    if (!act || !act.progress) return -1;
    var i = chapterIndexOfProgress(act.progress[0]);
    return i >= 0 && i < chapterCount() ? i : -1;
  }

  function chapterOfAction(act) {
    var i = E.chapterIndexOfAction(act);
    return i >= 0 ? E.chapters()[i] : null;
  }

  // 自动化界面与章节记录共用同一套主线进度归章规则。
  function automationChapterIndexOfAction(act) {
    return E.chapterIndexOfAction(act);
  }

  // 首次越过某章截止点时，记下当时的累计游戏时间（无离线时间版）与轮回数。
  function recordChapterCompletions() {
    if (!E.state) return false;
    var stats = E.state.permanent.stats;
    if (!stats) return false;
    if (!stats.chapterRecords) stats.chapterRecords = {};
    var changed = false;
    E.chapters().forEach(function (ch) {
      var key = String(ch.index);
      if (stats.chapterRecords[key]) return;
      if (E.state.run.mainProgress > ch.mainProgress) {
        stats.chapterRecords[key] = {
          time: E.totalNoOfflinePlaytime(),
          generations: stats.generations || 0
        };
        changed = true;
      }
    });
    return changed;
  }

  function chapterRecords() {
    if (!E.state) return [];
    var savedRecords = (E.state.permanent.stats && E.state.permanent.stats.chapterRecords) || {};
    return E.chapters().map(function (ch) {
      var rec = savedRecords[String(ch.index)];
      return {
        index: ch.index,
        name: ch.name,
        from: ch.from,
        to: ch.to,
        mainProgress: ch.mainProgress,
        completed: !!rec,
        time: rec && typeof rec.time === 'number' ? rec.time : null,
        generations: rec && typeof rec.generations === 'number' ? rec.generations : null
      };
    });
  }

  E.chineseChapterNumber = chineseChapterNumber;
  E.chapterProgressSize = chapterProgressSize;
  E.chapterIndexOfProgress = chapterIndexOfProgress;
  E.chapterCount = chapterCount;
  E.chapters = chapters;
  E.chapterIndexOfAction = chapterIndexOfAction;
  E.chapterOfAction = chapterOfAction;
  E.automationChapterIndexOfAction = automationChapterIndexOfAction;
  E.recordChapterCompletions = recordChapterCompletions;
  E.chapterRecords = chapterRecords;
})(typeof window !== 'undefined' ? window : globalThis);
