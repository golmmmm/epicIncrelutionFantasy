/* ============================================================
 * ui/saves.js — 存档栏位、导入导出与重开确认
 *
 * 槽位摘要、存档读写与切换、导入导出、清空、重开这一轮回确认、refreshAfterStateChange。
 * ============================================================ */
(function (G) {
  'use strict';

  var U = G.UI = G.UI || {};
  var Game = G.Game;

  // 槽位摘要只显示版本、轮回次数、游玩总时间，不显示主线进度。
  function summarizeSlot(i) {
    if (i === U.activeSlot && Game.state) {
      var live = Game.state.permanent.stats || {};
      return {
        empty: false,
        current: true,
        version: G.Save.VERSION,
        generations: live.generations || 0,
        playtime: Game.totalPlaytime()
      };
    }
    var raw = null;
    try { raw = G.SaveStore.readRaw(i); } catch (e) {
      return { empty: false, corrupt: true, current: false };
    }
    if (raw == null || raw === '') return { empty: true, current: false };
    try {
      var data = JSON.parse(raw);
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('存档不是对象');
      var p = data.permanent && typeof data.permanent === 'object' ? data.permanent : {};
      var r = data.run && typeof data.run === 'object' ? data.run : {};
      var st = p.stats && typeof p.stats === 'object' ? p.stats : {};
      var total = Number(st.totalPlaytime) || 0;
      var elapsed = Number(r.elapsed) || 0;
      // 死亡时永久统计已包含本轮用时，不再重复加。
      var playtime = total + (r.ended ? 0 : elapsed);
      if (!playtime && typeof data.playtime === 'number') playtime = data.playtime;
      return {
        empty: false,
        current: false,
        version: data.version == null || data.version === '' ? 1 : data.version,
        generations: Number(st.generations) || 0,
        playtime: playtime
      };
    } catch (e) {
      return { empty: false, corrupt: true, current: false };
    }
  }

  function slotMetaText(summary) {
    if (summary.empty) return '空栏位';
    if (summary.corrupt) return '存档无法读取';
    return '版本 v' + summary.version + ' · 轮回 ' + U.fmtNum(summary.generations, 0) +
      ' 次 · 游玩总时间 ' + U.fmtTime(summary.playtime);
  }

  function renderSlotList() {
    var box = U.$('slot-list');
    if (!box) return;
    var html = '';
    for (var i = 0; i < G.SaveStore.COUNT; i++) {
      var summary = U.summarizeSlot(i);
      var current = i === U.activeSlot;
      var actions = '';
      if (current) {
        actions = '<b data-slot-action="save" data-slot="' + i + '" title="把当前游戏写入这个栏位">保存</b>' +
          '<b data-slot-action="export" data-slot="' + i + '">导出</b>' +
          '<b class="danger" data-slot-action="delete" data-slot="' + i + '">删除</b>';
      } else if (summary.empty) {
        actions = '<b data-slot-action="switch" data-slot="' + i + '" title="切换到这个空栏位并开始新游戏">新建</b>';
      } else {
        actions = '<b data-slot-action="switch" data-slot="' + i + '">切换</b>' +
          '<b data-slot-action="export" data-slot="' + i + '">导出</b>' +
          '<b class="danger" data-slot-action="delete" data-slot="' + i + '">删除</b>';
      }
      html += '<div class="slot-row' + (current ? ' current' : '') + '" data-slot-row="' + i + '">' +
        '<span class="sn">槽 ' + (i + 1) +
          (current ? ' <em class="slot-current">当前</em>' : '') + '</span>' +
        '<span class="meta slot-meta" data-slot-meta="' + i + '"></span>' +
        '<span class="acts">' + actions + '</span></div>';
    }
    box.innerHTML = html;
    U.syncSlotMeta();
  }

  function syncSlotMeta() {
    var box = U.$('slot-list');
    if (!box) return;
    for (var i = 0; i < G.SaveStore.COUNT; i++) {
      var row = box.querySelector('[data-slot-row="' + i + '"]');
      if (!row) continue;
      var meta = row.querySelector('.slot-meta');
      if (meta) meta.textContent = U.slotMetaText(U.summarizeSlot(i));
      row.classList.toggle('current', i === U.activeSlot);
    }
  }

  function refreshAfterStateChange() {
    U.resetTutorialUiState();
    U.applyBgmLoadRule();
    U.deathShown = false;
    document.body.classList.remove('dead', 'skilling', 'viewing');
    U.lastSig = '';
    U.refresh();
    U.syncAutoUnlockState(true);
    U.syncDiscoveryNotices(true);
    U.syncEndingScreen();
    U.showDeathScreen();
    U.menuPaused = false;
    U.syncMenuPause();
    U.syncSettingsControls();
  }

  function saveTextOfSlot(slotIndex) {
    var index = slotIndex == null ? U.activeSlot : Number(slotIndex);
    if (!(index >= 0 && index < G.SaveStore.COUNT) || Math.floor(index) !== index) return null;
    if (index === U.activeSlot) U.saveNow();
    var text = null;
    try { text = G.SaveStore.readRaw(index); } catch (e) { /* fall through */ }
    if (!text && index === U.activeSlot) text = G.Save.encode(Game.toSave());
    return text || null;
  }

  function exportSave(slotIndex) {
    var text = U.saveTextOfSlot(slotIndex);
    if (!text) {
      alert('这个栏位是空的，无法导出。');
      return;
    }

    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        alert('存档文本已复制到剪贴板');
      } catch (e) {
        window.prompt('复制下面的存档文本', text);
      }
      document.body.removeChild(ta);
    }

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          alert('存档文本已复制到剪贴板');
        }, fallback);
      } else {
        fallback();
      }
    } catch (e) {
      fallback();
    }
  }

  function fileStamp(date) {
    var d = date || new Date();
    return d.getFullYear() + U.pad(d.getMonth() + 1) + U.pad(d.getDate()) + '-' +
      U.pad(d.getHours()) + U.pad(d.getMinutes()) + U.pad(d.getSeconds());
  }

  function saveFileStamp() {
    return fileStamp(new Date());
  }

  function downloadText(text, filename) {
    var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function exportSaveFile(slotIndex) {
    var index = slotIndex == null ? U.activeSlot : Number(slotIndex);
    var text = U.saveTextOfSlot(index);
    if (!text) {
      alert('这个栏位是空的，无法导出。');
      return;
    }
    try {
      downloadText(text, 'nolegs-save-slot' + (index + 1) + '-' + U.saveFileStamp() + '.txt');
    } catch (e) {
      alert('导出存档文件失败：' + e.message);
    }
  }

  /* ================= 备份 ================= */

  var BACKUP_REASON_LABELS = {
    ending: '结局备份',
    skill: '升级技能前',
    import: '导入前',
    backup: '读取备份前'
  };

  function backupReasonLabel(reason) {
    return BACKUP_REASON_LABELS[reason] || reason || '自动备份';
  }

  function backupTimeText(time) {
    var d = new Date(time || 0);
    if (!isFinite(d.getTime())) return '时间未知';
    return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate()) + ' ' +
      U.pad(d.getHours()) + ':' + U.pad(d.getMinutes()) + ':' + U.pad(d.getSeconds());
  }

  function backupCurrentSlot(reason) {
    try {
      var save = Game.toSave();
      G.Save.assertNoLog(save);
      return G.SaveStore.addBackup(G.Save.encode(save), reason || '', U.activeSlot);
    } catch (e) {
      console.warn('备份失败', e);
      return null;
    }
  }

  function renderBackupList() {
    var box = U.$('backup-list');
    if (!box) return;
    var list = [];
    try { list = G.SaveStore.listBackups(); } catch (e) { list = []; }
    if (!list.length) {
      box.innerHTML = '<div class="backup-empty">暂无备份</div>';
      return;
    }
    box.innerHTML = list.map(function (entry, index) {
      var slotText = entry.slot != null && isFinite(entry.slot)
        ? '<span class="backup-slot">槽 ' + (Number(entry.slot) + 1) + '</span>' : '';
      return '<div class="backup-row" data-backup-row="' + U.esc(entry.id) + '">' +
        '<div class="backup-meta">' +
          '<b>#' + (index + 1) + '</b>' +
          '<span class="backup-time">' + U.esc(backupTimeText(entry.time)) + '</span>' +
          '<em>' + U.esc(backupReasonLabel(entry.reason)) + '</em>' +
          slotText +
        '</div>' +
        '<div class="backup-acts">' +
          '<button class="styled" type="button" data-backup-action="load" data-backup-id="' + U.esc(entry.id) + '">读取</button>' +
          '<button class="styled" type="button" data-backup-action="export" data-backup-id="' + U.esc(entry.id) + '">导出</button>' +
          '<button class="styled danger" type="button" data-backup-action="delete" data-backup-id="' + U.esc(entry.id) + '">删除</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function openBackupScreen() {
    renderBackupList();
    U.$('backup-screen').classList.add('show');
    U.hideActionTip();
    U.hideEnemyTip();
  }

  function closeBackupScreen() {
    U.$('backup-screen').classList.remove('show');
  }

  function deleteBackup(id) {
    var entry = G.SaveStore.readBackup(id);
    if (!entry) {
      alert('这份备份已不存在。');
      renderBackupList();
      return;
    }
    if (!confirm('删除这份备份？此操作不可撤销。')) return;
    if (!G.SaveStore.removeBackup(id)) {
      alert('删除备份失败。');
      return;
    }
    renderBackupList();
  }

  function exportBackup(id) {
    var entry = G.SaveStore.readBackup(id);
    if (!entry) {
      alert('这份备份已不存在。');
      renderBackupList();
      return;
    }
    try {
      downloadText(entry.text, 'nolegs-backup-' + fileStamp(new Date(entry.time)) + '.txt');
    } catch (e) {
      alert('导出备份失败：' + e.message);
    }
  }

  function loadBackup(id) {
    var entry = G.SaveStore.readBackup(id);
    if (!entry) {
      alert('这份备份已不存在。');
      renderBackupList();
      return;
    }
    var data;
    try {
      data = G.Save.decode(entry.text);
      G.Save.assertNoLog(data);
    } catch (e) {
      if (e && e.code === 'SAVE_TOO_NEW') {
        alert('读取失败：备份版本高于当前游戏版本，禁止读取。');
      } else {
        alert('备份无法读取：' + e.message);
      }
      return;
    }
    if (!confirm('读取这份备份到当前存档位？当前进度会先自动备份。')) return;
    if (!U.backupCurrentSlot('backup')) {
      alert('备份当前存档失败，已取消读取。');
      return;
    }
    try {
      Game.init(data);
    } catch (e) {
      alert('备份无法读取：' + e.message);
      return;
    }
    U.refreshAfterStateChange();
    U.saveNow();
    U.closeBackupScreen();
    alert('备份已读取');
  }

  function handleBackupAction(action, id) {
    if (action === 'load') U.loadBackup(id);
    else if (action === 'export') U.exportBackup(id);
    else if (action === 'delete') U.deleteBackup(id);
  }

  function importSaveText(text) {
    if (!text) return false;
    text = String(text).replace(/^\uFEFF/, '');
    var data;
    try {
      data = G.Save.decode(text);
      G.Save.assertNoLog(data);
    } catch (e) {
      if (e && e.code === 'SAVE_TOO_NEW') {
        alert('导入失败：存档版本高于当前游戏版本，禁止导入。');
      } else {
        alert('存档无法读取：' + e.message);
      }
      return false;
    }
    if (!U.backupCurrentSlot('import')) {
      alert('备份当前存档失败，已取消导入。');
      return false;
    }
    try {
      Game.init(data);
    } catch (e) {
      alert('存档无法读取：' + e.message);
      return false;
    }
    U.refreshAfterStateChange();
    U.saveNow();
    alert('存档已导入');
    return true;
  }

  function importSave() {
    var text = window.prompt('粘贴存档文本（会覆盖当前栏位的进度）：');
    if (!text) return;
    U.importSaveText(text);
  }

  function importSaveFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      U.importSaveText(String(reader.result == null ? '' : reader.result));
    };
    reader.onerror = function () {
      var reason = reader.error && reader.error.message ? reader.error.message : '无法读取文件';
      alert('读取存档文件失败：' + reason);
    };
    reader.readAsText(file, 'utf-8');
  }

  function clearProgress() {
    if (!confirm('清空当前存档的全部进度并重新开始？此操作不可撤销。')) return;
    try { G.SaveStore.remove(U.activeSlot); } catch (e) { /* ignore */ }
    Game.reset();
    U.resetTutorialUiState();
    U.applyBgmLoadRule();
    U.deathShown = false;
    document.body.classList.remove('dead', 'skilling', 'viewing', 'ending');
    U.lastSig = '';
    // 彻底删档重来后关闭设置界面。
    U.closeMenu();
    U.refresh();
    U.syncAutoUnlockState(true);
    U.syncDiscoveryNotices(true);
    U.syncEndingScreen();
    U.saveNow();
    U.syncSettingsControls();
  }

  function switchToSlot(index) {
    index = Number(index);
    if (!(index >= 0 && index < G.SaveStore.COUNT) || Math.floor(index) !== index) return;
    if (index === U.activeSlot) return;
    U.saveNow();
    var raw = null;
    try {
      raw = G.SaveStore.readRaw(index);
    } catch (e) {
      alert('无法读取本地存档：' + e.message);
      return;
    }
    var data = null;
    var isNewGame = !raw;
    if (raw) {
      try {
        data = G.Save.decode(raw);
      } catch (e) {
        if (e && e.code === 'SAVE_TOO_NEW') {
          alert('该存档版本高于当前游戏版本，禁止读取。');
        } else {
          alert('存档无法读取：' + e.message);
        }
        return;
      }
    }
    try {
      Game.init(data);
    } catch (e) {
      alert('存档无法读取：' + e.message);
      return;
    }
    U.activeSlot = index;
    try { G.SaveStore.setActive(U.activeSlot); } catch (e) { /* ignore storage write errors */ }
    U.refreshAfterStateChange();
    U.saveNow();
    // 点击空栏位的「新建」后直接回到游戏，不在新档上继续停着设置界面。
    if (isNewGame) U.closeMenu();
  }

  function deleteSlot(index) {
    index = Number(index);
    if (!(index >= 0 && index < G.SaveStore.COUNT) || Math.floor(index) !== index) return;
    var deletingActive = index === U.activeSlot;
    var promptText = deletingActive
      ? '删除当前栏位并重新开始？此操作不可撤销。'
      : '删除槽 ' + (index + 1) + ' 的存档？此操作不可撤销。';
    if (!confirm(promptText)) return;
    try {
      G.SaveStore.remove(index);
    } catch (e) {
      alert('删除存档失败：' + e.message);
      return;
    }
    if (!deletingActive) {
      U.renderSlotList();
      return;
    }
    // 当前栏位被删后，换到下一个空栏位重开；没有其他空位时就在原栏位重开新档。
    var next = G.SaveStore.nextEmpty(index);
    if (next < 0) next = index;
    U.activeSlot = next;
    try { G.SaveStore.setActive(U.activeSlot); } catch (e) { /* ignore storage write errors */ }
    Game.reset();
    U.resetTutorialUiState();
    U.applyBgmLoadRule();
    U.deathShown = false;
    document.body.classList.remove('dead', 'skilling', 'viewing', 'ending');
    U.lastSig = '';
    U.closeMenu();
    U.refresh();
    U.syncAutoUnlockState(true);
    U.syncDiscoveryNotices(true);
    U.syncEndingScreen();
    U.saveNow();
    U.syncSettingsControls();
  }

  function handleSlotAction(action, index) {
    if (action === 'switch') U.switchToSlot(index);
    else if (action === 'save') {
      if (Number(index) === U.activeSlot) {
        U.saveNow();
        U.syncSettingsControls();
      }
    } else if (action === 'export') U.exportSave(index);
    else if (action === 'delete') U.deleteSlot(index);
  }

  /* ================= 重启这一轮回：自定义确认窗 ================= */

  function openRestartConfirm() {
    if (!Game.canRestartRun()) return;
    U.$('restart-elapsed').textContent = U.fmtTime(Game.state.run.elapsed);
    U.$('restart-confirm').classList.add('show');
    U.hideActionTip();
    U.hideEnemyTip();
  }

  function closeRestartConfirm() {
    U.$('restart-confirm').classList.remove('show');
  }

  function doRestartRun() {
    if (!Game.canRestartRun()) { U.closeRestartConfirm(); return; }
    Game.restartRun();
    U.resetTutorialUiState();
    // 确认重开成功后直接回到开局，并自动关掉设置 / 确认界面及其菜单暂停状态。
    U.closeMenu();
    U.deathShown = false;
    document.body.classList.remove('dead', 'skilling', 'viewing', 'ending');
    U.refresh();
    U.syncAutoUnlockState(true);
    U.syncDiscoveryNotices(true);
    U.syncEndingScreen();
    U.saveNow();
  }

  function saveNow() {
    try {
      var save = Game.toSave();
      G.Save.assertNoLog(save);
      G.SaveStore.writeRaw(U.activeSlot, G.Save.encode(save));
      Game.state.lastSavedAt = save.savedAt;
      U.syncSavedAt();
      U.syncSlotMeta();
    } catch (e) {
      console.warn('存档失败', e);
    }
  }

  U.summarizeSlot = summarizeSlot;
  U.slotMetaText = slotMetaText;
  U.renderSlotList = renderSlotList;
  U.syncSlotMeta = syncSlotMeta;
  U.refreshAfterStateChange = refreshAfterStateChange;
  U.saveTextOfSlot = saveTextOfSlot;
  U.exportSave = exportSave;
  U.saveFileStamp = saveFileStamp;
  U.exportSaveFile = exportSaveFile;
  U.backupCurrentSlot = backupCurrentSlot;
  U.renderBackupList = renderBackupList;
  U.openBackupScreen = openBackupScreen;
  U.closeBackupScreen = closeBackupScreen;
  U.deleteBackup = deleteBackup;
  U.exportBackup = exportBackup;
  U.loadBackup = loadBackup;
  U.handleBackupAction = handleBackupAction;
  U.importSaveText = importSaveText;
  U.importSave = importSave;
  U.importSaveFile = importSaveFile;
  U.clearProgress = clearProgress;
  U.switchToSlot = switchToSlot;
  U.deleteSlot = deleteSlot;
  U.handleSlotAction = handleSlotAction;
  U.openRestartConfirm = openRestartConfirm;
  U.closeRestartConfirm = closeRestartConfirm;
  U.doRestartRun = doRestartRun;
  U.saveNow = saveNow;
})(typeof window !== 'undefined' ? window : globalThis);
