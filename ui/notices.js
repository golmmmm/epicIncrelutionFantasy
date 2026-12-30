/* ============================================================
 * ui/notices.js — 解锁提示与闪烁
 *
 * 自动化解锁、新技能、首次武器的右上角提示与行动数字闪烁。
 * ============================================================ */
(function (G) {
  'use strict';

  var U = G.UI = G.UI || {};
  var Game = G.Game;

  var autoUnlockedNow = {};
  var autoFlashUntil = {};
  var discoveredSkillsNow = {};
  var discoveredWeaponsNow = {};
  var AUTO_FLASH_MS = 2600;
  var AUTO_POPUP_MS = 5000;

  /* ================= 自动化新解锁：闪烁 + 右上角通知 ================= */

  function clearAutoUnlockNotices() {
    var box = U.$('auto-unlock-notices');
    if (box) box.innerHTML = '';
    autoFlashUntil = {};
  }

  function showAutoUnlockNotice(act) {
    autoFlashUntil[act.key] = Date.now() + AUTO_FLASH_MS;
    var box = U.$('auto-unlock-notices');
    if (!box) return;
    var item = document.createElement('div');
    item.className = 'auto-unlock-toast';
    item.setAttribute('data-auto-unlock', act.key);
    item.innerHTML = '<i class="fas ' + U.iconOf(act) + '"></i>' +
      '<div class="auto-unlock-txt"><b>自动化已解锁</b><span>' + U.esc(act.name) + '</span></div>';
    box.appendChild(item);
    setTimeout(function () { item.classList.add('out'); }, AUTO_POPUP_MS);
    setTimeout(function () {
      if (item.parentNode) item.parentNode.removeChild(item);
    }, AUTO_POPUP_MS + 300);
  }

  function showUnlockToast(icon, title, name, attrName, attrValue) {
    var box = U.$('auto-unlock-notices');
    if (!box) return;
    var item = document.createElement('div');
    item.className = 'auto-unlock-toast';
    if (attrName) item.setAttribute(attrName, String(attrValue));
    item.innerHTML = '<i class="fas ' + icon + '"></i>' +
      '<div class="auto-unlock-txt"><b>' + U.esc(title) + '</b><span>' + U.esc(name) + '</span></div>';
    box.appendChild(item);
    setTimeout(function () { item.classList.add('out'); }, AUTO_POPUP_MS);
    setTimeout(function () {
      if (item.parentNode) item.parentNode.removeChild(item);
    }, AUTO_POPUP_MS + 300);
  }

  function showNewSkillNotice(id) {
    var sk = G.SKILL_BY_ID[id];
    if (!sk) return;
    var lv = Game.state.permanent.skills[id] || sk.baseLevel || 1;
    U.showUnlockToast(U.elIcon(sk.element), '获得新技能', G.skillNameAt(sk, lv),
      'data-new-skill', id);
  }

  function showFirstWeaponNotice(id) {
    var w = G.WEAPON_BY_ID[id];
    if (!w) return;
    U.showUnlockToast('fa-sword', '首次获得武器', w.name, 'data-new-weapon', id);
  }

  // 新技能提示 / 首次武器提示：只在运行时真正新增时弹出；读档、切换、重置等静默登记。
  function syncDiscoveryNotices(silent) {
    var d = Game.state.permanent.discovered || {};
    var nextSkills = {};
    var nextWeapons = {};
    (d.skills || []).forEach(function (id) {
      if (G.SKILL_BY_ID[id]) nextSkills[String(id)] = true;
    });
    (d.weapons || []).forEach(function (id) {
      if (G.WEAPON_BY_ID[id]) nextWeapons[String(id)] = true;
    });
    if (!silent) {
      Object.keys(nextSkills).forEach(function (id) {
        if (!discoveredSkillsNow[id]) U.showNewSkillNotice(parseInt(id, 10));
      });
      Object.keys(nextWeapons).forEach(function (id) {
        if (!discoveredWeaponsNow[id]) U.showFirstWeaponNotice(parseInt(id, 10));
      });
    }
    discoveredSkillsNow = nextSkills;
    discoveredWeaponsNow = nextWeapons;
  }

  // 只在 false → true 时提示；读档 / 换轮 / 切预设导致的失效只静默更新状态
  function syncAutoUnlockState(silent) {
    var next = {};
    G.ACTIONS.forEach(function (act) {
      if (Game.automationUnlocked(act)) next[act.key] = true;
    });
    if (silent) {
      autoUnlockedNow = next;
      U.clearAutoUnlockNotices();
      return;
    }
    G.ACTIONS.forEach(function (act) {
      if (next[act.key] && !autoUnlockedNow[act.key] && !U.isBattleAct(act)) U.showAutoUnlockNotice(act);
      if (!next[act.key]) delete autoFlashUntil[act.key];
    });
    autoUnlockedNow = next;
  }

  function updateAutoUnlockFlash() {
    var now = Date.now();
    document.querySelectorAll('.num[data-auto]').forEach(function (el) {
      var key = el.getAttribute('data-auto');
      el.classList.toggle('auto-flash', (autoFlashUntil[key] || 0) > now);
    });
  }

  U.clearAutoUnlockNotices = clearAutoUnlockNotices;
  U.showAutoUnlockNotice = showAutoUnlockNotice;
  U.showUnlockToast = showUnlockToast;
  U.showNewSkillNotice = showNewSkillNotice;
  U.showFirstWeaponNotice = showFirstWeaponNotice;
  U.syncDiscoveryNotices = syncDiscoveryNotices;
  U.syncAutoUnlockState = syncAutoUnlockState;
  U.updateAutoUnlockFlash = updateAutoUnlockFlash;
})(typeof window !== 'undefined' ? window : globalThis);
