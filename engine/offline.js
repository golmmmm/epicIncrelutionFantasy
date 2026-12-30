/* ============================================================
 * engine/offline.js — 离线时间与重开快进
 *
 * 离线储备/加速与重开快进的状态、切换、累计和速度。
 * ============================================================ */
(function (G) {
  'use strict';

  var E = G.Engine = G.Engine || {};
  var BAL = G.BAL;

  /* ---------- 离线时间 ---------- */

  // 重启这一轮回的快进：用上一轮回的用时当储备，29 秒储备换 1 真实秒、30 倍速
  function fastForwardActive() {
    return !!E.state && !E.state.death && !E.state.paused && !E.state.battleConfigOpen &&
      E.state.run.queue.length > 0 &&
      (E.state.run.fastForward || 0) > 0 && !!E.state.run.fastForwardOn;
  }

  function offlineActive() {
    return !!E.state && !E.state.death && !E.state.paused && !E.state.battleConfigOpen &&
      E.state.run.queue.length > 0 &&
      !E.fastForwardActive() &&
      !!E.state.run.offlineBoost && E.state.run.offlineReserve > 0;
  }

  function offlineSpeed() { return E.offlineActive() ? BAL.OFFLINE_SPEED : 1; }

  function offlineState() {
    if (!E.state) return { reserve: 0, boost: false, speed: 1, active: false };
    return {
      reserve: E.state.run.offlineReserve || 0,
      boost: !!E.state.run.offlineBoost,
      speed: E.offlineSpeed(),
      active: E.offlineActive()
    };
  }

  function toggleOfflineBoost() {
    if (!E.state || E.state.death) return false;
    if (!(E.state.run.offlineReserve > 0)) return false;
    E.state.run.offlineBoost = !E.state.run.offlineBoost;
    if (E.state.run.offlineBoost) E.state.run.fastForwardOn = false;
    return E.state.run.offlineBoost;
  }

  function fastForwardState() {
    if (!E.state) return { remaining: 0, on: false, speed: 1 };
    return {
      remaining: E.state.run.fastForward || 0,
      on: !!E.state.run.fastForwardOn,
      speed: E.fastForwardActive() ? BAL.FF_SPEED : 1
    };
  }

  function toggleFastForward() {
    if (!E.state || E.state.death) return false;
    if (!(E.state.run.fastForward > 0)) return false;
    E.state.run.fastForwardOn = !E.state.run.fastForwardOn;
    if (E.state.run.fastForwardOn) E.state.run.offlineBoost = false;
    return E.state.run.fastForwardOn;
  }

  // 时间没有推进时（暂停 / 队列空 / 行动开不了）离线时间照常按真实时间累计
  function accrueOffline(seconds) {
    if (!E.state || E.state.death || !(seconds > 0)) return;
    E.state.run.offlineReserve = Math.min(BAL.OFFLINE_CAP,
      (E.state.run.offlineReserve || 0) + seconds);
  }

  // 关掉页面到再次打开之间累计的离线时间（上限 8 小时）
  function offlineAccrual(saved, now) {
    if (!saved || !saved.savedAt) return 0;
    var gap = (now - saved.savedAt) / 1000;
    if (!(gap > 0)) return 0;
    return Math.min(gap, BAL.OFFLINE_CAP);
  }

  E.fastForwardActive = fastForwardActive;
  E.offlineActive = offlineActive;
  E.offlineSpeed = offlineSpeed;
  E.offlineState = offlineState;
  E.toggleOfflineBoost = toggleOfflineBoost;
  E.fastForwardState = fastForwardState;
  E.toggleFastForward = toggleFastForward;
  E.accrueOffline = accrueOffline;
  E.offlineAccrual = offlineAccrual;
})(typeof window !== 'undefined' ? window : globalThis);
