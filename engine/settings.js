/* ============================================================
 * engine/settings.js — 设置持久化（引擎侧偏好）
 *
 * 收集策略、死亡保护、快进结束自动离线：界面偏好写入引擎内存，不进存档。
 * ============================================================ */
(function (G) {
  'use strict';

  var E = G.Engine = G.Engine || {};

  E.collectStrategy = 'queue';
  E.deathProtection = true;
  E.autoOfflineAfterFastForward = true;

  function setCollectStrategy(v) {
    E.collectStrategy = v === 'fill' ? 'fill' : 'queue';
    return E.collectStrategy;
  }

  function getCollectStrategy() { return E.collectStrategy; }

  function setDeathProtection(v) {
    E.deathProtection = !!v;
    return E.deathProtection;
  }

  function isDeathProtectionOn() { return E.deathProtection; }

  function setAutoOfflineAfterFastForward(v) {
    E.autoOfflineAfterFastForward = !!v;
    return E.autoOfflineAfterFastForward;
  }

  function isAutoOfflineAfterFastForwardOn() { return E.autoOfflineAfterFastForward; }

  E.setCollectStrategy = setCollectStrategy;
  E.getCollectStrategy = getCollectStrategy;
  E.setDeathProtection = setDeathProtection;
  E.isDeathProtectionOn = isDeathProtectionOn;
  E.setAutoOfflineAfterFastForward = setAutoOfflineAfterFastForward;
  E.isAutoOfflineAfterFastForwardOn = isAutoOfflineAfterFastForwardOn;
})(typeof window !== 'undefined' ? window : globalThis);
