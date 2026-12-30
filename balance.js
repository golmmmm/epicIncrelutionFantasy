/* ============================================================
 * Demo v1 专用配置
 *
 * 数据层 data/*.js 保持原样；这里只放「第一版 demo」需要、
 * 但还没有进数据表的临时规则，方便以后整体挪回数据层。
 *
 * 版本结束由行动 effect 的 death / healthLoss 等机制自行决定，
 * 不再维护单独的终点行动列表。
 * ============================================================ */
(function (G) {
  'use strict';

  var BAL = {
    // localStorage 键
    SAVE_KEY: 'nolegs-demo-v1',

    // ---- 章节 ----
    // 按主线进度划分章节：0–99 为第一章，100–199 为第二章，以此类推。
    CHAPTER_PROGRESS: 100,

    // ---- 材料 ----
    // 行动表备注：每项物品初始存储上限 10，元素作为材料同样适用
    ELEMENT_CAP: 10,
    ITEM_CAP: 10,

    // ---- 离线时间 ----
    // 页面关闭后按墙钟累计，最多 8 小时；开启后每秒消耗 2 秒储备，游戏三倍速
    OFFLINE_CAP: 8 * 3600,
    OFFLINE_BURN: 2,
    OFFLINE_SPEED: 3,
    // 每个存档第一次死亡并选择「进入下一档」时，额外加到离线储备（受 OFFLINE_CAP 上限约束）
    FIRST_DEATH_OFFLINE_BONUS: 10 * 60,

    // ---- 新手教程 ----
    // 任一元素云存档等级达到该值时，教程第 6 条解锁
    TUTORIAL_CLOUD_LEVEL: 50,

    // ---- 重启这一轮回的快进 ----
    // 用重开前这一轮回的用时当储备：每秒消耗 29 秒储备、游戏 30 倍速，
    // 正好能用同样的真实时间刻度回到重开前的遗憾点
    FF_SPEED: 30,
    FF_COST: 29,

    // ---- 背景音乐 ----
    // 重新打开游戏时，当前轮回已进行不足 2 分钟就重播开场曲 Estavius；
    // 达到 2 分钟则直接播当前主线进度对应的常规曲
    BGM_INTRO_LOAD_LIMIT: 120,

    // AP 不在这里：特定行动写在 data/actions.js 的
    // firstDrop.ap（首次完成）或 effect.ap（每次完成）上

    // ---- 图标 ----
    ELEMENT_ICONS: {
      火: 'fa-fire', 电: 'fa-bolt', 寒: 'fa-snowflake', 地: 'fa-mountain',
      木: 'fa-leaf', 爆: 'fa-bomb', 水: 'fa-tint', 风: 'fa-wind',
      圣: 'fa-sun', 暗: 'fa-moon', 无: 'fa-cube', 不定: 'fa-question'
    }
  };

  G.BAL = BAL;

})(typeof window !== 'undefined' ? window : globalThis);
