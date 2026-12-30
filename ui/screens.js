/* ============================================================
 * ui/screens.js — 死亡页、技能页与重开新一轮
 *
 * 死亡页、技能列表与悬浮详情、refresh/newRun。
 * ============================================================ */
(function (G) {
  'use strict';

  var U = G.UI = G.UI || {};
  var Game = G.Game;

  /* ================= 死亡 / 技能 / 菜单 ================= */

  function reward(cls, icon, num, lbl) {
    return '<div class="reward ' + cls + '"><i class="' + icon + '"></i>' +
      '<div><div class="num">' + num + '</div><div class="lbl">' + lbl + '</div></div></div>';
  }

  function syncSkillStarNote() {
    var note = U.$('skill-star-note');
    if (!note) return;
    var p = Game.state && Game.state.permanent;
    var hasSkills = !!(p && p.discovered && p.discovered.skills && p.discovered.skills.length);
    note.style.display = hasSkills && Game.hasUpgradableStarredSkill() ? '' : 'none';
  }

  function renderDeath() {
    var d = Game.state.death;
    var p = Game.state.permanent;
    if (!d) return;

    U.$('death-lifetime-value').textContent = U.fmtTime(d.survival);
    U.$('death-rewards').innerHTML =
      U.reward('hp', 'far fa-heart', '+' + U.fmtNum(d.maxHealthGain, 2), '生命上限') +
      U.reward('ap', 'fas fa-bolt', '+' + U.fmtNum(d.apEarned, 0), 'AP') +
      U.reward('gold', 'fas fa-coins', (d.goldGain < 0 ? '-' : '+') + U.fmtNum(Math.abs(d.goldGain || 0), 2), '金币');
    U.$('death-note').textContent = d.maxHealthGain > 0
      ? ''
      : '存活不足 5 分钟，本次没有生命上限奖励。';

    var skills = d.newSkills.map(function (id) {
      var sk = G.SKILL_BY_ID[id];
      if (!sk) return '';
      return '<div class="gain-tile"><i class="fas ' + U.elIcon(sk.element) + '"></i>' +
        '<span>' + U.esc(G.skillNameAt(sk, 1)) + '</span></div>';
    }).join('');

    U.$('death-gains').innerHTML =
      '<p class="block-title"><i class="fas fa-star"></i> 永久明悟</p>' +
      '<div class="gain-row">' +
        '<div><div class="gain-label">新技能</div><div class="gain-tiles">' +
          (skills || '<span class="gain-empty">无</span>') + '</div></div>' +
      '</div>';

    if (!d.cloud.length) {
      U.$('death-cloud').innerHTML = '<span class="gain-empty">本局没有获得云经验</span>';
    } else {
      U.$('death-cloud').innerHTML = d.cloud.map(function (c) {
        var lv = c.fromLv === c.toLv ? 'Lv.' + c.toLv : 'Lv.' + c.fromLv + '→Lv.' + c.toLv;
        var lvGain = c.toLv - c.fromLv;
        return '<div class="cloud-item"><i class="fas ' + U.elIcon(c.el) + '"></i>' +
          '<span class="nm">' + c.el + '</span>' +
          '<span class="xp">云经验 +' + U.fmtNum(c.gain, 1) + '</span>' +
          '<span class="lv">' + lv + '</span>' +
          '<span class="lv-up' + (lvGain > 0 ? '' : ' zero') + '">等级 +' +
            U.fmtNum(lvGain, 0) + '</span></div>';
      }).join('');
    }

    U.$('skill-adjust-btn').style.display = p.discovered.skills.length ? '' : 'none';
    U.syncSkillStarNote();
  }

  // 死亡快照只在内存；读档后由引擎重建，界面在这里统一恢复死亡页。
  function showDeathScreen() {
    if (!Game.state || !Game.state.death || U.deathShown) return false;
    U.deathShown = true;
    U.hideTopTip();
    U.hideActionTip();
    U.hideEnemyTip();
    U.renderDeath();
    document.body.classList.add('dead');
    return true;
  }

  // 行动完成获得 death 后的结局窗口：停表但可打开设置；点击「自刎归天」才正式死亡。
  function endingActive() {
    return !!(Game.state && Game.state.ending && !Game.state.death);
  }

  function syncEndingScreen() {
    var on = endingActive();
    document.body.classList.toggle('ending', on);
    return on;
  }

  function confirmEnding() {
    if (!endingActive()) return false;
    Game.confirmEnding();
    document.body.classList.remove('ending');
    U.deathShown = false;
    U.showDeathScreen();
    U.saveNow();
    return true;
  }

  function skillItem(sk, lv) {
    var p = Game.state.permanent;
    var cost = G.skillCost(sk, lv);
    var disabled = cost == null || p.ap.available < cost;
    var btn = cost == null ? '已满级' : '+' + U.fmtNum(cost, 0) + ' AP';
    var starred = Game.isSkillStarred(sk.id);
    var starLabel = starred ? '取消重点技能星标' : '设为重点技能星标';
    var power = G.skillPower(sk, lv);
    var next = lv + 1 <= sk.maxLevel ? G.skillPower(sk, lv + 1) : null;
    var miles = sk.milestones.map(function (ms) {
      var done = lv >= ms.lv;
      var passiveTips = (ms.effects || []).filter(function (ef) {
        return ef && ef.type === 'passiveAttack';
      }).map(function (ef) {
        var pct = (ef.share == null ? 1 : ef.share) * 100;
        return '被动攻击：' + (ef.element || '无') + ' ' + U.fmtNum(pct, 0) +
          '% · 威力 ' + U.fmtNum(ef.power || 0, 2);
      });
      var tipAttr = passiveTips.length ? ' title="' + U.esc(passiveTips.join('；')) + '"' : '';
      return '<li class="' + (done ? 'done' : '') + '"' + tipAttr + '><i class="fas ' +
        (done ? 'fa-check' : 'fa-lock') + '"></i><span>' + ms.lv + ' 级：' +
        U.esc(ms.text) + '</span></li>';
    }).join('');

    return '<div class="sk-item" data-id="' + sk.id + '">' +
      '<i class="fas ' + U.elIcon(sk.element) + ' el"></i>' +
      '<span class="nm"><span class="nm-t"><span class="nm-name">' +
        U.esc(G.skillNameAt(sk, lv)) + '</span>' +
        '<button class="sk-star' + (starred ? ' starred' : '') + '" type="button" data-star="' + sk.id +
        '" aria-pressed="' + (starred ? 'true' : 'false') + '" title="' + starLabel +
        '" aria-label="' + starLabel + '"><i class="' + (starred ? 'fas' : 'far') +
        ' fa-star"></i></button></span>' +
        '<span class="nm-d">' + U.esc(G.skillDescAt(sk, lv)) + '</span></span>' +
      '<span class="lv">Lv.' + lv + '</span>' +
      '<button class="sk-invest" type="button"' + (disabled ? ' disabled' : '') + '>' + btn + '</button>' +
      '<div class="sk-tip">' +
        '<div class="tt-hd"><span>' + U.esc(G.skillNameAt(sk, lv)) + '</span><em>Lv.' +
          lv + ' / ' + sk.maxLevel + '</em></div>' +
        '<div class="tt-row"><span>威力</span><b>' + (power > 0 ? power : '—') + '</b></div>' +
        '<div class="tt-row"><span>下一级威力</span><b>' + (next > 0 ? next : '—') + '</b></div>' +
        '<ul class="sk-mile">' + miles + '</ul>' +
      '</div>' +
    '</div>';
  }

  function renderSkills() {
    var p = Game.state.permanent;
    U.$('sk-ap').textContent = U.fmtNum(p.ap.available, 0);
    U.$('sk-spent').textContent = U.fmtNum(p.ap.spent, 0);
    var combat = [];
    var other = [];
    p.discovered.skills.forEach(function (id) {
      var sk = G.SKILL_BY_ID[id];
      if (!sk) return;
      var html = U.skillItem(sk, p.skills[id] || 1);
      (sk.combat ? combat : other).push(html);
    });
    U.$('sk-list-combat').innerHTML = combat.length
      ? combat.join('') : '<div class="sk-empty">本版本还没有可战斗技能</div>';
    U.$('sk-list-noncombat').innerHTML = other.length
      ? other.join('') : '<div class="sk-empty">本版本还没有不可战斗技能</div>';
    U.syncSkillStarNote();
  }

  var skillTipItem = null;
  var SKILL_TIP_MARGIN = 8;
  var SKILL_TIP_GAP = 5;

  function positionSkillTip(item) {
    if (!item || !item.isConnected) return;
    var tip = item.querySelector('.sk-tip');
    if (!tip) return;
    var r = U.viewportRect(item);
    var vp = U.viewportSize();
    tip.style.maxWidth = Math.max(0, vp.width - SKILL_TIP_MARGIN * 2) + 'px';
    tip.style.maxHeight = 'none';
    var w = tip.offsetWidth;
    var h = tip.offsetHeight;
    var spaceAbove = Math.max(0, r.top - SKILL_TIP_GAP - SKILL_TIP_MARGIN);
    var spaceBelow = Math.max(0, vp.height - SKILL_TIP_MARGIN - r.bottom - SKILL_TIP_GAP);
    // 优先在技能上方展开；上方放不下时改到下方，不遮挡对应技能。
    var above = h <= spaceAbove || (h > spaceBelow && spaceAbove > spaceBelow);
    var maxHeight = above ? spaceAbove : spaceBelow;
    if (h > maxHeight) {
      tip.style.maxHeight = maxHeight + 'px';
      h = tip.offsetHeight;
    }
    var maxLeft = Math.max(SKILL_TIP_MARGIN, vp.width - SKILL_TIP_MARGIN - w);
    var left = Math.min(Math.max(SKILL_TIP_MARGIN, r.left), maxLeft);
    var top = above ? r.top - SKILL_TIP_GAP - h : r.bottom + SKILL_TIP_GAP;
    top = Math.max(SKILL_TIP_MARGIN,
      Math.min(top, Math.max(SKILL_TIP_MARGIN, vp.height - SKILL_TIP_MARGIN - h)));
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
  }

  function refreshSkillTipPosition() {
    if (!skillTipItem || !skillTipItem.isConnected) return;
    if (skillTipItem.matches && !skillTipItem.matches(':hover')) return;
    U.positionSkillTip(skillTipItem);
  }

  document.addEventListener('mouseover', function (e) {
    if (!e.target || !e.target.closest) return;
    if (e.target.closest('.sk-tip')) return;
    var item = e.target.closest('.sk-item');
    if (!item || !item.querySelector('.sk-tip')) return;
    skillTipItem = item;
    U.positionSkillTip(item);
  });
  if (U.$('skill-screen')) U.$('skill-screen').addEventListener('scroll', refreshSkillTipPosition);
  window.addEventListener('resize', refreshSkillTipPosition);

  function refresh() {
    U.buildAll();
    if (U.$('settings-screen').classList.contains('show') && U.currentTab === 'data') {
      U.syncSavedAt();
      U.syncSlotMeta();
    }
  }

  function newRun() {
    Game.reincarnate();
    U.resetTutorialUiState();
    U.deathShown = false;
    document.body.classList.remove('dead', 'skilling', 'viewing', 'ending');
    U.refresh();
    U.syncAutoUnlockState(true);
    U.syncDiscoveryNotices(true);
    U.saveNow();
  }

  U.reward = reward;
  U.syncSkillStarNote = syncSkillStarNote;
  U.renderDeath = renderDeath;
  U.showDeathScreen = showDeathScreen;
  U.endingActive = endingActive;
  U.syncEndingScreen = syncEndingScreen;
  U.confirmEnding = confirmEnding;
  U.skillItem = skillItem;
  U.renderSkills = renderSkills;
  U.positionSkillTip = positionSkillTip;
  U.refreshSkillTipPosition = refreshSkillTipPosition;
  U.refresh = refresh;
  U.newRun = newRun;
})(typeof window !== 'undefined' ? window : globalThis);
