/* ============================================================
 * 敌怪表
 *
 * dps         秒伤（固定值，不再乘元素效率），膨胀可快
 * resistance  11 位元素抗性，顺序同 ELEMENTS；1 = 基准，越大越硬（公式里做除数），膨胀要慢
 * share       伤害元素占比；不足 100% 自动补无属性，超出部分无属性为负
 * buff        按阵营分组，值一律是乘数（键名统一英文）
 *             player：作用于玩家的修正（hit / damageTaken / damage）
 *             enemy：作用于该敌怪自身的修正
 *             damageTaken、damage 下可按元素细分，不写元素 = 全元素
 * 元素表：火电寒地木爆水风圣暗无
 * ============================================================ */
(function (G) {
  'use strict';

  var ENEMIES = [
	{
      id: 0,
      name: '史莱姆兔',
      dps: -10,
      resistance: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      share: { 圣: 1 },
      buff: { player: {}, enemy: { hit: 0.5 } }
    },
    {
      id: 1,
      name: '绿灌木丛',
      dps: 10,
      resistance: [3, 5, 5, 3, 20, 5, 20, 3, 5, 4, 5],
      share: { 地: 0.3, 木: 0.3, 无: 0.4 },
      buff: { player: {}, enemy: { hit: 0.5 } }
    },
	{
      id: 2,
      name: '腐化虫',
      dps: 5,
      resistance: [7, 7, 7, 4, 30, 7, 7, 7, 15, 5, 7],
      share: { 木: 0.5, 无: 0.5 },
      buff: { player: {}, enemy: { hit: 0.5 } }
    },
	{
      id: 3,
      name: '泥土巨石',
      dps: 10,
      resistance: [10, 10, 8, 40, 20, 6, 8, 40, 10, 10, 10],
      share: { 地: 0.5, 无: 0.5 },
      buff: { player: {}, enemy: { hit: 0.5 } }
    },
	{
      id: 4,
      name: '一群泥土巨石',
      dps: 30,
      resistance: [10, 10, 8, 40, 20, 6, 8, 40, 10, 10, 10],
      share: { 地: 0.5, 无: 0.5 },
      buff: { player: {}, enemy: { hit: 0.5 } }
    },
	{
      id: 5,
      name: '箭雨',
      dps: 1000,
      resistance: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      share: { 无: 1 },
      buff: { player: {}, enemy: { hit: 0.05 } }
    },
	{
      id: 6,
      name: '混战余波',
      dps: 2000,
      resistance: [10, 10, 10, 10, 6, 10, 10, 10, 40, 10, 10],
      share: { 无: 1 },
      buff: { player: { hit: 0.75 }, enemy: { hit: 0.1 } }
    },
	{
      id: 7,
      name: '猫法师-学徒级',
      dps: 50,
      resistance: [5, 5, 10, 10, 10, 10, 5, 10, 10, 10, 10],
      share: { 火: 0.5, 电: 0.5 },
      buff: { player: { hit: 0.5 }, enemy: { hit: 0.5 } }
    },
	{
      id: 8,
      name: '猫法师-见习级',
      dps: 500,
      resistance: [10, 10, 20, 20, 20, 20, 10, 20, 20, 20, 20],
      share: { 火: 0.25, 电: 0.25, 风: 0.25, 寒: 0.25 },
      buff: { player: { hit: 0.5 }, enemy: { hit: 0.5 } }
    },
    {
      id: 50,
      name: '乌贼',
      dps: 10000,
      resistance: [200, 50, 80, 80, 80, 100, 200, 150, 50, 100, 100],
      share: { 水: 0.4, 暗: 0.3, 无: 0.3 },
      buff: { player: { hit: 0.3 }, enemy: { hit: 0.5 } }
    },
	{
      id: 99,
      name: '木桩',
      dps: 1,
      resistance: [100000, 100000, 100000, 100000, 100000, 100000, 100000, 100000, 100000, 100000, 100000],
      share: { 无: 1 },
      buff: { player: {}, enemy: {} }
    },
    {
      id: 100,
      name: '黑袍1',
      dps: 999999,
      resistance: [100000, 100000, 100000, 100000, 100000, 100000, 100000, 100000, 100000, 100000, 100000],
      share: { 无: 1 },
      buff: { player: { hit: 0.1 }, enemy: { hit: 0.5 } }
    }
  ];

  G.ENEMIES = ENEMIES;
  G.ENEMY_BY_ID = ENEMIES.reduce(function (m, e) { m[e.id] = e; return m; }, {});

})(typeof window !== 'undefined' ? window : globalThis);
