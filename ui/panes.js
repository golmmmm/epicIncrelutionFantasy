/* ============================================================
 * ui/panes.js — 自动化 / 统计 / 章节记录页
 *
 * 设置内的自动化面板、元素时间统计、章节记录渲染。
 * ============================================================ */
(function (G) {
  'use strict';

  var U = G.UI = G.UI || {};
  var Game = G.Game;
  var A = G.ACTION_BY_KEY;

  function autoTitle(act, unlocked) {
    if (unlocked) return '左键 +1 · 右键 −1（6→0 / 0→6）' + U.autoTierTip(act);
    return U.autoLockReason(act);
  }

  function autoNumClass(unlocked, v) {
    return unlocked ? (v === 0 ? 'z' : '') : 'off';
  }

  function renderAutoPane() {
    var box = U.$('auto-settings');
    if (!box) return;
    var s = Game.state, run = s.run;
    var knownActs = Game.automationActions();
    var allChapters = Game.chapters();
    var currentChapter = Game.chapterIndexOfProgress(run.mainProgress);
    // 自动化页只列出当前章节和已有已知行动的章节，避免把尚未开放的后续章节全铺开。
    var chapters = allChapters.filter(function (ch) {
      if (ch.index === currentChapter) return true;
      return knownActs.some(function (act) {
        return act.kind !== 1 && Game.automationChapterIndexOfAction(act) === ch.index;
      });
    });
    if (!chapters.length) chapters = allChapters.slice(0, 1);
    var html = '<div class="el-line"><span class="lb"><i class="fas fa-gem"></i>凝聚元素</span>';
    var gatherActs = knownActs.filter(function (a) { return a.kind === 1; })
      .sort(function (a, b) { return a.id - b.id; });

    gatherActs.forEach(function (act) {
      var el = act.element;
      var unlocked = Game.automationUnlocked(act);
      var v = run.automation[act.key] || 0;
      html += '<span class="el-chip" data-tip-key="' + act.key + '" aria-label="' +
        U.esc(U.autoTitle(act, unlocked)) + '">' +
        '<i class="fas ' + U.elIcon(el) + '"></i>' + el +
        U.exclusiveIconHTML(act) +
        '<span class="num ' + U.autoNumClass(unlocked, v) + '" data-auto="' + act.key + '">' + v + '</span>' +
        '</span>';
    });
    if (!gatherActs.length) html += '<span class="empty-line">还没有可凝聚的元素</span>';
    html += '</div>';

    if (chapters.length) {
      // 固定一排章节标签；章节再多也不换行，溢出横向滚动
      html += '<div class="auto-chapter-tabs" role="tablist" aria-label="自动化的行动章节">';
      chapters.forEach(function (ch, i) {
        html += '<button type="button" class="auto-chapter-tab" role="tab" data-chapter-jump="' +
          i + '">' + U.esc(ch.name) + '</button>';
      });
      html += '</div>';
    }

    chapters.forEach(function (ch, ci) {
      html += '<section class="auto-chapter" id="auto-chapter-' + ci + '" data-chapter="' + ci + '">' +
        '<div class="auto-chapter-title">' + U.esc(ch.name) + '</div><div class="auto-cols">';
      [[2, '重复行动'], [3, '建造'], [4, '当前区域']].forEach(function (pair) {
        html += '<div class="sec"><div class="sec-hd">' + pair[1] + '</div>';
        var acts = knownActs.filter(function (a) {
          if (a.kind === 1 || Game.automationChapterIndexOfAction(a) !== ci) return false;
          if (pair[0] === 2) return a.kind === 2 || a.kind === 6;
          return pair[0] === 4 ? (a.kind === 4 || a.kind === 5) : a.kind === pair[0];
        }).sort(function (a, b) { return a.id - b.id; });
        if (!acts.length) {
          html += '<div class="a-row dim"><span class="nm">— 暂未发现</span></div>';
        }
        acts.forEach(function (act) {
          var unlocked = Game.automationUnlocked(act);
          var v = run.automation[act.key] || 0;
          var marks = U.exclusiveIconHTML(act) + U.autoDoneMark(act);
          var extra = U.enemyTagHTML(act) + U.presetButtonHTML(act) +
            (marks ? '<span class="auto-row-marks">' + marks + '</span>' : '');
          html += '<div class="a-row' + (unlocked ? '' : ' dim') + '" data-tip-key="' + act.key +
            '" aria-label="' + U.esc(U.autoTitle(act, unlocked)) + '">' +
            '<span class="nm"><i class="fas ' + U.autoIconOf(act) + '"></i>' + U.esc(act.name) + '</span>' +
            (extra ? '<span class="auto-row-extra">' + extra + '</span>' : '') +
            '<span class="num ' + U.autoNumClass(unlocked, v) + '" data-auto="' + act.key + '">' + v + '</span>' +
            '</div>';
        });
        html += '</div>';
      });
      html += '</div></section>';
    });

    box.innerHTML = html;
  }

  // 自动化面板自己的一套签名：档位、解锁、本轮回完成标记、列表范围变化时才重建。
  function autoPaneSignature() {
    var s = Game.state;
    if (!s || !U.$('settings-screen').classList.contains('show') || U.currentTab !== 'auto') return '';
    return Game.automationActions().map(function (act) {
      return act.key + ':' + (Game.automationUnlocked(act) ? 1 : 0) + ':' +
        (s.run.automation[act.key] || 0) + ':' + (U.doneThisRun(act) ? 1 : 0);
    }).join(',');
  }

  function updateAutoPaneIfNeeded() {
    var active = U.$('settings-screen').classList.contains('show') && U.currentTab === 'auto';
    if (!active) { U.lastAutoPaneSig = null; return; }
    var sig = U.autoPaneSignature();
    if (sig === U.lastAutoPaneSig) return;
    var anchor = U.tipAnchorOf(U.tipRow);
    U.renderAutoPane();
    U.lastAutoPaneSig = sig;
    U.restoreActionTip(anchor);
  }


  function statsPercent(seconds, elapsed) {
    if (!(elapsed > 0) || !(seconds > 0)) return 0;
    return seconds / elapsed * 100;
  }

  function legacyElementTimes(actionTimes) {
    var out = {};
    Object.keys(actionTimes || {}).forEach(function (key) {
      var act = A[key];
      var sec = actionTimes[key] || 0;
      if (!act || !act.element || !(sec > 0)) return;
      out[act.element] = (out[act.element] || 0) + sec;
    });
    return out;
  }

  function statsElementIcon(el) {
    return el === '不定' ? 'fa-question' : U.elIcon(el);
  }

  function renderStatsPane() {
    var box = U.$('stats-pane');
    if (!box) return;
    var s = Game.state;
    var run = s.run, p = s.permanent;
    // 统计口径是元素上的实际花费时间：不定行动已由引擎按进行时的元素记入 elementTimes
    var cur = (run.elementTimes && Object.keys(run.elementTimes).length)
      ? run.elementTimes : U.legacyElementTimes(run.actionTimes);
    var prev = (p.stats && p.stats.lastElementTimes && Object.keys(p.stats.lastElementTimes).length)
      ? p.stats.lastElementTimes : U.legacyElementTimes(p.stats && p.stats.lastActionTimes);
    var curElapsed = run.elapsed || 0;
    var prevElapsed = (p.stats && p.stats.lastRunElapsed) || 0;
    var keys = {};
    Object.keys(cur).forEach(function (k) { if ((cur[k] || 0) > 1e-9) keys[k] = true; });
    Object.keys(prev).forEach(function (k) { if ((prev[k] || 0) > 1e-9) keys[k] = true; });
    var rows = Object.keys(keys).map(function (k) {
      return { key: k, cur: cur[k] || 0, prev: prev[k] || 0 };
    });
    function elementRank(el) {
      var i = G.ELEMENTS.indexOf(el);
      return i >= 0 ? i : G.ELEMENTS.length;
    }
    rows.sort(function (a, b) {
      if (b.cur !== a.cur) return b.cur - a.cur;
      if (b.prev !== a.prev) return b.prev - a.prev;
      return elementRank(a.key) - elementRank(b.key) || a.key.localeCompare(b.key);
    });
    var html = '<div class="stats-summary">本轮回 ' + U.fmtTime(curElapsed) +
      ' · 上一轮回 ' + (prevElapsed > 0 ? U.fmtTime(prevElapsed) : '暂无') + '</div>';
    if (!rows.length) {
      box.innerHTML = html + '<div class="empty-line">暂无元素时间记录</div>';
      return;
    }
    html += '<div class="stats-table"><div class="stats-row stats-head">' +
      '<span class="stats-name">元素</span>' +
      '<span class="stats-col">本轮回</span>' +
      '<span class="stats-col">上一轮回</span></div>';
    rows.forEach(function (r) {
      var curHtml = r.cur > 1e-9
        ? '<b>' + U.fmtNum(U.statsPercent(r.cur, curElapsed), 1) + '%</b><em>' + U.fmtTime(r.cur) + '</em>'
        : '<span class="dim">—</span>';
      var prevHtml = r.prev > 1e-9
        ? '<b>' + U.fmtNum(U.statsPercent(r.prev, prevElapsed), 1) + '%</b><em>' + U.fmtTime(r.prev) + '</em>'
        : '<span class="dim">—</span>';
      html += '<div class="stats-row">' +
        '<span class="stats-name"><i class="fas ' + U.statsElementIcon(r.key) + '"></i>' + U.esc(r.key) + '</span>' +
        '<span class="stats-col">' + curHtml + '</span>' +
        '<span class="stats-col">' + prevHtml + '</span></div>';
    });
    box.innerHTML = html + '</div>';
  }

  function renderChapterRecords() {
    var box = U.$('chapter-records');
    if (!box) return;
    var allRows = Game.chapterRecords();
    // 只显示已完成章节和紧接着的下一章；上一章完成后才露出下一章。
    var firstIncomplete = -1;
    for (var i = 0; i < allRows.length; i++) {
      if (!allRows[i].completed) { firstIncomplete = i; break; }
    }
    var rows = firstIncomplete >= 0 ? allRows.slice(0, firstIncomplete + 1) : allRows;
    var html = '<div class="sec-hd">章节完成记录</div>' +
      '<div class="stats-summary">首次进入下一章时记录累计游戏时间（无离线时间版）与轮回数；无离线版不计离线加速的额外时间。</div>';
    if (!rows.length) {
      box.innerHTML = html + '<div class="empty-line">暂无章节配置</div>';
      return;
    }
    html += '<div class="stats-table"><div class="stats-row stats-head">' +
      '<span class="stats-name">章节</span>' +
      '<span class="stats-col">累计游戏时间</span>' +
      '<span class="stats-col">轮回数</span></div>';
    rows.forEach(function (r) {
      var timeHtml = r.completed
        ? '<b>' + U.fmtTime(r.time || 0) + '</b><em>无离线时间</em>'
        : '<span class="dim">—</span>';
      var genHtml = r.completed
        ? '<b>' + U.fmtNum(r.generations || 0, 0) + '</b><em>次</em>'
        : '<span class="dim">—</span>';
      html += '<div class="stats-row">' +
        '<span class="stats-name"><i class="fas fa-book-open"></i>' + U.esc(r.name) +
          (r.completed ? '' : '<em class="chapter-status">尚未完成</em>') + '</span>' +
        '<span class="stats-col">' + timeHtml + '</span>' +
        '<span class="stats-col">' + genHtml + '</span></div>';
    });
    box.innerHTML = html + '</div>';
  }

  U.autoTitle = autoTitle;
  U.autoNumClass = autoNumClass;
  U.renderAutoPane = renderAutoPane;
  U.autoPaneSignature = autoPaneSignature;
  U.updateAutoPaneIfNeeded = updateAutoPaneIfNeeded;
  U.statsPercent = statsPercent;
  U.legacyElementTimes = legacyElementTimes;
  U.statsElementIcon = statsElementIcon;
  U.renderStatsPane = renderStatsPane;
  U.renderChapterRecords = renderChapterRecords;
})(typeof window !== 'undefined' ? window : globalThis);
