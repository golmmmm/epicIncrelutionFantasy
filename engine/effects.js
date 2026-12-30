/* ============================================================
 * engine/effects.js — 完成结算、奖励与记录
 *
 * 行动完成统一入口、effect / firstDrop 结算、修改变量、技能武器金币发放、剧情与完成时间记录。
 * ============================================================ */
(function (G) {
  'use strict';

  var E = G.Engine = G.Engine || {};
  var BAL = G.BAL;
  var A = G.ACTION_BY_KEY;

  /* ================= 记录 ================= */

  // 4/5 类行动：记录本轮回最近一次完成时间，并与存档中的上一次轮回完成时间求差。
  function recordActionFinish(act) {
    if (!act || (act.kind !== 4 && act.kind !== 5)) return null;
    if (!E.state.run.actionFinishTimes) E.state.run.actionFinishTimes = {};
    if (!E.state.finishDeltas) E.state.finishDeltas = {};
    var previousMap = (E.state.permanent.stats && E.state.permanent.stats.lastActionFinishes) || {};
    var previous = previousMap[act.key];
    var now = E.state.run.elapsed || 0;
    var delta = (typeof previous === 'number' && isFinite(previous)) ? now - previous : null;
    E.state.run.actionFinishTimes[act.key] = now;
    E.state.finishDeltas[act.key] = delta;
    return { time: now, delta: delta };
  }

  function lastActionFinishDelta(key) {
    if (!E.state || !E.state.finishDeltas ||
        !Object.prototype.hasOwnProperty.call(E.state.finishDeltas, key)) return null;
    return E.state.finishDeltas[key];
  }

  function logStory(act, completedBefore, deltaOverride) {
    if (!act.story) return null;
    var hist = E.state.history[act.key] || (E.state.history[act.key] = []);
    var prev = hist.length ? hist[hist.length - 1] : null;
    var delta = deltaOverride !== undefined
      ? deltaOverride
      : ((prev == null || act.key === '410-100') ? null : E.state.run.elapsed - prev);
    var entry = {
      t: E.state.run.elapsed,
      name: act.name,
      story: act.story,
      completedBefore: !!completedBefore,
      // 4/5 类用存档中的上轮回完成时间；其余保留内存对比；开局不做对比。
      delta: delta,
      gen: E.state.permanent.stats.generations + 1
    };
    E.state.log.push(entry);
    hist.push(E.state.run.elapsed);
    // 剧情记录与「对比上局」各保留最近三条（只在内存）
    if (hist.length > 3) hist.shift();
    if (E.state.log.length > 3) E.state.log.splice(0, E.state.log.length - 3);
    return entry;
  }

  // 上次完成行动随存档保存，读档时用来恢复剧情窗口的最后一行。
  function recordLastCompletion(act, delta, completedBefore) {
    if (!act || !E.state || !E.state.run) return;
    E.state.run.lastCompleted = {
      id: act.id,
      key: act.key,
      time: E.state.run.elapsed || 0,
      delta: (typeof delta === 'number' && isFinite(delta)) ? delta : null,
      completedBefore: !!completedBefore
    };
  }

  function restoreLastCompletion(run) {
    var last = run && run.lastCompleted;
    if (!E.state || !last || !last.key) return null;
    var act = A[last.key];
    if (!act) return null;
    var delta = (typeof last.delta === 'number' && isFinite(last.delta)) ? last.delta : null;
    var entry = {
      t: Number(last.time) || 0,
      name: act.name,
      story: act.story || '',
      completedBefore: !!last.completedBefore,
      delta: delta,
      gen: E.state.permanent.stats.generations + 1
    };
    E.state.log.push(entry);
    if (E.state.log.length > 3) E.state.log.splice(0, E.state.log.length - 3);
    return entry;
  }

  function hasDeathEffect(act) {
    return E.effectsOf(act).some(function (ef) {
      return !!(ef && ef.type === 'death');
    });
  }

  function completeOpening() {
    var act = A['410-100']; // 开局：行动量 0 的开场事件
    if (!act) return;
    if (E.state.run.actionState[act.key] && E.state.run.actionState[act.key].done) return;
    E.state.run.actionState[act.key] = { amount: E.actionAmount(act), done: true, count: 1 };
    E.logStory(act, false);
    E.recordLastCompletion(act, null, false);
  }

  /* ================= 完成 / 效果 ================= */

  function grantSkill(id) {
    var sk = G.SKILL_BY_ID[id];
    if (!sk) return false;
    if (E.state.permanent.skills[id]) return false;
    E.state.permanent.skills[id] = sk.baseLevel || 1;
    if (E.state.permanent.discovered.skills.indexOf(id) < 0) {
      E.state.permanent.discovered.skills.push(id);
    }
    if (E.state.run.newSkills.indexOf(id) < 0) {
      E.state.run.newSkills.push(id);
    }
    return true;
  }

  function grantWeapon(id) {
    var w = G.WEAPON_BY_ID[id];
    if (!w) return false;
    if (E.state.permanent.discovered.weapons.indexOf(id) < 0) {
      E.state.permanent.discovered.weapons.push(id);
    }
    if (E.ownsWeapon(id)) return false;
    if (!E.state.run.newWeapons) E.state.run.newWeapons = [];
    E.state.run.newWeapons.push(id);
    return true;
  }

  // 所有金币变化都走这里：permanent.gold 是余额，run.goldDelta 只记本轮回的总增减。
  function changeGold(amount) {
    if (typeof amount !== 'number' || !isFinite(amount) || amount === 0) return;
    E.state.permanent.gold = (E.state.permanent.gold || 0) + amount;
    E.state.run.goldDelta = (E.state.run.goldDelta || 0) + amount;
  }

  // 首次完成的额外奖励：数据表里的 firstDrop（AP / 金币 / 武器 / 技能）
  function applyFirstDrop(act) {
    if (!act || !act.firstDrop) return;
    var drops = Array.isArray(act.firstDrop) ? act.firstDrop : [act.firstDrop];
    drops.forEach(function (fd) {
      if (!fd) return;
      if (typeof fd.ap === 'number') {
        E.state.permanent.ap.available += fd.ap;
        E.state.run.apEarned += fd.ap;
      }
      if (typeof fd.gold === 'number') E.changeGold(fd.gold);
      if (fd.skill != null) E.grantSkill(fd.skill);
      if (fd.weapon != null) E.grantWeapon(fd.weapon);
    });
  }

  function defaultMods() {
    return {
      healPerSec: 0, decayMult: 1, actionEfficiency: { all: 1 }, damageTaken: 1,
      damage: 1, enemyHit: 1, activeSkillPower: 1
    };
  }

  // 行动奖励统一成数组：effect 可以写单个对象，也可以写数组
  function effectsOf(act) {
    if (!act || !act.effect) return [];
    return Array.isArray(act.effect) ? act.effect : [act.effect];
  }

  // 可累积的部分：回血 / 流失 / buff，写进 run.mods
  function applyModsEffect(ef, run) {
    var m = run.mods;
    if (ef.type === 'healPerSec') m.healPerSec += ef.value;
    else if (ef.type === 'decayMult') m.decayMult *= ef.value;
    else if (ef.type === 'actionEfficiency') {
      var els = (ef.elements == null || ef.elements === 'all')
        ? ['all']
        : (Array.isArray(ef.elements) ? ef.elements : [ef.elements]);
      els.forEach(function (el) {
        m.actionEfficiency[el] = (m.actionEfficiency[el] || 1) * ef.mult;
      });
    } else if (ef.type === 'damageTaken') {
      m.damageTaken *= ef.mult;
    } else if (ef.type === 'damage') {
      m.damage = (m.damage || 1) * ef.mult;
    } else if (ef.type === 'enemyHit') {
      m.enemyHit = (m.enemyHit || 1) * ef.mult;
    } else if (ef.type === 'activeSkillPower') {
      m.activeSkillPower = (m.activeSkillPower || 1) * ef.mult;
    }
  }

  // 一条奖励：一次性部分 + 可累积部分
  function applyOneEffect(ef) {
    if (!ef) return null;
    var apGain = 0;
    if (typeof ef.ap === 'number') apGain += ef.ap;
    if (ef.type === 'ap' && typeof ef.value === 'number') apGain += ef.value;
    if (apGain) {
      E.state.permanent.ap.available += apGain;
      E.state.run.apEarned += apGain;
    }
    if (typeof ef.gold === 'number') E.changeGold(ef.gold);
    if (ef.skill != null) E.grantSkill(ef.skill);
    var weaponId = ef.weapon != null ? ef.weapon : (ef.type === 'weapon' ? ef.value : null);
    if (weaponId != null) E.grantWeapon(weaponId);
    if (ef.type === 'gain') {
      var gainKey = G.elementKey(ef.element, ef.level == null ? E.elementLevel(ef.element) : ef.level);
      var have = E.state.run.inventory[gainKey] || 0;
      E.state.run.inventory[gainKey] = Math.min(E.resourceCap(gainKey), have + ef.amount);
    } else if (ef.type === 'item') {
      var key = G.itemKey(ef.item);
      var got = E.state.run.inventory[key] || 0;
      E.state.run.inventory[key] = Math.min(BAL.ITEM_CAP, got + (ef.amount || 1));
    } else if (ef.type === 'subProgress') {
      if (!ef.line) return;
      E.state.run.subLines[ef.line] = (E.state.run.subLines[ef.line] || 0) + (ef.value || 0);
    } else if (ef.type === 'mainProgress') {
      E.state.run.mainProgress += (ef.value || 0);
    } else if (ef.type === 'storedHealth') {
      var stored = (ef.value || 0) +
        (E.state.permanent.maxHealth || 0) * ((ef.maxHealthPercent || 0) / 100);
      if (stored > 0) E.state.run.storedHealth = (E.state.run.storedHealth || 0) + stored;
    } else if (ef.type === 'convertActionHeal') {
      var actionHeal = Math.max(0, E.state.run.mods.healPerSec || 0);
      E.state.run.mods.healPerSec = 0;
      var factor = typeof ef.multiplier === 'number' ? ef.multiplier : 1;
      if (actionHeal > 0 && factor > 0) {
        E.state.run.storedHealth = (E.state.run.storedHealth || 0) + actionHeal * factor;
      }
    } else if (ef.type === 'healthLoss') {
      var loss = typeof ef.value === 'number' && isFinite(ef.value) ? Math.max(0, ef.value) : 0;
      if (loss > 0 && E.applyLifeDelta(-loss)) return 'health';
    }
    E.applyModsEffect(ef, E.state.run);
    return ef.type === 'death' ? 'action' : null;
  }

  // 旧存档没有 run.mods：按已完成行动（含次数）重放一遍
  function rebuildRunMods(run) {
    run.mods = E.defaultMods();
    Object.keys(run.actionState).forEach(function (key) {
      var st = run.actionState[key];
      if (!st || !st.done) return;
      var act = A[key];
      if (!act) return;
      var n = st.count || 1;
      for (var i = 0; i < n; i++) {
        E.effectsOf(act).forEach(function (ef) { E.applyModsEffect(ef, run); });
      }
    });
  }

  function healthLossOf(act) {
    var total = 0;
    E.effectsOf(act).forEach(function (ef) {
      if (ef && ef.type === 'healthLoss' && typeof ef.value === 'number' &&
          isFinite(ef.value) && ef.value > 0) total += ef.value;
    });
    return total;
  }

  // 战斗类（kind 5 / 6）每次完成时，按已点亮里程碑叠加金币奖励。
  function battleGoldBonus() {
    var total = 0;
    E.eachMilestoneEffect(function (ef) {
      if (ef.type === 'battleGold' && typeof ef.value === 'number' && isFinite(ef.value)) {
        total += ef.value;
      }
    });
    return total;
  }

  // 每次完成的统一结算入口：主线 / 支线 / AP / 物品 / 回血 / buff 全在 effect 里。
  // 返回致死原因（'health' / 'action'），不致死时返回 null。
  function applyCompletion(act) {
    var fatal = null;
    if (E.isBattleAction(act)) {
      var bonus = E.battleGoldBonus();
      if (bonus) E.changeGold(bonus);
    }
    E.effectsOf(act).forEach(function (ef) {
      if (fatal) return;
      var cause = E.applyOneEffect(ef);
      if (cause) fatal = cause;
    });
    return fatal;
  }

  function complete(act, activeEntry, activeRemoved) {
    var run = E.state.run;
    var st = run.actionState[act.key];
    if (!st) { st = run.actionState[act.key] = { amount: 0, done: false, count: 0 }; }
    // 首次奖励只认历代第一次完成；本轮回的 done 会随轮回重置，不能拿来判首次
    var firstEver = E.state.permanent.discovered.actions.indexOf(act.key) < 0;
    var entry = activeEntry === undefined ? (run.queue.length ? E.entryAt(0) : null) : activeEntry;
    if (entry && E.queueKey(entry) === act.key) {
      entry.done = (entry.done || 0) + 1;
    }
    st.done = true;
    st.count = (st.count || 0) + 1;
    st.amount = E.isRepeatable(act) ? 0 : E.actionAmount(act);

    var finish = E.recordActionFinish(act);
    var fatal = E.applyCompletion(act);
    if (E.isBattleAction(act)) {
      // 保留这次完成该战斗行动所用的技能 / 装备组合（跨轮回）
      var usedPreset = E.presetOf(act.key);
      if (!E.state.permanent.battlePresets) E.state.permanent.battlePresets = {};
      E.state.permanent.battlePresets[act.key] = {
        skill: usedPreset.skill == null ? null : usedPreset.skill,
        weapon: usedPreset.weapon == null ? null : usedPreset.weapon
      };
    }

    if (firstEver) {
      E.state.permanent.discovered.actions.push(act.key);
      E.applyFirstDrop(act);
    }

    var logEntry = E.logStory(act, !firstEver, finish ? finish.delta : undefined);
    var completionDelta = finish ? finish.delta : (logEntry ? logEntry.delta : null);
    E.recordLastCompletion(act, completionDelta, !firstEver);
    E.recordChapterCompletions();
    E.syncDiscoveredElements();
    E.syncTutorial();

    if (fatal === 'action') {
      // 结局窗口期间停表；若后续更新移除了 death 效果，不应让已完成的条目立即再结算一次。
      E.dequeueActive(act);
      E.beginEnding();
      return;
    }
    if (fatal) {
      E.die(fatal);
      return;
    }

    // 可重复行动默认在同一个队列条目里循环，直到背包上限 / 材料不足；
    // 不能继续时才把这一条从队列里移掉。
    if (!activeRemoved && !E.shouldRepeat(act, entry)) {
      E.dequeueActive(act);
    }
  }

  E.recordActionFinish = recordActionFinish;
  E.lastActionFinishDelta = lastActionFinishDelta;
  E.logStory = logStory;
  E.recordLastCompletion = recordLastCompletion;
  E.restoreLastCompletion = restoreLastCompletion;
  E.hasDeathEffect = hasDeathEffect;
  E.completeOpening = completeOpening;
  E.grantSkill = grantSkill;
  E.grantWeapon = grantWeapon;
  E.changeGold = changeGold;
  E.applyFirstDrop = applyFirstDrop;
  E.defaultMods = defaultMods;
  E.effectsOf = effectsOf;
  E.applyModsEffect = applyModsEffect;
  E.applyOneEffect = applyOneEffect;
  E.rebuildRunMods = rebuildRunMods;
  E.healthLossOf = healthLossOf;
  E.battleGoldBonus = battleGoldBonus;
  E.applyCompletion = applyCompletion;
  E.complete = complete;
})(typeof window !== 'undefined' ? window : globalThis);
