/* ============================================================
 * ui/tooltips.js — 悬浮提示
 *
 * 行动收益悬浮、敌人图鉴、顶部生命悬浮、元素效率浮窗的定位与显隐。
 * ============================================================ */
(function (G) {
  'use strict';

  var U = G.UI = G.UI || {};
  var Game = G.Game;
  var BAL = G.BAL;
  var A = G.ACTION_BY_KEY;

  /* ================= 行动完成收益悬浮 ================= */

  var tipEl = U.$('action-tip');

  var tipHTMLNow = '';

  function hideActionTip() {
    if (!tipEl) return;
    tipEl.style.display = 'none';
    U.tipRow = null;
    tipHTMLNow = '';
  }

  // 重建后按「所在容器 + 行动 key（队列项再带 data-idx）」找回悬浮锚点。
  function tipAnchorOf(row) {
    if (!row || !row.getAttribute) return null;
    var key = row.getAttribute('data-tip-key');
    if (!key) return null;
    var scope = row.closest
      ? row.closest('#act-repeat, #act-build, #act-area, #el-list, #queue-list, #auto-settings')
      : null;
    return { key: key, scope: scope ? scope.id : '', idx: row.getAttribute('data-idx') };
  }

  function findTipAnchor(anchor) {
    if (!anchor) return null;
    if (anchor.scope === 'queue-list') {
      var rows = document.querySelectorAll('#queue-list .q-row');
      var i;
      if (anchor.idx != null) {
        for (i = 0; i < rows.length; i++) {
          if (rows[i].getAttribute('data-idx') === anchor.idx &&
              rows[i].getAttribute('data-tip-key') === anchor.key) return rows[i];
        }
      }
      for (i = 0; i < rows.length; i++) {
        if (rows[i].getAttribute('data-tip-key') === anchor.key) return rows[i];
      }
      return null;
    }
    var root = anchor.scope ? U.$(anchor.scope) : document.body;
    return root ? root.querySelector('[data-tip-key="' + anchor.key + '"]') : null;
  }

  function restoreActionTip(anchor) {
    if (!anchor) return;
    var row = U.findTipAnchor(anchor);
    if (row) U.showActionTip(row);
  }

  // 奖励说明只读取 data：首完成来自 firstDrop，每次完成来自 effect。
  // 新字段只要沿用这些键，就会自动出现在悬浮窗里。
  function appendNamedRewards(out, src, first, repeat) {
    if (!src || typeof src !== 'object') return;
    var prefix = first ? '首次完成' : (repeat ? '每次完成' : '完成时');
    var ap = typeof src.ap === 'number' ? src.ap : null;
    if (ap == null && src.type === 'ap' && typeof src.value === 'number') ap = src.value;
    if (ap != null) out.push(prefix + ' AP <b>+' + U.fmtNum(ap, 2) + '</b>');
    if (typeof src.gold === 'number') {
      out.push(prefix + ' 金币 <b>+' + U.fmtNum(src.gold, 2) + '</b>');
    }
    var skillId = src.skill != null ? src.skill : (src.type === 'skill' ? src.value : null);
    if (skillId != null) {
      var sk = G.SKILL_BY_ID[skillId];
      var skName = sk ? G.skillNameAt(sk, sk.baseLevel || 1) : ('技能 ' + skillId);
      var skillState = '';
      if (first) {
        var p = Game.state && Game.state.permanent;
        var gotSkill = !!(p && (
          (p.discovered && Array.isArray(p.discovered.skills) &&
            p.discovered.skills.indexOf(skillId) >= 0) ||
          (p.skills && p.skills[skillId])
        ));
        skillState = ' <span class="at-skill-state ' + (gotSkill ? 'got' : 'not-got') + '">' +
          (gotSkill ? '获得' : '未获得') + '</span>';
      }
      out.push(prefix + '技能：<b>' + U.esc(skName) + '</b>' + skillState);
    }
    var weaponId = src.weapon != null ? src.weapon : (src.type === 'weapon' ? src.value : null);
    if (weaponId != null) {
      var w = G.WEAPON_BY_ID[weaponId];
      var wName = w ? w.name : ('武器 ' + weaponId);
      out.push(prefix + '武器：<b>' + U.esc(wName) + '</b>');
    }
  }

  function rewardLines(act) {
    var repeat = Game.isRepeatable(act);
    var items = [];
    Game.effectsOf(act).forEach(function (ef) {
      if (!ef) return;
      // 主线 / 支线和纯剧情不是可展示的完成收益
      if (ef.type === 'mainProgress' || ef.type === 'subProgress' || ef.type === 'storyOnly') return;
      var before = items.length;
      U.appendNamedRewards(items, ef, false, repeat);
      var namedOnly = ef.ap != null || ef.gold != null || ef.skill != null ||
        ef.weapon != null || ef.type === 'ap' || ef.type === 'skill' || ef.type === 'weapon';
      if (namedOnly) return;
      if (ef.type === 'gain') {
        var gainLevel = ef.level == null ? Game.elementLevel(ef.element) : ef.level;
        items.push((repeat ? '每次完成' : '完成时') + '获得 <b>' + U.esc(ef.amount) + '</b> ' +
          U.esc(ef.element) + ' Lv.' + gainLevel);
      } else if (ef.type === 'healPerSec') {
        items.push('每秒回血 <b>+' + U.fmtNum(ef.value, 2) + '</b>（本轮永久）');
      } else if (ef.type === 'decayMult') {
        items.push('生命流失 <b>×' + U.fmtNum(ef.value, 2) + '</b>（本轮永久）');
      } else if (ef.type === 'item') {
        items.push((repeat ? '每次完成' : '完成时') + '获得 <b>' + U.fmtNum(ef.amount || 1, 2) + '</b> ' +
          U.esc(G.itemName(ef.item)));
      } else if (ef.type === 'actionEfficiency') {
        var els = (ef.elements == null || ef.elements === 'all')
          ? '全属性'
          : (Array.isArray(ef.elements) ? ef.elements.join('/') : ef.elements);
        items.push((repeat ? '每次完成' : '完成时') + '：' + U.esc(els) +
          '行动效率 <b>×' + U.fmtNum(ef.mult, 2) + '</b>（本轮永久）');
      } else if (ef.type === 'damageTaken') {
        items.push((repeat ? '每次完成' : '完成时') + '：受到伤害 <b>×' +
          U.fmtNum(ef.mult, 2) + '</b>（本轮永久）');
      } else if (ef.type === 'damage') {
        items.push((repeat ? '每次完成' : '完成时') + '：战斗伤害 <b>×' +
          U.fmtNum(ef.mult, 2) + '</b>（本轮永久）');
      } else if (ef.type === 'enemyHit') {
        items.push((repeat ? '每次完成' : '完成时') + '：敌方命中 <b>×' +
          U.fmtNum(ef.mult, 2) + '</b>（本轮永久）');
      } else if (ef.type === 'activeSkillPower') {
        items.push((repeat ? '每次完成' : '完成时') + '：主动技能威力 <b>×' +
          U.fmtNum(ef.mult, 2) + '</b>（本轮永久）');
      } else if (ef.type === 'storedHealth') {
        var storedText = '+' + U.fmtNum(ef.value || 0, 2);
        if (ef.maxHealthPercent) storedText += ' + 当前生命上限的 ' + U.fmtNum(ef.maxHealthPercent, 2) + '%';
        items.push((repeat ? '每次完成' : '完成时') + '：存储生命 <b>' + storedText + '</b>');
      } else if (ef.type === 'convertActionHeal') {
        items.push('行动生命恢复归零，并按 <b>×' + U.fmtNum(ef.multiplier, 2) +
          '</b> 转为存储生命');
      } else if (ef.type === 'healthLoss') {
        items.push((repeat ? '每次完成' : '完成时') + '损失生命 <b>-' +
          U.fmtNum(ef.value, 2) + '</b>（一次性）');
      } else if (ef.type === 'death') {
        items.push('完成后立即死亡');
      } else if (items.length === before) {
        // 数据新增了尚未认识的奖励：直接展示原始内容，不再静默漏掉
        var raw = JSON.stringify(ef);
        items.push((repeat ? '每次完成' : '完成时') + '：<b>' + U.esc(raw) + '</b>');
      }
    });
    if (act.firstDrop) {
      var drops = Array.isArray(act.firstDrop) ? act.firstDrop : [act.firstDrop];
      drops.forEach(function (fd) {
        if (!fd) return;
        U.appendNamedRewards(items, fd, true, repeat);
        var known = { ap: 1, gold: 1, skill: 1, weapon: 1 };
        Object.keys(fd).forEach(function (k) {
          if (known[k]) return;
          items.push('首次完成 ' + U.esc(k) + '：<b>' + U.esc(fd[k]) + '</b>');
        });
      });
    }
    return items;
  }

  function actionTipHTML(act) {
    var run = Game.state.run;
    var st = run.actionState[act.key] || { amount: 0, done: false };
    var done = !!st.done;
    var repeat = Game.isRepeatable(act);
    var capped = Game.isCapped(act);
    var canNow = Game.canStart(act);
    var can = Game.canStartWithAutomation(act);
    var gainEl = Game.gainElementOf(act);
    var gainKey = Game.gainKeyOf(act);
    var gainCap = gainKey ? Game.resourceCap(gainKey) : BAL.ELEMENT_CAP;
    var enemy = act.enemy != null ? G.ENEMY_BY_ID[act.enemy] : null;

    var items = U.rewardLines(act);
    var battleItems = [];
    if (act.element === '不定') {
      battleItems.push('元素：随装备技能（当前 <b>' + Game.elementOf(act) + '</b>）');
    }
    if (enemy) {
      var enemyLoss = Game.enemyLossOf(act);
      battleItems.push('敌人：<b>' + U.esc(enemy.name) + '</b>' +
        (enemyLoss < 0
          ? '（对你回血 +' + (-enemyLoss).toFixed(2) + '/s）'
          : '（对你伤害 ' + enemyLoss.toFixed(2) + '/s）'));
    }

    if (U.isBattleAct(act)) {
      var pi = Game.presetInfo(act.key);
      var combatNow = Game.combatRate(act);
      battleItems.push('战斗推进 <b>' + U.fmtNum(combatNow, 2) + '/s</b>' +
        (pi.skill ? '（' + U.esc(pi.skill.name) + ' Lv.' + pi.skill.level + '）'
          : (combatNow > 0 ? '（被动攻击生效）' : '（未装备战斗技能）')));
      if (pi.weapon) battleItems.push('武器：<b>' + U.esc(pi.weapon.name) + '</b>');
    }

    var costHtml = '消耗：无';
    if (act.cost) {
      costHtml = '素材需求：' + Game.costStatusOf(act).map(function (need) {
        var total = U.fmtNum(need.total, 0);
        var name = U.costNeedName(need);
        return '<span class="cost-item"><i class="fas ' + U.resourceIcon(need.key) + '"></i>' +
          total + ' ' + name +
          (need.waived
            ? '（无需元素）'
            : '（已消耗 ' + U.fmtNum(need.paid, 0) + '/' + total + '）') + '</span>';
      }).join('、');
    }

    var note = '';
    var blocked = Game.isBlocked(act);
    if (done && !repeat) {
      note = '已完成';
    } else if (blocked) {
      note = '互斥的行动正在进行 / 已完成，禁止进行该行动';
    } else if (capped && gainEl) {
      note = '材料已满（' + gainCap + ' / ' + gainCap + '），暂时不能开始';
    } else if (!canNow && can && act.cost) {
      note = '材料不足，在自动补材料的行动后开始';
    } else if (!can && U.isBattleAct(act)) {
      note = '战斗需要装备可用的技能 / 武器：点剑图标选择';
    } else if (!can && act.cost) {
      note = '材料不足：轮到时会被移出队列';
    }

    var stateText = '进度 ' + U.fmtNum(st.amount, 1) + ' / ' + Game.actionAmount(act);
    if (repeat && gainEl) {
      stateText += Game.getCollectStrategy() === 'fill'
        ? ' · 自动重复到 ' + gainCap
        : ' · 按队列需求自动重复（最多 ' + gainCap + '）';
    }
    else if (done && !repeat) stateText += ' · 已完成';
    var remaining = Game.remainingOf(act);
    if (remaining !== Infinity) stateText += ' · 本轮回还剩 ' + remaining + ' 次';

    return '<div class="at-hd"><i class="fas ' + U.iconOf(act) + '"></i>' + U.esc(act.name) +
      '<em>' + (repeat ? '可重复' : '一次性') + '</em></div>' +
      '<div class="at-line">' + stateText + '</div>' +
      (act.desc ? '<div class="at-desc">' + U.emphasizedDescHTML(act.desc) + '</div>' : '') +
      (items.length
        ? '<div class="at-sec">完成收益</div>' +
          items.map(function (t) { return '<div class="at-item">· ' + t + '</div>'; }).join('')
        : '') +
      (battleItems.length
        ? '<div class="at-sec">战斗</div>' +
          battleItems.map(function (t) { return '<div class="at-item">· ' + t + '</div>'; }).join('')
        : '') +
      '<div class="at-sec">自动化</div>' +
      (Game.automationUnlocked(act)
        ? '<div class="at-item">自动化已解锁！</div>'
        : '<div class="at-item">· 条件：' + U.esc(U.autoRequirementText(act)) + '</div>') +
      '<div class="at-cost">' + costHtml + '</div>' +
      (note ? '<div class="at-note">' + note + '</div>' : '');
  }

  function paintActionTip(row) {
    var key = row.getAttribute('data-tip-key');
    if (!key || !A[key]) return;
    var html = U.actionTipHTML(A[key]);
    if (html !== tipHTMLNow) {
      tipEl.innerHTML = html;
      tipHTMLNow = html;
    }
    tipEl.style.display = 'block';

    var r = U.viewportRect(row);
    var vp = U.viewportSize();
    var w = tipEl.offsetWidth;
    var h = tipEl.offsetHeight;
    var left = r.right + 10;
    if (left + w > vp.width - 8) left = Math.max(8, r.left - w - 10);
    var top = Math.min(Math.max(8, r.top), vp.height - h - 8);
    tipEl.style.left = left + 'px';
    tipEl.style.top = top + 'px';
    U.tipRow = row;
  }

  function showActionTip(row) {
    if (!U.settings.tooltip) return;
    var key = row.getAttribute('data-tip-key');
    if (!key || !A[key]) return;
    U.paintActionTip(row);
  }

  // 悬浮窗跟随状态实时刷新（进度、已消耗、条件、剩余次数……），不因行动完成 / 消耗资源而关闭。
  function refreshActionTip() {
    if (!U.tipRow) return;
    if (!U.tipRow.isConnected || !U.tipRow.getAttribute('data-tip-key')) {
      hideActionTip();
      return;
    }
    var key = U.tipRow.getAttribute('data-tip-key');
    if (!key || !A[key]) { hideActionTip(); return; }
    if (U.actionTipHTML(A[key]) === tipHTMLNow) return;
    U.paintActionTip(U.tipRow);
  }

  document.addEventListener('mouseover', function (e) {
    var ref = e.target.closest('.enemy-ref[data-enemy]');
    if (ref) {
      hideActionTip();
      if (ref !== enemyTipRow) U.showEnemyTip(ref);
      return;
    }
    var row = e.target.closest('[data-tip-key]');
    if (!row || row === U.tipRow) return;
    U.showActionTip(row);
  });
  document.addEventListener('mouseout', function (e) {
    var ref = e.target.closest('.enemy-ref[data-enemy]');
    if (ref && ref === enemyTipRow) {
      if (e.relatedTarget && ref.contains(e.relatedTarget)) return;
      hideEnemyTip();
    }
    var row = e.target.closest('[data-tip-key]');
    if (!row || row !== U.tipRow) return;
    if (e.relatedTarget && row.contains(e.relatedTarget)) return;
    hideActionTip();
  });
  window.addEventListener('scroll', hideActionTip, true);
  window.addEventListener('resize', hideActionTip);

  /* ================= 敌人图鉴悬浮 ================= */

  var enemyTipEl = U.$('enemy-tip');
  var enemyTipRow = null;

  function hideEnemyTip() {
    if (!enemyTipEl) return;
    enemyTipEl.style.display = 'none';
    enemyTipRow = null;
  }

  function fmtBuffValue(v) {
    if (typeof v === 'number') return '×' + v;
    return Object.keys(v).map(function (k) {
      return (k === 'all' ? '全' : k) + '×' + v[k];
    }).join(' ');
  }

  // 图鉴只列数据，不写简介
  function enemyTipHTML(enemy) {
    var dps = enemy.dps || 0;
    var share = G.Battle.normalizeShare(enemy.share);
    var shareText = Object.keys(share).filter(function (k) {
      return Math.abs(share[k]) > 1e-9;
    }).map(function (k) {
      return k + ' ' + U.fmtNum(share[k] * 100, 0) + '%';
    }).join(' · ');
    var baseRes = enemy.resistance[enemy.resistance.length - 1];
    var res = G.ELEMENTS.map(function (el, i) {
      var r = enemy.resistance[i];
      var diff = r - baseRes;
      var tone = Math.abs(diff) <= 1e-9 ? '' : (diff > 0 ? ' hot' : ' low');
      return '<span class="et-res' + tone + '">' +
        el + '<b>' + U.fmtNum(r, 2) + '</b></span>';
    }).join('');
    var names = { hit: '命中', damage: '伤害', damageTaken: '受到伤害' };
    var buffLines = [];
    [['player', '对玩家'], ['enemy', '自身']].forEach(function (pair) {
      var g = enemy.buff && enemy.buff[pair[0]];
      if (!g) return;
      Object.keys(g).forEach(function (k) {
        buffLines.push('<div class="et-row"><span>' + pair[1] + ' · ' + (names[k] || k) +
          '</span><b>' + U.esc(U.fmtBuffValue(g[k])) + '</b></div>');
      });
    });
    return '<div class="et-hd"><i class="fas fa-skull"></i>' + U.esc(enemy.name) +
      '<em>#' + enemy.id + '</em></div>' +
      '<div class="et-row"><span>秒伤</span><b class="' + (dps < 0 ? 'heal' : 'loss') + '">' +
        (dps < 0 ? '对你回血 ' + U.fmtNum(-dps, 2) : '对你 ' + U.fmtNum(dps, 2)) + '/s</b></div>' +
      '<div class="et-row"><span>伤害占比</span><b>' + (shareText || '—') + '</b></div>' +
      '<div class="et-sec">元素抗性</div><div class="et-res-grid">' + res + '</div>' +
      (buffLines.length ? '<div class="et-sec">修正</div>' + buffLines.join('') : '');
  }

  function showEnemyTip(el) {
    if (!U.settings.tooltip || !enemyTipEl) return;
    var enemy = G.ENEMY_BY_ID[parseInt(el.getAttribute('data-enemy'), 10)];
    if (!enemy) return;
    hideActionTip();
    enemyTipEl.innerHTML = U.enemyTipHTML(enemy);
    enemyTipEl.style.display = 'block';
    var r = U.viewportRect(el);
    var vp = U.viewportSize();
    var w = enemyTipEl.offsetWidth;
    var h = enemyTipEl.offsetHeight;
    var left = Math.max(8, Math.min(r.left, vp.width - w - 8));
    var top = r.bottom + 6;
    if (top + h > vp.height - 8) top = Math.max(8, r.top - h - 6);
    top = Math.max(8, Math.min(top, vp.height - h - 8));
    enemyTipEl.style.left = left + 'px';
    enemyTipEl.style.top = top + 'px';
    enemyTipRow = el;
  }

  window.addEventListener('scroll', hideEnemyTip, true);
  window.addEventListener('resize', hideEnemyTip);

  /* ================= 顶部条悬浮 ================= */

  var topTipEl = U.$('top-tip');
  var topTipMode = null;
  var topTipAnchor = null;
  var topTipLast = 0;

  function hideTopTip() {
    if (!topTipEl) return;
    topTipEl.style.display = 'none';
    topTipMode = null;
    topTipAnchor = null;
  }

  function activeEnemyInfo() {
    var key = Game.activeKey();
    var act = key ? A[key] : null;
    return act && act.enemy != null ? (G.ENEMY_BY_ID[act.enemy] || null) : null;
  }

  function topTipHTML(mode) {
    var s = Game.state, run = s.run, p = s.permanent;

    if (mode === 'life') {
      var decay = Game.decayRate();
      var heal = Game.modifiers().healPerSec;
      var enemyLoss = Game.enemyLoss();
      var lossRate = decay + Math.max(0, enemyLoss);
      var healRate = heal + Math.max(0, -enemyLoss);
      var net = lossRate - healRate;
      var enemy = U.activeEnemyInfo();
      var lifeHtml = '<div class="tt-hd">生命变化</div>' +
        '<div class="tt-row"><span>流逝</span><b class="loss">-' + lossRate.toFixed(2) + '/s</b></div>' +
        '<div class="tt-row"><span>恢复</span><b class="heal">+' + healRate.toFixed(2) + '/s</b></div>' +
        '<div class="tt-row"><span>净变化</span><b>' + (net >= 0 ? '-' : '+') +
          Math.abs(net).toFixed(2) + '/s</b></div>';
      if (enemy) {
        lifeHtml += '<div class="tt-row"><span>敌人</span><b class="' +
          (enemyLoss < 0 ? 'heal' : 'loss') + '">' + U.esc(enemy.name) + ' ' +
          (enemyLoss < 0 ? '+' : '-') + Math.abs(enemyLoss).toFixed(2) + '/s</b></div>';
      }
      return lifeHtml;
    }

    var gain = Game.maxHealthGain();
    var remain = Math.max(0, 300 - run.elapsed);
    var html = '<div class="tt-hd">生命上限</div>' +
      '<div class="tt-row"><span>当前 / 上限</span><b>' + U.fmtNum(run.health, 1) + ' / ' +
        U.fmtNum(p.maxHealth, 1) + '</b></div>' +
      '<div class="tt-row"><span>存活</span><b>' + U.fmtTime(run.elapsed) + '</b></div>';
    if ((run.storedHealth || 0) > 0) {
      html += '<div class="tt-row"><span>存储生命</span><b class="heal">' +
        U.fmtNum(run.storedHealth, 1) + '</b></div>';
    }
    if (gain > 0) {
      html += '<div class="tt-row"><span>本轮回累计生命上限</span><b class="heal">+' +
        U.fmtNum(gain, 2) + '</b></div>' +
        '<div class="tt-row"><span>下次轮回上限</span><b>' +
        U.fmtNum(p.maxHealth + gain, 1) + '</b></div>';
    } else {
      html += '<div class="tt-note">存活 5 分钟后可以增加下次轮回的血上限</div>' +
        '<div class="tt-row"><span>还差</span><b>' + U.fmtTime(remain) + '</b></div>';
    }
    return html;
  }

  function showTopTip(anchor, mode) {
    topTipMode = mode;
    topTipAnchor = anchor;
    topTipLast = Date.now();
    topTipEl.innerHTML = U.topTipHTML(mode);
    topTipEl.style.display = 'block';

    var r = U.viewportRect(anchor);
    var vp = U.viewportSize();
    var w = topTipEl.offsetWidth;
    var h = topTipEl.offsetHeight;
    var left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), vp.width - w - 8);
    var top = r.bottom + 8;
    if (top + h > vp.height - 8) top = Math.max(8, r.top - h - 8);
    top = Math.max(8, Math.min(top, vp.height - h - 8));
    topTipEl.style.left = left + 'px';
    topTipEl.style.top = top + 'px';
  }

  function refreshTopTip() {
    if (!topTipMode || !topTipAnchor) return;
    if (Date.now() - topTipLast < 250) return;
    topTipLast = Date.now();
    topTipEl.innerHTML = U.topTipHTML(topTipMode);
  }

  [['stat-health', 'health'], ['stat-loss', 'life']].forEach(function (pair) {
    var el = U.$(pair[0]);
    el.addEventListener('mouseenter', function () { U.showTopTip(el, pair[1]); });
    el.addEventListener('mouseleave', hideTopTip);
  });
  window.addEventListener('scroll', hideTopTip, true);
  window.addEventListener('resize', hideTopTip);

  function positionElementTip(block) {
    var tip = block && block.querySelector('.tip');
    if (!tip || !block.classList.contains('tip-open')) return;
    var vp = U.viewportSize();
    var r = U.viewportRect(block);
    tip.style.maxWidth = Math.max(0, vp.width - 16) + 'px';
    var w = tip.offsetWidth;
    var h = tip.offsetHeight;
    var left = r.left + r.width / 2 - w / 2;
    left = Math.max(8, Math.min(left, vp.width - w - 8));
    if (vp.width < w + 16) left = Math.max(0, (vp.width - w) / 2);
    var top = r.bottom + 4;
    if (top + h > vp.height - 8) top = r.top - h - 4;
    top = Math.max(8, Math.min(top, Math.max(8, vp.height - h - 8)));
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
  }

  function openElementTip(block) {
    if (!U.settings.tooltip || !block) return;
    block.classList.add('tip-open');
    U.positionElementTip(block);
  }

  function closeElementTip(block) {
    if (!block) return;
    block.classList.remove('tip-open');
  }

  function closeAllElementTips() {
    document.querySelectorAll('.skills-block.tip-open').forEach(U.closeElementTip);
  }

  function repositionElementTips() {
    document.querySelectorAll('.skills-block.tip-open').forEach(U.positionElementTip);
  }

  window.addEventListener('resize', repositionElementTips);
  window.addEventListener('scroll', repositionElementTips, true);

  U.hideActionTip = hideActionTip;
  U.tipAnchorOf = tipAnchorOf;
  U.findTipAnchor = findTipAnchor;
  U.restoreActionTip = restoreActionTip;
  U.appendNamedRewards = appendNamedRewards;
  U.rewardLines = rewardLines;
  U.actionTipHTML = actionTipHTML;
  U.paintActionTip = paintActionTip;
  U.showActionTip = showActionTip;
  U.refreshActionTip = refreshActionTip;
  U.hideEnemyTip = hideEnemyTip;
  U.fmtBuffValue = fmtBuffValue;
  U.enemyTipHTML = enemyTipHTML;
  U.showEnemyTip = showEnemyTip;
  U.hideTopTip = hideTopTip;
  U.activeEnemyInfo = activeEnemyInfo;
  U.topTipHTML = topTipHTML;
  U.showTopTip = showTopTip;
  U.refreshTopTip = refreshTopTip;
  U.positionElementTip = positionElementTip;
  U.openElementTip = openElementTip;
  U.closeElementTip = closeElementTip;
  U.closeAllElementTips = closeAllElementTips;
  U.repositionElementTips = repositionElementTips;
})(typeof window !== 'undefined' ? window : globalThis);
