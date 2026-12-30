/* ============================================================
 * engine/battle.js — 战斗公式与战斗预设
 *
 * 战斗行动的装备解析、技能/武器 buff、输出与敌方伤害、元素、预设读写。
 * ============================================================ */
(function (G) {
  'use strict';

  var E = G.Engine = G.Engine || {};
  var A = G.ACTION_BY_KEY;
  var ELEMENTS = G.ELEMENTS;

  /* ---------- 战斗预设 ---------- */

  // 战斗行动（kind 5）：优先本轮回该行动的预设，其次用永久保存的「上次完成组合」；
  // 非战斗行动沿用旧版全局 battlePreset，保持原有行为。
  function presetOf(actionKey) {
    var act = actionKey ? A[actionKey] : null;
    if (E.isBattleAction(act)) {
      var per = E.state.run.battlePresets || {};
      if (Object.prototype.hasOwnProperty.call(per, actionKey)) return per[actionKey] || {};
      var saved = E.state.permanent.battlePresets || {};
      if (saved[actionKey]) return saved[actionKey];
      return {};
    }
    return E.state.run.battlePreset || {};
  }

  function equippedSkill(act) {
    if (!act) return null;
    var preset = E.presetOf(act.key);
    var id = preset.skill;
    if (id == null) return null;
    var sk = G.SKILL_BY_ID[id];
    if (!sk || !sk.combat || !E.state.permanent.skills[id]) return null;
    return sk;
  }

  function equippedWeapon(act) {
    if (!act) return null;
    var preset = E.presetOf(act.key);
    var id = preset.weapon;
    if (id == null) return null;
    var w = G.WEAPON_BY_ID[id];
    return w && E.ownsWeapon(id) ? w : null;
  }

  // 武器只在本轮回内可用；permanent.discovered.weapons 仅保留历代发现记录
  function ownsWeapon(id) {
    return !!(E.state && E.state.run && (E.state.run.newWeapons || []).indexOf(id) >= 0);
  }

  function efficiencyMap() {
    var map = {};
    ELEMENTS.forEach(function (el) { map[el] = E.efficiency(el); });
    return map;
  }

  function cloneGroup(g) {
    var out = {};
    if (g) Object.keys(g).forEach(function (k) { out[k] = g[k]; });
    return out;
  }

  // 已学技能的里程碑里，战斗相关效果；whenEquipped 只在用该技能的战斗行动期间生效。
  function skillCombatBuffs(act) {
    var out = {
      hit: 1, taken: 1, dealt: 1, activeSkillPower: 1,
      enemyHit: 1, enemyDamage: 1, passives: []
    };
    var active = E.isBattleAction(act) ? E.equippedSkill(act) : null;
    Object.keys(E.state.permanent.skills).forEach(function (id) {
      var sk = G.SKILL_BY_ID[id];
      var lv = E.state.permanent.skills[id];
      if (!sk || !lv) return;
      sk.milestones.forEach(function (ms) {
        if (lv < ms.lv) return;
        (ms.effects || []).forEach(function (ef) {
          if (!ef || !ef.type) return;
          if (ef.whenEquipped && (!active || active.id !== sk.id)) return;
          if (ef.type === 'hit') out.hit *= ef.mult;
          else if (ef.type === 'damageTaken') out.taken *= ef.mult;
          else if (ef.type === 'damage') out.dealt *= ef.mult;
          else if (ef.type === 'activeSkillPower') out.activeSkillPower *= ef.mult;
          else if (ef.type === 'enemyHit') out.enemyHit *= ef.mult;
          else if (ef.type === 'enemyDamage') out.enemyDamage *= ef.mult;
          else if (ef.type === 'passiveAttack' && E.isBattleAction(act)) {
            var share = {};
            if (ef.share && typeof ef.share === 'object') {
              Object.keys(ef.share).forEach(function (el) { share[el] = ef.share[el]; });
            } else {
              share[ef.element || '无'] = ef.share == null ? 1 : ef.share;
            }
            out.passives.push({ power: ef.power || 0, share: share, passive: true });
          }
        });
      });
    });
    return out;
  }

  // 把乘数叠进已有 buff（数值 = 全元素；对象 = 按元素）。原对象来自 WEAPON 数据，必须复制。
  function multiplyBuff(group, key, mult) {
    if (typeof mult !== 'number' || !isFinite(mult) || mult === 1) return;
    var value = group[key];
    if (value === undefined) {
      group[key] = mult;
    } else if (typeof value === 'number') {
      group[key] = value * mult;
    } else if (value && typeof value === 'object') {
      var scaled = {};
      Object.keys(value).forEach(function (el) { scaled[el] = value[el] * mult; });
      group[key] = scaled;
    }
  }

  // 主动技能的生效元素：武器元素技能跟随已装备武器；没装备武器时保持「不定」，不折算成无属性。
  function activeSkillElement(sk, weapon) {
    if (!sk) return '无';
    if (sk.weaponElement) return weapon && weapon.element ? weapon.element : '不定';
    return sk.element || '无';
  }

  // 战斗行动可用：必须装备已学会的主动技能，且其生效元素不能仍是「不定」。
  function battleLoadoutReady(act) {
    if (!E.isBattleAction(act)) return false;
    var sk = E.equippedSkill(act);
    if (!sk) return false;
    return E.activeSkillElement(sk, E.equippedWeapon(act)) !== '不定';
  }

  // 没装备武器时，来源中「不定」元素的伤害份额直接归零（不折算成无属性）；
  // 有武器时，不定份额改为跟随武器元素。部分份额被移除的来源不再自动补无属性。
  function resolveIndeterminateShare(share, weapon) {
    var out = {};
    var hadIndeterminate = false;
    if (share) {
      Object.keys(share).forEach(function (el) {
        if (el === '不定') {
          hadIndeterminate = true;
          if (weapon && weapon.element) {
            out[weapon.element] = (out[weapon.element] || 0) + share[el];
          }
        } else {
          out[el] = (out[el] || 0) + share[el];
        }
      });
    }
    if (!hadIndeterminate) return { share: share, explicit: false, zero: false };
    if (weapon && weapon.element) return { share: out, explicit: false, zero: false };
    var hasKnown = ELEMENTS.some(function (el) {
      return typeof out[el] === 'number' && Math.abs(out[el]) > 1e-12;
    });
    return { share: out, explicit: true, zero: !hasKnown };
  }

  // 技能主动输出源的占比。武器元素技能默认跟随装备元素的 100%；
  // 没装备武器时保持「不定」份额（伤害为 0）；里程碑 martialShare 可改写为装备元素 + 无元素两项。
  function activeSkillShare(sk, lv, weapon) {
    if (!sk || !sk.weaponElement) return sk ? sk.share : null;
    var weaponEl = weapon && weapon.element ? weapon.element : '不定';
    var share = {};
    share[weaponEl] = 1;
    if (weapon) {
      sk.milestones.forEach(function (ms) {
        if (lv < ms.lv) return;
        (ms.effects || []).forEach(function (ef) {
          if (!ef || ef.type !== 'martialShare') return;
          share = {};
          share[weaponEl] = ef.weapon;
          var none = (share['无'] || 0) + (ef.none || 0);
          if (none !== 0) share['无'] = none;
          else delete share['无'];
        });
      });
    }
    return share;
  }

  // 玩家参战状态：装备的技能作为输出源，武器 buff 折算进我方 / 敌方
  function playerCombatState(act) {
    var sources = [];
    var sk = E.equippedSkill(act);
    var w = E.equippedWeapon(act);
    var ms = E.skillCombatBuffs(act);
    if (sk) {
      var lv = E.state.permanent.skills[sk.id];
      var activePower = G.skillPower(sk, lv) * ms.activeSkillPower *
        (E.state.run.mods.activeSkillPower || 1);
      var activeShare = E.resolveIndeterminateShare(E.activeSkillShare(sk, lv, w), w);
      if (!activeShare.zero) {
        var activeSource = { power: activePower, share: activeShare.share, active: true };
        if (activeShare.explicit) activeSource.explicitShare = true;
        sources.push(activeSource);
      }
      // 被动攻击是任意战斗行动期间的附加输出源；没有装备主动技能仍按原规则不能开战。
      ms.passives.forEach(function (src) {
        var resolved = E.resolveIndeterminateShare(src.share, w);
        if (resolved.zero) return;
        var passiveSource = { power: src.power, share: resolved.share, passive: true };
        if (resolved.explicit) passiveSource.explicitShare = true;
        sources.push(passiveSource);
      });
    }
    var buff = { player: {}, enemy: {} };
    if (w && w.buff) {
      // 浅拷贝：下面的里程碑乘数要往上写，不能改到 WEAPONS 里的原对象
      buff.player = E.cloneGroup(w.buff.player);
      buff.enemy = E.cloneGroup(w.buff.enemy);
    }
    // 技能 / 行动减伤与增伤、敌方命中与伤害修正分别作用到对应阵营。
    E.multiplyBuff(buff.player, 'hit', ms.hit);
    E.multiplyBuff(buff.player, 'damageTaken', ms.taken * (E.state.run.mods.damageTaken || 1));
    E.multiplyBuff(buff.player, 'damage', ms.dealt * (E.state.run.mods.damage || 1));
    E.multiplyBuff(buff.enemy, 'hit', ms.enemyHit * (E.state.run.mods.enemyHit || 1));
    E.multiplyBuff(buff.enemy, 'damage', ms.enemyDamage);
    return {
      sources: sources,
      efficiency: E.efficiencyMap(),
      resistance: E.playerResistance(),
      buff: buff
    };
  }

  // 战斗行动的推进速度 = 战斗公式算出的我方 dps（行动量 = 血条）
  function combatRate(act) {
    if (!E.isBattleAction(act) || act.enemy == null) return 0;
    var enemy = G.ENEMY_BY_ID[act.enemy];
    if (!enemy) return 0;
    if (!E.battleLoadoutReady(act)) return 0;
    return G.Battle.myDps(E.playerCombatState(act), enemy);
  }

  // 行动实际的元素：不定元素取主动技能的生效元素；武器元素技能缺武器时保持「不定」。
  function elementOf(act) {
    if (!act) return '无';
    if (act.element !== '不定') return act.element;
    var sk = E.equippedSkill(act);
    if (!sk) return '无';
    return E.activeSkillElement(sk, E.equippedWeapon(act));
  }

  function actionRate(act) {
    return E.isBattleAction(act) ? E.combatRate(act) : E.efficiency(E.elementOf(act));
  }

  // 某个行动面对的敌人的秒伤（正 = 掉血，负 = 回血）
  function enemyLossOf(act) {
    if (!act || act.enemy == null) return 0;
    var enemy = G.ENEMY_BY_ID[act.enemy];
    if (!enemy) return 0;
    return G.Battle.myLoss(E.playerCombatState(act), enemy);
  }

  function activeEnemy() {
    if (!E.state || !E.state.run.queue.length) return null;
    var act = A[E.queueKey(E.state.run.queue[0])];
    return act && act.enemy != null ? (G.ENEMY_BY_ID[act.enemy] || null) : null;
  }

  // 当前正在面对的敌人带来的每秒掉血（负 = 回血）
  function enemyLoss() {
    var enemy = E.activeEnemy();
    if (!enemy) return 0;
    var key = E.state && E.state.run.queue.length ? E.queueKey(E.state.run.queue[0]) : null;
    var act = key ? A[key] : null;
    return act ? G.Battle.myLoss(E.playerCombatState(act), enemy) : 0;
  }

  /* ================= 战斗预设 ================= */

  function setPreset(actionKey, slot, id) {
    if (slot !== 'skill' && slot !== 'weapon') return false;
    if (!E.state || E.state.death) return false;
    var act = A[actionKey];
    if (!E.isBattleAction(act)) return false;
    if (id != null) {
      if (slot === 'skill') {
        var sk = G.SKILL_BY_ID[id];
        if (!sk || !sk.combat || !E.state.permanent.skills[id]) return false;
      } else if (!G.WEAPON_BY_ID[id] || !E.ownsWeapon(id)) {
        return false;
      }
    }
    if (!E.state.run.battlePresets) E.state.run.battlePresets = {};
    var cur = E.presetOf(actionKey);
    var next = {
      skill: cur.skill == null ? null : cur.skill,
      weapon: cur.weapon == null ? null : cur.weapon
    };
    next[slot] = id == null ? null : id;
    E.state.run.battlePresets[actionKey] = next;
    // 战斗搭配属于玩家配置：选择后立刻写入永久区，跨轮回 / 重开与读档都保留。
    if (!E.state.permanent.battlePresets) E.state.permanent.battlePresets = {};
    E.state.permanent.battlePresets[actionKey] = {
      skill: next.skill,
      weapon: next.weapon
    };
    return true;
  }

  function getPreset(actionKey) {
    if (!E.state) return { skill: null, weapon: null };
    var p = E.presetOf(actionKey);
    return {
      skill: p.skill == null ? null : p.skill,
      weapon: p.weapon == null ? null : p.weapon
    };
  }

  // 预设摘要（给悬浮提示 / 行内文案用）
  function presetInfo(actionKey) {
    var act = actionKey ? A[actionKey] : null;
    var sk = act ? E.equippedSkill(act) : null;
    var w = act ? E.equippedWeapon(act) : null;
    return {
      skill: sk ? { id: sk.id, name: G.skillNameAt(sk, E.state.permanent.skills[sk.id]), level: E.state.permanent.skills[sk.id] } : null,
      weapon: w ? { id: w.id, name: w.name } : null
    };
  }

  E.presetOf = presetOf;
  E.equippedSkill = equippedSkill;
  E.equippedWeapon = equippedWeapon;
  E.ownsWeapon = ownsWeapon;
  E.efficiencyMap = efficiencyMap;
  E.cloneGroup = cloneGroup;
  E.skillCombatBuffs = skillCombatBuffs;
  E.multiplyBuff = multiplyBuff;
  E.activeSkillElement = activeSkillElement;
  E.battleLoadoutReady = battleLoadoutReady;
  E.resolveIndeterminateShare = resolveIndeterminateShare;
  E.activeSkillShare = activeSkillShare;
  E.playerCombatState = playerCombatState;
  E.combatRate = combatRate;
  E.elementOf = elementOf;
  E.actionRate = actionRate;
  E.enemyLossOf = enemyLossOf;
  E.activeEnemy = activeEnemy;
  E.enemyLoss = enemyLoss;
  E.setPreset = setPreset;
  E.getPreset = getPreset;
  E.presetInfo = presetInfo;
})(typeof window !== 'undefined' ? window : globalThis);
