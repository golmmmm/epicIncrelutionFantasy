/* ============================================================
 * 技能表
 *
 * element   与 ELEMENTS 下标一致（表里的元素类别补 0 后即此值）
 * combat    true = 可战斗技能（可装进战斗预设），false = 不可战斗
 * power     威力，下标 0 对应 Lv.1，长度即最高等级
 * cost      升到下一级需要的 AP，下标 0 = Lv.1→2，长度 = power.length - 1
 * share     伤害来源占比，默认 100% 纯元素；跟随武器时填写混合占比
 * milestone 等级里程碑：lv 到账时生效
 *   effects 里的 type：
 *     actionEfficiency  行动效率乘数（elements: 'all' 或元素名数组）
 *     hit               我方命中率乘数（全局）
 *     damageTaken       战斗受伤乘数
 *     damage            战斗伤害乘数
 *     healPerSec        每秒回血；combat:true 表示只在面对敌人的行动里生效
 *     condenseLevel     该元素凝聚行动的产出等级（可高于 3，未写默认 1）
 *     elementCap        指定元素、指定等级的储存上限（value；未写默认 BAL.ELEMENT_CAP）
 *     activeSkillPower  所有主动技能威力乘数（不含被动生效攻击）
 *     enemyHit / enemyDamage  敌方命中 / 伤害乘数；whenEquipped:true 只在用该技能的战斗行动期间生效
 *     passiveAttack     任意战斗行动时附加的被动攻击（element / power / share）
 *     martialShare      武器元素技能的占比（weapon / none 两项）
 *     battleGold        每次完成战斗行动（kind 5 / 6）额外获得的金币，多里程碑累加
 *     elementResistance 指定元素抗性加成（element / value），多里程碑累加
 *
 * 注意：里程碑等级已按「初始 0 级」的写法整体 +1，与 Lv.1 起的等级轴对齐。
 * desc 是技能简介，只会显示在死亡后的技能调整界面；里程碑改名时用 milestones[].desc 覆盖。
 * ============================================================ */
(function (G) {
  'use strict';

  var SKILLS = [
    {
      id: 1,
      element: '不定',
      combat: true,
      weaponElement: true, // 主动技能的元素与占比跟随装备武器的元素
      name: '偷袭',
      desc: '武元素技能，随着武器的变化而变化，必须要武器',
      power: [3, 4, 6, 9, 12, 16, 20],
      cost: [50, 500, 1000, 5000, 20000, 100000],
      share: null,
      milestones: [
        {
          lv: 3,
          rename: '突袭',
          desc: '进阶的武元素技能，随着武器的变化而变化，必须要武器',
          text: '更名为「突袭」',
          effects: null
        },
        {
          lv: 5,
          rename: '刃锋突袭',
          desc: '强力的武元素技能，随着武器的变化而变化，必须要武器',
          text: '更名为「刃锋突袭」，所有主动技能威力 ×1.1（不含被动生效攻击）',
          effects: [{ type: 'activeSkillPower', mult: 1.1 }]
        },
        {
          lv: 7,
          text: '潜能释放，该技能的占比变为装备元素的150%与无元素的-50%',
          effects: [{ type: 'martialShare', weapon: 1.5, none: -0.5 }]
        }
      ]
    },
	{
      id: 2,
      element: '风',
      combat: true,
      name: '风斩击',
      desc: '风元素技能',
      power: [3, 4, 6, 9, 12, 16, 20],
      cost: [50, 500, 1000, 5000, 20000, 100000],
      share: { 风: 1 },
      milestones: [
        {
          lv: 3,
          rename: '风连斩',
          desc: '进阶的风元素技能，随时降低敌人的攻击力',
          text: '更名为「风连斩」，战斗时受伤 ×0.9',
          effects: [{ type: 'damageTaken', mult: 0.9 }]
        },
        {
          lv: 5,
          rename: '龙卷狂怒',
          desc: '强大的风元素技能，使用时会额外降低敌人攻击力',
          text: '更名为「龙卷狂怒」，使用该技能的战斗行动期间敌人输出减半',
          effects: [{ type: 'enemyDamage', mult: 0.5, whenEquipped: true }]
        },
        {
          lv: 7,
          text: '任意战斗行动时，被动附加攻击（元素：100%风，威力：1）',
          effects: [{ type: 'passiveAttack', element: '风', power: 1, share: 1 }]
        }
      ]
    },
	{
      id: 3,
      element: '水',
      combat: true,
      name: '水斩击',
      desc: '水元素技能',
      power: [3, 4, 6, 9, 13, 17.5, 22],
      cost: [50, 500, 1000, 5000, 20000, 100000],
      share: { 水: 1 },
      milestones: [
        {
          lv: 3,
          rename: '水连斩',
          desc: '进阶的水元素技能，战斗时降低敌方命中',
          text: '更名为「水连斩」，敌方命中率 ×0.9',
          effects: [{ type: 'enemyHit', mult: 0.9 }]
        },
        {
          lv: 5,
          rename: '水灵旋风',
          desc: '强大的水元素技能，使用时可额外降低敌方命中',
          text: '更名为「水灵旋风」，使用该技能的战斗行动期间敌方命中减半',
          effects: [{ type: 'enemyHit', mult: 0.5, whenEquipped: true }]
        },
        {
          lv: 7,
          text: '任意战斗行动时，被动附加攻击（元素：100%水，威力：1）',
          effects: [{ type: 'passiveAttack', element: '水', power: 1, share: 1 }]
        }
      ]
    },
    {
      id: 100,
      element: '无',
      combat: false,
      name: '再来一次',
      desc: '同一时间多次行动的秘诀',
      power: [0, 0, 0, 0, 0],
      cost: [10, 500, 10000, 300000],
      share: null,
      milestones: [
        {
			lv: 2,
			text: '全部行动的效率 ×1.05',
			effects: [{ type: 'actionEfficiency', elements: 'all', mult: 1.05 }]
		},
        {
			lv: 3,
			text: '全部行动的效率 ×1.05',
			effects: [{ type: 'actionEfficiency', elements: 'all', mult: 1.05 }]
		},
        {
			lv: 4,
			text: '全部行动的效率 ×1.05',
			effects: [{ type: 'actionEfficiency', elements: 'all', mult: 1.05 }]
		},
        {
			lv: 5,
			text: '全部行动的效率 ×1.05',
			effects: [{ type: 'actionEfficiency', elements: 'all', mult: 1.05 }]
		}
      ]
    },
    {
      id: 101,
      element: '无',
      combat: false,
      name: '治疗',
      desc: '初级回血技能',
      power: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      cost: [20, 50, 100, 1000, 2000, 5000, 10000, 15000, 30000, 50000, 100000],
      share: null,
      milestones: [
		{
			lv: 1,
			text: '初始增加0.1生命恢复',
			effects: [{ type: 'healPerSec', value: 0.1 }]
		},
        {
			lv: 2,
			text: '初始增加0.2生命恢复',
			effects: [{ type: 'healPerSec', value: 0.2 }]
		},
        {
			lv: 3,
			text: '处于战斗时，增加2生命恢复',
			effects: [{ type: 'healPerSec', value: 2, combat: true }]
		},
        {
			lv: 4,
			rename: '愈疗',
			desc: '进阶回血技能',
			text: '初始增加0.5生命恢复',
			effects: [{ type: 'healPerSec', value: 0.5 }]
		}
      ]
    },
	{
      id: 102,
      element: '无',
      combat: false,
      name: '愤怒',
      desc: '竟然不怕水和寒了',
      power: [0, 0, 0, 0, 0],
      cost: [100, 500, 2000, 10000],
      share: null,
      milestones: [
	    {
          lv: 1,
          text: '所有主动技能威力 ×1.05（不含被动生效攻击）',
          effects: [{ type: 'activeSkillPower', mult: 1.05 }]
        },
		{
          lv: 2,
          text: '所有主动技能威力 ×1.05（不含被动生效攻击）',
          effects: [{ type: 'activeSkillPower', mult: 1.05 }]
        },
		{
          lv: 3,
          text: '命中率 ×1.1',
          effects: [{ type: 'hit', mult: 1.1 }]
        },
		{
          lv: 4,
          text: '命中率 ×1.1',
          effects: [{ type: 'hit', mult: 1.1 }]
        },
		{
          lv: 5,
          text: '全部行动的效率 ×1.05',
          effects: [{ type: 'actionEfficiency', elements: 'all', mult: 1.05 }]
        }
	  ]
    },
	{
      id: 103,
      element: '无',
      combat: false,
      name: '偷窃',
      desc: '发家致富',
      power: [0, 0, 0, 0, 0],
      cost: [100, 500, 2000, 10000],
      share: null,
      milestones: [
	    {
          lv: 1,
          text: '任意战斗结束时，额外获得2金币',
          effects: [{ type: 'battleGold', value: 2 }]
        },
		{
          lv: 2,
          text: '任意战斗结束时，额外获得3金币',
          effects: [{ type: 'battleGold', value: 3 }]
        },
		{
          lv: 3,
          text: '任意战斗结束时，额外获得5金币',
          effects: [{ type: 'battleGold', value: 5 }]
        },
		{
          lv: 4,
          text: '任意战斗结束时，额外获得10金币',
          effects: [{ type: 'battleGold', value: 10 }]
        },
		{
          lv: 5,
          text: '任意战斗结束时，额外获得20金币',
          effects: [{ type: 'battleGold', value: 20 }]
        }
	  ]
    },
	{
      id: 110, 
      element: '火',
      combat: false,
      name: '元素抵抗——火',
      desc: '大幅提升对火的抗性',
      power: [0, 0, 0, 0, 0, 0, 0, 0, 0],
      cost: [100, 500, 2000, 5000, 10000, 20000, 50000, 100000],
      share: null,
      milestones: [
        {
          lv: 1,
          text: '增加1点火元素抗性',
          effects: [{ type: 'elementResistance', element: '火', value: 1 }]
        },
		{
          lv: 2,
          text: '增加2点火元素抗性',
          effects: [{ type: 'elementResistance', element: '火', value: 2 }]
        },
		{
          lv: 3,
          text: '增加3点火元素抗性',
          effects: [{ type: 'elementResistance', element: '火', value: 3 }]
        },
		{
          lv: 4,
          text: '增加5点火元素抗性',
          effects: [{ type: 'elementResistance', element: '火', value: 5 }]
        },
		{
          lv: 5,
          text: '增加8点火元素抗性',
          effects: [{ type: 'elementResistance', element: '火', value: 8 }]
        },
		{
          lv: 6,
          text: '增加13点火元素抗性',
          effects: [{ type: 'elementResistance', element: '火', value: 13 }]
        },
		{
          lv: 7,
          text: '增加21点火元素抗性',
          effects: [{ type: 'elementResistance', element: '火', value: 21 }]
        },
		{
          lv: 8,
          text: '增加34点火元素抗性',
          effects: [{ type: 'elementResistance', element: '火', value: 34 }]
        },
		{
          lv: 9,
          text: '增加55点火元素抗性',
          effects: [{ type: 'elementResistance', element: '火', value: 55 }]
        }
    ]
    },
	{
      id: 111, 
      element: '电',
      combat: false,
      name: '元素抵抗——电',
      desc: '大幅提升对电的抗性',
      power: [0, 0, 0, 0, 0, 0, 0, 0, 0],
      cost: [100, 500, 2000, 5000, 10000, 20000, 50000, 100000],
      share: null,
      milestones: [
        {
          lv: 1,
          text: '增加1点电元素抗性',
          effects: [{ type: 'elementResistance', element: '电', value: 1 }]
        },
		{
          lv: 2,
          text: '增加2点电元素抗性',
          effects: [{ type: 'elementResistance', element: '电', value: 2 }]
        },
		{
          lv: 3,
          text: '增加3点电元素抗性',
          effects: [{ type: 'elementResistance', element: '电', value: 3 }]
        },
		{
          lv: 4,
          text: '增加5点电元素抗性',
          effects: [{ type: 'elementResistance', element: '电', value: 5 }]
        },
		{
          lv: 5,
          text: '增加8点电元素抗性',
          effects: [{ type: 'elementResistance', element: '电', value: 8 }]
        },
		{
          lv: 6,
          text: '增加13点电元素抗性',
          effects: [{ type: 'elementResistance', element: '电', value: 13 }]
        },
		{
          lv: 7,
          text: '增加21点电元素抗性',
          effects: [{ type: 'elementResistance', element: '电', value: 21 }]
        },
		{
          lv: 8,
          text: '增加34点电元素抗性',
          effects: [{ type: 'elementResistance', element: '电', value: 34 }]
        },
		{
          lv: 9,
          text: '增加55点电元素抗性',
          effects: [{ type: 'elementResistance', element: '电', value: 55 }]
        }
    ]
    },
	{
      id: 121, //未完成
      element: '无',
      combat: false,
      name: '略',
      desc: '略',
      power: [0, 0, 0],
      cost: [100, 500],
      share: null,
      milestones: {
          lv: 3,
          text: '无视该里程碑',
          effects: [
            { type: 'actionEfficiency', elements: ['水', '无'], mult: 1.25 },
            { type: 'damageTaken', mult: 0.9 }
          ]
        }
    },
	{
      id: 207,
      element: '风',
      combat: false,
      name: '戏法——风',
      desc: '对风的领悟',
      power: [0, 0, 0, 0, 0],
      cost: [1, 1, 1, 1],  //方便测试
      share: null,
      milestones: [
        {
          lv: 2,
          text: '行动中凝结风元素时，风元素储存上限变为50',
          effects: [{ type: 'elementCap', element: '风', level: 1, value: 50 }]
        },
        {
          lv: 3,
          text: '行动中凝结的风元素等级提升至2，风元素储存上限回到10',
          effects: [{ type: 'condenseLevel', element: '风', level: 2 }]
        },
        {
          lv: 4,
          text: '行动中凝结风元素时，风元素储存上限变为50',
          effects: [{ type: 'elementCap', element: '风', level: 2, value: 50 }]
        },
        {
          lv: 5,
          text: '行动中凝结的风元素等级提升至3，风元素储存上限回到10',
          effects: [{ type: 'condenseLevel', element: '风', level: 3 }]
        }
      ]
    }
  ];

  SKILLS.forEach(function (s) {
    if (!Array.isArray(s.milestones)) {
      s.milestones = s.milestones ? [s.milestones] : [];
    }
    s.baseLevel = 1;
    s.maxLevel = s.power.length;
    s.key = 'skill-' + s.id;
  });

  G.SKILLS = SKILLS;
  G.SKILL_BY_ID = SKILLS.reduce(function (m, s) { m[s.id] = s; return m; }, {});

  // 当前等级下的名称（里程碑可能改名）
  G.skillNameAt = function (skill, level) {
    var name = skill.name;
    skill.milestones.forEach(function (ms) {
      if (ms.rename && level >= ms.lv) name = ms.rename;
    });
    return name;
  };

  // 当前等级下的简介（里程碑改名时可能换一份）
  G.skillDescAt = function (skill, level) {
    var desc = skill.desc || '';
    skill.milestones.forEach(function (ms) {
      if (ms.desc && level >= ms.lv) desc = ms.desc;
    });
    return desc;
  };

  // 到下一级要多少 AP；已满级返回 null
  G.skillCost = function (skill, level) {
    var idx = level - skill.baseLevel;
    return idx < skill.cost.length ? skill.cost[idx] : null;
  };

  // 当前威力
  G.skillPower = function (skill, level) {
    var idx = level - skill.baseLevel;
    return idx >= 0 && idx < skill.power.length ? skill.power[idx] : 0;
  };

})(typeof window !== 'undefined' ? window : globalThis);
