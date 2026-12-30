/* ============================================================
 * engine/skills.js — 引擎侧技能状态
 *
 * 技能星标、可升级星标检查、投入 AP 升级。
 * ============================================================ */
(function (G) {
  'use strict';

  var E = G.Engine = G.Engine || {};

  /* ================= 技能 ================= */

  function isSkillStarred(id) {
    if (!E.state || !E.state.permanent || !Array.isArray(E.state.permanent.starredSkills)) return false;
    return E.state.permanent.starredSkills.indexOf(Number(id)) >= 0;
  }

  function toggleSkillStar(id) {
    if (!E.state || !E.state.permanent) return null;
    id = Number(id);
    if (!G.SKILL_BY_ID[id]) return null;
    var p = E.state.permanent;
    if (!p.discovered || !Array.isArray(p.discovered.skills)) return null;
    if (!p.skills[id] && p.discovered.skills.indexOf(id) < 0) return null;
    if (!Array.isArray(p.starredSkills)) p.starredSkills = [];
    var at = p.starredSkills.indexOf(id);
    if (at >= 0) {
      p.starredSkills.splice(at, 1);
      return false;
    }
    p.starredSkills.push(id);
    return true;
  }

  function hasUpgradableStarredSkill() {
    if (!E.state || !E.state.permanent) return false;
    var p = E.state.permanent;
    if (!Array.isArray(p.starredSkills)) return false;
    return p.starredSkills.some(function (id) {
      var sk = G.SKILL_BY_ID[id];
      if (!sk || !p.skills[id]) return false;
      var cost = G.skillCost(sk, p.skills[id]);
      return cost != null && p.ap.available >= cost;
    });
  }

  function investSkill(id) {
    if (!canInvestSkill(id)) return false;
    var sk = G.SKILL_BY_ID[id];
    var lv = E.state.permanent.skills[id];
    var cost = G.skillCost(sk, lv);
    E.state.permanent.ap.available -= cost;
    E.state.permanent.ap.spent += cost;
    E.state.permanent.skills[id] = lv + 1;
    return true;
  }

  function canInvestSkill(id) {
    if (!E.state || !E.state.permanent) return false;
    var sk = G.SKILL_BY_ID[id];
    if (!sk) return false;
    var lv = E.state.permanent.skills[id];
    if (!lv) return false;
    var cost = G.skillCost(sk, lv);
    if (cost == null) return false;
    return E.state.permanent.ap.available >= cost;
  }

  // 每次死亡最多在第一次升级技能前备份一次；用轮回次数做跨存读档的标记。
  function needsSkillBackup() {
    if (!E.state || !E.state.death) return false;
    var stats = E.state.permanent.stats || {};
    return (stats.lastSkillBackupGeneration || 0) !== (stats.generations || 0);
  }

  function markSkillBackupDone() {
    if (!E.state || !E.state.permanent) return;
    if (!E.state.permanent.stats) E.state.permanent.stats = {};
    E.state.permanent.stats.lastSkillBackupGeneration =
      E.state.permanent.stats.generations || 0;
  }

  E.isSkillStarred = isSkillStarred;
  E.toggleSkillStar = toggleSkillStar;
  E.hasUpgradableStarredSkill = hasUpgradableStarredSkill;
  E.canInvestSkill = canInvestSkill;
  E.needsSkillBackup = needsSkillBackup;
  E.markSkillBackupDone = markSkillBackupDone;
  E.investSkill = investSkill;
})(typeof window !== 'undefined' ? window : globalThis);
