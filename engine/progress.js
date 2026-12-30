/* ============================================================
 * engine/progress.js — 行动进度、可见性与消耗
 *
 * 行动可见性/次数、产出与消耗、开始条件、重复策略、行动量推进扣料。
 * ============================================================ */
(function (G) {
  'use strict';

  var E = G.Engine = G.Engine || {};
  var A = G.ACTION_BY_KEY;
  var ELEMENTS = G.ELEMENTS;

  /* ---------- 每轮回次数 ---------- */

  function countOf(act) {
    var st = E.state.run.actionState[act.key];
    if (!st) return 0;
    return st.count || (st.done ? 1 : 0);
  }

  // 剩余次数；limit = -1 表示无限次
  function remainingOf(act) {
    var lim = act.limit == null ? -1 : act.limit;
    if (lim < 0) return Infinity;
    return Math.max(0, lim - E.countOf(act));
  }

  function isFinished(act) { return E.remainingOf(act) <= 0; }

  function blankRun(maxHealth, cloudXp) {
    var run = G.Save.create().run;
    run.health = maxHealth;
    run.cloudStartXp = E.clone(cloudXp || {});
    run.apEarned = 0;
    run.newSkills = [];
    run.newWeapons = [];
    run.ended = false;
    return run;
  }

  function newState(permanent) {
    return {
      permanent: permanent,
      run: E.blankRun(permanent.maxHealth, permanent.cloudXp),
      log: [],          // 只进内存
      history: {},      // { 行动key: [每次完成用时] }，只进内存，用于「对比上局」
      finishDeltas: {}, // 本次会话中 4/5 类行动最近一次完成时间差（只进内存）
      paused: false,
      battleConfigOpen: false, // 主界面打开战斗配置期间临时停表（只进内存）
      death: null,      // 死亡结算快照（只进内存）
      ending: false,    // 行动完成获得 death 后、正式死亡前的结局窗口状态（只进内存）
      endingFresh: false, // 本次运行新进入结局窗口，需要做一次完成时备份（只进内存）
      runBackup: null,  // 本轮回开局快照（存档内部备份）
      lastSavedAt: 0
    };
  }

  /* ================= 行动可见性 / 消耗 ================= */

  function isVisible(act) {
    var mp = E.state.run.mainProgress;
    var subOk = !act.subLine ||
      (E.state.run.subLines[act.subLine] || 0) >= (act.subReq || 0);
    // 已经发现的元素，其凝聚行动在本存档的任意主线进度都可见（不改动全局行动表 / 其他存档）。
    var discoveredCondense = act.kind === 1 && act.element !== '不定' &&
      (E.state.permanent.discovered.elements || []).indexOf(act.element) >= 0;
    return E.actionAmount(act) > 0 && !E.isFinished(act) &&
           (discoveredCondense || (mp >= act.progress[0] && mp <= act.progress[1])) &&
           subOk;
  }

  function actionsOfKind(kind) {
    return G.ACTIONS.filter(function (a) { return a.kind === kind && E.isVisible(a); })
      .sort(function (a, b) { return a.id - b.id; });
  }

  // 元素按发现解锁：对应「元素凝聚」行动可见时才算发现（开局只有 无 / 水 / 风；
  // 圣凝聚从主线 1 起、木凝聚从主线 2 起，所以圣 / 木跟着主线解锁）
  function syncDiscoveredElements() {
    var list = E.state.permanent.discovered.elements;
    G.ACTIONS.forEach(function (act) {
      if (act.kind !== 1) return;
      if (!act.element || act.element === '不定') return;
      if (list.indexOf(act.element) >= 0) return;
      if (!E.isVisible(act)) return;
      list.push(act.element);
    });
    // 已学会的技能元素也顺带解锁（现在都是 无 / 水 / 风，留着给以后的技能）
    Object.keys(E.state.permanent.skills).forEach(function (id) {
      var sk = G.SKILL_BY_ID[id];
      if (!sk || !sk.element || sk.element === '不定') return;
      if (list.indexOf(sk.element) < 0) list.push(sk.element);
    });
    // 行动图鉴：见过（可见）或完成过的行动都不再因为阶段切换 / 次数用完而从自动化面板消失
    var seen = E.state.permanent.discovered.seenActions;
    G.ACTIONS.forEach(function (act) {
      if (E.actionAmount(act) > 0 && E.isVisible(act) && seen.indexOf(act.key) < 0) seen.push(act.key);
    });
  }

  // 界面展示顺序固定；只列出本存档已解锁 / 已见过的元素。
  function displayElements() {
    var known = (E.state && E.state.permanent.discovered.elements) || [];
    return (G.ELEMENT_DISPLAY_ORDER || ELEMENTS).filter(function (el) {
      return known.indexOf(el) >= 0;
    });
  }

  // 自动化界面用：当前可见 + 历代见过 + 历代完成过的行动（按数据表顺序；开局 id 100 不列）
  function automationActions() {
    if (!E.state) return [];
    var p = E.state.permanent;
    var d = p.discovered || {};
    var known = {};
    (d.actions || []).forEach(function (key) { known[key] = true; });
    (d.seenActions || []).forEach(function (key) { known[key] = true; });
    G.ACTIONS.forEach(function (act) {
      if (act.kind === 1 && (d.elements || []).indexOf(act.element) >= 0) known[act.key] = true;
      if (E.isVisible(act)) known[act.key] = true;
    });
    return G.ACTIONS.filter(function (act) { return act.id !== 100 && !!known[act.key]; });
  }

  // kind 6「重复战斗」沿用 kind 5 的战斗规则，但可在同一队列条目里重复完成（有次数上限）。
  function isBattleAction(act) { return !!act && (act.kind === 5 || act.kind === 6); }

  function isRepeatable(act) { return act.kind === 1 || act.kind === 2 || act.kind === 6; }

  // 行动量：1 类凝聚行动按当前可凝结等级取 amount[level-1]；未填到的等级沿用最后一项。
  function actionAmount(act) {
    if (!act) return 0;
    var raw = act.amount;
    if (!Array.isArray(raw)) return raw || 0;
    if (!raw.length) return 0;
    var level = act.kind === 1 ? E.gainLevelOf(act) : 1;
    var idx = Math.max(0, Math.min(raw.length - 1, (level || 1) - 1));
    return raw[idx] == null ? 0 : raw[idx];
  }

  // 产出材料（凝聚类行动）。gain 未写 level 时按该元素当前可凝结等级产出。
  function gainEffectOf(act) {
    var list = E.effectsOf(act);
    for (var i = 0; i < list.length; i++) {
      if (list[i].type === 'gain') return list[i];
    }
    return null;
  }

  function gainElementOf(act) {
    var ef = E.gainEffectOf(act);
    return ef ? ef.element : null;
  }

  function gainLevelOf(act) {
    var ef = E.gainEffectOf(act);
    if (!ef) return 0;
    return ef.level == null ? E.elementLevel(ef.element) : ef.level;
  }

  function gainKeyOf(act) {
    var ef = E.gainEffectOf(act);
    return ef ? G.elementKey(ef.element, E.gainLevelOf(act)) : null;
  }

  // 产出材料已经到背包上限
  function isCapped(act) {
    var key = E.gainKeyOf(act);
    if (!key) return false;
    return E.inventoryOf(key) >= E.resourceCap(key) - 1e-9;
  }

  // 把 actions.js 的 cost 统一成带等级的库存键；可凝结更高等级时豁免低级元素成本。
  function costEntriesOf(act) {
    if (!act || !act.cost) return [];
    return Object.keys(act.cost).map(function (sourceKey) {
      if (sourceKey === 'gold') {
        return {
          key: 'gold', sourceKey: 'gold', kind: 'gold',
          element: null, level: null, amount: act.cost.gold, waived: false
        };
      }
      if (sourceKey.indexOf('item:') === 0) {
        return {
          key: sourceKey, sourceKey: sourceKey, kind: 'item',
          element: null, level: null, amount: act.cost[sourceKey], waived: false
        };
      }
      if (sourceKey === 'weapon') {
        var weaponId = act.cost.weapon;
        return {
          key: 'weapon:' + weaponId, sourceKey: 'weapon', kind: 'weapon', weaponId: weaponId,
          element: null, level: null, amount: 1, waived: false
        };
      }
      var def = act.cost[sourceKey];
      var level = def.level;
      return {
        key: G.elementKey(sourceKey, level), sourceKey: sourceKey, kind: 'element',
        element: sourceKey, level: level, amount: def.amount,
        waived: E.elementLevel(sourceKey) > level
      };
    });
  }

  function costEntryOf(act, key) {
    var list = E.costEntriesOf(act);
    for (var i = 0; i < list.length; i++) {
      if (list[i].key === key) return list[i];
    }
    return null;
  }

  // 「包内没有材料就不能进行」：每种材料至少要有 1 个（整份扣）
  function canStart(act) {
    if (!act || E.isFinished(act)) return false;
    if (E.blockedByActive(act)) return false;
    if (E.isBattleAction(act)) return E.combatRate(act) > 0;   // 战斗要有装备的技能才有推进
    if (E.isCapped(act)) return false;
    if (!act.cost) return true;
    return E.costEntriesOf(act).every(function (entry) {
      return entry.waived || E.costAvailable(entry) >= 1 - 1e-9;
    });
  }

  // 忽略材料库存后是否值得尝试前置开始（用于界面按钮和入队预检）。
  function canAttemptStart(act) {
    if (!act || E.actionAmount(act) <= 0 || E.isFinished(act) || E.blockedByActive(act) || E.isCapped(act)) return false;
    if (E.isBattleAction(act) && E.combatRate(act) <= 0) return false;
    return true;
  }

  // 现在就能开始，或者缺的材料可由当前自动化链补齐。
  function canStartWithAutomation(act) {
    if (!E.canAttemptStart(act)) return false;
    if (E.canStart(act)) return true;
    return E.canMaterialize(act, {});
  }

  // 互斥：进行中的同组行动会挡住另一个；本轮回已经完成过同组分支后也不能再选其它分支。
  function blockedByActive(act) {
    if (!act || !act.exclusive) return false;
    var activeKey = E.state.run.queue.length ? E.queueKey(E.state.run.queue[0]) : null;
    var active = activeKey ? A[activeKey] : null;
    if (active && active.key !== act.key && active.exclusive === act.exclusive) return true;
    var states = E.state.run.actionState || {};
    return G.ACTIONS.some(function (other) {
      if (!other || other.key === act.key || other.exclusive !== act.exclusive) return false;
      var st = states[other.key];
      return !!(st && ((st.count || 0) > 0 || st.done));
    });
  }

  // 队列推进前重新检查主线区间、支线要求、分支互斥和剩余次数；
  // 已排队的行动不会因入队后条件变化而继续执行。
  function isQueueEligible(act) {
    return !!act && E.actionAmount(act) > 0 && !E.isFinished(act) &&
      E.isVisible(act) && !E.blockedByActive(act) && !E.isCapped(act);
  }

  function pruneInvalidQueue() {
    var q = E.state.run.queue;
    var changed = false;
    while (q.length) {
      var entry = E.entryAt(0);
      var act = entry ? A[E.queueKey(entry)] : null;
      if (act && E.isQueueEligible(act)) break;
      q.shift();
      changed = true;
    }
    return changed;
  }

  // 当前这次完成还缺的材料，能不能靠已开启自动化的行动补上
  function canGatherDeficits(act) {
    if (!act || E.isCapped(act) || E.blockedByActive(act)) return false;
    if (E.isBattleAction(act) && E.combatRate(act) <= 0) return false;
    var deficits = E.deficitsOf(act);
    if (!deficits.length) return false;
    return deficits.every(function (key) {
      return !!E.gatherSourceFor(key, act.key);
    });
  }

  // 重复行动每次完成产出的材料键：元素按当前可凝结等级，物品用 item:<id>。
  function producedKeysOf(act) {
    var keys = [];
    E.effectsOf(act).forEach(function (ef) {
      if (!ef) return;
      var key = null;
      if (ef.type === 'gain') {
        var level = ef.level == null ? E.elementLevel(ef.element) : ef.level;
        key = G.elementKey(ef.element, level);
      } else if (ef.type === 'item') {
        key = G.itemKey(ef.item);
      }
      if (key && keys.indexOf(key) < 0 && E.resourceYield(act, key) > 0) keys.push(key);
    });
    return keys;
  }

  // 默认「收集到队列所需之和」策略：重复行动每完成一次就检查自己产出的材料
  // 是否已经覆盖队列里所有行动的需求之和；全部覆盖就停止重复。
  function queueNeedReached(act) {
    var keys = E.producedKeysOf(act);
    if (!keys.length) return false;
    return keys.every(function (key) {
      return E.inventoryOf(key) >= E.queueNeedOf(key) - 1e-9;
    });
  }

  // 队列里是否有行动使用该重复行动的产出材料（已豁免的成本不算）。
  function queueUsesProducedMaterial(act) {
    var keys = E.producedKeysOf(act);
    return E.state.run.queue.some(function (entry) {
      var queued = A[E.queueKey(entry)];
      if (!queued) return false;
      return E.costEntriesOf(queued).some(function (cost) {
        return !cost.waived && keys.indexOf(cost.key) >= 0;
      });
    });
  }

  // 可重复行动是否还要继续：
  //   单次收集（Shift+左键）→ 完成这一次后就停，不受策略影响；
  //   队列策略且队列确有行动使用该产出材料 → 覆盖队列需求之和就停；
  //   队列没有使用该产出 / fill 策略 → 继续到仓库上限（可开始与满载检查负责停）；
  //   没有产出上限 → 只要还开得动就继续（有成本兜底）；
  //   又免费又没产出 → 只做一次，避免死循环。
  function shouldRepeat(act, entry) {
    if (!E.isRepeatable(act)) return false;
    if (E.isFinished(act)) return false;
    if (entry && entry.once) return false;
    if (entry && entry.max >= 0 && (entry.done || 0) >= entry.max) return false;
    if (!E.canStart(act) && !E.canGatherDeficits(act)) return false;
    // 又免费又没产出、还能无限次重复 → 只做一次，避免死循环
    var hasCost = E.costEntriesOf(act).some(function (entry) { return !entry.waived; });
    if (!E.gainElementOf(act) && !hasCost && E.remainingOf(act) === Infinity) return false;
    if (entry && entry.singleRun) return false;
    if (E.collectStrategy === 'queue' && E.queueUsesProducedMaterial(act) && E.queueNeedReached(act)) return false;
    return true;
  }

  // 每消耗 1 个材料对应的行动量：行动量 50 / 消耗 20 → 每 2.5 行动量扣 1 个
  function costInterval(act, entry) {
    return E.actionAmount(act) / entry.amount;
  }

  // 走到 progress 时已经扣掉的材料个数：
  //   0 处不扣，越过第 k 个刻度才扣第 k+1 个 → ceil(progress / interval)
  function paidUnits(act, entry, progress) {
    var interval = E.costInterval(act, entry);
    var n = Math.ceil(progress / interval - 1e-9);
    return Math.max(0, Math.min(entry.amount, n));
  }

  // 当前这次完成已扣 / 总共需要的素材，供悬浮窗直接显示
  function costStatusOf(act) {
    if (!act || !act.cost) return [];
    var st = E.state && E.state.run.actionState[act.key];
    var progress = st ? (st.amount || 0) : 0;
    return E.costEntriesOf(act).map(function (entry) {
      return {
        key: entry.key, kind: entry.kind, element: entry.element, level: entry.level,
        weaponId: entry.weaponId,
        paid: E.paidUnits(act, entry, progress), total: entry.amount, waived: entry.waived
      };
    });
  }

  // 现有材料最多能推到哪（不超过行动量）
  function maxProgressForCost(act, progress) {
    var amount = E.actionAmount(act);
    if (!act.cost) return amount;
    var max = amount;
    E.costEntriesOf(act).forEach(function (entry) {
      if (entry.waived) return;
      var interval = E.costInterval(act, entry);
      var paid = E.paidUnits(act, entry, progress);
      var have = Math.max(0, Math.floor(E.costAvailable(entry) + 1e-9));
      var limit = interval * (paid + have);
      if (limit < max) max = limit;
    });
    return max;
  }

  // 从 fromProgress 推进到 toProgress 时，按刻度扣掉整份材料
  function consumeDue(act, fromProgress, toProgress) {
    if (!act.cost) return;
    E.costEntriesOf(act).forEach(function (entry) {
      if (entry.waived) return;
      var due = E.paidUnits(act, entry, toProgress) - E.paidUnits(act, entry, fromProgress);
      if (due <= 0) return;
      if (entry.kind === 'gold') {
        E.changeGold(-due);
      } else if (entry.kind === 'weapon') {
        var weapons = E.state.run.newWeapons || [];
        for (var i = 0; i < due; i++) {
          var at = weapons.indexOf(entry.weaponId);
          if (at >= 0) weapons.splice(at, 1);
        }
      } else {
        var left = (E.state.run.inventory[entry.key] || 0) - due;
        E.state.run.inventory[entry.key] = left > 1e-9 ? left : 0;
      }
    });
  }

  E.countOf = countOf;
  E.remainingOf = remainingOf;
  E.isFinished = isFinished;
  E.blankRun = blankRun;
  E.newState = newState;
  E.isVisible = isVisible;
  E.actionsOfKind = actionsOfKind;
  E.syncDiscoveredElements = syncDiscoveredElements;
  E.displayElements = displayElements;
  E.automationActions = automationActions;
  E.isBattleAction = isBattleAction;
  E.isRepeatable = isRepeatable;
  E.actionAmount = actionAmount;
  E.gainEffectOf = gainEffectOf;
  E.gainElementOf = gainElementOf;
  E.gainLevelOf = gainLevelOf;
  E.gainKeyOf = gainKeyOf;
  E.isCapped = isCapped;
  E.costEntriesOf = costEntriesOf;
  E.costEntryOf = costEntryOf;
  E.canStart = canStart;
  E.canAttemptStart = canAttemptStart;
  E.canStartWithAutomation = canStartWithAutomation;
  E.blockedByActive = blockedByActive;
  E.isQueueEligible = isQueueEligible;
  E.pruneInvalidQueue = pruneInvalidQueue;
  E.canGatherDeficits = canGatherDeficits;
  E.producedKeysOf = producedKeysOf;
  E.queueNeedReached = queueNeedReached;
  E.queueUsesProducedMaterial = queueUsesProducedMaterial;
  E.shouldRepeat = shouldRepeat;
  E.costInterval = costInterval;
  E.paidUnits = paidUnits;
  E.costStatusOf = costStatusOf;
  E.maxProgressForCost = maxProgressForCost;
  E.consumeDue = consumeDue;
})(typeof window !== 'undefined' ? window : globalThis);
