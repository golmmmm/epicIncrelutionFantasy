/* ============================================================
 * engine/stats.js — 游玩时间统计
 *
 * 游玩总时间与无离线时间版总时间。
 * ============================================================ */
(function (G) {
  'use strict';

  var E = G.Engine = G.Engine || {};

  function totalPlaytime() {
    if (!E.state) return 0;
    var done = E.state.permanent.stats.totalPlaytime || 0;
    // 死亡时 die() 已把本轮用时并入永久统计；死亡界面期间 run.elapsed 仍保留，不能重复相加。
    return done + (E.state.death ? 0 : (E.state.run.elapsed || 0));
  }

  function totalNoOfflinePlaytime() {
    if (!E.state) return 0;
    var done = E.state.permanent.stats.totalNoOfflinePlaytime || 0;
    return done + (E.state.death ? 0 : (E.state.run.elapsedNoOffline || 0));
  }

  E.totalPlaytime = totalPlaytime;
  E.totalNoOfflinePlaytime = totalNoOfflinePlaytime;
})(typeof window !== 'undefined' ? window : globalThis);
