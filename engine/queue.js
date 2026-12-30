/* ============================================================
 * engine/queue.js — 队列与暂停
 *
 * 队列条目构造与兼容、开始/入队/单次/移出、暂停、战斗配置暂停、出队。
 * ============================================================ */
(function (G) {
  'use strict';

  var E = G.Engine = G.Engine || {};
  var A = G.ACTION_BY_KEY;

  /* ---------- 队列条目 ---------- */
  // 队列条目 { key, max, done }：max = -1 表示不额外限制完成次数（普通排队 / 正在重复）；
  // max >= 0 时，这一条队列在完成 max 次后自动停止（自动化插入的收集行动用）。
  function queueKey(entry) {
    return typeof entry === 'string' ? entry : (entry && entry.key);
  }

  function queueEntry(key, max, opts) {
    opts = opts || {};
    var entry = { key: key, max: max == null ? -1 : max, done: 0 };
    if (opts.once) entry.once = true;
    if (opts.singleRun) entry.singleRun = true;
    if (opts.bypassProtection) entry.bypassProtection = true;
    return entry;
  }

  // 兼容旧队列（字符串）和测试里直接写入的字符串
  function entryAt(index) {
    var q = E.state.run.queue;
    var e = q[index];
    if (typeof e === 'string') {
      e = E.queueEntry(e);
      q[index] = e;
    } else if (e && typeof e === 'object') {
      if (e.max == null) e.max = -1;
      if (e.done == null) e.done = 0;
    }
    return e;
  }

  function normalizeQueue(run) {
    if (!run) return;
    run.queue = (run.queue || []).map(function (e) {
      var key = E.queueKey(e);
      if (!key || !A[key]) return null;
      if (typeof e === 'string' || !e || typeof e !== 'object') return E.queueEntry(key);
      e.key = key;
      if (e.max == null) e.max = -1;
      if (e.done == null) e.done = 0;
      return e;
    }).filter(Boolean);
  }

  // 把正在执行的那一条从队列里拿掉（进度保留在 actionState 里）
  function dequeueActive(act) {
    var q = E.state.run.queue;
    if (q.length && E.queueKey(q[0]) === act.key) { q.shift(); return; }
    for (var i = 0; i < q.length; i++) {
      if (E.queueKey(q[i]) === act.key) { q.splice(i, 1); return; }
    }
  }

  /* ================= 队列 ================= */

  function autoHeld(key) {
    return !!(E.state && E.state.run.autoHold && E.state.run.autoHold[key]);
  }

  function holdAuto(key) {
    if (!E.state.run.autoHold) E.state.run.autoHold = {};
    E.state.run.autoHold[key] = true;
  }

  function releaseAutoHold(key) {
    if (E.state.run.autoHold) delete E.state.run.autoHold[key];
  }

  // 入队 / 开始只改队列，不清 state.paused：主动暂停保持，战斗配置暂停由 battleConfigOpen 保持；
  // 空队列本身不是主动暂停，新增行动后队列非空即可自然恢复。
  function startNow(key, opts) {
    if (opts === true) opts = { bypassProtection: true };
    opts = opts || {};
    var act = A[key];
    if (!act || E.actionAmount(act) <= 0 || E.isFinished(act) || E.blockedByActive(act)) return false;
    // 库存不够时，只要缺的材料都能靠当前自动化链补齐，也允许插到队首。
    // canStart 只看当下库存；canMaterialize 会递归检查产出来源与自动化档位。
    if (!E.canStartWithAutomation(act)) return false;
    // 右键 ▶：按单次截止规则放到队首，效果同右键 ＋
    if (opts.once) return E.enqueueOnce(key, !!opts.bypassProtection, true);
    var q = E.state.run.queue;
    // 只把其中一份移到队首，队列里其他同样的行动保留
    var i = -1;
    for (var j = 0; j < q.length; j++) {
      if (E.queueKey(q[j]) === key) { i = j; break; }
    }
    var entry = i >= 0 ? q.splice(i, 1)[0] : E.queueEntry(key, -1, opts);
    if (typeof entry === 'string') entry = E.queueEntry(key);
    if (opts.bypassProtection) entry.bypassProtection = true;
    if (opts.singleRun) entry.singleRun = true;
    q.unshift(entry);
    E.releaseAutoHold(key);
    return true;
  }

  function enqueue(key, opts) {
    if (opts === true) return E.enqueueOnce(key);
    if (opts && opts.once) return E.enqueueOnce(key, !!opts.bypassProtection);
    opts = opts || {};
    var act = A[key];
    if (!act || E.actionAmount(act) <= 0) return false;
    if (E.isFinished(act)) return false;
    if (E.blockedByActive(act)) return false;
    // 允许同名行动排多组（水 → 整理 → 水 → 整理）；满仓 / 缺料也先让排，
    // 轮到时若确实开不了，会按「材料不足直接移出队列」处理
    E.state.run.queue.push(E.queueEntry(key, -1, opts));
    E.releaseAutoHold(key);
    return true;
  }

  function enqueueOnce(key, bypassProtection, toFront) {
    var act = A[key];
    if (!act || E.actionAmount(act) <= 0) return false;
    if (E.isFinished(act)) return false;
    if (E.blockedByActive(act)) return false;
    var q = E.state.run.queue;
    // 它是一次性的截止项：已有的同名排队项收拢成一份，正在进行的保留当前进度；
    // 完成后暂停该行动的自动化，必须显式开始 / 入队 / 调档才会恢复。
    E.holdAuto(key);
    var keep = -1;
    for (var i = 0; i < q.length; i++) {
      if (E.queueKey(q[i]) === key) { keep = i; break; }
    }
    if (keep < 0) {
      var onceEntry = E.queueEntry(key, -1, { once: true, bypassProtection: !!bypassProtection });
      if (toFront) q.unshift(onceEntry);
      else q.push(onceEntry);
    } else {
      var entry = E.entryAt(keep);
      entry.once = true;
      entry.max = -1;
      if (bypassProtection) entry.bypassProtection = true;
      for (var j = q.length - 1; j > keep; j--) {
        if (E.queueKey(q[j]) === key) q.splice(j, 1);
      }
      if (toFront) {
        var at = q.indexOf(entry);
        if (at > 0) {
          q.splice(at, 1);
          q.unshift(entry);
        }
      }
    }
    return true;
  }

  function removeQueued(index) {
    if (index < 0 || index >= E.state.run.queue.length) return false;
    E.state.run.queue.splice(index, 1);
    return true;
  }

  function togglePause() {
    E.state.paused = !E.state.paused;
    return E.state.paused;
  }

  // 主界面战斗配置弹层打开期间暂停全部行动；关闭后沿用原来的主动 / 被动暂停状态。
  function setBattleConfigOpen(open) {
    if (!E.state) return false;
    E.state.battleConfigOpen = !!open;
    return E.state.battleConfigOpen;
  }

  E.queueKey = queueKey;
  E.queueEntry = queueEntry;
  E.entryAt = entryAt;
  E.normalizeQueue = normalizeQueue;
  E.dequeueActive = dequeueActive;
  E.autoHeld = autoHeld;
  E.holdAuto = holdAuto;
  E.releaseAutoHold = releaseAutoHold;
  E.startNow = startNow;
  E.enqueue = enqueue;
  E.enqueueOnce = enqueueOnce;
  E.removeQueued = removeQueued;
  E.togglePause = togglePause;
  E.setBattleConfigOpen = setBattleConfigOpen;
})(typeof window !== 'undefined' ? window : globalThis);
