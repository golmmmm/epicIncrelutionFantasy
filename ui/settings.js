/* ============================================================
 * ui/settings.js — 设置窗口、菜单与帮助
 *
 * 设置控件同步、页签切换、帮助页、菜单暂停、主题与设置应用、自动存档定时器。
 * ============================================================ */
(function (G) {
  'use strict';

  var U = G.UI = G.UI || {};
  var Game = G.Game;

  /* ================= 设置 ================= */


  var helpPage = 0;
  var autosaveTimer = null;

  function syncAutosave() {
    if (autosaveTimer) { clearInterval(autosaveTimer); autosaveTimer = null; }
    if (U.settings.autosave) autosaveTimer = setInterval(U.saveNow, 10000);
  }

  function syncSavedAt() {
    var ts = Game.state.lastSavedAt;
    var txt = ts
      ? '上次保存 ' + new Date(ts).toLocaleTimeString('zh-CN', { hour12: false })
      : '尚未保存';
    if (U.$('data-saved-at')) U.$('data-saved-at').textContent = txt;
  }

  function syncSettingsControls() {
    if (!U.$('opt-number')) return;
    U.$('opt-number').value = U.settings.number;
    U.$('opt-time').value = U.settings.time;
    U.$('opt-pausekey').value = U.settings.pauseKey;
    U.$('opt-tooltip').classList.toggle('on', U.settings.tooltip);
    U.$('opt-confirm').classList.toggle('on', U.settings.confirmAbort);
    U.$('opt-pausemenu').classList.toggle('on', U.settings.pauseOnMenu);
    U.$('opt-splitlife').classList.toggle('on', U.settings.splitLife);
    if (U.$('opt-death-protect')) U.$('opt-death-protect').classList.toggle('on', U.settings.deathProtection);
    if (U.$('opt-auto-offline-ff')) {
      U.$('opt-auto-offline-ff').classList.toggle('on', !!U.settings.autoOfflineAfterFastForward);
    }
    if (U.$('opt-collect')) U.$('opt-collect').value = U.settings.collectStrategy;
    var zoomInput = U.$('opt-zoom');
    if (zoomInput) {
      zoomInput.value = U.settings.zoom;
      zoomInput.disabled = !!U.isMobile;
      zoomInput.title = U.isMobile ? '手机端固定 80%' : '';
    }
    U.$('zoom-value').textContent = U.settings.zoom + '%';
    if (U.$('opt-volume')) U.$('opt-volume').value = U.settings.volume;
    if (U.$('volume-value')) U.$('volume-value').textContent = U.settings.volume + '%';
    if (U.$('opt-mute')) U.$('opt-mute').classList.toggle('on', !!U.settings.muted);
    U.$('opt-anim').classList.toggle('on', U.settings.anim);
    U.$('opt-autosave').classList.toggle('on', U.settings.autosave);
    document.querySelectorAll('.sw').forEach(function (sw) {
      sw.classList.toggle('on', (sw.getAttribute('data-theme') || '') === (U.settings.theme || ''));
    });
    U.syncSavedAt();
    U.renderSlotList();
    U.syncSlotMeta();
    var restartBtn = U.$('restart-run-btn');
    if (restartBtn) restartBtn.disabled = !Game.canRestartRun();
  }

  function switchSettingsTab(name) {
    U.currentTab = name;
    document.querySelectorAll('.settings-tabs span').forEach(function (t) {
      t.classList.toggle('on', t.getAttribute('data-tab') === name);
    });
    document.querySelectorAll('.pane').forEach(function (p) {
      p.classList.toggle('on', p.getAttribute('data-pane') === name);
    });
    U.$('auto-help').style.display = name === 'auto' ? '' : 'none';
    var footText = name === 'auto'
      ? '左键 +1 · 右键 −1（6→0 / 0→6）· 0 为关闭 · 1、2、6 类档位 1 = 仅按需收集 · 灰字表示尚未解锁（没完成过 / 云存档等级不够 / 不定元素没有预设装备）'
      : (name === 'stats'
        ? '统计：本轮回与上一轮回各元素占用时间的比例（按游戏内实际推进时间计算）'
        : (name === 'chapters'
          ? '章节记录：首次进入下一章时记录累计游戏时间（无离线时间版）与轮回数'
          : (name === 'data'
            ? '存档栏位：版本、轮回次数与游玩总时间；切换 / 新建、导出、导入、删除均在当前栏位操作；备份管理保留最新 5 份备份'
            : (name === 'help' ? '' : '循环幻想 v1.0.2'))));
    U.$('settings-foot').textContent = footText;
    U.$('settings-foot').style.display = footText ? '' : 'none';
    if (name === 'auto') { U.renderAutoPane(); U.lastAutoPaneSig = U.autoPaneSignature(); }
    if (name === 'stats') U.renderStatsPane();
    if (name === 'chapters') U.renderChapterRecords();
    if (name === 'data') { U.syncSavedAt(); U.renderSlotList(); }
    if (name === 'help') { helpPage = 0; U.renderHelpPane(); }
  }

  /* ================= 帮助 ================= */

  function renderHelpContent(text) {
    var s = String(text == null ? '' : text);
    var buttons = (G.HELP && G.HELP.buttons) || {};
    var out = '';
    var last = 0;
    var re = /\*\*([^*]+)\*\*/g;
    var m;
    while ((m = re.exec(s))) {
      out += U.esc(s.slice(last, m.index));
      var btn = buttons[m[1]];
      if (btn) {
        var label = btn.label || m[1];
        out += '<i class="fas ' + btn.icon + ' help-inline-icon" role="img" aria-label="' +
          U.esc(label) + '" title="' + U.esc(label) + '"></i>';
      } else {
        // 未登记的按钮名原样显示，方便维护者发现拼写问题。
        out += U.esc(m[0]);
      }
      last = re.lastIndex;
    }
    return out + U.esc(s.slice(last));
  }

  function selectHelpPage(index) {
    var pages = (G.HELP && G.HELP.pages) || [];
    if (!pages.length) return;
    if (!(index >= 0 && index < pages.length)) index = 0;
    helpPage = index;
    document.querySelectorAll('#help-nav [data-help-page]').forEach(function (b) {
      var on = parseInt(b.getAttribute('data-help-page'), 10) === helpPage;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var body = U.$('help-content');
    if (body) {
      body.innerHTML = U.renderHelpContent(pages[helpPage].content);
      body.scrollTop = 0;
    }
  }

  function renderHelpPane() {
    var nav = U.$('help-nav');
    var body = U.$('help-content');
    if (!nav || !body) return;
    var pages = (G.HELP && G.HELP.pages) || [];
    if (!pages.length) {
      nav.innerHTML = '';
      body.textContent = '待补充';
      return;
    }
    if (!(helpPage >= 0 && helpPage < pages.length)) helpPage = 0;
    nav.innerHTML = pages.map(function (page, i) {
      return '<button type="button" class="help-nav-btn" role="tab" data-help-page="' + i +
        '" aria-selected="false">' + U.esc(page.title || ('页面 ' + (i + 1))) + '</button>';
    }).join('');
    U.selectHelpPage(helpPage);
  }

  // 打开设置时是否暂停（只在菜单打开期间生效，关掉菜单后按需恢复）


  function syncMenuPause() {
    if (!U.$('settings-screen').classList.contains('show')) return;
    if (U.settings.pauseOnMenu) {
      if (!Game.state.paused && !Game.state.death) {
        Game.togglePause();
        U.menuPaused = true;
      }
    } else if (U.menuPaused) {
      if (Game.state.paused && !Game.state.death) Game.togglePause();
      U.menuPaused = false;
    }
  }

  function openMenu() {
    U.$('settings-screen').classList.add('show');
    U.hideTopTip();
    U.hideActionTip();
    U.hideEnemyTip();
    U.syncSettingsControls();
    U.syncMenuPause();
    U.switchSettingsTab(U.currentTab);
  }

  function closeMenu() {
    U.closeRestartConfirm();
    if (U.menuPaused) {
      if (Game.state.paused && !Game.state.death) Game.togglePause();
      U.menuPaused = false;
    }
    U.$('settings-screen').classList.remove('show');
  }

  function bindCheck(id, key, after) {
    var el = U.$(id);
    if (!el) return;
    el.addEventListener('click', function () {
      U.settings[key] = !U.settings[key];
      el.classList.toggle('on', U.settings[key]);
      U.saveSettings();
      if (after) after();
    });
  }

  function applyTheme() {
    document.body.classList.remove('theme-blue', 'theme-brown', 'theme-black');
    if (U.settings.theme) document.body.classList.add(U.settings.theme);
    document.querySelectorAll('.sw').forEach(function (sw) {
      sw.classList.toggle('on', (sw.getAttribute('data-theme') || '') === (U.settings.theme || ''));
    });
  }

  function applySettings() {
    U.applyTheme();
    document.body.classList.toggle('no-anim', !U.settings.anim);
    document.body.classList.toggle('no-tooltip', !U.settings.tooltip);
    U.applyUiZoom();
    Game.setCollectStrategy(U.settings.collectStrategy);
    Game.setDeathProtection(U.settings.deathProtection);
    Game.setAutoOfflineAfterFastForward(U.settings.autoOfflineAfterFastForward);
    U.applyAudioSettings();
    if (!U.settings.tooltip) { U.hideActionTip(); U.closeAllElementTips(); }
    U.syncAutosave();
    U.syncSettingsControls();
  }

  U.syncAutosave = syncAutosave;
  U.syncSavedAt = syncSavedAt;
  U.syncSettingsControls = syncSettingsControls;
  U.switchSettingsTab = switchSettingsTab;
  U.renderHelpContent = renderHelpContent;
  U.selectHelpPage = selectHelpPage;
  U.renderHelpPane = renderHelpPane;
  U.syncMenuPause = syncMenuPause;
  U.openMenu = openMenu;
  U.closeMenu = closeMenu;
  U.bindCheck = bindCheck;
  U.applyTheme = applyTheme;
  U.applySettings = applySettings;
})(typeof window !== 'undefined' ? window : globalThis);
