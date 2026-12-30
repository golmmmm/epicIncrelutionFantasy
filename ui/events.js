/* ============================================================
 * ui/events.js — 界面事件绑定
 *
 * 点击/右键菜单、队列与行动按钮、设置控件、存档按钮、重开与技能页按钮的事件接线。
 * ============================================================ */
(function (G) {
  'use strict';

  var U = G.UI = G.UI || {};
  var Game = G.Game;

  // 常态 Shift：按了面板按钮后，所有点击 / 右键都视为按住 Shift。
  function effectiveShift(e) {
    return !!(U.shiftLocked || (e && e.shiftKey));
  }

  function syncShiftLockButton() {
    var btn = U.$('shift-lock-btn');
    if (!btn) return;
    btn.classList.toggle('on', !!U.shiftLocked);
    btn.setAttribute('aria-pressed', U.shiftLocked ? 'true' : 'false');
  }

  function toggleShiftLock() {
    U.shiftLocked = !U.shiftLocked;
    syncShiftLockButton();
  }

  /* ================= 事件 ================= */

  document.addEventListener('click', function (e) {
    var t;

    if ((t = e.target.closest('#shift-lock-btn'))) {
      toggleShiftLock();
      return;
    }
    if ((t = e.target.closest('[data-help-page]'))) {
      U.selectHelpPage(parseInt(t.getAttribute('data-help-page'), 10));
      return;
    }
    if ((t = e.target.closest('[data-open-url]'))) {
      window.open(t.getAttribute('data-open-url'), '_blank', 'noopener,noreferrer');
      return;
    }
    if ((t = e.target.closest('[data-backup-action]'))) {
      U.handleBackupAction(t.getAttribute('data-backup-action'), t.getAttribute('data-backup-id'));
      return;
    }
    if ((t = e.target.closest('[data-slot-action]'))) {
      U.handleSlotAction(t.getAttribute('data-slot-action'), t.getAttribute('data-slot'));
      return;
    }
    if ((t = e.target.closest('[data-tutorial-choice]'))) {
      U.answerTutorialChoice(t.getAttribute('data-tutorial-choice') === 'yes');
      return;
    }
    if ((t = e.target.closest('[data-tutorial-close]'))) {
      U.closeTutorialGuide(parseInt(t.getAttribute('data-tutorial-close'), 10));
      return;
    }

    if ((t = e.target.closest('[data-chapter-jump]'))) {
      var jump = U.$('auto-chapter-' + t.getAttribute('data-chapter-jump'));
      if (jump) {
        if (jump.scrollIntoView) {
          jump.scrollIntoView({ behavior: U.settings.anim ? 'smooth' : 'auto', block: 'start' });
        } else {
          jump.scrollIntoView();
        }
      }
      return;
    }

    // 队列项：Shift + 左键 / 右键强制停止并移出队列（保留已完成进度）
    if (effectiveShift(e) && (t = e.target.closest('.q-row'))) {
      Game.removeQueued(parseInt(t.getAttribute('data-idx'), 10));
      U.refresh();
      return;
    }

    if ((t = e.target.closest('.sword-btn[data-preset]'))) {
      e.preventDefault();
      if (U.combatPopKey === t.getAttribute('data-preset') &&
          U.$('combat-pop').classList.contains('show')) {
        U.closeCombatPop();
      } else {
        U.openCombatPop(t);
      }
      return;
    }
    if ((t = e.target.closest('#combat-pop .cp-box[data-pick]'))) {
      U.openPicker(t.getAttribute('data-pick'));
      return;
    }
    if (e.target.closest('.picker .pk')) {
      var pk = e.target.closest('.picker .pk');
      var modal = pk.closest('.picker');
      var slot = modal.id === 'picker-skill' ? 'skill' : 'weapon';
      var pid = pk.getAttribute('data-pk-id');
      Game.setPreset(U.pickerKey, slot, pid == null ? null : parseInt(pid, 10));
      U.closePickers();
      U.refresh();
      return;
    }
    if (e.target.closest('.picker-close') || e.target.classList.contains('picker')) {
      U.closePickers();
      return;
    }
    if (U.combatPopKey && !e.target.closest('#combat-pop') && !e.target.closest('.sword-btn')) {
      U.closeCombatPop();
    }

    if ((t = e.target.closest('[data-start]'))) {
      var startKey = t.getAttribute('data-start');
      var active = Game.activeKey();
      if (U.settings.confirmAbort && active && active !== startKey) {
        if (!confirm('当前行动还没结束，确定切换？')) return;
      }
      var startShift = effectiveShift(e);
      Game.startNow(startKey, { bypassProtection: startShift, singleRun: startShift });
      U.refresh();
      return;
    }
    if ((t = e.target.closest('[data-queue]'))) {
      var queueShift = effectiveShift(e);
      Game.enqueue(t.getAttribute('data-queue'), { bypassProtection: queueShift, singleRun: queueShift });
      U.refresh();
      return;
    }
    if ((t = e.target.closest('.num[data-auto]'))) {
      if (!t.classList.contains('off')) {
        Game.bumpAutomation(t.getAttribute('data-auto'), 1);
        U.refresh();
      }
      return;
    }
    if ((t = e.target.closest('.q-del'))) {
      Game.removeQueued(parseInt(t.getAttribute('data-idx'), 10));
      U.refresh();
      return;
    }
    if ((t = e.target.closest('.sk-invest'))) {
      var item = t.closest('.sk-item');
      var skillId = parseInt(item.getAttribute('data-id'), 10);
      if (!Game.canInvestSkill(skillId)) return;
      if (Game.needsSkillBackup()) {
        if (!U.backupCurrentSlot('skill')) {
          alert('备份当前存档失败，已取消升级。');
          return;
        }
        Game.markSkillBackupDone();
        U.saveNow();
      }
      if (Game.investSkill(skillId)) {
        U.saveNow();
        U.renderSkills();
      }
      return;
    }
    if ((t = e.target.closest('.sk-star'))) {
      if (Game.toggleSkillStar(parseInt(t.getAttribute('data-star'), 10)) !== null) {
        U.saveNow();
        U.renderSkills();
      }
      return;
    }
  });

  document.addEventListener('contextmenu', function (e) {
    // 整个网页禁用浏览器右键菜单；右键仍有游戏内操作
    e.preventDefault();
    var t;
    if (effectiveShift(e) && (t = e.target.closest('.q-row'))) {
      Game.removeQueued(parseInt(t.getAttribute('data-idx'), 10));
      U.refresh();
      return;
    }
    if ((t = e.target.closest('[data-start]'))) {
      // 右键 ▶：同右键 ＋ 的单次截止规则，但放到队首；Shift 仍可绕过死亡保护
      Game.startNow(t.getAttribute('data-start'), { once: true, bypassProtection: effectiveShift(e) });
      U.refresh();
      return;
    }
    if ((t = e.target.closest('[data-queue]'))) {
      Game.enqueueOnce(t.getAttribute('data-queue'), effectiveShift(e));
      U.refresh();
      return;
    }
    t = e.target.closest('.num[data-auto]');
    if (!t) return;
    if (!t.classList.contains('off')) {
      Game.bumpAutomation(t.getAttribute('data-auto'), -1);
      U.refresh();
    }
  });

  U.$stats.pauseBtn.addEventListener('click', function () {
    Game.togglePause();
    U.refresh();
  });

  U.$('offline-toggle').addEventListener('click', function () {
    Game.toggleOfflineBoost();
    U.updateFrame();
  });

  U.$('ff-toggle').addEventListener('click', function () {
    Game.toggleFastForward();
    U.updateFrame();
  });

  U.$('menu-button').addEventListener('click', U.openMenu);
  U.$('settings-close').addEventListener('click', U.closeMenu);
  U.$('settings-screen').addEventListener('click', function (e) {
    if (e.target === U.$('settings-screen')) U.closeMenu();
  });

  document.querySelectorAll('.settings-tabs span').forEach(function (t) {
    t.addEventListener('click', function () {
      U.switchSettingsTab(t.getAttribute('data-tab'));
    });
  });

  U.$('opt-number').addEventListener('change', function () {
    U.settings.number = this.value;
    U.saveSettings();
    U.refresh();
  });
  U.$('opt-time').addEventListener('change', function () {
    U.settings.time = this.value;
    U.saveSettings();
    U.refresh();
  });
  U.$('opt-pausekey').addEventListener('change', function () {
    U.settings.pauseKey = this.value;
    U.saveSettings();
  });
  if (U.$('opt-collect')) {
    U.$('opt-collect').addEventListener('change', function () {
      U.settings.collectStrategy = this.value === 'fill' ? 'fill' : 'queue';
      U.saveSettings();
      Game.setCollectStrategy(U.settings.collectStrategy);
    });
  }

  U.bindCheck('opt-tooltip', 'tooltip', function () {
    document.body.classList.toggle('no-tooltip', !U.settings.tooltip);
    if (!U.settings.tooltip) { U.hideActionTip(); U.closeAllElementTips(); }
  });
  U.bindCheck('opt-confirm', 'confirmAbort');
  if (U.$('opt-death-protect')) {
    U.bindCheck('opt-death-protect', 'deathProtection', function () {
      Game.setDeathProtection(U.settings.deathProtection);
    });
  }
  if (U.$('opt-auto-offline-ff')) {
    U.bindCheck('opt-auto-offline-ff', 'autoOfflineAfterFastForward', function () {
      Game.setAutoOfflineAfterFastForward(U.settings.autoOfflineAfterFastForward);
    });
  }
  U.bindCheck('opt-pausemenu', 'pauseOnMenu', U.syncMenuPause);
  U.bindCheck('opt-splitlife', 'splitLife', U.updateFrame);
  U.bindCheck('opt-mute', 'muted', U.applyAudioSettings);
  U.bindCheck('opt-anim', 'anim', function () {
    document.body.classList.toggle('no-anim', !U.settings.anim);
  });
  U.bindCheck('opt-autosave', 'autosave', U.syncAutosave);

  document.querySelectorAll('.sw').forEach(function (sw) {
    sw.addEventListener('click', function () {
      U.settings.theme = sw.getAttribute('data-theme') || '';
      U.saveSettings();
      U.applyTheme();
    });
  });

  U.$('opt-zoom').addEventListener('input', function () {
    if (U.isMobile) {
      U.settings.zoom = U.MOBILE_ZOOM;
      this.value = U.MOBILE_ZOOM;
      U.$('zoom-value').textContent = U.settings.zoom + '%';
      U.applyUiZoom();
      return;
    }
    U.settings.zoom = parseInt(this.value, 10) || 100;
    U.$('zoom-value').textContent = U.settings.zoom + '%';
    U.applyUiZoom();
    U.saveSettings();
  });
  if (U.$('opt-volume')) {
    U.$('opt-volume').addEventListener('input', function () {
      U.settings.volume = parseInt(this.value, 10) || 0;
      if (U.settings.volume < 0) U.settings.volume = 0;
      if (U.settings.volume > 100) U.settings.volume = 100;
      U.$('volume-value').textContent = U.settings.volume + '%';
      U.saveSettings();
      U.applyAudioSettings();
    });
  }

  U.$('data-export').addEventListener('click', function () { U.exportSave(U.activeSlot); });
  U.$('data-export-file').addEventListener('click', function () { U.exportSaveFile(U.activeSlot); });
  U.$('data-import').addEventListener('click', U.importSave);
  U.$('data-import-file').addEventListener('click', function () {
    var input = U.$('data-import-file-input');
    if (input) input.click();
  });
  U.$('data-import-file-input').addEventListener('change', function () {
    var file = this.files && this.files[0];
    this.value = '';
    U.importSaveFile(file);
  });
  U.$('data-clear').addEventListener('click', U.clearProgress);
  U.$('data-backup-manage').addEventListener('click', U.openBackupScreen);
  U.$('backup-close').addEventListener('click', U.closeBackupScreen);
  U.$('backup-screen').addEventListener('click', function (e) {
    if (e.target === U.$('backup-screen')) U.closeBackupScreen();
  });

  U.$('restart-run-btn').addEventListener('click', function () {
    U.openRestartConfirm();
  });
  U.$('restart-cancel').addEventListener('click', U.closeRestartConfirm);
  U.$('restart-confirm-btn').addEventListener('click', U.doRestartRun);
  U.$('restart-confirm').addEventListener('click', function (e) {
    if (e.target === U.$('restart-confirm')) U.closeRestartConfirm();
  });

  U.$('skill-adjust-btn').addEventListener('click', function () {
    U.renderSkills();
    document.body.classList.add('skilling');
  });
  U.$('hide-reincarnation-button').addEventListener('click', function () {
    document.body.classList.add('viewing');
  });
  U.$('back-to-death').addEventListener('click', function () {
    document.body.classList.remove('viewing');
  });
  U.$('sk-back').addEventListener('click', function () {
    document.body.classList.remove('skilling');
  });
  U.$('sk-next').addEventListener('click', U.newRun);
  U.$('reincarnate-button').addEventListener('click', U.newRun);
  U.$('ending-die-btn').addEventListener('click', function () {
    U.confirmEnding();
  });
  syncShiftLockButton();

})(typeof window !== 'undefined' ? window : globalThis);
