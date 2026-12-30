/* ============================================================
 * 武器表
 *
 * 武器在游戏内没有单独界面，只在战斗预设里选。
 * 只包含：名称、id、buff 列表。buff 结构同敌怪（player / enemy 分组，值为乘数）。
 * 用户注：还需包含武器元素
 * 伤害加成写在 buff.player.damage 里：
 *   damage: 1.2              → 全元素 +20%
 *   damage: { 火: 1.3 }       → 火属性 +30%
 *   hit: 0.95                → 命中率 ×95%
 *   
 * ============================================================ */
(function (G) {
  'use strict';

  var WEAPONS = [
    {
      id: 1,  //元素：无
      element: '无',
      name: '钢圆盾lv1',
      buff: { player: { damage: { 无: 1.15 } }, enemy: { hit: 0.95 } }
    },
	{
      id: 2,  //元素：无
      element: '无',
      name: '钢圆盾lv2',
      // 无元素伤害：原有 ×1.5，再新增 ×1.1（主动技能与里程碑被动源都经 Battle.myDps 统一结算）
      buff: { player: { damage: { 无: 1.65 } }, enemy: { hit: 0.8 } }
    },
	{
      id: 4,  //元素：木
      element: '木',
      name: '叶盾lv1',
      buff: { player: { damage: 0.5 }, enemy: { damage: 0.8 } },
      combatMods: { decayMult: 0.8, healMult: 1.2 }
    }
  ];

  G.WEAPONS = WEAPONS;
  G.WEAPON_BY_ID = WEAPONS.reduce(function (m, w) { m[w.id] = w; return m; }, {});

})(typeof window !== 'undefined' ? window : globalThis);
