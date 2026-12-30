/* ============================================================
 * ui/boot.js — 读档启动与主循环
 *
 * 读档并 Game.init、初始界面刷新、requestAnimationFrame 主循环、键盘快捷键、页面生命周期事件。
 * ============================================================ */
(function (G) {
  'use strict';

  var U = G.UI = G.UI || {};
  var Game = G.Game;

  /* ================= 读档 ================= */

  var saved = null;

  var bootNotice = '';
  var bootBlocked = '';
  try {
    G.SaveStore.migrateLegacy();
    U.activeSlot = G.SaveStore.active();
    var raw = G.SaveStore.readRaw(U.activeSlot);
    if (raw) {
      try {
        saved = G.Save.decode(raw);
      } catch (e) {
        if (e && e.code === 'SAVE_TOO_NEW') {
          var backupSlot = G.SaveStore.nextEmpty(U.activeSlot);
          if (backupSlot >= 0) {
            try {
              G.SaveStore.writeRaw(backupSlot, raw);
              G.SaveStore.remove(U.activeSlot);
              saved = null;
              bootNotice = '现有存档超出当前版本，已备份！';
            } catch (backupError) {
              console.warn('高版本存档备份失败', backupError);
              bootBlocked = '现有存档超出当前版本，但备份失败，无法创建新游戏。';
            }
          } else {
            bootBlocked = '现有存档超出当前版本，且没有空栏位可供备份，无法创建新游戏。';
          }
        } else {
          console.warn('存档不可用，开新局', e);
          saved = null;
        }
      }
    }
  } catch (e) {
    console.warn('读取本地存档失败，开新局', e);
    saved = null;
  }
  if (bootBlocked) {
    if (window.__nolegsLoad) window.__nolegsLoad.fail(bootBlocked);
    else {
      var bootStatus = U.$('loading-status');
      if (bootStatus) bootStatus.textContent = bootBlocked;
    }
    return;
  }
  try {
    Game.init(saved);
  } catch (e) {
    console.warn('存档不可用，开新局', e);
    Game.init(null);
  }
  try { G.SaveStore.setActive(U.activeSlot); } catch (e) { /* ignore storage write errors */ }
  U.applyBgmLoadRule();

  function isPauseKey(e) {
    if (U.settings.pauseKey === 'p') return e.key === 'p' || e.key === 'P';
    if (U.settings.pauseKey === 'esc') return e.key === 'Escape';
    return e.code === 'Space';
  }

  function togglePauseGame() {
    if (document.body.classList.contains('dead') || document.body.classList.contains('ending')) return;
    Game.togglePause();
    U.refresh();
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (U.$('restart-confirm').classList.contains('show')) {
        U.closeRestartConfirm();
        return;
      }
      if (U.$('backup-screen').classList.contains('show')) {
        U.closeBackupScreen();
        return;
      }
      if (document.body.classList.contains('skilling')) {
        document.body.classList.remove('skilling');
        return;
      }
      if (U.$('settings-screen').classList.contains('show')) {
        U.closeMenu();
        return;
      }
      if (U.settings.pauseKey === 'esc') U.togglePauseGame();
      return;
    }

    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

    if (U.isPauseKey(e)) {
      e.preventDefault();
      U.togglePauseGame();
    }
  });

  /* ================= 主循环 ================= */

  var lastNow = 0;
  var MAX_STEP = 0.25;       // engine 内部也按 0.25 秒钳制
  var MAX_CATCHUP = 300;     // 被浏览器节流 / 系统休眠后最多补 5 分钟

  function tickTo(now) {
    if (!lastNow) { lastNow = now; return; }
    var dt = (now - lastNow) / 1000;
    lastNow = now;
    if (!(dt > 0)) return;
    if (dt > MAX_CATCHUP) dt = MAX_CATCHUP;

    var left = dt;
    while (left > 1e-6 && !Game.state.death && !Game.state.ending) {
      var step = Math.min(MAX_STEP, left);
      Game.tick(step);
      left -= step;
    }

    U.syncAutoUnlockState(false);
    U.syncDiscoveryNotices(false);

    if (Game.takeEndingFresh()) {
      if (!U.backupCurrentSlot('ending')) {
        alert('自动备份失败：浏览器存储不可用或已满。');
      }
      U.saveNow();
    }
    U.syncEndingScreen();
    if (U.showDeathScreen()) U.saveNow();

    // 最小化时只推进逻辑，不做渲染；切回来时 visibilitychange 会补一次完整刷新
    if (document.hidden) { U.updateBgm(); return; }

    if (U.structureSignature() !== U.lastSig) {
      U.buildAll();
    } else {
      // 动态值变化只重建受影响的局部，不替换行动行（悬浮窗与点击都不中断）。
      if (U.queueSignature() !== U.lastQueueSig) {
        U.lastQueueSig = U.queueSignature();
        var queueAnchor = U.tipAnchorOf(U.tipRow);
        U.buildQueue();
        U.restoreActionTip(queueAnchor);
      }
      if (U.inventorySignature() !== U.lastInvSig) {
        U.lastInvSig = U.inventorySignature();
        U.buildInv();
      }
      if (U.storySignature() !== U.lastStorySig) {
        U.lastStorySig = U.storySignature();
        U.buildStory();
      }
      U.updateAutoPaneIfNeeded();
    }
    U.updateFrame();
  }

  function frame() {
    tickTo(Date.now());
    requestAnimationFrame(frame);
  }

  U.syncAutoUnlockState(true);
  U.syncDiscoveryNotices(true);
  U.applySettings();
  U.initMobileLandscape();
  U.syncEndingScreen();
  U.showDeathScreen();
  U.syncTutorialUi();
  U.saveNow();
  if (bootNotice) {
    setTimeout(function () { alert(bootNotice); }, 320);
  }
  requestAnimationFrame(frame);
  if (window.__nolegsLoad) window.__nolegsLoad.ready();

  // rAF 在后台会停 / 被节流，这个定时器按墙钟时间兜底；
  // 页面可见但 rAF 被节流（>200ms 没跑）时也会接手。
  setInterval(function () {
    if (document.hidden || Date.now() - lastNow > 200) tickTo(Date.now());
  }, 250);

  document.addEventListener('visibilitychange', function () {
    tickTo(Date.now());
  });
  window.addEventListener('beforeunload', U.saveNow);


  U.isPauseKey = isPauseKey;
  U.togglePauseGame = togglePauseGame;
  U.tickTo = tickTo;
  U.frame = frame;
})(typeof window !== 'undefined' ? window : globalThis);
