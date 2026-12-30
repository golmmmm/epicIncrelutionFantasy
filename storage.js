/* ============================================================
 * 本地存档栏位（4 槽）
 *
 * 每个槽位单独存一份 G.Save.encode() 文本；活动槽位只记索引。
 * 旧的单存档键 BAL.SAVE_KEY 会在首次启动时迁移到槽 1。
 * ============================================================ */
(function (G) {
  'use strict';

  var COUNT = 4;
  var BACKUP_LIMIT = 5;

  function storage() { return G.localStorage; }

  function validIndex(i) {
    i = Number(i);
    return isFinite(i) && Math.floor(i) === i && i >= 0 && i < COUNT;
  }

  function slotKey(i) {
    if (!validIndex(i)) throw new RangeError('存档槽位无效');
    return G.BAL.SAVE_KEY + ':slot:' + (Number(i) + 1);
  }

  function activeKey() { return G.BAL.SAVE_KEY + ':active'; }

  function active() {
    var raw = storage().getItem(activeKey());
    var i = raw == null || raw === '' ? 0 : parseInt(raw, 10);
    return validIndex(i) ? i : 0;
  }

  function setActive(i) {
    if (!validIndex(i)) throw new RangeError('存档槽位无效');
    storage().setItem(activeKey(), String(i));
    return Number(i);
  }

  function readRaw(i) {
    return storage().getItem(slotKey(i));
  }

  function writeRaw(i, text) {
    storage().setItem(slotKey(i), text);
  }

  function remove(i) {
    storage().removeItem(slotKey(i));
  }

  // 只迁移 v0.1.0 的单存档；槽 1 已有新格式时不动它，只清理旧键。
  function migrateLegacy() {
    var s = storage();
    var legacyKey = G.BAL.SAVE_KEY;
    var legacy = s.getItem(legacyKey);
    if (legacy == null) return false;
    var first = s.getItem(slotKey(0));
    if (first == null || first === '') {
      s.setItem(slotKey(0), legacy);
      s.setItem(activeKey(), '0');
      s.removeItem(legacyKey);
      return true;
    }
    s.removeItem(legacyKey);
    return false;
  }

  // 从 from 的下一个槽位开始向后找（到末尾回到开头），找不到返回 -1。
  function nextEmpty(from) {
    from = validIndex(from) ? Number(from) : 0;
    for (var n = 1; n <= COUNT; n++) {
      var i = (from + n) % COUNT;
      var raw = null;
      try { raw = readRaw(i); } catch (e) { return -1; }
      if (raw == null || raw === '') return i;
    }
    return -1;
  }

  /* ================= 备份（最多保留最新 5 份） ================= */

  function backupPrefix() { return G.BAL.SAVE_KEY + ':backup:'; }

  function backupKey(id) {
    return backupPrefix() + String(id);
  }

  function listBackups() {
    var s = storage();
    var out = [];
    for (var i = 0; i < s.length; i++) {
      var k = null;
      try { k = s.key(i); } catch (e) { continue; }
      if (!k || k.indexOf(backupPrefix()) !== 0) continue;
      try {
        var entry = JSON.parse(s.getItem(k));
        if (!entry || !entry.id || typeof entry.text !== 'string') continue;
        out.push(entry);
      } catch (e) { /* ignore corrupt backup entry */ }
    }
    out.sort(function (a, b) { return (b.time || 0) - (a.time || 0); });
    return out;
  }

  function readBackup(id) {
    if (id == null || id === '') return null;
    try {
      var entry = JSON.parse(storage().getItem(backupKey(id)));
      return entry && entry.id && typeof entry.text === 'string' ? entry : null;
    } catch (e) {
      return null;
    }
  }

  function pruneBackups() {
    var list = listBackups();
    for (var i = BACKUP_LIMIT; i < list.length; i++) {
      try { storage().removeItem(backupKey(list[i].id)); } catch (e) { /* ignore */ }
    }
  }

  function addBackup(text, reason, slot) {
    if (typeof text !== 'string' || !text) return null;
    var now = Date.now();
    var id = now + '-' + Math.random().toString(36).slice(2, 8);
    var entry = {
      id: id,
      time: now,
      reason: reason || '',
      slot: slot == null ? null : Number(slot),
      text: text
    };
    try {
      storage().setItem(backupKey(id), JSON.stringify(entry));
      pruneBackups();
      return entry;
    } catch (e) {
      return null;
    }
  }

  function removeBackup(id) {
    if (!readBackup(id)) return false;
    try {
      storage().removeItem(backupKey(id));
      return true;
    } catch (e) {
      return false;
    }
  }

  G.SaveStore = {
    COUNT: COUNT,
    slotKey: slotKey,
    activeKey: activeKey,
    active: active,
    setActive: setActive,
    readRaw: readRaw,
    writeRaw: writeRaw,
    remove: remove,
    migrateLegacy: migrateLegacy,
    nextEmpty: nextEmpty,

    BACKUP_LIMIT: BACKUP_LIMIT,
    listBackups: listBackups,
    readBackup: readBackup,
    addBackup: addBackup,
    removeBackup: removeBackup
  };

})(typeof window !== 'undefined' ? window : globalThis);
