/* ============================================================
 * 行动表
 *
 * kind      1 凝聚元素 / 2 重复行动 / 3 建造（跨区域保留） / 4 当前区域 / 5 当前区域战斗 / 6 重复战斗
 * element   行动元素，名称与 ELEMENTS 一致；'不定' = 进行时取装备技能的元素（技能也不定则为「无」）
 * id        类别内的序号，排序用；key = (kind*100 + 元素编号) + '-' + id
 *            （不定 = 11，例如 511-115；之后统一用 id 指代事件，重名不怕冲突）
 * limit     本轮回最多能完成的次数，-1 = 无限；剩余次数归零后不再显示、不能进行
 * progress  主线进度区间 [from, to]，进度落在区间内时该行动可见
 * subLine   支线 id；不同支线用不同 id，互不混淆
 * subReq    该支线的进度要求：主线在区间内且这条支线进度 >= subReq 时可见（不写 = 0）
 * desc      悬浮时显示的简短动机说明（凝聚类不写）
 * amount    行动量（总量）；每秒推进「对应元素效率」（kind 5 / 6 用战斗公式推进）
 *           1 类凝聚行动写成按元素等级索引的数组：Lv.N 取 amount[N-1]，未填到的等级沿用最后一项；其他类别仍是数字
 * cost      每次推进消耗的材料；元素写 { amount, level }（level 从 1 起），物品用 'item:<物品id>': 数量，金币写 gold，已有武器写 weapon: 武器id，null = 免费
 * autoReq   自动化所需「该行动元素的云等级」，amount大于100时，大致等级为int(ln(amount/50+1)*5.05)*10，该公式仅供参考，不要全部套用
 *           不定元素不看云等级，见 id 115 的特殊规则
 * enemy     非 null 时，行动期间面对该 id 的敌怪（按敌怪 dps 掉血 / 回血）
 * effect    每次完成的奖励，写一个对象或对象数组（主线进度 / AP / 物品 / 回血 / buff 都放这里）
 *             { type:'gain' | 'healPerSec' | 'decayMult' | 'mainProgress' | 'item' | 'ap' | 'storyOnly' }
 *             { type:'subProgress', line:'slimetwo', value:1 }                 支线进度（按支线 id 记）
 *             { type:'actionEfficiency', elements:'all' | ['水'], mult }   行动效率 buff
 *             { type:'damageTaken', mult }                                  受到伤害 buff
 *             { type:'damage', mult } / { type:'enemyHit', mult }           战斗增伤 / 敌方命中修正
 *             { type:'activeSkillPower', mult }                             主动技能威力（不含被动攻击）
 *             { type:'storedHealth', maxHealthPercent, value }              按当前生命上限比例 + 固定值增加存储生命
 *             { type:'convertActionHeal', multiplier }                      行动回血归零，按其倍数转为存储生命
 *             { type:'healthLoss', value }                                  完成时一次性损失生命（优先当前生命，其次存储生命）
 *             { type:'death' }                                              完成时致死
 *             { gold: 50 }                                                  金币奖励（记入本轮回总增减）
 * exclusive 互斥组：进行其中一个时，同组其他行动不能开始；本轮回完成过同组分支后，其他分支也不能再开始 / 入队 / 继续执行
 * firstDrop 首次完成的额外奖励（AP / 金币 / 武器 / 技能；一个对象或对象数组）
 * story     完成后显示的文案
 * ============================================================ */
(function (G) {
  'use strict';

  // 行动元素编号：0=火 … 10=无，11=不定（不属于抗性数组）
  var ACTION_ELEMENT_INDEX = {};
  Object.keys(G.ELEMENT_INDEX).forEach(function (k) { ACTION_ELEMENT_INDEX[k] = G.ELEMENT_INDEX[k]; });
  ACTION_ELEMENT_INDEX['不定'] = 11;

  var ACTIONS = [
    {
      kind: 4, element: '无', id: 100,
      name: '开局',
      limit: 1, progress: [0, 0], amount: 0, cost: null, autoReq: 0,
      desc: '',
      effect: null,               // 开局无效果：它是自动完成的第一个事件，完成文案就是开场白
      firstDrop: null,
      story: '没腿每天过着满世界乱跑和翻垃圾桶玩的日子。某天，没腿发现自己开始无缘无故损失生命值了，迷惑中意识到自己需要做些什么。这股生命流逝之力似乎是不断加重扫描，每次发现没腿时便会造成伤害'
    },

    /* ---------- 1 凝聚元素（占位元素 999） ---------- */
    { kind: 1, element: '火', id: 0, name: '火元素凝聚', limit: -1, progress: [14, 999], amount: [5, 1000], cost: null, autoReq: 50, effect: { type: 'gain', element: '火', amount: 1 }, firstDrop: null, story: null },
    { kind: 1, element: '电', id: 1, name: '电元素凝聚', limit: -1, progress: [11, 999], amount: [5, 1000], cost: null, autoReq: 50, effect: { type: 'gain', element: '电', amount: 1 }, firstDrop: null, story: null },
    { kind: 1, element: '寒', id: 2, name: '寒元素凝聚', limit: -1, progress: [100, 100], amount: [5, 1000], cost: null, autoReq: 50, effect: { type: 'gain', element: '寒', amount: 1 }, firstDrop: null, story: null },
    { kind: 1, element: '地', id: 3, name: '地元素凝聚', limit: -1, progress: [9, 999], amount: [5, 1000], cost: null, autoReq: 50, effect: { type: 'gain', element: '地', amount: 1 }, firstDrop: null, story: null },
    { kind: 1, element: '木', id: 4, name: '木元素凝聚', limit: -1, progress: [3, 999], amount: [5, 1000], cost: null, autoReq: 50, effect: { type: 'gain', element: '木', amount: 1 }, firstDrop: null, story: null },
    { kind: 1, element: '爆', id: 5, name: '爆元素凝聚', limit: -1, progress: [100, 100], amount: [5, 1000], cost: null, autoReq: 50, effect: { type: 'gain', element: '爆', amount: 1 }, firstDrop: null, story: null },
    { kind: 1, element: '水', id: 6, name: '水元素凝聚', limit: -1, progress: [0, 999], amount: [5, 1000], cost: null, autoReq: 50, effect: { type: 'gain', element: '水', amount: 1 }, firstDrop: null, story: null },
    { kind: 1, element: '风', id: 7, name: '风元素凝聚', limit: -1, progress: [0, 999], amount: [5, 1000], cost: null, autoReq: 50, effect: { type: 'gain', element: '风', amount: 1 }, firstDrop: null, story: null },
    { kind: 1, element: '圣', id: 8, name: '圣元素凝聚', limit: -1, progress: [1, 999], amount: [5, 1000], cost: null, autoReq: 50, effect: { type: 'gain', element: '圣', amount: 1 }, firstDrop: null, story: null },
    { kind: 1, element: '暗', id: 9, name: '暗元素凝聚', limit: -1, progress: [5, 999], amount: [5, 1000], cost: null, autoReq: 50, effect: { type: 'gain', element: '暗', amount: 1 }, firstDrop: null, story: null },

    /* ---------- 2 重复行动 ---------- */
    {
      kind: 2, element: '圣', id: 108,
      name: '寻找土偶',
      limit: 5, progress: [3, 4], amount: 10, cost: { 圣: { amount: 10, level: 1 } }, autoReq: 50,
      desc: '怎么又搞丢了',
      effect: { type: 'item', item: 1, amount: 1 },
      firstDrop: null, story: null
    },
	{
      kind: 2, element: '暗', id: 120,
      name: '掰南瓜',
      limit: 5, progress: [5, 6], amount: 10, cost: { 木: { amount: 10, level: 1 } }, autoReq: 50,
      desc: '应急食物',
      effect: { type: 'storedHealth', maxHealthPercent: 2, value: 150 },
      firstDrop: null, story: null
    },
	{
      kind: 2, element: '无', id: 134,
      name: '购买南瓜',
      limit: 5, progress: [8, 8], amount: 1, cost: { gold : 50 }, autoReq: 1,
      desc: '应急食物。**shift+左键可以只进行一次**',
      effect: { type: 'storedHealth', maxHealthPercent: 2, value: 150 },
      firstDrop: null, story: null
    },

    /* ---------- 3 建造 ---------- */
    {
      kind: 3, element: '风', id: 101,
      name: '吹去身上的灰',
      limit: 1, progress: [0, 4], amount: 10, cost: { 风: { amount: 10, level: 1 } }, autoReq: 50,
      desc: '抵抗生命流逝的第一次尝试',
      effect: { type: 'healPerSec', value: 1 },
      firstDrop: null, story: null
    },
    {
      kind: 3, element: '无', id: 102,
      name: '整理小窝',
      limit: 1, progress: [0, 2], amount: 50, cost: { 水: { amount: 20, level: 1 } }, autoReq: 50,
      desc: '金窝银窝不如自己的猫窝',
      effect: { type: 'decayMult', value: 0.5 },
      firstDrop: null, story: null
    },
    {
      kind: 3, element: '圣', id: 107,
      name: '寻找四叶草',
      limit: 1, progress: [1, 4], amount: 10, cost: { 圣: { amount: 5, level: 1 } }, autoReq: 50,
      desc: '石头不见了',
      effect: { type: 'damageTaken', mult: 0.95 },
      firstDrop: null, story: null
    },
    {
      kind: 3, element: '无', id: 109,
      name: '交付土偶',
      limit: 1, progress: [3, 4], amount: 300, cost: { 'item:1': 5 }, autoReq: 120,
      desc: '不知道还有没有下次',
      effect: null,
      firstDrop: { skill: 100 },   //再来一次
      story: null
    },
    {
      kind: 3, element: '木', id: 110,
      name: '合成木桶',
      limit: 1, progress: [3, 4], amount: 150, cost: { 木: { amount: 30, level: 1 } }, autoReq: 70,
      subLine: 'slimetwo', subReq: 0,
      desc: '引诱史莱姆兔的第一步',
      effect: { type: 'subProgress', line: 'slimetwo', value: 1 },
      firstDrop: null, story: null
    },
    {
      kind: 3, element: '水', id: 111,
      name: '向桶中加水',
      limit: 1, progress: [3, 4], amount: 50, cost: { 水: { amount: 20, level: 1 } }, autoReq: 50,
      subLine: 'slimetwo', subReq: 1,
      desc: '史莱姆兔喜欢在水中',
      effect: { type: 'subProgress', line: 'slimetwo', value: 1 },
      firstDrop: null, story: null
    },
    {
      kind: 3, element: '圣', id: 112,
      name: '吸引史莱姆兔',
      limit: 1, progress: [3, 4], amount: 50, cost: { 圣: { amount: 10, level: 1 } }, autoReq: 50,
      subLine: 'slimetwo', subReq: 2,
      desc: '来的好像是东边那只',
	  exclusive: 'slimetwo',
      effect: { type: 'subProgress', line: 'slimetwo', value: 1 },
      firstDrop: null, story: null
    },
    {
      kind: 3, element: '无', id: 114,
      name: '翻找出钢圆盾',
      limit: 1, progress: [3, 4], amount: 150, cost: { 圣: { amount: 30, level: 1 } }, autoReq: 70,
      desc: '最开始的武器',
      effect: { weapon: 1 },
      firstDrop: null,
      story: null
    },
	{
      kind: 3, element: '木', id: 118,
      name: '用灌木叶伪装自己',
      limit: 1, progress: [4, 4], amount: 50, cost: null, autoReq: 50,
      desc: '万一搜索真的是靠视觉呢？',
      effect: { type: 'healPerSec', value: 2 },
      firstDrop: null,
      story: null
    },
	{
      kind: 3, element: '木', id: 119,
      name: '拔芜菁',
      limit: 1, progress: [5, 6], amount: 10000, cost: null, autoReq: 250,
      desc: '如果找到安娜，可以把芜菁喂给她',
      effect: { type: 'subProgress', line: 'anna1', value: 1 },
      firstDrop: null, story: null
    },
	{
      kind: 3, element: '无', id: 124,
      name: '购买啤酒/可乐',
      limit: 1, progress: [8, 9], amount: 1, cost: { gold : 200 }, autoReq: 1,
      desc: '如果有需要武力的情况，购买一些饮料是好选择。**花费的金币是永久消耗，但行动只生效一个轮回**',
      effect: { type: 'damage', mult: 1.5 },
      firstDrop: null, story: null
    },
	{
      kind: 3, element: '无', id: 125,
      name: '购买能量饮料',
      limit: 1, progress: [8, 9], amount: 1, cost: { gold : 100 }, autoReq: 1,
      desc: '如果有攻击下求生的情况，购买一些饮料是好选择。**花费的金币是永久消耗，但行动只生效一个轮回**',
      effect: { type: 'enemyHit', mult: 0.7 },
      firstDrop: null, story: null
    },
	{
      kind: 3, element: '无', id: 126,
      name: '购买咖啡',
      limit: 1, progress: [9, 10], amount: 1, cost: { gold : 500 }, autoReq: 1,
      desc: '咖啡太珍贵了！能使没腿多一条命，但谁来喂没腿？',
      effect: { type: 'item', item: 2, amount: 1 },
      firstDrop: null, story: null
    },
	{
      kind: 3, element: '暗', id: 142,
      name: '搜刮补品',
      limit: 1, progress: [14, 15], amount: 500, cost: { 风: { amount: 200, level: 1 } }, autoReq: 120,
      desc: '各类补品都吃一点，多搜刮几遍',
      effect: { type: 'actionEfficiency', elements: 'all', mult: 1.1 },
      firstDrop: null, story: null
    },
	{
      kind: 3, element: '地', id: 143,
      name: '搜寻武器',
      limit: 1, progress: [14, 15], amount: 500, cost: { 木: { amount: 200, level: 1 } }, autoReq: 120,
      desc: '找一颗十年孤竹做叶盾',
      effect: { weapon: 4 },
      firstDrop: null, story: null
    },
	{
      kind: 3, element: '电', id: 144,
      name: '请猫法师整容',
      limit: 1, progress: [14, 15], amount: 500, cost: { 火: { amount: 50, level: 1 } }, autoReq: 120,
      desc: '遮掩自身的行踪，用毁容的方式',
      effect: { type: 'healPerSec', value: 10 },
      firstDrop: null, story: null
    },
	{
      kind: 3, element: '无', id: 130,
      name: '购买补品',
      limit: 1, progress: [9, 9], amount: 1, cost: { gold : 5000 }, autoReq: 1,
      desc: '提升所有行动的效率。',
      effect: { type: 'actionEfficiency', elements: 'all', mult: 1.25 },
      firstDrop: null, story: null
    },
	{
      kind: 3, element: '无', id: 132,
      name: '偷NPC的钱包',
      limit: 1, progress: [7, 8], amount: 100, cost: { 暗: { amount: 20, level: 1 } }, autoReq: 50,
      desc: '怎么能叫偷呢？整个游戏都是我的',
      effect: [
        { gold: 100 },
        { type: 'healthLoss', value: 500 }
      ],
      firstDrop: { skill: 103 },   //偷窃
	  story: null
    },
	{
      kind: 3, element: '无', id: 133,
      name: '升级钢圆盾',
      limit: 1, progress: [8, 8], amount: 1, cost: { weapon : 1 , gold : 5000 }, autoReq: 1,
      desc: '大幅增强钢圆盾的性能',
      effect: { weapon : 2 },
      firstDrop: null, story: null
    },
	{
      kind: 3, element: '木', id: 137,
      name: '分辨蘑菇',
      limit: 1, progress: [11, 13], amount: 10000, cost: null, autoReq: 250,
      desc: '如果找到兰斯，可以把蘑菇喂给他',
      effect: { type: 'subProgress', line: 'lanc1', value: 1 },
      firstDrop: null, story: null
    },
	{
      kind: 3, element: '无', id: 9999,
      name: '测试用',
      limit: 1, progress: [999, 999], amount: 1, cost: null, autoReq: 9999,
      desc: '略',
      effect: { type: 'ap', value: 10000 },
      firstDrop: { skill: 207 },   //要测试的技能
      story: null
    },

    /* ---------- 4 当前区域 ---------- */
    {
      kind: 4, element: '无', id: 103,
      name: '去杰瑞家附近',
      limit: 1, progress: [0, 0], amount: 20, cost: null, autoReq: 50,
      desc: '去邻居家看看',
      effect: { type: 'mainProgress', value: 1 },   // 0→1
      firstDrop: null,
      story: '马特原本的房子西侧有一位和善的邻居，他每天都在钓鱼，可惜这个世界的鱼只存在于文案和地图背景中，对没腿没有帮助。他有手机，能看到最新消息，不妨找他问问。希望港的水面很平静，没腿想要玩一玩。'
    },
    {
      kind: 4, element: '无', id: 104,
      name: '与杰瑞交流',
      limit: 1, progress: [1, 1], amount: 30, cost: null, autoReq: 50,
      desc: '了解北部发什么了什么',
      effect: [                                      // 1→2
        { type: 'mainProgress', value: 1 },
        { type: 'actionEfficiency', elements: 'all', mult: 1.02 }
      ],
      firstDrop: null,
      story: '“北部？似乎有很奇怪的动静，好像是大画廊那边来了一伙不速之客，而且不是马特。”没腿认为这或许跟自己的异状有关，顺便蹭了一顿饭团。'
    },
    {
      kind: 4, element: '无', id: 105,
      name: '向北前进',
      limit: 1, progress: [2, 2], amount: 50, cost: null, autoReq: 50,
      desc: '千里之行。**该行动完成后，没腿将无法整理猫窝**',
      effect: { type: 'mainProgress', value: 1 },   // 2→3
      firstDrop: null,
      story: '进入雨林，没腿又看到了那几个NPC，之前交过土偶的NPC又找不到土偶了，让人怀疑ta到底看了多少集朵拉。此地也适合木元素发挥，没腿可以做个桶养史莱姆兔。但没腿想继续前进时，有一丛灌木拦住了没腿，它是活的！装备上钢圆盾可能会好打一些，但钢圆盾太久没用，有点锈迹斑斑。'
    },
    {
      kind: 4, element: '风', id: 106,
      name: '向水面吹气玩',
      limit: 1, progress: [1, 4], amount: 300, cost: null, autoReq: 100,
      desc: '喵呜？',
      effect: null,
      firstDrop: { skill: 2 },    //风斩
      story: '突然，一条鱼跃出水面，没腿也一跃而起。'
    },
    {
      kind: 4, element: '圣', id: 113,
      name: '与史莱姆兔互动',
      limit: 1, progress: [3, 4], amount: 300, cost: null, autoReq: 100,
      subLine: 'slimetwo', subReq: 3,
      desc: '鼠标狂点/空格狂摁',
      enemy: 0,
      effect: { type: 'decayMult', value: 0.5 },
      firstDrop: { skill: 101 },   //治疗
      story: '史莱姆兔玩累了。'
    },
    {
      kind: 4, element: '无', id: 116,
      name: '继续向北',
      limit: 1, progress: [4, 4], amount: 200, cost: null, autoReq: 80,
      desc: '继续前进。**该行动完成后，没腿将无法进行当前行动**',
      exclusive: 'route',
      effect: { type: 'mainProgress', value: 1 },   // 4→5
      firstDrop: null,
      story: '两头羊依然在顶仙人掌。没腿记得这里有个叫杰克的NPC，但四下环顾依然没找到。既然没人，或许还能顺点酒水和蔬菜。巨石又堵上了路，反向拉开需要极大的力气。东侧的邪教徒更加活跃了，最好不要从那边走。'
    },
    {
      kind: 4, element: '无', id: 117,
      name: '先向东',
      limit: 1, progress: [4, 4], amount: 200, cost: null, autoReq: 80,
      desc: '也许先去升级一下装备更好，但路上多半不会太平。**该行动完成后，没腿将无法进行当前行动**',
      exclusive: 'route',
      effect: { type: 'mainProgress', value: 3 },   // 4→7
      firstDrop: null,
      story: '没腿快要到装备店时，被成群的泥土巨石拦住了。或许，想起来其他的攻击方式后再来这边更好？'
    },
	{
      kind: 4, element: '水', id: 121,
      name: '调酒',
      limit: 1, progress: [5, 5], amount: 1000, cost: { 水: { amount: 20, level: 1 }, 风: { amount: 20, level: 1 }, 圣: { amount: 20, level: 1 }, 暗: { amount: 20, level: 1 } }, autoReq: 150,
      desc: '不如改名为酿造药水',
      effect: [
        { type: 'mainProgress', value: 1 },   //5→6
        { type: 'healPerSec', value: 3 }
		],
      firstDrop: null,
	  story: '地狱疣，啤酒，升攻本能，奇迹之光……可惜药效不够久，趁此机会快速拉开巨石'
    },
	{
      kind: 4, element: '无', id: 122,
      name: '拉开巨石',
      limit: 1, progress: [6, 6], amount: 50, cost: null, autoReq: 50,
      desc: '用尽喵吃酸奶的力气。**该行动完成后，没腿将无法进行当前行动**',
      effect: { type: 'mainProgress', value: 3 },   //6→9,7/8为另一分支的第一步
      firstDrop: null,
	  story: '拉开巨石，来到小集市。这里可以购买一些食物，哪怕是猫。没腿甚至有村庄英雄效果，可以打折。集市角落有许多虫，幸好不挡路。大画廊正门被一群奇怪的黑袍堵住了，翻墙进入是最好的选择，但这需要足够的技巧。'
    },
	{
      kind: 4, element: '风', id: 127,
      name: '跳入花园',
      limit: 1, progress: [9, 9], amount: 1000, cost: { 地: { amount: 20, level: 1 } }, autoReq: 150,
      desc: '从木材堆处翻进去。**该行动完成后，没腿将无法进行当前行动**',
      effect: { type: 'mainProgress', value: 1 },   //9→10
      firstDrop: { skill: 1 },   //偷袭，无属性主动
	  story: '进入了大画廊的花园，没腿看到四件黑袍，黑袍内部的轮廓根本不像是一个物种。不巧的是，这四位黑袍也看到了没腿。因为等级的差距，没腿根本没看清动作，攻击就到眼前。'
    },
	{
      kind: 4, element: '无', id: 129,
      name: '昏迷……',
      limit: 1, progress: [10, 10], amount: 10, cost: { 'item:2': 1 }, autoReq: 50,
      desc: '死亡时隐约听到了喵叫',
      effect: { type: 'mainProgress', value: 4 },   //10→14
      firstDrop: null,
	  story: '再次醒来时，没腿发现自己被扔进大画廊的猫战士队伍。其他猫表示一会把没腿带回猫王国，并给没腿挂上“sale”的标签。没腿到处看了看，发现整个大画廊被围的密不透风，最终还是要跟着这些猫走。'
    },
	{
      kind: 4, element: '圣', id: 135,
      name: '与史莱姆兔互动',
      limit: 1, progress: [8, 8], amount: 300, cost: null, autoReq: 100,
      desc: '鼠标狂点/空格狂摁',
	  exclusive: 'slimetwo',
      enemy: 0,
      effect: { type: 'decayMult', value: 0.5 },
      firstDrop: { skill: 101 },   //治疗
      story: '史莱姆兔玩累了。'
    },
	{
      kind: 4, element: '无', id: 136,
      name: '继续向北',
      limit: 1, progress: [8, 8], amount: 500, cost: null, autoReq: 120,
      desc: '风平浪静？**该行动完成后，没腿将无法进行当前行动**',
      effect: { type: 'mainProgress', value: 3 },   //8→11
      firstDrop: null,
	  story: '“喵？”一只披着黑袍的猫突然拦住了没腿，没腿试图反抗，但根本无力挣脱，索性跟着走。拦住没腿的猫很疑惑，按理来说没腿至少有35等才对，怎么会如此弱小，它猜测这个游戏可能要出6代了（最幻想），才会导致主角团实力重置。'
    },
	{
      kind: 4, element: '水', id: 138,
      name: '边聊边训练',
      limit: 1, progress: [11, 11], amount: 1000, cost: { 电: { amount: 20, level: 1 } }, autoReq: 150,
      desc: '黑袍猫表示现在的没腿太弱了，可能连活着回到猫王国都做不到',
      effect: [
		{ type: 'mainProgress', value: 1 },   //11→12
		{ type: 'storedHealth', maxHealthPercent: 10, value: 1000 }
	  ],
      firstDrop: { skill: 3 },    //水斩
	  story: '本来是让没腿掌握电+潮湿的组合技，但没腿只学会了水斩击。黑袍猫无奈，给没腿补了补生命值，并抓了几只泥土巨石来，好像是之前逃跑的那些。'
    },
	{
      kind: 4, element: '无', id: 140,
      name: '赶往大画廊',
      limit: 1, progress: [13, 13], amount: 500, cost: null, autoReq: 50,
      desc: '跟着黑袍猫进入大画廊，**该行动完成后，没腿将无法分辨蘑菇**',
	  enemy: 5,
      effect: { type: 'mainProgress', value: 1 },   //13→14
      firstDrop: null,
	  story: '防守大画廊的那位箭术了得，但为了应对大量黑袍而使用了箭雨，结果局势没有丝毫好转。没腿找到了猫咪的队伍，准备询问更多情况。'
    },
	{
      kind: 4, element: '无', id: 141,
      name: '向猫咪们询问常识',
      limit: 1, progress: [14, 14], amount: 2000, cost: null, autoReq: 180,
      desc: '劳务……哦不对喵呜',
      effect: [
		{ type: 'mainProgress', value: 1 }    //14→15
		],
      firstDrop: null,
	  story: '没腿了解到猫王国如今仍是政教合一的体系，只不过因为双猫神在上次降临（EBF4），猫咪们也备受鼓舞，如今正摩拳……总之做好了重回世界霸主的准备。它们这一分支是隶属于黑猫神下一位大主教的，不知为什么，这次竟然要和人类以及其他物种合作。'
    },
	{
      kind: 4, element: '无', id: 145,
      name: '跟猫咪们一起走',
      limit: 1, progress: [15, 15], amount: 10, cost: null, autoReq: 50,
      desc: '**该行动完成后，没腿将无法进行当前行动，且失去行动带来的恢复效果，但会获得其百倍血量**',
      effect: [
        { type: 'mainProgress', value: 1 },   //15→16
        { type: 'convertActionHeal', multiplier: 100 }
      ],
      firstDrop: { skill: 102 },   //愤怒
	  story: '突然，领头的猫忍者挥了挥刀，没腿被套进麻袋，所有对自己的伪装都失效了！没腿判定自己不可被捕捉后挣脱，发现自己不远处有一只史莱姆猫。猫咪和人类NPC乱成一团，混战难免有少量aoe伤害蹭到没腿。“即将引爆宇宙石碑，速速退场”'
    },
	{
      kind: 4, element: '无', id: 146,
      name: '触摸史莱姆猫',
      limit: 1, progress: [16, 16], amount: 100, cost: null, autoReq: 50,
      desc: '顶着混战余波！',
	  enemy: 6,
      effect: { type: 'mainProgress', value: 1 },   //16→17
      firstDrop: null,
	  story: '想到自家门口失踪的史莱姆猫，没腿……并没有想通什么。触摸史莱姆猫后，没腿看到到处都是漏洞的传送空间。如果不小心碰到，基本可以重开了。传送空间中仍然有黑袍与其他NPC的战斗。在你前往猫王国史莱姆猫的路上，被一只狗拦住了'
    },
	{
      kind: 4, element: '风', id: 148,
      name: '到达猫王国',
      limit: 1, progress: [18, 18], amount: 100, cost: null, autoReq: 50,
      desc: '**该行动完成后，没腿将无法进行当前行动，且失去行动带来的恢复效果，但会获得其百倍血量**',
	  enemy: 6,
      effect: [
        { type: 'mainProgress', value: 82 },   //18→100
		{ type: 'death' }   //暂时结束
      ],
      firstDrop: null,
	  story: '未完待续（第一章结束）'
    },

    /* ---------- 5xx 当前区域 · 战斗 ---------- */
    {
      kind: 5, element: '不定', id: 115,
      name: '战绿灌木丛',
      limit: 1, progress: [3, 3], amount: 150, cost: null, autoReq: 1,
      desc: '第一战。',
      enemy: 1,
      effect: [                                            
        { type: 'ap', value: 3 },
        { type: 'mainProgress', value: 1 },   // 3→4
        { gold: 50 }
      ],
      firstDrop: [{ ap: 30 }],
      story: '区区绿灌木丛，根本无法对没腿造成任何威胁。继续向北去大画廊呢，还是去东边买点材料？'
    },  
	{
      kind: 5, element: '不定', id: 128,
      name: '被迫迎战',
      limit: 10, progress: [10, 10], amount: 1919810, cost: null, autoReq: 1,
      desc: '只有更高等级才有战胜的可能',
      enemy: 100,
      effect: [                                            
        { type: 'ap', value: 200 },
        { type: 'mainProgress', value: 30 },   // 13→43
        { gold: 10000 },
        { type: 'death' }
      ],
      firstDrop: { ap: 5000 },
      story: '未完待续，目前不可能完成，除非作弊。'
    },
	{
      kind: 5, element: '不定', id: 131,
      name: '迎战泥土巨石',
      limit: 10, progress: [7, 7], amount: 300, cost: null, autoReq: 1,
      desc: '先干掉其中一个。**如果还在用风斩的话会很难打。**',
      enemy: 3,
      effect: [                                            
        { type: 'ap', value: 5 },
        { type: 'mainProgress', value: 1 },   // 7→8
        { gold: 100 }
      ],
      firstDrop: { ap: 50 },
      story: '解决了挡路的泥土巨石，剩下的也一哄而散。到达材料店，升装备的花费有点高，没腿要仔细掂量值不值。食品店不知为何只有最基础的饮料和食物。'
    },
	{
      kind: 5, element: '不定', id: 139,
      name: '又一次迎战泥土巨石',
      limit: 10, progress: [12, 12], amount: 500, cost: null, autoReq: 1,
      desc: '数量太多了。**根据敌人的弱点，更换合适的技能和武器，但也可以根据练级需求选择**',
      enemy: 4,
      effect: [                                            
        { type: 'ap', value: 10 },
        { type: 'mainProgress', value: 1 },   // 12→13
        { gold: 200 }
      ],
      firstDrop: { ap: 100 },
      story: '“字面意思上的野兽般进攻，为什么主角比野怪的防御还低？”黑袍猫表示疑惑，随后叹了口气，给没腿挂上了“sale”的标签，做好了运一具尸体到猫王国的准备，之后再复活。'
    },
	{
      kind: 5, element: '不定', id: 147,
      name: '摆脱救援犬',
      limit: 10, progress: [17, 17], amount: 100, cost: null, autoReq: 1,
      desc: '救援犬的攻击可以忽略不计',
      enemy: 6,
      effect: [                                            
        { type: 'ap', value: 10 },
        { type: 'mainProgress', value: 1 },   // 17→18
        { gold: 200 }
      ],
      firstDrop: { ap: 100 },
      story: '撑到救援犬被余波蹭死，没腿可以继续靠近猫王国史莱姆猫'
    },
	{
      kind: 5, element: '不定', id: 149,
      name: '与猫法师对练',
      limit: 1, progress: [15, 15], amount: 1000, cost: null, autoReq: 1,
      desc: '因为等级差距，对方只拿出了百万分之一的实力',
      enemy: 7,
      effect: [                                            
        { type: 'ap', value: 20 },
		{ type: 'subProgress', line: 'catBattle', value: 1 },
      ],
      firstDrop: { skill: 110 },   //火抗
	  story: null
    },
	{
      kind: 5, element: '不定', id: 150,
      name: '真正与猫法师对练',
      limit: 1, progress: [15, 15], amount: 10000, cost: null, autoReq: 1,
	  subLine: 'catBattle', subReq: 1,
      desc: '这下对方拿出万分之一的实力了',
      enemy: 8,
      effect: [                                            
        { type: 'ap', value: 200 },
		{ type: 'subProgress', line: 'catBattle', value: 1 },
      ],
      firstDrop: { skill: 111 },   //电抗
	  story: null
    },
	
	/* ---------- 6xx 重复行动 · 重复战斗（显示在重复行动窗口，按战斗规则推进） ---------- */
	{
      kind: 6, element: '不定', id: 123,
      name: '除虫',
      limit: 10, progress: [9, 9], amount: 150, cost: null, autoReq: 1,
      desc: '这些虫子危害不大，但很恶心',
      enemy: 2,
      effect: [                                            
        { type: 'ap', value: 2 },
        { gold: 10 }
      ],
      firstDrop: null, story: null
    }
  ];

  ACTIONS.forEach(function (a) {
    a.cat = a.kind * 100 + ACTION_ELEMENT_INDEX[a.element];
    a.key = a.cat + '-' + a.id;
  });

  G.ACTIONS = ACTIONS;
  G.ACTION_BY_KEY = ACTIONS.reduce(function (m, a) { m[a.key] = a; return m; }, {});

  // 按类别分队，顺序即界面上的排序（类别 → 序号）
  G.actionsByKind = function (kind) {
    return ACTIONS.filter(function (a) { return a.kind === kind; })
                  .sort(function (a, b) { return a.id - b.id; });
  };

})(typeof window !== 'undefined' ? window : globalThis);
