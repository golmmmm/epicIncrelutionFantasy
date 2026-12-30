/* ============================================================
 * engine/tick.js — 心跳与死亡
 *
 * 主循环 tick、死亡快照与 die。
 * ============================================================ */
(function (G) {
  'use strict';

  var E = G.Engine = G.Engine || {};
  var BAL = G.BAL;
  var A = G.ACTION_BY_KEY;
  var ELEMENTS = G.ELEMENTS;

  /* ================= 死亡 ================= */

  // 只用于内存展示；写档不保存死亡快照，读档时由 run / permanent 重建。
  function buildDeathSnapshot(run, p, cause) {
    var t = run.elapsed || 0;
    var cloud = [];
    ELEMENTS.forEach(function (el) {
      var before = (run.cloudStartXp || {})[el] || 0;
      var after = (p.cloudXp || {})[el] || 0;
      if (after > before + 1e-9) {
        cloud.push({
          el: el,
          gain: after - before,
          fromLv: E.levelInfo(before, 'cloud').level,
          toLv: E.levelInfo(after, 'cloud').level
        });
      }
    });
    return {
      cause: cause,
      survival: t,
      maxHealthGain: E.maxHealthGain(t),
      apEarned: run.apEarned || 0,
      goldGain: run.goldDelta || 0,
      cloud: cloud,
      newSkills: (run.newSkills || []).slice(),
      newWeapons: (run.newWeapons || []).slice()
    };
  }

  function die(cause) {
    if (!E.state || E.state.death) return;
    var run = E.state.run;
    var p = E.state.permanent;
    var t = run.elapsed;

    // 存活超过 5 分钟后，生命上限 = 2^((t-300)/120)
    var gain = E.maxHealthGain(t);
    p.maxHealth += gain;
    p.stats.longestLife = Math.max(p.stats.longestLife, t);
    p.stats.totalPlaytime += t;
    p.stats.totalNoOfflinePlaytime = (p.stats.totalNoOfflinePlaytime || 0) +
      (run.elapsedNoOffline || 0);

    p.stats.generations += 1;
    E.markTutorialOnDeath();
    // 上一轮统计到「进入下一档」才轮转，死亡期间仍保留再上一轮数据。
    E.state.death = E.buildDeathSnapshot(run, p, cause);

    run.health = Math.max(0, run.health);
    run.ended = true;
    run.queue = [];
    E.state.paused = false;
    E.state.ending = false;
    E.state.endingFresh = false;
  }

  // 行动完成效果里的 death：先停在结局窗口，点击「自刎归天」后才正式死亡结算。
  function beginEnding() {
    if (!E.state || E.state.death) return false;
    E.state.ending = true;
    E.state.endingFresh = true;
    return true;
  }

  function confirmEnding() {
    if (!E.state || !E.state.ending || E.state.death) return false;
    E.state.ending = false;
    E.state.endingFresh = false;
    E.die('action');
    return !!E.state.death;
  }

  // 仅本次新完成的 death 返回 true；读档恢复的结局窗口不会重复触发备份。
  function takeEndingFresh() {
    if (!E.state || !E.state.ending || !E.state.endingFresh) return false;
    E.state.endingFresh = false;
    return true;
  }

  function isEnding() {
    return !!(E.state && E.state.ending && !E.state.death);
  }

  /* ================= 心跳 ================= */

  function tick(dt) {
    if (!E.state || E.state.death || E.state.ending) return;
    if (!(dt > 0)) return;
    if (dt > 0.25) dt = 0.25;

    var run = E.state.run;

    // 暂停：时间不推进，但离线时间照常累计（开着加速也不消耗）
    if (E.state.paused || E.state.battleConfigOpen) {
      E.accrueOffline(dt);
      return;
    }

    // 上一项完成后，先剔除主线区间 / 支线 / 分支条件已不满足的队首行动。
    E.pruneInvalidQueue();

    // 自动化：队列空时补一条；队首缺材料时在前面插入收集行动
    E.autoSchedule();
    if (!run.queue.length) {
      E.accrueOffline(dt);
      return;
    }

    var activeEntry = E.entryAt(0);
    var act = activeEntry ? A[E.queueKey(activeEntry)] : null;
    var amount = E.actionAmount(act);
    if (!act || amount <= 0 || E.isFinished(act)) {
      run.queue.shift();
      E.accrueOffline(dt);
      return;
    }

    var ff = E.fastForwardActive();
    var speed = ff ? BAL.FF_SPEED : E.offlineSpeed();
    var rate = E.actionRate(act);
    if (rate <= 0) {
      // 战斗没装备技能时推进为 0：同「材料不足」处理，直接移出队列让后面的行动继续
      E.dequeueActive(act);
      E.accrueOffline(dt);
      return;
    }

    var st = run.actionState[act.key];
    if (!st) { st = run.actionState[act.key] = { amount: 0, done: false, count: 0 }; }

    var dProg = rate * dt * speed;
    var maxProg = E.maxProgressForCost(act, st.amount);
    if (maxProg <= st.amount + 1e-12) {
      // 材料不够推进到下一个扣料点：直接移出队列，后面的行动才能继续
      E.dequeueActive(act);
      E.accrueOffline(dt);
      return;
    }

    var newProg = Math.min(st.amount + dProg, maxProg);
    var dtUsed = dProg > 0 ? dt * (newProg - st.amount) / dProg : 0;   // 真实秒数
    var simDt = dtUsed * speed;                                       // 游戏内秒数

    // 死亡保护：只拦会掉血的敌人行动。生命已经撑不住下一秒的净流逝时立刻停下；
    // 本 tick 会越过安全线时，只推进到安全线前，再把这一个行动移出队列。
    var protectionStop = false;
    var enemyDps = E.enemyLossOf(act);
    var m = E.mods();
    var totalLife = Math.max(0, run.health) + Math.max(0, run.storedHealth || 0);
    if (E.deathProtection && !activeEntry.bypassProtection &&
        act.enemy != null && enemyDps > 0 && totalLife > 0 &&
        E.hasNonBattleAlternative(act)) {
      var decayNow = 0.5 * m.decayMult * Math.pow(2, run.elapsed / 180);
      var netLoss = decayNow + enemyDps - m.healPerSec;
      if (netLoss > 0) {
        if (totalLife <= netLoss) {
          E.dequeueActive(act);
          E.accrueOffline(dt);
          return;
        }
        var safeSim = (totalLife - netLoss) / netLoss;
        if (simDt >= safeSim) {
          simDt = Math.max(0, safeSim - 1e-9);
          if (simDt <= 1e-12) {
            E.dequeueActive(act);
            E.accrueOffline(dt);
            return;
          }
          newProg = Math.min(maxProg, st.amount + rate * simDt);
          simDt = Math.max(0, (newProg - st.amount) / rate);
          dtUsed = simDt / speed;
          protectionStop = true;
        }
      }
    }

    // 右键单次：不是等到最后一点行动量，而是剩余进度不足 0.1 秒的速率时
    // 就把这一条移出队列（不触发完成结算）。大步长会越过截止线时，只推到线内。
    var onceStop = false;
    if (!protectionStop && activeEntry.once) {
      var onceMargin = rate * 0.1;
      var remainingNow = amount - st.amount;
      if (remainingNow < onceMargin) {
        E.dequeueActive(act);
        E.accrueOffline(dt);
        return;
      }
      var onceLine = amount - onceMargin;
      if (newProg > onceLine) {
        newProg = Math.min(newProg, amount - onceMargin * 0.5);
        simDt = (newProg - st.amount) / rate;
        dtUsed = simDt / speed;
        onceStop = true;
      }
    }

    // 完成即扣生命的一次性效果：若完成时（含下一拍自然生命变化）仍不足以支付，
    // 则在完成前强制停止并保留当前进度；Shift 开始 / 入队可绕过。
    var healthLoss = E.healthLossOf(act);
    if (!protectionStop && !onceStop && healthLoss > 0 && E.deathProtection &&
        !activeEntry.bypassProtection && newProg >= amount - 1e-9) {
      var projectedDecay = 0.5 * m.decayMult * Math.pow(2, (run.elapsed + simDt) / 180);
      var projectedLife = E.settleLifeDelta(
        run.health, run.storedHealth, E.state.permanent.maxHealth,
        (m.healPerSec - projectedDecay - enemyDps) * simDt
      );
      if (projectedLife.health + projectedLife.stored < healthLoss - 1e-9) {
        E.dequeueActive(act);
        E.accrueOffline(dt);
        return;
      }
    }

    // 时间流逝 + 生命；统计按实际结算元素汇总（不定元素取本次装备技能的元素）
    var xpEl = E.elementOf(act);
    run.elapsed += simDt;
    // 无离线时间版：离线加速的三倍速只记真实经过的 dtUsed；正常 / 快进按游戏时间记。
    run.elapsedNoOffline = (run.elapsedNoOffline || 0) +
      ((!ff && speed > 1) ? dtUsed : simDt);
    if (!run.actionTimes) run.actionTimes = {};
    run.actionTimes[act.key] = (run.actionTimes[act.key] || 0) + simDt;
    if (!run.elementTimes) run.elementTimes = {};
    run.elementTimes[xpEl] = (run.elementTimes[xpEl] || 0) + simDt;
    var decay = 0.5 * m.decayMult * Math.pow(2, run.elapsed / 180);
    if (E.applyLifeDelta((m.healPerSec - decay - enemyDps) * simDt)) {
      E.die('health');
      return;
    }

    // 重开快进：每 1 真实秒消耗 29 秒储备，用完自动关掉；离线消耗被强制停掉
    if (ff) {
      run.fastForward = Math.max(0, (run.fastForward || 0) - dtUsed * BAL.FF_COST);
      if (run.fastForward <= 1e-9) {
        run.fastForward = 0;
        run.fastForwardOn = false;
        if (E.autoOfflineAfterFastForward && (run.offlineReserve || 0) > 0) {
          run.offlineBoost = true;
        }
      }
    } else if (speed > 1) {
      // 离线时间：每 1 真实秒消耗 2 秒储备；用完自动关掉加速
      run.offlineReserve = Math.max(0, run.offlineReserve - dtUsed * BAL.OFFLINE_BURN);
      if (run.offlineReserve <= 1e-9) {
        run.offlineReserve = 0;
        run.offlineBoost = false;
      }
    }

    // 行动推进 + 按刻度扣整份材料 + 经验（推进量即经验量）
    var credit = newProg - st.amount;
    E.consumeDue(act, st.amount, newProg);
    st.amount = newProg;
    run.baseXp[xpEl] = (run.baseXp[xpEl] || 0) + credit;
    E.state.permanent.cloudXp[xpEl] = (E.state.permanent.cloudXp[xpEl] || 0) + credit;

    if (protectionStop || onceStop) {
      E.dequeueActive(act);
      return;
    }

    // 浮点累计会差最后 1e-13，留一点容差
    if (st.amount >= amount - 1e-9) {
      var finishingEntry = E.entryAt(0);
      // 右键单次：在完成结算前就把这一条移出队列，避免可重复行动自动续跑 / 误动后面的同名项
      var removedBeforeComplete = !!(finishingEntry && finishingEntry.once);
      if (removedBeforeComplete) run.queue.shift();
      E.complete(act, finishingEntry, removedBeforeComplete);
      return;
    }

    // 这一下刚好把材料用光：还能走，但走不到下一个扣料点，直接移出队列
    if (E.maxProgressForCost(act, st.amount) <= st.amount + 1e-12) {
      E.dequeueActive(act);
    }
  }

  E.buildDeathSnapshot = buildDeathSnapshot;
  E.die = die;
  E.beginEnding = beginEnding;
  E.confirmEnding = confirmEnding;
  E.takeEndingFresh = takeEndingFresh;
  E.isEnding = isEnding;
  E.tick = tick;
})(typeof window !== 'undefined' ? window : globalThis);
