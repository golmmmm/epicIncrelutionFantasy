/* ============================================================
 * 元素定义
 * 抗性数组、伤害占比、技能元素编号全部共用这一套顺序
 * ============================================================ */
(function (G) {
  'use strict';

  // 下标即编号：0=火 … 10=无。技能表里的「元素类别」补 0 后直接当下标用。
  G.ELEMENTS = ['火', '电', '寒', '地', '木', '爆', '水', '风', '圣', '暗', '无'];

  // 仅供界面展示的顺序：无属性排在最前；战斗结算 / 存档数组仍使用 G.ELEMENTS。
  G.ELEMENT_DISPLAY_ORDER = ['无', '火', '电', '寒', '地', '木', '爆', '水', '风', '圣', '暗'];

  G.ELEMENT_INDEX = G.ELEMENTS.reduce(function (map, name, i) {
    map[name] = i;
    return map;
  }, {});

  // 元素库存键：1 级仍直接用元素名，2 级起加 @等级（例如 风@2）。
  G.elementKey = function (el, level) {
    level = level == null ? 1 : level;
    return level === 1 ? el : (el + '@' + level);
  };

  // 解析元素库存键；不是元素键时返回 null。
  G.parseElementKey = function (key) {
    if (typeof key !== 'string') return null;
    var at = key.indexOf('@');
    var el = at < 0 ? key : key.slice(0, at);
    if (!Object.prototype.hasOwnProperty.call(G.ELEMENT_INDEX, el)) return null;
    var level = at < 0 ? 1 : Number(key.slice(at + 1));
    if (!isFinite(level) || level < 1 || Math.floor(level) !== level) return null;
    return { element: el, level: level };
  };

  // 抗性数组：11 个 1
  G.blankResistance = function () {
    return G.ELEMENTS.map(function () { return 1; });
  };

})(typeof window !== 'undefined' ? window : globalThis);
