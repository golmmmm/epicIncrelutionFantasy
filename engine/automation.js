/* ============================================================
 * engine/automation.js — 自动化调度
 *
 * 自动化解锁、档位、素材需求与缺口、补料来源、自动排程。
 * ============================================================ */
(function (G) {
  'use strict';

  var E = G.Engine = G.Engine || {};
  var BAL = G.BAL;
  var A = G.ACTION_BY_KEY;

  /* ================= 自动化 ================= */

  function automationUnlocked(act) {
    if (!act) return false;
    // 不定元素没有「元素云等级」：改为要求本轮回的装备 / 技能与预设一致
    if (act.element === '不定') {
      if (E.isBattleAction(act) && !E.battleLoadoutReady(act)) return false;
      var preset = E.presetOf(act.key);
      if (preset.skill != null && !E.equippedSkill(act)) return false;
      if (preset.weapon == null) return true;                     // 没装装备：时刻生效
      return E.state.run.newWeapons.indexOf(preset.weapon) >= 0;    // 本轮回拿到了该装备
    }
    // 其余行动：历代轮回完成过一次即可，且该行动元素的云等级达到 autoReq
    if (E.state.permanent.discovered.actions.indexOf(act.key) < 0) return false;
    if (act.autoReq == null) return true;
    return E.cloudLevelOf(act.element) >= act.autoReq;
  }

  function bumpAutomation(key, delta) {
    var act = A[key];
    if (!act || !E.automationUnlocked(act)) return false;
    var v = (E.state.run.automation[key] || 0) + delta;
    v = ((v % 7) + 7) % 7;
    E.state.run.automation[key] = v;
    E.releaseAutoHold(key);
    return true;
  }

  // 行动类别调度顺序：建造(3) → 重复(2/6 视为同一类) → 凝聚(1) → 当前区域(4/5 视为同一类)
  function autoKindRank(kind) {
    if (kind === 3) return 0;
    if (kind === 2 || kind === 6) return 1;
    if (kind === 1) return 2;
    return 3;
  }

  // 自动化优先级：先档位（高 → 低），再类别（3→2/6→1→4/5），同类按 id 从小到大
  function autoCompare(a, b) {
    var va = E.state.run.automation[a.key] || 0;
    var vb = E.state.run.automation[b.key] || 0;
    if (va !== vb) return vb - va;
    var ra = E.autoKindRank(a.kind);
    var rb = E.autoKindRank(b.kind);
    if (ra !== rb) return ra - rb;
    return a.id - b.id;
  }

  // 某条奖励能给某种材料补多少（元素 / 物品）
  function resourceYield(act, key) {
    var total = 0;
    E.effectsOf(act).forEach(function (ef) {
      if (ef.type === 'gain') {
        var level = ef.level == null ? E.elementLevel(ef.element) : ef.level;
        if (G.elementKey(ef.element, level) === key) total += ef.amount || 0;
      }
      else if (ef.type === 'item' && G.itemKey(ef.item) === key) total += ef.amount || 1;
    });
    return total;
  }

  // 物品表里声明的来源行动（数字或数组）；没写就退回按行动效果扫描
  function itemSourceIds(key) {
    if (key.indexOf('item:') !== 0) return null;
    var it = G.ITEM_BY_ID[Number(key.slice(5))];
    if (!it || it.sourceAction == null) return null;
    return Array.isArray(it.sourceAction) ? it.sourceAction : [it.sourceAction];
  }

  function actionYieldsSource(src, key) {
    if (E.resourceYield(src, key) <= 0) return false;
    var ids = E.itemSourceIds(key);
    return !ids || ids.indexOf(src.id) >= 0;
  }

  function resourceCap(key) {
    if (key.indexOf('item:') === 0) return BAL.ITEM_CAP;
    var parsed = G.parseElementKey(key);
    return parsed ? E.elementCap(parsed.element, parsed.level) : BAL.ELEMENT_CAP;
  }

  function inventoryOf(key) {
    return E.state.run.inventory[key] || 0;
  }

  // 行动消耗的可用量：金币读余额，武器看本轮回是否已获得，其余材料读库存。
  function costAvailable(entry) {
    if (!entry) return 0;
    if (entry.kind === 'gold') return Math.max(0, E.state.permanent.gold || 0);
    if (entry.kind === 'weapon') return E.ownsWeapon(entry.weaponId) ? 1 : 0;
    return Math.max(0, E.inventoryOf(entry.key));
  }

  // 当前这一次完成还差多少材料（已经按行动进度扣掉的不算）
  function remainingCostOf(act, key) {
    var entry = E.costEntryOf(act, key);
    if (!entry || entry.waived) return 0;
    var st = E.state.run.actionState[act.key];
    var progress = st ? st.amount : 0;
    return Math.max(0, entry.amount - E.paidUnits(act, entry, progress));
  }

  // 队列里所有行动对某种材料的需要之和（各看当前这一次完成）
  function queueNeedOf(key) {
    var total = 0;
    E.state.run.queue.forEach(function (entry) {
      var act = A[E.queueKey(entry)];
      if (!act) return;
      total += E.remainingCostOf(act, key);
    });
    return total;
  }

  // 当前行动这次完成还缺哪些材料
  function deficitsOf(act) {
    var out = [];
    if (!act || !act.cost) return out;
    E.costEntriesOf(act).forEach(function (entry) {
      if (entry.waived) return;
      if (E.remainingCostOf(act, entry.key) > E.costAvailable(entry) + 1e-9) out.push(entry.key);
    });
    return out;
  }

  function queueHasKey(key) {
    return E.state.run.queue.some(function (e) { return E.queueKey(e) === key; });
  }

  // 行动能不能完成当前这一次：材料要么够，要么其来源行动也能被自动补上
  function canMaterialize(act, seen) {
    if (!act || seen[act.key]) return false;
    if (E.isCapped(act) || E.blockedByActive(act)) return false;
    if (E.isBattleAction(act) && E.combatRate(act) <= 0) return false;
    if (!act.cost) return true;
    seen[act.key] = true;
    return E.costEntriesOf(act).every(function (entry) {
      if (entry.waived) return true;
      var key = entry.key;
      if (E.costAvailable(entry) >= E.remainingCostOf(act, key) - 1e-9) return true;
      var candidates = G.ACTIONS.filter(function (src) {
        if (!src || src.key === act.key) return false;
        if (E.autoHeld(src.key)) return false;
        if (E.actionAmount(src) <= 0 || !E.isVisible(src) || E.isFinished(src)) return false;
        if (seen[src.key]) return false;
        if (!E.actionYieldsSource(src, key)) return false;
        if (!E.automationUnlocked(src) || (E.state.run.automation[src.key] || 0) <= 0) return false;
        if (E.isCapped(src)) return false;
        if (E.blockedByActive(src)) return false;
        if (E.isBattleAction(src) && E.combatRate(src) <= 0) return false;
        return true;
      }).sort(E.autoCompare);
      return candidates.some(function (src) {
        var nextSeen = {};
        Object.keys(seen).forEach(function (k) { nextSeen[k] = true; });
        return E.canMaterialize(src, nextSeen);
      });
    });
  }

  // 不计自动化设置，只看当前条件下能否最终完成该行动：
  // 材料不足时，沿可见、未完成、未满仓的来源行动递归找可获得的量。
  function canPerformEventually(act, seen) {
    if (!act || E.actionAmount(act) <= 0 || E.isFinished(act) || !E.isVisible(act)) return false;
    if (E.isCapped(act) || E.blockedByActive(act)) return false;
    if (E.isBattleAction(act) && E.combatRate(act) <= 0) return false;
    if (!act.cost) return true;
    if (!seen) seen = {};
    if (seen[act.key]) return false;
    seen = E.clone(seen);
    seen[act.key] = true;
    return E.costEntriesOf(act).every(function (entry) {
      if (entry.waived) return true;
      var need = E.remainingCostOf(act, entry.key);
      if (need <= 1e-9) return true;
      var have = E.costAvailable(entry);
      if (have + 1e-9 >= need) return true;
      if (entry.kind === 'gold' || entry.kind === 'weapon') return false;
      var deficit = need - have;
      var produced = 0;
      for (var i = 0; i < G.ACTIONS.length; i++) {
        var src = G.ACTIONS[i];
        if (!src || seen[src.key]) continue;
        var yieldPer = E.resourceYield(src, entry.key);
        if (!(yieldPer > 0) || !E.actionYieldsSource(src, entry.key)) continue;
        if (E.actionAmount(src) <= 0 || E.isFinished(src) || !E.isVisible(src)) continue;
        if (E.isCapped(src) || E.blockedByActive(src)) continue;
        if (E.isBattleAction(src) && E.combatRate(src) <= 0) continue;
        if (!E.canPerformEventually(src, seen)) continue;
        var runs = E.remainingOf(src);
        if (runs === Infinity) return true;
        produced += yieldPer * runs;
        if (produced + 1e-9 >= deficit) return true;
      }
      return false;
    });
  }

  // 其他 1～4 类行动是否还有任意一项可以（含补料后）进行。
  function hasNonBattleAlternative(act) {
    if (!E.state) return false;
    var seen = {};
    if (act) seen[act.key] = true;
    return G.ACTIONS.some(function (other) {
      if (!other || other === act || (act && other.key === act.key)) return false;
      if (other.kind < 1 || other.kind > 4) return false;
      return E.canPerformEventually(other, seen);
    });
  }

  // 能产出某种材料的行动：需要解锁并开启自动化（档位 > 0），且自身跑得动。
  // 队列里已经有的行动不重复插入，也顺便挡住互相依赖的死循环。
  function gatherSourceFor(key, excludeKey) {
    var seen = {};
    E.state.run.queue.forEach(function (e) { seen[E.queueKey(e)] = true; });
    var list = G.ACTIONS.filter(function (src) {
      if (!src || src.key === excludeKey) return false;
      if (E.autoHeld(src.key)) return false;
      if (E.actionAmount(src) <= 0 || !E.isVisible(src) || E.isFinished(src)) return false;
      if (E.queueHasKey(src.key)) return false;
      if (!E.actionYieldsSource(src, key)) return false;
      if (!E.automationUnlocked(src)) return false;
      if ((E.state.run.automation[src.key] || 0) <= 0) return false;
      if (E.isCapped(src)) return false;
      if (E.blockedByActive(src)) return false;
      if (E.isBattleAction(src) && E.combatRate(src) <= 0) return false;
      return true;
    });
    list.sort(E.autoCompare);
    for (var i = 0; i < list.length; i++) {
      var nextSeen = {};
      Object.keys(seen).forEach(function (k) { nextSeen[k] = true; });
      if (E.canMaterialize(list[i], nextSeen)) return list[i];
    }
    return null;
  }

  // 自动收集要重复几次：min{剩余次数, 仓库空位, 需要补的量}
  // 策略 queue = 只收队列所需之和；fill = 直接填满储存空间
  function gatherCount(src, key, deficit) {
    var yieldPerRun = E.resourceYield(src, key);
    if (yieldPerRun <= 0) return 0;
    var room = Math.max(0, E.resourceCap(key) - E.inventoryOf(key));
    if (room <= 1e-9) return 0;
    var target = E.collectStrategy === 'fill' ? room : Math.min(room, Math.max(0, deficit));
    if (target <= 1e-9) return 0;
    var count = Math.min(
      E.remainingOf(src),
      Math.ceil(room / yieldPerRun - 1e-9),
      Math.ceil(target / yieldPerRun - 1e-9)
    );
    return count > 0 ? Math.floor(count) : 0;
  }

  // 队列空时能被自动化选中的行动：材料要么现在有，要么能找到已开启的产出行动
  function canAutoPick(act) {
    if (!act) return false;
    if (E.autoHeld(act.key)) return false;
    if (E.actionAmount(act) <= 0 || !E.isVisible(act) || E.isFinished(act)) return false;
    var level = E.state.run.automation[act.key] || 0;
    if (!E.automationUnlocked(act) || level <= 0) return false;
    // 1、2 类行动档位 1 只作为其他行动的按需材料来源，不主动开始
    if (level === 1 && (act.kind === 1 || act.kind === 2 || act.kind === 6)) return false;
    if (E.isCapped(act) || E.blockedByActive(act)) return false;
    if (E.isBattleAction(act) && E.combatRate(act) <= 0) return false;
    if (!act.cost) return true;
    return E.costEntriesOf(act).every(function (entry) {
      if (entry.waived) return true;
      var key = entry.key;
      if (E.costAvailable(entry) >= E.remainingCostOf(act, key) - 1e-9) return true;
      if (E.gatherSourceFor(key, act.key)) return true;
      // 库存已满但不足以一次付清时，先入队消耗现有库存；腾出空间后由调度继续补料。
      if (entry.kind !== 'element' && entry.kind !== 'item') return false;
      var cap = E.resourceCap(key);
      return cap > 0 && E.inventoryOf(key) >= cap - 1e-9;
    });
  }

  function autoPickAction() {
    var list = G.ACTIONS.filter(E.canAutoPick);
    list.sort(E.autoCompare);
    return list.length ? list[0] : null;
  }

  // 自动化调度：
  //  1. 队列空时，按「档位 → 类别 → id」挑一条；
  //  2. 队首行动缺材料时，在它前面插入产出该材料的收集行动（带结束次数）。
  function autoSchedule() {
    if (!E.state || E.state.death) return false;
    var run = E.state.run;
    var changed = false;
    if (!run.queue.length) {
      var pick = E.autoPickAction();
      if (!pick) return false;
      run.queue.push(E.queueEntry(pick.key));
      changed = true;
    }
    for (var guard = 0; guard < 16; guard++) {
      if (!run.queue.length) break;
      var entry = E.entryAt(0);
      var act = entry ? A[E.queueKey(entry)] : null;
      if (!act) { run.queue.shift(); changed = true; continue; }
      var deficits = E.deficitsOf(act);
      if (!deficits.length) break;
      var inserted = false;
      for (var i = 0; i < deficits.length; i++) {
        var key = deficits[i];
        var src = E.gatherSourceFor(key, act.key);
        if (!src) continue;
        var deficit = Math.max(0, E.queueNeedOf(key) - E.inventoryOf(key));
        var count = E.gatherCount(src, key, deficit);
        if (count <= 0) continue;
        run.queue.unshift(E.queueEntry(src.key, count));
        changed = true;
        inserted = true;
        break;
      }
      if (!inserted) break;
    }
    return changed;
  }

  E.automationUnlocked = automationUnlocked;
  E.bumpAutomation = bumpAutomation;
  E.autoKindRank = autoKindRank;
  E.autoCompare = autoCompare;
  E.resourceYield = resourceYield;
  E.itemSourceIds = itemSourceIds;
  E.actionYieldsSource = actionYieldsSource;
  E.resourceCap = resourceCap;
  E.inventoryOf = inventoryOf;
  E.costAvailable = costAvailable;
  E.remainingCostOf = remainingCostOf;
  E.queueNeedOf = queueNeedOf;
  E.deficitsOf = deficitsOf;
  E.queueHasKey = queueHasKey;
  E.canMaterialize = canMaterialize;
  E.canPerformEventually = canPerformEventually;
  E.hasNonBattleAlternative = hasNonBattleAlternative;
  E.gatherSourceFor = gatherSourceFor;
  E.gatherCount = gatherCount;
  E.canAutoPick = canAutoPick;
  E.autoPickAction = autoPickAction;
  E.autoSchedule = autoSchedule;
})(typeof window !== 'undefined' ? window : globalThis);
