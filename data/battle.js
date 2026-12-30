/* ============================================================
 * 战斗结算
 *
 * 我方行动效率
 *   = Σ_e [ 命中我 × ( 元素效率_e / 敌方抗性_e ) × | Σ_s ( 威力_s × 占比_{s,e} ) | ]
 *     绝对值在元素层：负占比（超额元素）不产生负伤害，而是按「感化」计入推进
 *
 * 我方额外掉血
 *   = Σ_e [ 命中敌 × 秒伤 × 占比_e / 我方抗性_e ]
 *
 * 命中 = min{1, Π(该方的命中 buff)}
 *   命中是独立的乘数：先算完抗性 / 效率 / 伤害，再把命中乘上去；
 *   不要写成「抗性 / 命中」，因为命中封顶 1、抗性有下限 0.1，折进去会绕过这两个限制。
 *
 * buff 归属：两份 buff 表都按 player / enemy 分组，算哪一方就把两边表里同组的值
 * 一起乘（敌怪身上的 player.hit = 它给玩家挂的减命中）。
 * 键名统一英文：player / enemy，属性 hit / damageTaken / damage。
 * ============================================================ */
(function (G) {
  'use strict';

  var ORDER = G.ELEMENTS;
  var MIN_RES = 0.1;   // 抗性下限，防除零

  // explicit = true 表示来源已经显式去掉过元素份额，不再把剩余比例补成无属性。
  function normalizeShare(share, explicit) {
    var s = {};
    var sum = 0;
    if (share) {
      Object.keys(share).forEach(function (k) {
        s[k] = share[k];
        sum += share[k];
      });
    }
    if (!explicit) s['无'] = (s['无'] || 0) + (1 - sum);
    return s;
  }

  function groupOf(buff, side) {
    return (buff && buff[side]) || {};
  }

  /* 两边的同一阵营分组一起乘 */
  function mergedGroups(a, b, side) {
    return [groupOf(a, side), groupOf(b, side)];
  }

  function hitRate(groups) {
    var v = 1;
    groups.forEach(function (g) {
      if (g['hit'] !== undefined) v *= g['hit'];
    });
    return Math.min(1, Math.max(0, v));
  }

  /* 受伤乘数：数字（全元素）或 { 火: 0.5 }；两边表相乘 */
  function takenMultiplier(groups, element) {
    var v = 1;
    groups.forEach(function (g) {
      var t = g['damageTaken'];
      if (t === undefined) return;
      if (typeof t === 'number') { v *= t; return; }
      if (t['all'] !== undefined) v *= t['all'];
      if (t[element] !== undefined) v *= t[element];
    });
    return v;
  }

  /* 输出乘数：伤害 buff，同样是两边表相乘，支持按元素细分 */
  function dealtMultiplier(groups, element) {
    var v = 1;
    groups.forEach(function (g) {
      var d = g['damage'];
      if (d === undefined) return;
      if (typeof d === 'number') { v *= d; return; }
      if (d['all'] !== undefined) v *= d['all'];
      if (d[element] !== undefined) v *= d[element];
    });
    return v;
  }

  /**
   * 我方对敌方的每秒推进
   * @param {object} me     { sources:[{power, share}], efficiency:{元素:数值}, buff }
   * @param {object} enemy
   */
  function myDps(me, enemy) {
    var meGroups = mergedGroups(me.buff, enemy.buff, 'player');
    var enemyGroups = mergedGroups(me.buff, enemy.buff, 'enemy');
    var hit = hitRate(meGroups);
    var total = 0;

    for (var i = 0; i < ORDER.length; i++) {
      var el = ORDER[i];
      var res = Math.max(enemy.resistance[i], MIN_RES);
      var inner = 0;

      for (var s = 0; s < me.sources.length; s++) {
        var src = me.sources[s];
        var share = normalizeShare(src.share, src.explicitShare);
        inner += src.power * (share[el] || 0);
      }

      var eff = me.efficiency && me.efficiency[el] !== undefined ? me.efficiency[el] : 1;
      // 敌方受伤乘数作用在「打给敌方的伤害」上；命中最后单独乘
      total += (eff / res) * Math.abs(inner) * takenMultiplier(enemyGroups, el) * dealtMultiplier(meGroups, el);
    }
    return hit * total;
  }

  /** 敌方对我方的每秒掉血 */
  function myLoss(me, enemy) {
    var meGroups = mergedGroups(me.buff, enemy.buff, 'player');
    var enemyGroups = mergedGroups(me.buff, enemy.buff, 'enemy');
    var hit = hitRate(enemyGroups);
    var share = normalizeShare(enemy.share);
    var total = 0;

    for (var i = 0; i < ORDER.length; i++) {
      var el = ORDER[i];
      var res = Math.max(me.resistance[i], MIN_RES);
      // 我方受伤乘数作用在「我承受的伤害」上；命中最后单独乘
      total += enemy.dps * (share[el] || 0) / res * takenMultiplier(meGroups, el) * dealtMultiplier(enemyGroups, el);
    }
    return hit * total;
  }

  G.Battle = {
    normalizeShare: normalizeShare,
    hitRate: hitRate,
    takenMultiplier: takenMultiplier,
    dealtMultiplier: dealtMultiplier,
    myDps: myDps,
    myLoss: myLoss
  };

})(typeof window !== 'undefined' ? window : globalThis);
