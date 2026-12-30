/* ============================================================
 * engine/core.js — 核心数值与生命结算
 *
 * 共享命名空间与状态、等级/效率/技能数值、回血与流失、生命结算、抗性与头像表情。
 * ============================================================ */
(function (G) {
  'use strict';

  var E = G.Engine = G.Engine || {};
  var BAL = G.BAL;
  var A = G.ACTION_BY_KEY;
  var ELEMENTS = G.ELEMENTS;

  // 全局游戏状态；由 engine/lifecycle.js 的 init()/reset() 写入。
  E.state = null;

  /* ================= 数值工具 ================= */

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  // 等级不存，读档现算；公式只在 data/save.js 维护一份。
  var levelInfo = G.Save.levelInfo;

  function baseLevelOf(el) { return E.levelInfo(E.state.run.baseXp[el] || 0, 'base').level; }
  function cloudLevelOf(el) { return E.levelInfo(E.state.permanent.cloudXp[el] || 0, 'cloud').level; }

  // 遍历已学技能当前生效的里程碑效果
  function eachMilestoneEffect(fn) {
    Object.keys(E.state.permanent.skills).forEach(function (id) {
      var sk = G.SKILL_BY_ID[id];
      var lv = E.state.permanent.skills[id];
      if (!sk || !lv) return;
      sk.milestones.forEach(function (ms) {
        if (lv < ms.lv) return;
        (ms.effects || []).forEach(function (ef) {
          if (ef && ef.type) fn(ef, ms);
        });
      });
    });
  }

  // 某元素当前可凝结的最高等级（默认 1；效果可指向任意更高等级）
  function elementLevel(el) {
    var level = 1;
    E.eachMilestoneEffect(function (ef) {
      if (ef.type === 'condenseLevel' && ef.element === el &&
          isFinite(ef.level) && ef.level > level) {
        level = ef.level;
      }
    });
    return level;
  }

  // 某元素指定等级的储存上限（默认 BAL.ELEMENT_CAP；里程碑可按元素、按等级修改）
  function elementCap(el, level) {
    var cap = BAL.ELEMENT_CAP;
    level = level == null ? 1 : level;
    E.eachMilestoneEffect(function (ef) {
      if (ef.type === 'elementCap' && ef.element === el && ef.level === level &&
          typeof ef.value === 'number' && ef.value > cap) {
        cap = ef.value;
      }
    });
    return cap;
  }

  // 技能里程碑里的「行动效率」乘数
  function skillActionMult(el) {
    var mult = 1;
    Object.keys(E.state.permanent.skills).forEach(function (id) {
      var sk = G.SKILL_BY_ID[id];
      var lv = E.state.permanent.skills[id];
      if (!sk || !lv) return;
      sk.milestones.forEach(function (ms) {
        if (lv < ms.lv) return;
        (ms.effects || []).forEach(function (ef) {
          if (ef.type !== 'actionEfficiency') return;
          if (ef.elements === 'all' ||
              (Array.isArray(ef.elements) && ef.elements.indexOf(el) >= 0)) {
            mult *= ef.mult;
          }
        });
      });
    });
    return mult;
  }

  // 总效率 = 本 × 云 × 技能行动效率 × 行动给的行动效率
  function efficiency(el) {
    var ae = E.state.run.mods.actionEfficiency;
    return Math.pow(1.05, E.baseLevelOf(el) - 1) *
           Math.pow(1.01, E.cloudLevelOf(el) - 1) *
           E.skillActionMult(el) *
           (ae.all || 1) * (ae[el] || 1);
  }

  // 技能里程碑的回血：同类效果累加（该加的加、该乘的乘），
  // 常驻部分和只在面对敌人时生效的部分（combat: true）分开记
  function skillHeal() {
    var base = 0;
    var combat = 0;
    Object.keys(E.state.permanent.skills).forEach(function (id) {
      var sk = G.SKILL_BY_ID[id];
      var lv = E.state.permanent.skills[id];
      if (!sk || !lv) return;
      var selfBase = 0;
      var selfCombat = 0;
      sk.milestones.forEach(function (ms) {
        if (lv < ms.lv) return;
        (ms.effects || []).forEach(function (ef) {
          if (ef.type !== 'healPerSec') return;
          if (ef.combat) selfCombat += ef.value;
          else selfBase += ef.value;
        });
      });
      base += selfBase;
      combat += selfCombat;
    });
    return { base: base, combat: combat };
  }

  // 当前行动是否在战斗中（执行中的行动挂了敌人）
  function inCombat() {
    if (!E.state || !E.state.run.queue.length) return false;
    var act = A[E.queueKey(E.state.run.queue[0])];
    return !!(act && act.enemy != null);
  }

  // 当前战斗行动装备带来的临时生命修正（只在使用该武器的战斗行动期间生效）。
  function activeWeaponCombatMods() {
    if (!E.state || !E.state.run.queue.length) return {};
    var act = A[E.queueKey(E.state.run.queue[0])];
    if (!E.isBattleAction(act)) return {};
    var w = E.equippedWeapon(act);
    return (w && w.combatMods) || {};
  }

  // 回血 / 流失 / buff：完成时结算进 run.mods，不再扫描 actionState
  function mods() {
    var m = E.state.run.mods;
    var sh = E.skillHeal();
    var skillNow = sh.base + (E.inCombat() ? sh.combat : 0);
    var wm = E.activeWeaponCombatMods();
    var healMult = typeof wm.healMult === 'number' ? wm.healMult : 1;
    var decayMult = m.decayMult * (typeof wm.decayMult === 'number' ? wm.decayMult : 1);
    return {
      healPerSec: (m.healPerSec + skillNow) * healMult,   // 总恢复
      actionHealPerSec: m.healPerSec * healMult,          // 行动给的，和技能分开记账（界面仍显示合计）
      skillHealPerSec: skillNow * healMult,
      decayMult: decayMult
    };
  }

  function decayRate() {
    if (!E.state) return 0;
    return 0.5 * E.mods().decayMult * Math.pow(2, E.state.run.elapsed / 180);
  }

  // 生命变化：当前生命优先；当前生命归零后，净流逝才消耗存储生命。
  // 每次心跳都结算，因此从 0 回到正数时也会立即恢复为「当前生命优先」。
  function settleLifeDelta(health, stored, max, delta) {
    var h = health;
    stored = Math.max(0, stored || 0);
    if (h > 0) {
      h += delta;
      if (h > max) h = max;
      if (h <= 0) {
        if (stored > 0) {
          stored = Math.max(0, stored + h);
          h = 0;
        } else {
          h = 0;
        }
      }
    } else {
      h = 0;
      if (delta < 0) stored = Math.max(0, stored + delta);
      else if (delta > 0) h = Math.min(max, delta);
    }
    if (h < 0 || h <= 1e-12) h = 0;
    if (stored <= 1e-12) stored = 0;
    return { health: h, stored: stored };
  }

  function applyLifeDelta(delta) {
    var run = E.state.run;
    var next = E.settleLifeDelta(run.health, run.storedHealth, E.state.permanent.maxHealth, delta);
    run.health = next.health;
    run.storedHealth = next.stored;
    return next.health <= 0 && next.stored <= 0;
  }

  // 按存活时间算「下次轮回的生命上限增加量」；5 分钟内为 0
  function maxHealthGain(seconds) {
    var t = seconds == null ? (E.state ? E.state.run.elapsed : 0) : seconds;
    return t > 300 ? Math.pow(2, (t - 300) / 300) : 0;
  }

  // 主角的元素抗性：初始全 1，再叠加已学技能的 elementResistance 里程碑；顺序同 G.ELEMENTS。
  function playerResistance() {
    var res = G.blankResistance();
    E.eachMilestoneEffect(function (ef) {
      if (ef.type !== 'elementResistance') return;
      var idx = G.ELEMENT_INDEX[ef.element];
      if (idx == null || typeof ef.value !== 'number' || !isFinite(ef.value)) return;
      res[idx] += ef.value;
    });
    return res;
  }

  // 顶部血条的背景色：存储生命 > 0 时按存储生命 / 当前生命上限计算。
  function healthBarBackground() {
    if (!E.state) return '';
    var stored = Math.max(0, E.state.run.storedHealth || 0);
    var maxHealth = E.state.permanent.maxHealth || 0;
    if (!(stored > 0) || !(maxHealth > 0)) return '';
    var ratio = stored / maxHealth / 1.5;
    if (stored <= maxHealth) return 'rgba(0,127,0,' + ratio + ')';
    var variable = (1 - 0.67 / ratio) * 128;
    return 'rgba(0,' + (127 + variable) + ',0,0.67)';
  }

  // 主界面头像的表情：生命占比大于 25% 或当前总变化为恢复时用 normal，否则 near_death。
  function actorMood() {
    if (!E.state || E.state.death) return 'normal';
    var maxHealth = E.state.permanent.maxHealth || 0;
    var ratio = maxHealth > 0 ? E.state.run.health / maxHealth : 0;
    if (ratio > 0.25) return 'normal';
    var net = E.decayRate() + E.enemyLoss() - E.mods().healPerSec;   // 正 = 净流逝，负 = 净恢复
    return net < 0 ? 'normal' : 'near_death';
  }

  E.clone = clone;
  E.levelInfo = levelInfo;
  E.baseLevelOf = baseLevelOf;
  E.cloudLevelOf = cloudLevelOf;
  E.eachMilestoneEffect = eachMilestoneEffect;
  E.elementLevel = elementLevel;
  E.elementCap = elementCap;
  E.skillActionMult = skillActionMult;
  E.efficiency = efficiency;
  E.skillHeal = skillHeal;
  E.inCombat = inCombat;
  E.activeWeaponCombatMods = activeWeaponCombatMods;
  E.mods = mods;
  E.decayRate = decayRate;
  E.settleLifeDelta = settleLifeDelta;
  E.applyLifeDelta = applyLifeDelta;
  E.maxHealthGain = maxHealthGain;
  E.playerResistance = playerResistance;
  E.healthBarBackground = healthBarBackground;
  E.actorMood = actorMood;
})(typeof window !== 'undefined' ? window : globalThis);
