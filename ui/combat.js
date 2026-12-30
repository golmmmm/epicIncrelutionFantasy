/* ============================================================
 * ui/combat.js — 战斗预设弹层与技能/武器选择
 *
 * 战斗配置暂停、预设弹层、技能/武器选择窗。
 * ============================================================ */
(function (G) {
  'use strict';

  var U = G.UI = G.UI || {};
  var Game = G.Game;

  /* ================= 战斗预设 / 技能武器选择 ================= */


  function syncBattleConfigPause() {
    Game.setBattleConfigOpen(!!U.combatPopKey || !!U.pickerKey);
  }

  function closeCombatPop() {
    var pop = U.$('combat-pop');
    if (pop) pop.classList.remove('show');
    U.combatPopKey = null;
    U.syncBattleConfigPause();
  }
  window.addEventListener('scroll', closeCombatPop, true);
  window.addEventListener('resize', closeCombatPop);

  function renderCombatPop() {
    var pi = Game.presetInfo(U.combatPopKey);
    [['skill', pi.skill], ['weapon', pi.weapon]].forEach(function (pair) {
      var box = document.querySelector('#combat-pop .cp-box[data-pick="' + pair[0] + '"]');
      if (!box) return;
      var v = pair[1];
      var icon = 'fa-plus';
      var label = '空';
      if (v) {
        if (pair[0] === 'skill') {
          var sk = G.SKILL_BY_ID[v.id];
          icon = sk ? U.elIcon(sk.element) : 'fa-gem';
          label = v.name + ' Lv.' + v.level;
        } else {
          icon = 'fa-sword';
          label = v.name;
        }
      }
      box.classList.toggle('filled', !!v);
      box.innerHTML = '<i class="fas ' + icon + '"></i><span>' + U.esc(label) + '</span>';
    });
  }

  function openCombatPop(btn) {
    var pop = U.$('combat-pop');
    if (!pop) return;
    U.hideActionTip();
    U.hideEnemyTip();
    U.combatPopKey = btn.getAttribute('data-preset');
    U.syncBattleConfigPause();
    var r = U.viewportRect(btn);
    var vp = U.viewportSize();
    U.renderCombatPop();
    pop.classList.add('show');
    var w = pop.offsetWidth;
    var h = pop.offsetHeight;
    var left = r.left + r.width / 2 - w / 2;
    left = Math.max(8, Math.min(left, vp.width - w - 8));
    var top = r.bottom + 6;
    if (top + h > vp.height - 8) top = Math.max(8, r.top - h - 6);
    top = Math.max(8, Math.min(top, vp.height - h - 8));
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  }

  function closePickers() {
    U.pickerKey = null;
    U.syncBattleConfigPause();
    ['picker-skill', 'picker-weapon'].forEach(function (id) {
      var el = U.$(id);
      if (el) el.classList.remove('show');
    });
  }

  function openPicker(kind) {
    U.pickerKey = U.combatPopKey;
    closeCombatPop();
    var modal = U.$(kind === 'skill' ? 'picker-skill' : 'picker-weapon');
    var grid = U.$(kind === 'skill' ? 'picker-skill-grid' : 'picker-weapon-grid');
    if (!modal || !grid) return;
    var html = '<div class="pk none" data-pk="none"><i class="fas fa-ban"></i>' +
      '<span>空</span><em>不装备</em></div>';
    var preset = Game.getPreset(U.pickerKey);

    if (kind === 'skill') {
      var found = 0;
      Game.state.permanent.discovered.skills.forEach(function (sid) {
        var sk = G.SKILL_BY_ID[sid];
        if (!sk || !sk.combat) return;
        found++;
        var lv = Game.state.permanent.skills[sid] || 1;
        html += '<div class="pk' + (preset.skill === sid ? ' on' : '') + '" data-pk-id="' + sid + '">' +
          '<i class="fas ' + U.elIcon(sk.element) + '"></i>' +
          '<span>' + U.esc(G.skillNameAt(sk, lv)) + '</span>' +
          '<em>Lv.' + lv + ' · 威力 ' + G.skillPower(sk, lv) + '</em></div>';
      });
      if (!found) html += '<div class="empty-line" style="grid-column:1/-1">还没有可战斗技能</div>';
    } else {
      var got = 0;
      // 武器随轮回归零：选择窗只列本轮回已获得的武器
      (Game.state.run.newWeapons || []).forEach(function (wid) {
        var w = G.WEAPON_BY_ID[wid];
        if (!w) return;
        got++;
        var pb = (w.buff && w.buff.player) || {};
        var eb = (w.buff && w.buff.enemy) || {};
        var parts = [];
        function addBuff(label, v) {
          if (typeof v === 'number') parts.push(label + ' ×' + v);
          else if (v) {
            parts.push(label + ' ' + Object.keys(v).map(function (el) {
              return el + '×' + v[el];
            }).join(' '));
          }
        }
        addBuff('我方伤害', pb.damage);
        addBuff('我方命中', pb.hit);
        addBuff('我方受伤', pb.damageTaken);
        addBuff('敌方命中', eb.hit);
        addBuff('敌方伤害', eb.damage);
        addBuff('敌方受伤', eb.damageTaken);
        var cm = w.combatMods || {};
        if (typeof cm.decayMult === 'number') parts.push('生命流失 ×' + cm.decayMult);
        if (typeof cm.healMult === 'number') parts.push('生命恢复 ×' + cm.healMult);
        var txt = parts.length ? parts.join(' · ') : '无加成';
        html += '<div class="pk' + (preset.weapon === wid ? ' on' : '') + '" data-pk-id="' + wid + '">' +
          '<i class="fas fa-sword"></i><span>' + U.esc(w.name) + '</span>' +
          '<em>' + U.esc(txt) + '</em></div>';
      });
      if (!got) html += '<div class="empty-line" style="grid-column:1/-1">还没有武器</div>';
    }
    grid.innerHTML = html;
    modal.classList.add('show');
  }

  U.syncBattleConfigPause = syncBattleConfigPause;
  U.closeCombatPop = closeCombatPop;
  U.renderCombatPop = renderCombatPop;
  U.openCombatPop = openCombatPop;
  U.closePickers = closePickers;
  U.openPicker = openPicker;
})(typeof window !== 'undefined' ? window : globalThis);
