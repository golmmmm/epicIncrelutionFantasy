/* ============================================================
 * ui/format.js — 格式化、图标与提示文本
 *
 * 时间/数字/转义、元素与行动图标、资源与消耗文案、自动化提示文本。
 * ============================================================ */
(function (G) {
  'use strict';

  var U = G.UI = G.UI || {};
  var Game = G.Game;
  var BAL = G.BAL;

  /* ================= 格式化 ================= */

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function fmtTime(t) {
    t = Math.max(0, Math.floor(t || 0));
    if (U.settings.time === 'pretty') {
      var hh = Math.floor(t / 3600);
      var mm = Math.floor((t % 3600) / 60);
      var ss = t % 60;
      return (hh ? hh + ' 小时 ' : '') + mm + ' 分 ' + U.pad(ss) + ' 秒';
    }
    return U.pad(Math.floor(t / 3600)) + ':' + U.pad(Math.floor((t % 3600) / 60)) + ':' + U.pad(t % 60);
  }

  function fmtNum(v, d) {
    d = d == null ? 1 : d;
    if (!isFinite(v)) return '0';
    if (U.settings.number !== 'standard' && Math.abs(v) >= 1000) {
      if (U.settings.number === 'scientific') return v.toExponential(2);
      var exp = Math.floor(Math.log10(Math.abs(v)) / 3) * 3;
      return (v / Math.pow(10, exp)).toFixed(2) + 'e' + exp;
    }
    var r = Math.round(v);
    if (Math.abs(v - r) < 1e-6) return String(r);
    return v.toFixed(d);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  // 行动描述里的 **重点** → 金色加粗发亮（星号不显示）；其余文本照常转义。
  function emphasizedDescHTML(text) {
    var s = String(text == null ? '' : text);
    var out = '';
    var last = 0;
    var re = /\*\*([\s\S]+?)\*\*/g;
    var m;
    while ((m = re.exec(s))) {
      out += U.esc(s.slice(last, m.index)) +
        '<strong class="desc-emphasis">' + U.esc(m[1]) + '</strong>';
      last = re.lastIndex;
    }
    return out + U.esc(s.slice(last));
  }

  function elIcon(el) { return BAL.ELEMENT_ICONS[el] || 'fa-cube'; }
  // kind 5 战斗行动与 kind 6 重复战斗共用战斗特征 / 战斗预设。
  function isBattleAct(act) { return Game.isBattleAction(act); }

  function iconOf(act) {
    if (!act) return 'fa-cube';
    if (act.element !== '不定') return U.elIcon(act.element);
    // 不定元素：目前只有战斗行动使用，显示已装备战斗技能的元素；没技能就显示问号
    var preset = (Game.state && Game.getPreset(act.key)) || {};
    var sk = preset.skill != null ? G.SKILL_BY_ID[preset.skill] : null;
    if (sk && sk.combat && Game.state.permanent.skills[sk.id] &&
        sk.element && sk.element !== '不定') {
      return U.elIcon(sk.element);
    }
    return 'fa-question';
  }

  // 自动化界面只显示行动的数据元素；不定元素不猜测最终会变成哪个元素，固定问号。
  function autoIconOf(act) {
    if (act && act.element === '不定') return 'fa-question';
    return U.iconOf(act);
  }

  function enemyTagHTML(act) {
    var enemy = act && act.enemy != null ? G.ENEMY_BY_ID[act.enemy] : null;
    if (!enemy) return '';
    return '<span class="enemy-tag enemy-ref" data-enemy="' + act.enemy + '">' +
      '<i class="fas fa-skull"></i> ' + U.esc(enemy.name) + '</span>';
  }

  function presetButtonHTML(act) {
    if (!U.isBattleAct(act)) return '';
    var pi = Game.presetInfo(act.key);
    return '<i class="fas fa-sword sword-btn' + ((pi.skill || pi.weapon) ? ' on' : '') +
      '" data-preset="' + act.key + '" title="战斗预设（技能 / 武器）"></i>';
  }

  // 互斥组图标：悬浮提示列出同组的其他行动
  function exclusiveIconHTML(act) {
    if (!act || !act.exclusive) return '';
    var others = G.ACTIONS.filter(function (a) {
      return a.key !== act.key && a.exclusive === act.exclusive;
    });
    if (!others.length) return '';
    var names = others.map(function (a) { return '「' + U.esc(a.name) + '」'; }).join('、');
    return '<i class="fas fa-code-branch exclusive-mark" title="与' + names + '互斥"></i>';
  }

  function doneThisRun(act) {
    var st = Game.state && act ? Game.state.run.actionState[act.key] : null;
    return !!(st && st.done);
  }

  function autoDoneMark(act) {
    return U.doneThisRun(act)
      ? '<i class="fas fa-check auto-done-check" title="本轮回已完成"></i>'
      : '';
  }

  // 材料键：元素名，或 'item:<物品id>'
  function resourceName(key) {
    if (key === 'gold') return '金币';
    if (key.indexOf('item:') === 0) return G.itemName(parseInt(key.slice(5), 10));
    if (key.indexOf('weapon:') === 0) {
      var wp = G.WEAPON_BY_ID[parseInt(key.slice(7), 10)];
      return wp ? wp.name : ('武器 ' + key.slice(7));
    }
    var info = G.parseElementKey(key);
    if (info) return info.element + (info.level > 1 ? ' Lv.' + info.level : '');
    return key;
  }

  function resourceIcon(key) {
    if (key === 'gold') return 'fa-coins';
    if (key.indexOf('item:') === 0) {
      var it = G.ITEM_BY_ID[parseInt(key.slice(5), 10)];
      return it && it.icon ? it.icon : 'fa-cube';
    }
    if (key.indexOf('weapon:') === 0) return 'fa-sword';
    var info = G.parseElementKey(key);
    return U.elIcon(info ? info.element : key);
  }

  function costNeedName(need) {
    if (need.kind === 'element') return U.esc(need.element) + ' Lv.' + need.level;
    return U.esc(U.resourceName(need.key));
  }

  // 素材种类很多的行动（如同时需要 4 种元素）：行动行里缩小字号并分两行显示。
  function hasManyCost(act) {
    return !!(act && act.cost) && Object.keys(act.cost).length >= 3;
  }

  function costHTML(act) {
    if (!act.cost) return '';
    var parts = Game.costStatusOf(act).map(function (need) {
      var name = U.costNeedName(need);
      return '<span class="cost-item"><i class="fas ' + U.resourceIcon(need.key) + '"></i>' +
        need.total + ' ' + name +
        (need.waived ? '<em class="cost-free">无需</em>' : '') + '</span>';
    });
    if (U.hasManyCost(act) && parts.length > 2) {
      var cut = Math.ceil(parts.length / 2);
      return parts.slice(0, cut).join(' + ') + '<br>' + parts.slice(cut).join(' + ');
    }
    return parts.join(' + ');
  }

  // 离线时间用短格式，不受「时间格式」设置影响
  function fmtClockShort(t) {
    t = Math.max(0, Math.floor(t || 0));
    var h = Math.floor(t / 3600);
    var m = Math.floor((t % 3600) / 60);
    return h + ':' + U.pad(m) + ':' + U.pad(t % 60);
  }

  function autoTierTip(act) {
    var v = Game.state.run.automation[act.key] || 0;
    if (Game.isRepeatable(act) && v === 1) return ' · 档位 1：仅按需收集，不会主动开始';
    return '';
  }

  function autoHint(act) {
    if (Game.automationUnlocked(act)) return '左键 +1 / 右键 −1（0–6）' + U.autoTierTip(act);
    return U.autoLockReason(act);
  }

  function presetSkillReady(act) {
    var preset = Game.getPreset(act.key);
    if (preset.skill == null) return true;
    var sk = G.SKILL_BY_ID[preset.skill];
    return !!(sk && sk.combat && Game.state.permanent.skills[sk.id]);
  }

  // 自动化为啥没开：不定元素看预设装备，其余看云等级
  function autoLockReason(act) {
    if (act.element === '不定') {
      var preset = Game.getPreset(act.key);
      if (preset.skill == null) return '不定元素未解锁：需要先装备战斗技能';
      if (!U.presetSkillReady(act)) return '不定元素未解锁：预设技能未装备';
      if (preset.weapon != null) {
        var w = G.WEAPON_BY_ID[preset.weapon];
        var name = w ? w.name : ('装备 ' + preset.weapon);
        if (Game.state.run.newWeapons.indexOf(preset.weapon) < 0) {
          return '不定元素未解锁：本轮回还没获得预设装备「' + name + '」';
        }
        if (Game.elementOf(act) === '不定') {
          return '不定元素未解锁：当前主动技能需要可用的武器';
        }
        return '不定元素：本轮回已获得「' + name + '」，按档位生效';
      }
      if (Game.elementOf(act) === '不定') {
        return '不定元素未解锁：当前主动技能需要装备本轮回已获得的武器';
      }
      return '不定元素：已装备具体元素技能，按档位生效';
    }
    var need = act.autoReq == null ? 0 : act.autoReq;
    var cur = Game.levelInfo(Game.state.permanent.cloudXp[act.element] || 0, 'cloud').level;
    if (Game.state.permanent.discovered.actions.indexOf(act.key) < 0) {
      return need
        ? '未解锁：历代还没完成过该行动，且云存档等级达到 ' + need
        : '未解锁：历代还没完成过该行动';
    }
    if (cur >= need) return '自动化已解锁';
    return '未解锁：' + act.element + ' 的云存档等级达到 ' + need + '（当前 ' + cur + '）';
  }

  // 写在行动悬浮窗里的自动化条件
  function autoRequirementText(act) {
    if (act.element === '不定') {
      var preset = Game.getPreset(act.key);
      var parts = [];
      if (preset.skill != null) {
        parts.push('已装备预设技能');
        var presetSk = G.SKILL_BY_ID[preset.skill];
        if (presetSk && presetSk.weaponElement) parts.push('该技能需要已装备武器');
      } else {
        parts.push('已装备战斗技能');
      }
      if (preset.weapon == null) {
        parts.push('没装预设武器时按技能自身元素生效');
      } else {
        var w = G.WEAPON_BY_ID[preset.weapon];
        parts.push('本轮回已获得预设武器「' + (w ? w.name : ('装备 ' + preset.weapon)) + '」');
      }
      return '不定元素：' + parts.join('；');
    }
    var need = act.autoReq == null ? 0 : act.autoReq;
    var text = '历代轮回完成过一次';
    if (need > 0) {
      var cur = Game.levelInfo(Game.state.permanent.cloudXp[act.element] || 0, 'cloud').level;
      text += ' + ' + act.element + '的云存档等级达到 ' + need + '（当前 Lv.' + cur + '）';
    }
    return text;
  }

  U.pad = pad;
  U.fmtTime = fmtTime;
  U.fmtNum = fmtNum;
  U.esc = esc;
  U.emphasizedDescHTML = emphasizedDescHTML;
  U.elIcon = elIcon;
  U.isBattleAct = isBattleAct;
  U.iconOf = iconOf;
  U.autoIconOf = autoIconOf;
  U.enemyTagHTML = enemyTagHTML;
  U.presetButtonHTML = presetButtonHTML;
  U.exclusiveIconHTML = exclusiveIconHTML;
  U.doneThisRun = doneThisRun;
  U.autoDoneMark = autoDoneMark;
  U.resourceName = resourceName;
  U.resourceIcon = resourceIcon;
  U.costNeedName = costNeedName;
  U.hasManyCost = hasManyCost;
  U.costHTML = costHTML;
  U.fmtClockShort = fmtClockShort;
  U.autoTierTip = autoTierTip;
  U.autoHint = autoHint;
  U.presetSkillReady = presetSkillReady;
  U.autoLockReason = autoLockReason;
  U.autoRequirementText = autoRequirementText;
})(typeof window !== 'undefined' ? window : globalThis);
