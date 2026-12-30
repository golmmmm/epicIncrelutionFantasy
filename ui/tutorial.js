/* ============================================================
 * ui/tutorial.js — 新手教程界面
 *
 * 教程窗口数据、步骤显隐、高亮、定位与关闭；文案集中在 tutorialWindowHTML()。
 * ============================================================ */
(function (G) {
  'use strict';

  var U = G.UI = G.UI || {};
  var Game = G.Game;

  var tutorialDismissed = {};
  var tutorialOpen = {};
  var tutorialPositions = {};
  var tutorialMarkupKey = '';

  /* ================= 新手教程窗口 ================= */

  function tutorialData() {
    return Game.state && Game.state.permanent ? Game.state.permanent.tutorial : null;
  }

  function resetTutorialUiState() {
    tutorialDismissed = {};
    tutorialOpen = {};
    tutorialPositions = {};
    tutorialMarkupKey = '';
    var box = U.$('tutorial-windows');
    if (box) box.innerHTML = '';
  }

  function tutorialCloudUnlocked() {
    return Game.tutorialCloudUnlocked();
  }

  // 返回这一帧需要显示的指引编号。4~6 显示过就记住，直到关闭或换轮回。
  function activeTutorialSteps() {
    var s = Game.state;
    var t = U.tutorialData();
    if (!s || !t || !t.asked || !t.enabled || s.ending) return [];
    var done = t.done || [];
    var steps = [];
    // 第 1、2 条在死亡时关闭窗口，下一轮重置界面状态后再显示；不计完成。
    if (!s.death) {
      if (!done[0] && !tutorialDismissed[1]) steps.push(1);
      else if (done[0] && !done[1] && !tutorialDismissed[2]) steps.push(2);
    }

    if (!tutorialOpen[4] && !tutorialDismissed[4] && !done[3] &&
        s.death && s.permanent.stats.generations === 1) {
      tutorialOpen[4] = true;
    }
    if (tutorialOpen[4] && !tutorialDismissed[4] && s.death) steps.push(4);

    if (!tutorialOpen[5] && !tutorialDismissed[5] && !done[4] &&
        s.run.mainProgress >= 3) {
      tutorialOpen[5] = true;
    }
    if (tutorialOpen[5] && !tutorialDismissed[5]) steps.push(5);

    if (!tutorialOpen[6] && !tutorialDismissed[6] && !done[5] && U.tutorialCloudUnlocked()) {
      tutorialOpen[6] = true;
    }
    if (tutorialOpen[6] && !tutorialDismissed[6]) steps.push(6);
    return steps;
  }

  function tutorialWindowHTML(step) {
    var open = '<div class="tutorial-window" data-tutorial-step="' + step + '" role="dialog" aria-label="新手教程">';
    var close = '<div class="tutorial-actions">' +
      '<button type="button" class="tutorial-btn" data-tutorial-close="' + step + '">关闭</button></div>';

    if (step === 1) {
      return open +
        '<p>点击 <i class="fas fa-play tutorial-inline-icon" title="右三角"></i> 或 ' +
          '<i class="fas fa-plus tutorial-inline-icon" title="加号"></i>，将行动加入队列，行动会自动完成。</p>' +
        '<p class="tutorial-progress">完成进度：<span class="tutorial-progress-value">0 / 10</span></p>' +
        close + '</div>';
    }
    if (step === 2) {
      return open +
        '<p>许多行动需要消耗凝聚的元素或物品库存才能进行，但不是一瞬间消耗全部。' +
          '如果没有剩余足够的库存，库存消耗完时行动会自动结束。' +
          '一些行动会给各种对冒险有帮助有用的增益或其他物品。</p>' +
        '<p class="tutorial-progress">完成进度：<span class="tutorial-progress-value">0 / 1</span></p>' +
        close + '</div>';
    }
    if (step === 4) {
      return '<div class="tutorial-window tutorial-window-large" data-tutorial-step="4" role="dialog" aria-label="新手教程">' +
        '<p>你第一次迎来了死亡！但别灰心，云存档的经验和等级是永久保留的，这会为你下一档提供帮助。</p>' +
        '<p>设置中可以查看这个存档的各项数据，以及在自动化界面展示这次所进行过的行动。</p>' +
        '<p>如果对这次的结果不满意，你可以随时重来这一档，重来时会飞速进行到相同时间。</p>' +
        '<p>如果你获得了技能，之后的每一档也都能直接运用，技能的升级需要ap。</p>' +
        '<p>第一次死亡会赠送一些离线时间，在主界面右上角使用</p>' +
        close + '</div>';
    }
    if (step === 5) {
      return open +
        '<p>这是你遇到的第一只敌对生物！如果初次不做任何准备的话，你绝无可能战胜它。</p>' +
        '<p>战斗前点击 <i class="fas fa-sword tutorial-inline-icon" title="战斗预设"></i> 配置技能和武器，其中技能是必要的。</p>' +
        '<p>技能决定该战斗属于什么元素的行动。</p>' +
        close + '</div>';
    }
    if (step === 6) {
      return open +
        '<p>你解锁了第一个自动化！自动化的规则比较复杂，可以在 ' +
          '<i class="fas fa-cog tutorial-inline-icon" title="设置"></i> → 自动化 界面查看。</p>' +
        close + '</div>';
    }
    return '';
  }

  function ensureTutorialWindows(steps) {
    var box = U.$('tutorial-windows');
    if (!box) return;
    var key = steps.join(',');
    if (key === tutorialMarkupKey) return;
    tutorialMarkupKey = key;
    box.innerHTML = steps.map(U.tutorialWindowHTML).join('');
  }

  function tutorialHighlightElement(step) {
    var id = step === 1 ? 7 : (step === 2 ? 101 : (step === 5 ? 115 : null));
    if (id == null) return null;
    var act = U.ACT_BY_ID[id];
    if (!act) return null;
    if (step === 1) return document.querySelector('.el-row[data-tip-key="' + act.key + '"]');
    return document.querySelector('.action-row[data-key="' + act.key + '"]');
  }

  function syncTutorialHighlights(steps) {
    var wanted = [];
    steps.forEach(function (step) {
      var row = U.tutorialHighlightElement(step);
      if (row) wanted.push(row);
    });
    document.querySelectorAll('.tutorial-highlight').forEach(function (el) {
      if (wanted.indexOf(el) < 0) el.classList.remove('tutorial-highlight');
    });
    wanted.forEach(function (el) { el.classList.add('tutorial-highlight'); });
  }

  function updateTutorialProgress(steps) {
    var box = U.$('tutorial-windows');
    if (!box) return;
    if (steps.indexOf(1) >= 0) {
      var v1 = box.querySelector('[data-tutorial-step="1"] .tutorial-progress-value');
      if (v1) {
        var wind = (Game.state.run.inventory && Game.state.run.inventory['风']) || 0;
        v1.textContent = Math.min(10, Math.floor(Math.max(0, wind))) + ' / 10';
      }
    }
    if (steps.indexOf(2) >= 0) {
      var v2 = box.querySelector('[data-tutorial-step="2"] .tutorial-progress-value');
      if (v2) v2.textContent = U.fmtNum(Math.min(1, Math.max(0, Game.modifiers().healPerSec)), 2) + ' / 1';
    }
  }

  function clampTutorialPos(v, lo, hi) {
    if (hi < lo) return lo;
    return Math.max(lo, Math.min(v, hi));
  }

  function positionTutorialWindow(win) {
    var step = parseInt(win.getAttribute('data-tutorial-step'), 10);
    var vp = U.viewportSize();
    var margin = 8;
    var preferred = step === 1 ? 352 : (step === 4 ? 608 : (step === 6 ? 320 : 288));
    var w = Math.min(preferred, Math.max(1, vp.width - margin * 2));
    win.style.width = w + 'px';
    var h = win.offsetHeight;
    var maxLeft = Math.max(margin, vp.width - w - margin);
    var maxTop = Math.max(margin, vp.height - h - margin);
    var left = margin, top = margin, known = false, rect;

    if (step === 1) {
      var list = U.$('el-list');
      if (list) {
        rect = U.viewportRect(list);
        left = U.clampTutorialPos(rect.left + rect.width / 2 - w / 2, margin, maxLeft);
        top = U.clampTutorialPos(rect.bottom + 8, margin, maxTop);
        known = true;
      }
    } else if (step === 2 || step === 5) {
      var act = U.ACT_BY_ID[step === 2 ? 101 : 115];
      var row = act ? document.querySelector('.action-row[data-key="' + act.key + '"]') : null;
      if (row) {
        rect = U.viewportRect(row);
        left = U.clampTutorialPos(rect.left - w - 10, margin, maxLeft);
        top = U.clampTutorialPos(rect.top + (rect.height - h) / 2, margin, maxTop);
        known = true;
      } else if (tutorialPositions[step]) {
        left = U.clampTutorialPos(tutorialPositions[step].left, margin, maxLeft);
        top = U.clampTutorialPos(tutorialPositions[step].top, margin, maxTop);
        known = true;
      }
    } else if (step === 4) {
      var menu = U.$('menu-button');
      if (menu) {
        rect = U.viewportRect(menu);
        left = U.clampTutorialPos(rect.left, margin, maxLeft);
        top = U.clampTutorialPos(rect.top - h - 10, margin, maxTop);
        known = true;
      }
    } else if (step === 6) {
      var notices = U.$('auto-unlock-notices');
      if (notices) {
        rect = U.viewportRect(notices);
        if (rect.width > 0.5) {
          left = U.clampTutorialPos(rect.left - w - 10, margin, maxLeft);
          top = U.clampTutorialPos(rect.top, margin, maxTop);
          known = true;
        }
      }
      if (!known && tutorialPositions[6]) {
        left = U.clampTutorialPos(tutorialPositions[6].left, margin, maxLeft);
        top = U.clampTutorialPos(tutorialPositions[6].top, margin, maxTop);
        known = true;
      }
      if (!known) {
        left = U.clampTutorialPos(vp.width - w - 12, margin, maxLeft);
        top = U.clampTutorialPos(10, margin, maxTop);
        known = true;
      }
    }

    if (!known) {
      left = U.clampTutorialPos(vp.width - w - margin, margin, maxLeft);
      top = margin;
    }
    win.style.left = Math.round(left) + 'px';
    win.style.top = Math.round(top) + 'px';
    tutorialPositions[step] = { left: left, top: top };
  }

  function syncTutorialUi() {
    var t = U.tutorialData();
    if (!t) return;
    var prompt = U.$('tutorial-start');
    if (prompt) prompt.classList.toggle('show', !t.asked);
    var box = U.$('tutorial-windows');
    if (!box) return;
    var steps = U.activeTutorialSteps();
    U.ensureTutorialWindows(steps);
    U.syncTutorialHighlights(steps);
    U.updateTutorialProgress(steps);
    steps.forEach(function (step) {
      var win = box.querySelector('[data-tutorial-step="' + step + '"]');
      if (win) U.positionTutorialWindow(win);
    });
  }

  function answerTutorialChoice(accept) {
    if (!Game.answerTutorial(accept)) return;
    U.saveNow();
    U.syncTutorialUi();
  }

  function closeTutorialGuide(step) {
    if (step >= 4) Game.completeTutorial(step);
    tutorialDismissed[step] = true;
    delete tutorialOpen[step];
    U.saveNow();
    U.syncTutorialUi();
  }

  U.tutorialData = tutorialData;
  U.resetTutorialUiState = resetTutorialUiState;
  U.tutorialCloudUnlocked = tutorialCloudUnlocked;
  U.activeTutorialSteps = activeTutorialSteps;
  U.tutorialWindowHTML = tutorialWindowHTML;
  U.ensureTutorialWindows = ensureTutorialWindows;
  U.tutorialHighlightElement = tutorialHighlightElement;
  U.syncTutorialHighlights = syncTutorialHighlights;
  U.updateTutorialProgress = updateTutorialProgress;
  U.clampTutorialPos = clampTutorialPos;
  U.positionTutorialWindow = positionTutorialWindow;
  U.syncTutorialUi = syncTutorialUi;
  U.answerTutorialChoice = answerTutorialChoice;
  U.closeTutorialGuide = closeTutorialGuide;
})(typeof window !== 'undefined' ? window : globalThis);
