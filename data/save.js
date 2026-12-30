/* ============================================================
 * 存档结构
 *
 * 只存两类东西：
 *   1. 当次轮回（run）—— 死亡即清空
 *   2. 轮回外的永久数值与技能状态（permanent）
 *
 * 明确不写进存档的东西（全部属于「日志/展示」）：
 *   剧情记录、行动后文案历史、战斗日志、系统提示、性能表、
 *   任何界面状态（窗口开合、当前 tab、滚动位置、tooltip）
 * ============================================================ */
(function (G) {
  'use strict';

  // v4：v1.0.2 起使用，新增上次完成行动记录、死亡前技能备份记录。
  // 旧档读取时由引擎/存档归一化补全缺失或为 null 的字段。
  var SAVE_VERSION = 4;

  /* 日志类字段黑名单：出现即视为写错存档 */
  var LOG_PATTERN = /(log|history|story|storylog|message|feed|记录|文案|日志|提示)/i;

  function emptyPermanent() {
    return {
      cloudXp: {},        // { 元素: 累计经验 }，等级读档时现算
      maxHealth: 100,
      gold: 0,
      ap: { available: 0, spent: 0 },
      skills: {},         // { 技能id: 等级 }
      starredSkills: [],  // 重点技能星标：技能 id 列表，数量不限，跨轮回 / 重启保留
      firstDeathOffline: false, // 首次死亡后选择「进入下一档」的离线时间奖励是否已发
      battlePresets: {},  // 各战斗行动上一次完成时的技能/武器组合 { 行动key: { skill, weapon } }
      tutorial: {         // 新手指引：是否已询问、是否接受、6 条指引各自的完成状态（1 完成 / 0 未完成）
        asked: false,
        enabled: false,
        done: [0, 0, 0, 0, 0, 0]
      },
      discoveryRule: 2,   // 元素发现规则版本（旧档加载时迁移，防止提前解锁）
      discovered: { elements: ['无', '水', '风'], actions: [], seenActions: [], skills: [], weapons: [] },
      stats: {
        generations: 0, longestLife: 0, totalPlaytime: 0,
        totalNoOfflinePlaytime: 0, // 历代累计游戏时间（无离线时间版）
        chapterRecords: {},     // 首次完成各章时的 { 章节序号: { time, generations } }
        lastRunElapsed: 0,      // 上一轮回总用时（秒）
        lastActionTimes: {},    // 上一轮回各行动占用时间 { 行动key: 秒 }；进入下一档时轮转
        lastElementTimes: {},   // 上一轮回各元素占用时间 { 元素: 秒 }；进入下一档时轮转
        lastActionFinishes: {}, // 上一轮回完成 4/5 类行动的用时 { 行动key: 秒 }；进入下一档时轮转
        lastSkillBackupGeneration: 0 // 上次「升级技能前备份」对应的轮回数
      }
    };
  }

  function emptyRun() {
    return {
      startedAt: 0,
      elapsed: 0,          // 本局已运行秒数
      elapsedNoOffline: 0, // 本局游戏时间（无离线时间版）
      actionTimes: {},     // 本轮回各行动占用时间 { 行动key: 秒 }
      elementTimes: {},    // 本轮回各元素占用时间 { 元素: 秒 }（不定元素按当时实际结算元素）
      actionFinishTimes: {}, // 本轮回完成 4/5 类行动的用时 { 行动key: 秒 }（最近一次）
      health: 100,
      storedHealth: 0,     // 存储生命：当前生命为 0 时先消耗它，不直接算作当前生命
      baseXp: {},          // 本经验 { 元素: 累计经验 }
      inventory: {},       // { 元素库存键: 数量 }：1级用元素名，2级起风@2；物品用 'item:<id>'
      items: [],           // 物品 / 装备
      mainProgress: 0,
      subLines: {},        // 各支线进度 { 支线id: 进度 }，幕后计数，不单独显示
      mods: {              // 完成行动累计的本轮回修正（回血 / 流失 / 行动效率 / 受伤）
        healPerSec: 0,
        decayMult: 1,
        actionEfficiency: { all: 1 },
        damageTaken: 1,
        damage: 1,           // 本轮回战斗增伤（作用于我方输出）
        enemyHit: 1,         // 本轮回敌方命中修正
        activeSkillPower: 1  // 本轮回主动技能威力修正（不含里程碑被动攻击）
      },
      actionState: {},     // { key: { amount: 已推进, done: bool, count: 已完成次数 } }
      queue: [],           // [ key, ... ]
      automation: {},      // { key: 0..6 }
      autoHold: {},        // 右键单次完成后暂停自动化的行动 { key: true }，显式再次入队 / 调档解除
      battlePreset: { skill: null, weapon: null },  // 旧版全局预设（保留给非战斗行动 / 旧档迁移）
      battlePresets: {},                            // 本轮回各战斗行动的预设覆盖（没有覆盖时用 permanent.battlePresets）
      enemies: {},         // { 敌怪id: { firstCleared: bool, amountLeft: number } }
      offlineReserve: 0,   // 离线时间储备（秒），最多 8 小时
      offlineBoost: false, // 是否正在消耗离线时间加速
      fastForward: 0,      // 重开这一档时记录的本轮回用时（秒），只用于 30 倍速快进
      fastForwardOn: false,// 是否正在消耗 fastForward 快进
      bgmIntroDone: false, // 本轮开头的 Estavius 是否已经播完（只在游戏内判断用，不参与玩法）
      deaths: 0,
      cloudStartXp: {},    // 本轮回开始时的云经验（死亡页对比用）
      apEarned: 0,
      goldDelta: 0,        // 本轮回金币的总增减（正 = 获得，负 = 花费）
      newSkills: [],       // 本轮回新获得的技能（死亡页展示用）
      newWeapons: [],      // 本轮回当前拥有的武器；新轮回清空
      ended: false,        // 本轮回是否已死亡（用于读档恢复死亡界面）
      lastCompleted: null  // 上次完成行动：{ id, key, time, delta, completedBefore }，用于读档恢复剧情窗口
    };
  }

  function createSave() {
    return {
      version: SAVE_VERSION,
      savedAt: 0,
      playtime: 0,
      permanent: emptyPermanent(),
      run: emptyRun(),
      runBackup: null      // 本轮回开局时的 permanent + run 快照（存档内部备份）
    };
  }

  /* 深拷贝，避免写档时把运行时对象带进去 */
  function clone(v) {
    return JSON.parse(JSON.stringify(v));
  }

  function encode(save) {
    return JSON.stringify(clone(save));
  }

  function decode(text) {
    var data = JSON.parse(text);
    if (!isPlainObject(data)) throw new Error('存档不是对象');
    data = migrate(data);
    return data;
  }

  function isPlainObject(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
  }

  function tooNewError(version) {
    var err = new Error('存档版本 v' + version + ' 高于当前游戏支持的 v' + SAVE_VERSION);
    err.code = 'SAVE_TOO_NEW';
    err.version = version;
    return err;
  }

  function readVersion(value) {
    // 没有版本号的更早期存档按 v1 处理。
    if (value === undefined || value === null || value === '') return 1;
    var v = Number(value);
    if (!isFinite(v) || v < 0 || Math.floor(v) !== v) throw new Error('存档版本号无效');
    return v;
  }

  function migrate(data) {
    if (!isPlainObject(data)) throw new Error('存档不是对象');
    var version = readVersion(data.version);
    if (version > SAVE_VERSION) throw tooNewError(version);
    // 低版本 → 高版本：版本号先升到当前；缺失/为 null 的字段在读取端用 normalizeShape 补全。
    // v1 → v2 没有需要改写语义的字段。
    data.version = SAVE_VERSION;
    return data;
  }

  // 把存档里缺失或为 null 的已知字段补成当前版本的默认值。
  // 只按默认结构补“壳”；自由映射/数组里的用户数据保持原样，不重置玩家进度。
  function fillShape(value, defaults) {
    if (value === undefined || value === null) return clone(defaults);
    if (defaults === null) return value;
    if (Array.isArray(defaults)) return Array.isArray(value) ? value : clone(defaults);
    if (isPlainObject(defaults)) {
      if (!isPlainObject(value)) return clone(defaults);
      Object.keys(defaults).forEach(function (k) {
        value[k] = fillShape(value[k], defaults[k]);
      });
      return value;
    }
    return value;
  }

  function normalizeShape(data) {
    if (!isPlainObject(data)) throw new Error('存档不是对象');
    var version = readVersion(data.version);
    if (version > SAVE_VERSION) throw tooNewError(version);
    fillShape(data, createSave());
    data.version = SAVE_VERSION;
    if (!isPlainObject(data.runBackup)) {
      data.runBackup = null;
    } else {
      fillShape(data.runBackup, { permanent: emptyPermanent(), run: emptyRun() });
    }
    return data;
  }

  /* 扫描一遍，发现日志类字段就报错 —— 存档里不该有它们 */
  function assertNoLog(obj, path) {
    path = path || '';
    if (obj === null || typeof obj !== 'object') return;
    if (Array.isArray(obj)) {
      obj.forEach(function (v, i) { assertNoLog(v, path + '[' + i + ']'); });
      return;
    }
    Object.keys(obj).forEach(function (k) {
      if (LOG_PATTERN.test(k)) {
        throw new Error('存档里出现了日志类字段：' + (path ? path + '.' : '') + k);
      }
      assertNoLog(obj[k], (path ? path + '.' : '') + k);
    });
  }

  // 等级公式唯一实现：本 10×1.1^(n-1)，云 20×1.02^(n-1)
  function levelInfo(xp, kind) {
    var base = kind === 'cloud' ? 1.02 : 1.1;
    var start = kind === 'cloud' ? 20 : 10;
    var level = 1;
    var need = start;
    var remain = Math.max(0, xp || 0);
    while (remain >= need) {
      remain -= need;
      level += 1;
      need = start * Math.pow(base, level - 1);
    }
    return { level: level, cur: remain, need: need };
  }

  /* 读档后的派生值：等级不存，现算 */
  G.Save = {
    VERSION: SAVE_VERSION,
    create: createSave,
    encode: encode,
    decode: decode,
    migrate: migrate,
    normalizeShape: normalizeShape,
    assertNoLog: assertNoLog,
    levelInfo: levelInfo,

    // 云等级：只存经验总量，按统一公式现算
    cloudLevel: function (xp) {
      return levelInfo(xp, 'cloud').level;
    },

    // 本等级：10 × 1.1^(n-1)
    baseLevel: function (xp) {
      return levelInfo(xp, 'base').level;
    }
  };

})(typeof window !== 'undefined' ? window : globalThis);
