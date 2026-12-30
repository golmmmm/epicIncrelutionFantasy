/* ============================================================
 * ui/core.js — 界面共享状态、设置存储与缩放坐标
 *
 * G.UI 命名空间、共用 DOM 缓存、设置对象读写、界面缩放与视口坐标（viewportRect/viewportSize）。
 * ============================================================ */
(function (G) {
  'use strict';

  var U = G.UI = G.UI || {};

  // 行动 id → 行动（界面按 id 直接取用的行动，如教程高亮）。
  U.ACT_BY_ID = {};
  G.ACTIONS.forEach(function (act) { U.ACT_BY_ID[act.id] = act; });

  // 顶部状态条的高频元素缓存。
  U.$stats = {
    time: $('stat-time'),
    health: $('stat-health'),
    loss: $('stat-loss'),
    healthBar: $('top-health-bar'),
    pauseBtn: $('pause-button'),
    pauseText: $('pause-button-text')
  };

  // 设置对象（偏好，存 localStorage，不进游戏存档）。
  U.settings = {};

  /* ================= 手机端检测与横屏适配 ================= */

  U.MOBILE_ZOOM = 80;
  U.forceLandscape = false;
  U.mobileLockBound = false;
  U.mobileGestureUsed = false;

  function detectMobile() {
    var nav = G.navigator || {};
    var ua = String(nav.userAgent || '');
    if (nav.userAgentData && nav.userAgentData.mobile) return true;
    if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) return true;
    if (G.matchMedia && G.matchMedia('(hover: none) and (pointer: coarse)').matches) {
      var sw = G.screen && Number(G.screen.width);
      var sh = G.screen && Number(G.screen.height);
      var shortSide = Math.min(sw || 0, sh || 0);
      if (shortSide > 0 && shortSide <= 1024) return true;
    }
    return false;
  }

  U.isMobile = detectMobile();

  // 跨模块共享的界面状态（各模块通过 U.xxx 读写）。
  U.deathShown = false;
  U.lastSig = '';
  U.lastQueueSig = '';
  U.lastInvSig = '';
  U.lastStorySig = '';
  U.lastAutoPaneSig = null;
  U.currentTab = 'general';
  U.menuPaused = false;
  U.activeSlot = 0;
  U.tipRow = null;
  U.combatPopKey = null;
  U.pickerKey = null;
  U.shiftLocked = false;

  function $(id) { return document.getElementById(id); }

  /* ================= 设置状态 ================= */

  var SETTINGS_KEY = 'nolegs-demo-settings-v1';
  var SETTINGS_DEFAULTS = {
    theme: '', zoom: 100, anim: true, tooltip: true,
    time: 'clock', number: 'standard', pauseKey: 'space',
    confirmAbort: false, splitLife: false, autosave: true, pauseOnMenu: false,
    collectStrategy: 'queue', deathProtection: true, autoOfflineAfterFastForward: true,
    volume: 60, muted: false
  };

  Object.keys(SETTINGS_DEFAULTS).forEach(function (k) {
    U.settings[k] = SETTINGS_DEFAULTS[k];
  });
  try {
    var rawSettings = localStorage.getItem(SETTINGS_KEY);
    if (rawSettings) {
      var parsedSettings = JSON.parse(rawSettings);
      Object.keys(SETTINGS_DEFAULTS).forEach(function (k) {
        if (parsedSettings[k] !== undefined) U.settings[k] = parsedSettings[k];
      });
    }
  } catch (e) { /* ignore */ }
  if (U.isMobile) U.settings.zoom = U.MOBILE_ZOOM;

  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(U.settings)); } catch (e) { /* ignore */ }
  }

  /* ================= 界面缩放坐标 ================= */
  // body 上的 CSS zoom 会同时放大 getBoundingClientRect 的返回值，
  // 但固定定位元素的 left/top、offsetWidth 仍是缩放前的 CSS 像素；
  // 所以计算弹出层位置前先除回去，避免缩放后悬浮窗错位。
  function zoomFactor() {
    var z = Number(U.settings.zoom);
    if (!isFinite(z) || z <= 0) z = 100;
    return z / 100;
  }

  // 界面缩放只作用于游戏界面；设置窗口用反比 zoom 抵消，始终按 100% 显示。
  function applyUiZoom() {
    var z = U.zoomFactor();
    document.body.style.zoom = z + '';
    ['#settings-screen .settings-box', '.ending-box', '.backup-box'].forEach(function (sel) {
      var box = document.querySelector(sel);
      if (box) box.style.zoom = (1 / z) + '';
    });
    updateMobileViewport();
  }

  // 手机竖持时把页面转为横屏布局；真机横屏 / 屏幕方向锁成功后清除旋转。
  function updateMobileViewport() {
    var html = document.documentElement;
    if (!U.isMobile) {
      U.forceLandscape = false;
      html.classList.remove('force-landscape', 'mobile-device');
      return;
    }
    var W = G.innerWidth || 0;
    var H = G.innerHeight || 0;
    var portrait = H > W;
    var z = zoomFactor();
    U.forceLandscape = portrait;
    html.classList.add('mobile-device');
    html.classList.toggle('force-landscape', portrait);
    if (portrait) {
      var localW = H / z;
      var localH = W / z;
      html.style.setProperty('--mobile-vp-w', localW + 'px');
      html.style.setProperty('--mobile-vp-h', localH + 'px');
      html.style.setProperty('--mobile-physical-w', H + 'px');
      html.style.setProperty('--mobile-physical-h', W + 'px');
      document.body.style.width = localW + 'px';
      document.body.style.height = localH + 'px';
      document.body.style.transformOrigin = 'top left';
      document.body.style.transform = 'rotate(90deg) translateY(-' + localH + 'px)';
    } else {
      html.style.removeProperty('--mobile-vp-w');
      html.style.removeProperty('--mobile-vp-h');
      html.style.removeProperty('--mobile-physical-w');
      html.style.removeProperty('--mobile-physical-h');
      document.body.style.width = '';
      document.body.style.height = '';
      document.body.style.transformOrigin = '';
      document.body.style.transform = '';
    }
  }

  function tryMobileOrientationLock() {
    if (!U.isMobile) return;
    var so = G.screen && G.screen.orientation;
    if (!so || typeof so.lock !== 'function') return;
    try {
      var result = so.lock('landscape');
      if (result && result.catch) result.catch(function () { /* needs fullscreen or unsupported */ });
    } catch (e) { /* ignore */ }
  }

  // 屏幕方向锁通常要求全屏且需要一次用户手势；首次触摸时自动尝试全屏并锁定横屏。
  function requestMobileLandscapeLock() {
    if (!U.isMobile) return;
    var root = document.documentElement;
    if (!document.fullscreenElement && root.requestFullscreen) {
      try {
        var pending = root.requestFullscreen({ navigationUI: 'hide' });
        if (pending && pending.then) {
          pending.then(tryMobileOrientationLock, tryMobileOrientationLock);
          return;
        }
        tryMobileOrientationLock();
        return;
      } catch (e) { /* fall through */ }
    }
    tryMobileOrientationLock();
  }

  function onFirstMobileGesture() {
    if (!U.isMobile || U.mobileGestureUsed) return;
    U.mobileGestureUsed = true;
    requestMobileLandscapeLock();
  }

  function initMobileLandscape() {
    if (!U.isMobile) return;
    updateMobileViewport();
    tryMobileOrientationLock();
    if (!U.mobileLockBound) {
      U.mobileLockBound = true;
      G.addEventListener('pointerdown', onFirstMobileGesture, true);
      G.addEventListener('touchend', onFirstMobileGesture, true);
      G.addEventListener('resize', function () {
        if (!U.isMobile) return;
        applyUiZoom();
      });
      G.addEventListener('orientationchange', function () {
        setTimeout(function () { if (U.isMobile) applyUiZoom(); }, 80);
      });
    }
  }

  function viewportRect(el) {
    var r = el.getBoundingClientRect();
    var z = U.zoomFactor();
    if (U.forceLandscape) {
      var W = G.innerWidth || 0;
      var left = r.top / z;
      var width = r.height / z;
      var height = r.width / z;
      var top = (W - r.left - r.width) / z;
      return {
        left: left,
        right: left + width,
        top: top,
        bottom: top + height,
        width: width,
        height: height
      };
    }
    return {
      left: r.left / z,
      right: r.right / z,
      top: r.top / z,
      bottom: r.bottom / z,
      width: r.width / z,
      height: r.height / z
    };
  }

  function viewportSize() {
    var z = U.zoomFactor();
    if (U.forceLandscape) {
      return { width: (G.innerHeight || 0) / z, height: (G.innerWidth || 0) / z };
    }
    return { width: window.innerWidth / z, height: window.innerHeight / z };
  }

  U.$ = $;
  U.saveSettings = saveSettings;
  U.zoomFactor = zoomFactor;
  U.applyUiZoom = applyUiZoom;
  U.updateMobileViewport = updateMobileViewport;
  U.initMobileLandscape = initMobileLandscape;
  U.tryMobileOrientationLock = tryMobileOrientationLock;
  U.viewportRect = viewportRect;
  U.viewportSize = viewportSize;
})(typeof window !== 'undefined' ? window : globalThis);
