/* ============================================================
 * 物品表
 *
 * id     物品编号；行动表、存档、界面统一用 id 指代（内部键为 'item:<id>'）
 * name   显示名
 * desc   说明（背包里没有作用的也写清楚）
 * sourceAction 来源行动 id（数字或数组），该行动完成后产出此物品
 *
 * 物品和元素一样占背包格，每项上限 10（BAL.ITEM_CAP）。
 * ============================================================ */
(function (G) {
  'use strict';

  var ITEMS = [
    { id: 1, name: '土偶', icon: 'fa-cube', desc: '可以收藏', sourceAction: 108 },	// 来源行动 108：寻找土偶
	{ id: 2, name: '咖啡', icon: 'fa-coffee', desc: '可以收藏', sourceAction: 126 }  // 来源行动 126：购买咖啡
  ];

  G.ITEMS = ITEMS;
  G.ITEM_BY_ID = ITEMS.reduce(function (m, it) { m[it.id] = it; return m; }, {});

  // 背包 / 消耗统一用 'item:<id>' 当键，元素仍用元素名
  G.itemKey = function (id) { return 'item:' + id; };
  G.itemName = function (id) {
    var it = G.ITEM_BY_ID[id];
    return it ? it.name : ('物品 ' + id);
  };

})(typeof window !== 'undefined' ? window : globalThis);
