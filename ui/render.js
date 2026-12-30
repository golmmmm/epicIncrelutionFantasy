/* ============================================================
 * ui/render.js — 主界面构建与每帧更新
 *
 * 结构签名、行动/队列/剧情/背包/主角区渲染、updateFrame 原地更新、离线时间显示。
 * ============================================================ */
(function (G) {
  'use strict';

  var U = G.UI = G.UI || {};
  var Game = G.Game;
  var BAL = G.BAL;
  var A = G.ACTION_BY_KEY;

  var REF = { skills: {}, elements: {}, rows: {} };
  var statsLastRenderAt = 0;

  /* ================= 结构签名 ================= */
  // 只有会改变 DOM 结构的状态才触发重建；进度、资源数量、已消耗、次数等动态值
  // 由 updateFrame() 原地更新 —— 行动完成 / 消耗资源不会替换正在悬浮的行动行。

  function structureSignature() {
    var s = Game.state, run = s.run, p = s.permanent;
    var visible = G.ACTIONS.filter(function (act) { return Game.isVisible(act); })
      .map(function (act) { return act.key; }).join(',');
    return [
      'mp' + run.mainProgress,
      'sl' + JSON.stringify(run.subLines || {}),
      s.death ? 'd' : 'a',
      'vis' + visible,
      'el' + p.discovered.elements.join(','),
      'sk' + p.discovered.skills.join(','),
      'nw' + (run.newWeapons || []).join(',')
    ].join('/');
  }

  // 队列条目结构（不含 done：自动收集的次数文字由 updateFrame 原地更新）。
  function queueSignature() {
    return Game.state.run.queue.map(function (e) {
      if (typeof e === 'string') return e;
      if (!e) return '';
      var max = e.max >= 0 ? e.max : -1;
      return e.key + '#' + max + (e.once ? '!' : '') + (e.singleRun ? '~' : '') +
        (e.bypassProtection ? '^' : '');
    }).join(',');
  }

  // 背包物品清单（含数量）：物品数变化时只重建背包，不动行动行。
  function inventorySignature() {
    var inv = Game.state.run.inventory || {};
    return Object.keys(inv).filter(function (k) {
      return k.indexOf('item:') === 0 && (inv[k] || 0) > 0;
    }).sort().map(function (k) { return k + '=' + U.fmtNum(inv[k], 2); }).join(',');
  }

  function storySignature() {
    return (Game.log || []).map(function (e) {
      return e.t + '|' + e.name + '|' + (e.story ? 1 : 0) + '|' + (e.delta == null ? '' : e.delta);
    }).join(',');
  }

  function repeatActions() {
    return Game.actionsOfKind(2).concat(Game.actionsOfKind(6))
      .sort(function (a, b) { return a.id - b.id; });
  }

  function rememberViewSignatures() {
    U.lastSig = U.structureSignature();
    U.lastQueueSig = U.queueSignature();
    U.lastInvSig = U.inventorySignature();
    U.lastStorySig = U.storySignature();
    U.lastAutoPaneSig = U.autoPaneSignature();
  }

  /* ================= 构建 ================= */

  // 当前区域 = kind 4（普通区域行动）+ kind 5（战斗行动）
  function areaActions() {
    return Game.actionsOfKind(4).concat(Game.actionsOfKind(5))
      .sort(function (a, b) { return a.id - b.id; });
  }

  function buildAll() {
    var anchor = U.tipAnchorOf(U.tipRow);
    U.hideActionTip();
    U.hideEnemyTip();
    U.closeCombatPop();
    REF.skills = {};
    REF.elements = {};
    REF.rows = {};
    U.buildSkillsStrip();
    U.buildElements();
    U.buildRows(U.repeatActions(), U.$('act-repeat'), '暂无可用行动');
    U.buildRows(Game.actionsOfKind(3), U.$('act-build'), '暂无可用行动');
    U.buildRows(U.areaActions(), U.$('act-area'), '暂无可用行动');
    U.buildQueue();
    U.buildInv();
    U.buildStory();
    U.buildActorHud();
    U.$('demo-hint').textContent = '';
    U.$('demo-hint').style.display = 'none';
    U.updateFrame();
    U.lastAutoPaneSig = null;
    U.updateAutoPaneIfNeeded();
    U.restoreActionTip(anchor);
    U.rememberViewSignatures();
  }

  function buildSkillsStrip() {
    var wrap = U.$('top-skills-row');
    wrap.innerHTML = '';
    Game.displayElements().forEach(function (el) {
      var b = document.createElement('div');
      b.className = 'skills-block';
      b.innerHTML =
        '<p><i class="fas ' + U.elIcon(el) + '"></i> ' + el + ' <span class="eff">1.00</span></p>' +
        '<div class="progress top-skills-progress"><div class="progress-bar experience" style="width:0%"></div></div>' +
        '<div class="progress top-skills-progress instinct"><div class="progress-bar instinct" style="width:0%"></div></div>' +
        '<div class="tip"><table>' +
          '<tr><th></th><th>本轮回</th><th>云存档</th></tr>' +
          '<tr><th>等级</th><td class="t-bl">Lv.1</td><td class="t-cl">Lv.1</td></tr>' +
          '<tr><th>经验</th><td class="t-bx">0</td><td class="t-cx">0</td></tr>' +
          '<tr><th>升级需要</th><td class="need t-bn">0</td><td class="need t-cn">0</td></tr>' +
        '</table><div class="tip-sum">总效率 <b class="t-ef">×1.00</b></div></div>';
      b.addEventListener('mouseenter', function () { U.openElementTip(b); });
      b.addEventListener('mouseleave', function () { U.closeElementTip(b); });
      wrap.appendChild(b);
      REF.skills[el] = {
        eff: b.querySelector('.eff'),
        baseBar: b.querySelector('.progress-bar.experience'),
        cloudBar: b.querySelector('.progress-bar.instinct'),
        bl: b.querySelector('.t-bl'),
        cl: b.querySelector('.t-cl'),
        bx: b.querySelector('.t-bx'),
        cx: b.querySelector('.t-cx'),
        bn: b.querySelector('.t-bn'),
        cn: b.querySelector('.t-cn'),
        ef: b.querySelector('.t-ef')
      };
    });
  }

  function buildElements() {
    var box = U.$('el-list');
    box.innerHTML = '';
    Game.displayElements().forEach(function (el) {
      var act = null;
      G.ACTIONS.forEach(function (a) {
        if (a.kind === 1 && a.element === el) act = a;
      });
      var visible = act && Game.isVisible(act);
      var row = document.createElement('div');
      row.className = 'el-row';
      row.dataset.tipKey = act ? act.key : '';
      var html = '<i class="fas ' + U.elIcon(el) + ' ei"></i><span class="nm">' + el + '</span>';
      if (visible) {
        var lv = Game.elementLevel(el);
        var cap = Game.elementCap(el, lv);
        html += '<span class="cnt">0<i>/' + cap + '</i><em class="el-lv">Lv.' + lv + '</em></span>' +
          '<span class="num off" data-auto="' + act.key + '">0</span>' +
          '<i class="fas fa-play row-btn" data-start="' + act.key + '" title="左键现在开始 · 右键单次置顶"></i>' +
          '<i class="fas fa-plus row-btn" data-queue="' + act.key + '" title="加入队列"></i>' +
          '<span class="el-prog"><i></i></span>';
      } else {
        html += '<span class="cnt none">—</span>';
      }
      row.innerHTML = html;
      box.appendChild(row);
      REF.elements[el] = {
        row: row,
        cnt: row.querySelector('.cnt'),
        num: row.querySelector('.num'),
        play: row.querySelector('[data-start]'),
        plus: row.querySelector('[data-queue]'),
        prog: row.querySelector('.el-prog i')
      };
    });
  }

  function buildRows(acts, tbody, emptyText) {
    tbody.innerHTML = '';
    if (!acts.length) {
      tbody.innerHTML = '<tr><td class="empty-line">' + emptyText + '</td></tr>';
      return;
    }
    acts.forEach(function (act) {
      var tr = document.createElement('tr');
      tr.className = 'action-row';
      tr.dataset.key = act.key;
      tr.dataset.tipKey = act.key;
      var goal = '';
      var combat = U.isBattleAct(act)
        ? '<span class="combat-tag"><i class="fas fa-sword"></i> 战斗</span>' : '';
      var enemyTag = U.enemyTagHTML(act);
      var preset = U.presetButtonHTML(act);
      tr.innerHTML =
        '<td>' +
          '<div class="head">' +
            '<span class="name"><i class="fas ' + U.iconOf(act) + '"></i> <span class="txt">' +
              U.esc(act.name) + '</span>' + goal + combat + enemyTag + U.exclusiveIconHTML(act) + preset + '</span>' +
            '<span class="meta"></span>' +
          '</div>' +
          '<div class="progress job-progress"><div class="progress-bar job" style="width:0%"></div></div>' +
        '</td>' +
        '<td class="rowbtns">' +
          '<span class="num off" data-auto="' + act.key + '">0</span>' +
          '<i class="fas fa-play" data-start="' + act.key + '" title="左键现在开始 · Shift+左键单次 · 右键单次置顶"></i>' +
          '<i class="fas fa-plus" data-queue="' + act.key + '" title="左键加入队列 · Shift+左键单次 · 右键单次"></i>' +
        '</td>';
      tbody.appendChild(tr);
      REF.rows[act.key] = {
        tr: tr,
        meta: tr.querySelector('.meta'),
        bar: tr.querySelector('.progress-bar.job'),
        num: tr.querySelector('.num'),
        play: tr.querySelector('[data-start]'),
        plus: tr.querySelector('[data-queue]'),
        preset: tr.querySelector('.sword-btn')
      };
    });
  }

  function buildQueue() {
    var box = U.$('queue-list');
    var q = Game.state.run.queue;
    if (!q.length) {
      box.innerHTML = '<div class="empty-line">队列为空 · 游戏暂停</div>';
      return;
    }
    var groups = [];
    q.forEach(function (entry, i) {
      var key = typeof entry === 'string' ? entry : entry.key;
      var max = entry && typeof entry === 'object' && entry.max >= 0 ? entry.max : -1;
      var done = entry && typeof entry === 'object' ? (entry.done || 0) : 0;
      var once = !!(entry && typeof entry === 'object' && entry.once);
      var singleRun = !!(entry && typeof entry === 'object' && entry.singleRun);
      var bypass = !!(entry && typeof entry === 'object' && entry.bypassProtection);
      var last = groups[groups.length - 1];
      if (last && last.key === key && last.max < 0 && max < 0 &&
          !last.once && !once && !last.singleRun && !singleRun && last.bypass === bypass) last.n += 1;
      else groups.push({ key: key, max: max, done: done, once: once, singleRun: singleRun, bypass: bypass, n: 1, idx: i });
    });
    box.innerHTML = groups.map(function (g) {
      var act = A[g.key];
      if (!act) return '';
      var active = g.idx === 0;
      var repeat = Game.isRepeatable(act);
      var target = Game.gainElementOf(act);
      var targetKey = Game.gainKeyOf(act);
      var targetCap = targetKey ? Game.resourceCap(targetKey) : BAL.ELEMENT_CAP;
      var remain = g.max >= 0 ? Math.max(0, g.max - g.done) : 0;
      var title = '';
      if (g.max >= 0) title = '自动收集材料：再完成 ' + remain + ' 次后停止';
      else if (g.once) title = '单次执行：剩余不足 0.1 秒的推进量时移出队列，不结算完成';
      else if (g.singleRun && repeat) title = '单次收集：完成一次后停止';
      else if (active && repeat && target) {
        title = Game.getCollectStrategy() === 'fill'
          ? '重复执行，直到「' + target + ' Lv.' + Game.gainLevelOf(act) + '」达到 ' + targetCap + ' 自动停止'
          : '重复执行：队列需要「' + target + ' Lv.' + Game.gainLevelOf(act) +
            '」时收够所需之和，否则收满（最多 ' + targetCap + '）';
      }
      if (g.bypass) title += (title ? '；' : '') + '已绕过死亡保护';
      title += (title ? '；' : '') + 'Shift+左键/右键可强制停止';
      var meta = '';
      if (active) {
        var activeMeta = g.max >= 0 ? '收集剩 ' + remain + ' 次'
          : (g.once ? '' : (repeat ? (g.singleRun ? '单次收集中' : '重复中') : '进行中'));
        if (activeMeta) meta = '<span class="q-meta">' + activeMeta + '</span>';
      }
      if (g.max >= 0 && !active) {
        meta += '<span class="q-meta">自动收集×' + remain + '</span>';
      } else if (g.singleRun && repeat && !active) {
        meta += '<span class="q-meta">单次收集</span>';
      } else if (g.max < 0 && g.n > 1) {
        meta += '<span class="q-meta">×' + g.n + '</span>';
      }
      var onceIcon = g.once
        ? '<i class="fas fa-step-forward q-once-icon" title="右键单次项：完成前约 0.1 秒停止并移出队列"></i>'
        : '';
      return '<div class="q-row' + (active ? ' active' : '') + '" title="' + title + '" data-tip-key="' + g.key + '" data-idx="' + g.idx + '">' +
        '<span class="q-nm"><i class="fas ' + U.iconOf(act) + '"></i> ' + U.esc(act.name) +
          U.exclusiveIconHTML(act) + '</span>' +
        onceIcon +
        meta +
        '<i class="fas fa-times q-del" data-idx="' + g.idx + '" title="从队列移除"></i>' +
        '</div>';
    }).join('');
  }

  function buildStory() {
    var box = U.$('performance-table');
    var log = Game.log || [];
    if (!log.length) {
      box.innerHTML = '<div class="empty-line">暂无记录</div>';
      return;
    }
    box.innerHTML = log.slice().reverse().map(function (e) {
      var delta = '<span class="dim">—</span>';
      if (e.delta != null) {
        delta = Math.abs(e.delta) < 1
          ? '<span class="dim">±0</span>'
          : (e.delta > 0 ? '+' : '−') + U.fmtTime(Math.abs(e.delta));
      }
      return '<div class="row">' +
        '<div class="col-2 t">' + U.fmtTime(e.t) + '</div>' +
        '<div class="col-2 d">' + delta + '</div>' +
        '<div class="col-3">' + U.esc(e.name) + '</div>' +
        '<div class="col-5">' +
          (e.story ? '<span class="story' + (e.completedBefore ? ' seen' : '') + '">' +
            U.esc(e.story) + '</span>' : '<span class="dim">—</span>') +
        '</div>' +
      '</div>';
    }).join('');
  }

  // 背包：物品和元素共用 run.inventory，物品键是 'item:<id>'
  function buildInv() {
    var box = U.$('inv-list');
    if (!box) return;
    var run = Game.state.run;
    var keys = Object.keys(run.inventory).filter(function (k) {
      return k.indexOf('item:') === 0 && (run.inventory[k] || 0) > 0;
    });
    if (!keys.length) {
      box.innerHTML = '<span class="empty-line">暂无物品</span>';
      return;
    }
    box.innerHTML = keys.map(function (k) {
      var it = G.ITEM_BY_ID[parseInt(k.slice(5), 10)];
      return '<div class="item-row" title="' + U.esc(it && it.desc ? it.desc : '') + '">' +
        '<i class="fas ' + ((it && it.icon) || 'fa-cube') + '"></i>' +
        '<span class="nm">' + U.esc(it ? it.name : k) + '</span>' +
        '<span class="tagm">×' + U.fmtNum(run.inventory[k], 0) + '</span></div>';
    }).join('');
  }

  // 右下角没腿的元素抗性：与战斗结算共用 Game.playerResistance() 的数组与元素顺序。
  function buildActorHud() {
    var grid = U.$('actor-res-grid');
    if (!grid) return;
    var res = Game.playerResistance();
    grid.innerHTML = G.ELEMENTS.map(function (el, i) {
      return '<span class="actor-res-item" title="' + U.esc(el) + '元素抗性">' +
        '<i class="fas ' + U.elIcon(el) + '"></i><b>' + U.fmtNum(res[i], 2) + '</b></span>';
    }).join('');
  }

  /* ================= 每帧更新 ================= */

  function updateFrame() {
    var s = Game.state;
    if (!s) return;
    var run = s.run, p = s.permanent;
    var hp = Math.max(0, run.health);
    var storedHealth = Math.max(0, run.storedHealth || 0);

    U.$stats.healthBar.style.width = Math.max(0, Math.min(100, hp / p.maxHealth * 100)) + '%';
    U.$stats.healthBar.parentElement.style.backgroundColor = Game.healthBarBackground();
    var goldTotal = Number(p.gold) || 0;
    var goldDelta = Number(run.goldDelta) || 0;
    U.$('gold-total').textContent = U.fmtNum(goldTotal, 2);
    var goldDeltaEl = U.$('gold-delta');
    goldDeltaEl.textContent = '本轮回 ' + (goldDelta < 0 ? '-' : '+') + U.fmtNum(Math.abs(goldDelta), 2);
    goldDeltaEl.className = 'gold-delta' + (goldDelta > 0 ? ' gain' : (goldDelta < 0 ? ' spend' : ''));
    var mood = Game.actorMood();
    var avatar = U.$('actor-avatar');
    if (avatar && avatar.getAttribute('data-mood') !== mood) {
      avatar.setAttribute('data-mood', mood);
      avatar.src = 'img/actor/' + (mood === 'near_death' ? 'near_death' : 'normal') + '.png';
      avatar.alt = mood === 'near_death' ? '没腿（濒死）' : '没腿（健康）';
      avatar.title = mood === 'near_death' ? '没腿：濒死' : '没腿：健康';
    }
    U.$stats.time.innerHTML = '<i class="far fa-clock"></i> ' + U.fmtTime(run.elapsed);
    var gain = Game.maxHealthGain();
    U.$stats.health.innerHTML = '<i class="far fa-heart"></i> ' + U.fmtNum(hp, 1) + ' / ' +
      U.fmtNum(p.maxHealth, 1) +
      (storedHealth > 1e-6
        ? '<span class="hp-stored" title="存储生命">+' + U.fmtNum(storedHealth, 1) + '</span>'
        : '') +
      '<span class="hp-gain' + (gain > 0 ? ' on' : '') + '">' +
      (gain > 0 ? '+' + U.fmtNum(gain, 2) : '+0') + '</span>';

    var decay = Game.decayRate();
    var heal = Game.modifiers().healPerSec;
    var enemyLoss = Game.enemyLoss();
    var lossRate = decay + Math.max(0, enemyLoss);
    var healRate = heal + Math.max(0, -enemyLoss);
    var net = lossRate - healRate;
    if (U.settings.splitLife) {
      U.$stats.loss.innerHTML =
        '<span class="life-loss"><i class="fas fa-heart-broken"></i> -' + lossRate.toFixed(2) + '/s</span>' +
        '<span class="life-sep">·</span>' +
        '<span class="life-heal"><i class="fas fa-heart"></i> +' + healRate.toFixed(2) + '/s</span>';
    } else {
      U.$stats.loss.innerHTML = '<i class="fas fa-heart-broken"></i> ' +
        (net >= 0 ? '-' : '+') + Math.abs(net).toFixed(2) + '/s';
    }

    // 元素效率条 + 悬浮
    Object.keys(REF.skills).forEach(function (el) {
      var r = REF.skills[el];
      var b = Game.levelInfo(run.baseXp[el] || 0, 'base');
      var c = Game.levelInfo(p.cloudXp[el] || 0, 'cloud');
      var eff = Game.efficiency(el);
      r.eff.textContent = eff.toFixed(2);
      r.baseBar.style.width = Math.min(100, b.cur / b.need * 100) + '%';
      r.cloudBar.style.width = Math.min(100, c.cur / c.need * 100) + '%';
      r.bl.textContent = 'Lv.' + b.level;
      r.cl.textContent = 'Lv.' + c.level;
      r.bx.textContent = U.fmtNum(b.cur, 1);
      r.cx.textContent = U.fmtNum(c.cur, 1);
      r.bn.textContent = U.fmtNum(b.need, 1);
      r.cn.textContent = U.fmtNum(c.need, 1);
      r.ef.textContent = '×' + eff.toFixed(2);
    });

    // 元素数量 / 自动化 / 按钮
    Object.keys(REF.elements).forEach(function (el) {
      var r = REF.elements[el];
      if (!r || !r.cnt) return;
      if (r.cnt.classList.contains('none')) return;
      var elLv = Game.elementLevel(el);
      var elKey = G.elementKey(el, elLv);
      var elCap = Game.elementCap(el, elLv);
      r.cnt.innerHTML = U.fmtNum(run.inventory[elKey] || 0, 1) + '<i>/' + elCap +
        '</i><em class="el-lv">Lv.' + elLv + '</em>';
      if (!r.num) return;
      var key = r.num.getAttribute('data-auto');
      var act = A[key];
      if (r.row) r.row.classList.toggle('active', Game.activeKey() === key);
      var capped = Game.isCapped(act);
      if (r.row) r.row.classList.toggle('capped', capped);
      if (r.prog) {
        var est = run.actionState[key];
        r.prog.style.width = Math.min(100, ((est ? est.amount : 0) / Game.actionAmount(act)) * 100) + '%';
      }
      var auto = run.automation[key] || 0;
      var unlocked = Game.automationUnlocked(act);
      var canNow = Game.canStart(act);
      var can = Game.canStartWithAutomation(act);
      var canTry = Game.canAttemptStart(act);
      r.num.textContent = auto;
      r.num.classList.toggle('off', !unlocked);
      r.num.classList.toggle('z', unlocked && auto === 0);
      r.num.title = U.autoHint(act);
      if (r.play) {
        r.play.title = capped
          ? '材料已达上限（' + elCap + '）'
          : (can ? (canNow ? '左键现在开始 · 右键单次置顶' : '将由自动化补料后开始 · 右键单次置顶')
            : '当前不能开始');
      }
      if (r.plus) {
        r.plus.title = Game.isFinished(act) ? '本轮回已用完'
          : '左键加入队列（可以排多组）· 右键单次（完成前 0.1 秒停止）';
      }
      if (r.play) r.play.classList.toggle('disabled', !canTry);
      if (r.plus) r.plus.classList.toggle('disabled', Game.isFinished(act));
    });

    // 行动行
    Object.keys(REF.rows).forEach(function (key) {
      var r = REF.rows[key];
      var act = A[key];
      var gainKey = Game.gainKeyOf(act);
      var gainCap = gainKey ? Game.resourceCap(gainKey) : BAL.ELEMENT_CAP;
      var st = run.actionState[key];
      var amount = st ? st.amount : 0;
      var done = !!(st && st.done);
      var oneDone = !Game.isRepeatable(act) && done;
      var active = Game.activeKey() === key;
      var canNow = Game.canStart(act);
      var can = Game.canStartWithAutomation(act);
      var canTry = Game.canAttemptStart(act);
      r.tr.classList.toggle('active', active);
      r.tr.classList.toggle('dim', !can && !active);
      r.tr.classList.toggle('done', oneDone);
      // 只显示进度条，不再写「当前 / 上限」数字；消耗照旧
      r.meta.classList.toggle('cost-many', U.hasManyCost(act));
      r.meta.innerHTML = act.cost ? U.costHTML(act) : '';
      r.bar.style.width = Math.min(100, (oneDone ? 1 : amount / Game.actionAmount(act)) * 100) + '%';
      var auto = run.automation[key] || 0;
      var unlocked = Game.automationUnlocked(act);
      r.num.textContent = auto;
      r.num.classList.toggle('off', !unlocked);
      r.num.classList.toggle('z', unlocked && auto === 0);
      r.num.title = U.autoHint(act);
      var blockedRow = Game.isBlocked(act);
      r.play.title = oneDone
        ? '已完成'
        : (blockedRow
          ? '另一个同组行动正在进行'
          : (Game.isCapped(act)
          ? '材料已达上限（' + gainCap + '）'
          : (!canTry ? '当前不能开始'
            : (can ? (canNow ? '左键现在开始 · 右键单次置顶' : '将由自动化补料后开始 · 右键单次置顶')
              : '材料不足且无法自动补料，点击将取消 · 右键单次置顶'))));
      r.plus.title = oneDone
        ? '已完成'
        : (blockedRow
          ? '另一个同组行动正在进行'
          : (U.isBattleAct(act) && !can ? '需要先装备可用的战斗技能 / 武器（轮到时会被移出队列）'
            : '左键加入队列（可以排多组）· 右键单次（完成前 0.1 秒停止）'));
      r.play.classList.toggle('disabled', !canTry);
      r.plus.classList.toggle('disabled', oneDone || blockedRow);
    });

    // 队列暂停按钮
    var qEmpty = run.queue.length === 0;
    var activeAct = qEmpty ? null : A[Game.activeKey()];
    var configPaused = !!s.battleConfigOpen;
    U.$stats.pauseBtn.classList.toggle('paused', s.paused || qEmpty || configPaused);
    U.$stats.pauseText.textContent = s.paused
      ? '已暂停（点击继续）'
      : (configPaused ? '已暂停（配置战斗）' : (qEmpty ? '已暂停（队列为空）' : '运行中（点击暂停）'));
    U.$stats.pauseBtn.title = s.paused
      ? '主动暂停：点击继续'
      : (configPaused ? '战斗配置期间暂停：关闭配置窗口后继续'
        : (qEmpty ? '队列为空（被动暂停）：点击进入主动暂停' : '运行中：点击暂停'));
    var qmeta = document.querySelector('#queue-list .q-row.active .q-meta');
    if (qmeta) {
      var activeEntry = qEmpty ? null : run.queue[0];
      var capped = activeEntry && typeof activeEntry === 'object' && activeEntry.max >= 0;
      qmeta.textContent = capped
        ? '收集剩 ' + Math.max(0, activeEntry.max - (activeEntry.done || 0)) + ' 次'
        : (activeAct && Game.isRepeatable(activeAct) ? '重复中' : '进行中');
    }

    if (U.$('settings-screen').classList.contains('show') && U.currentTab === 'data') {
      U.syncSlotMeta();
      U.syncSavedAt();
    }
    if (U.$('settings-screen').classList.contains('show') &&
        (U.currentTab === 'stats' || U.currentTab === 'chapters')) {
      var nowStats = Date.now();
      if (nowStats - statsLastRenderAt >= 500) {
        statsLastRenderAt = nowStats;
        if (U.currentTab === 'stats') U.renderStatsPane();
        else U.renderChapterRecords();
      }
    }
    U.updateOfflineBox();
    // 设置没开「打开设置时暂停」时，确认窗里的用时也跟着本轮回实时走
    if (U.$('restart-confirm').classList.contains('show')) {
      U.$('restart-elapsed').textContent = U.fmtTime(run.elapsed);
    }
    U.updateBgm();
    U.refreshTopTip();
    U.updateAutoUnlockFlash();
    U.syncTutorialUi();
    U.refreshActionTip();
  }

  /* ================= 离线时间 ================= */

  function updateOfflineBox() {
    var box = U.$('offline-box');
    if (!box) return;
    var off = Game.offlineState();
    U.$('offline-time').textContent = U.fmtClockShort(off.reserve);
    box.classList.toggle('on', !!off.boost);
    box.classList.toggle('empty', !(off.reserve > 0));
    var btn = U.$('offline-toggle');
    btn.disabled = !(off.reserve > 0);
    btn.querySelector('i').className = off.boost ? 'fas fa-pause' : 'fas fa-play';
    box.title = off.reserve > 0
      ? '离线时间 ' + U.fmtClockShort(off.reserve) +
        '：开启后每秒消耗 2 秒储备、游戏三倍速；队列停止或暂停时不消耗，照常累计'
      : '离线时间：关闭页面后按真实时间累计（最多 8 小时），队列停止或暂停时也会累计';

    var ffBox = U.$('ff-box');
    if (ffBox) {
      var ff = Game.fastForwardState();
      ffBox.style.display = ff.remaining > 0 ? 'flex' : 'none';
      U.$('ff-time').textContent = U.fmtClockShort(ff.remaining);
      ffBox.classList.toggle('on', !!ff.on);
      U.$('ff-toggle').querySelector('i').className = ff.on ? 'fas fa-pause' : 'fas fa-play';
      ffBox.title = '重开快进：每秒消耗 29 秒记录时间，游戏 30 倍速' +
        (ff.on ? '（进行中）' : '（已暂停，点击继续）');
    }
  }

  U.structureSignature = structureSignature;
  U.queueSignature = queueSignature;
  U.inventorySignature = inventorySignature;
  U.storySignature = storySignature;
  U.repeatActions = repeatActions;
  U.rememberViewSignatures = rememberViewSignatures;
  U.areaActions = areaActions;
  U.buildAll = buildAll;
  U.buildSkillsStrip = buildSkillsStrip;
  U.buildElements = buildElements;
  U.buildRows = buildRows;
  U.buildQueue = buildQueue;
  U.buildStory = buildStory;
  U.buildInv = buildInv;
  U.buildActorHud = buildActorHud;
  U.updateFrame = updateFrame;
  U.updateOfflineBox = updateOfflineBox;
})(typeof window !== 'undefined' ? window : globalThis);
