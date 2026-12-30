/* ============================================================
 * ui/bgm.js — 背景音乐状态机
 *
 * BGM 双播放器淡入淡出、选曲规则、播放解锁与读档开场曲判定；依赖 U.settings 的音量与静音。
 * ============================================================ */
(function (G) {
  'use strict';

  var U = G.UI = G.UI || {};
  var Game = G.Game;
  var BAL = G.BAL;

  /* ================= 背景音乐 ================= */

  var BGM_FADE = 2.5;       // 切歌交叉渐变（秒）
  var BGM_MIN_PLAY = 20;    // 常规曲最短播放时间（秒）
  var BGM_STABLE = 3;       // 目标曲连续稳定多久才切（秒）
  var BGM_FILES = {
    intro: 'audio/bgm/Estavius.mp3',
    death: 'audio/bgm/OfRainbows.mp3',
    harbor: 'audio/bgm/SunsetHarbor.mp3',
    forest: 'audio/bgm/RainyForestMorning.mp3',
    gallery: 'audio/bgm/PlaisanterieSavante.mp3',
    rift: 'audio/bgm/Est_Cap_remix.mp3'
  };

  function makeBgmPlayer(el) {
    return {
      el: el,
      gain: 0,
      fadeFrom: 0,
      fadeTo: 0,
      fadeStartAt: 0,
      fadeDur: BGM_FADE,
      playPending: false
    };
  }

  var bgmPlayers = [makeBgmPlayer(U.$('bgm-a')), makeBgmPlayer(U.$('bgm-b'))];
  var bgmActive = 0;
  var bgmCurrentId = null;
  var bgmDesiredId = null;
  var bgmDesiredSince = 0;
  var bgmStartedAt = 0;
  var bgmBlocked = false;
  var bgmClock = (window.performance && window.performance.now)
    ? function () { return window.performance.now(); }
    : function () { return Date.now(); };

  function bgmMasterVolume() {
    var vol = Number(U.settings.volume);
    if (!isFinite(vol)) vol = 60;
    return Math.max(0, Math.min(1, vol / 100));
  }

  function applyPlayerVolume(p) {
    if (!p || !p.el) return;
    p.el.volume = Math.max(0, Math.min(1, U.bgmMasterVolume() * p.gain));
    p.el.muted = !!U.settings.muted;
  }

  function applyAudioSettings() {
    bgmPlayers.forEach(U.applyPlayerVolume);
  }

  function playBgmPlayer(p) {
    if (!p || p.el.paused === false || p.playPending) return;
    p.playPending = true;
    var pr;
    try { pr = p.el.play(); }
    catch (e) { p.playPending = false; bgmBlocked = true; return; }
    if (pr && typeof pr.then === 'function') {
      pr.then(function () { p.playPending = false; bgmBlocked = false; },
              function (err) {
                p.playPending = false;
                if (!err || err.name !== 'AbortError') bgmBlocked = true;
              });
    } else {
      p.playPending = false;
    }
  }

  function fadeBgmPlayer(p, to, now) {
    if (!p) return;
    p.fadeFrom = p.gain;
    p.fadeTo = to;
    p.fadeStartAt = now;
    p.fadeDur = BGM_FADE;
  }

  function updateBgmFades(now) {
    bgmPlayers.forEach(function (p) {
      var t = p.fadeDur > 0 ? (now - p.fadeStartAt) / (p.fadeDur * 1000) : 1;
      t = Math.max(0, Math.min(1, t));
      p.gain = p.fadeFrom + (p.fadeTo - p.fadeFrom) * t;
      if (t >= 1 && p.fadeTo <= 0) {
        p.gain = 0;
        if (!p.el.paused) p.el.pause();
        if (p.el.currentTime !== 0) {
          try { p.el.currentTime = 0; } catch (e) { /* ignore */ }
        }
      }
      U.applyPlayerVolume(p);
    });
  }

  function bgmTrackFor(state) {
    if (!state) return null;
    if (state.death) return { id: 'death', src: BGM_FILES.death, loop: true };
    var run = state.run;
    if (!run.bgmIntroDone) return { id: 'intro', src: BGM_FILES.intro, loop: false };
    var mp = run.mainProgress;
    if ((mp >= 0 && mp <= 2) || (mp >= 8 && mp <= 10) || mp === 13) {
      return { id: 'harbor', src: BGM_FILES.harbor, loop: true };
    }
    if ((mp >= 3 && mp <= 7) || (mp >= 11 && mp <= 12)) {
      return { id: 'forest', src: BGM_FILES.forest, loop: true };
    }
    if (mp >= 14 && mp <= 16) return { id: 'gallery', src: BGM_FILES.gallery, loop: true };
    if (mp >= 17 && mp <= 18) return { id: 'rift', src: BGM_FILES.rift, loop: true };
    return null;
  }

  function switchBgm(track, now) {
    var oldIdx = bgmActive;
    var newIdx = 1 - oldIdx;
    var oldP = bgmPlayers[oldIdx];
    var newP = bgmPlayers[newIdx];
    if (!newP.el.paused) newP.el.pause();
    newP.el.src = track.src;
    newP.el.loop = !!track.loop;
    try { newP.el.currentTime = 0; } catch (e) { /* ignore */ }
    newP.gain = 0;
    U.fadeBgmPlayer(newP, 1, now);
    U.fadeBgmPlayer(oldP, 0, now);
    bgmActive = newIdx;
    bgmCurrentId = track.id;
    bgmStartedAt = now;
    U.applyPlayerVolume(newP);
    U.applyPlayerVolume(oldP);
    U.playBgmPlayer(newP);
  }

  function silenceBgm(now) {
    if (!bgmCurrentId) return;
    U.fadeBgmPlayer(bgmPlayers[bgmActive], 0, now);
    bgmCurrentId = null;
  }

  function updateBgm() {
    if (!bgmPlayers[0] || !bgmPlayers[1]) return;
    var now = bgmClock();
    U.updateBgmFades(now);
    var s = Game.state;
    if (!s) return;
    var desired = U.bgmTrackFor(s);
    if (!desired) {
      U.silenceBgm(now);
      bgmDesiredId = null;
      return;
    }
    if (desired.id !== bgmDesiredId) {
      bgmDesiredId = desired.id;
      bgmDesiredSince = now;
    }
    // 死亡立即切到 OfRainbows
    if (desired.id === 'death') {
      if (bgmCurrentId !== 'death') U.switchBgm(desired, now);
      else if (!bgmBlocked) U.playBgmPlayer(bgmPlayers[bgmActive]);
      return;
    }
    // 正在播开场曲 Estavius：播完（提前 BGM_FADE 秒）后标记完成并切常规曲。
    // 注意不能提前走「currentId === desired.id」的播放分支，否则 ended 后会被 play() 重新从头播。
    if (bgmCurrentId === 'intro' && !s.run.bgmIntroDone) {
      var ip = bgmPlayers[bgmActive];
      var dur = ip.el.duration;
      var remaining = isFinite(dur) && dur > 0 ? dur - ip.el.currentTime : Infinity;
      if (ip.el.ended || remaining <= BGM_FADE) {
        s.run.bgmIntroDone = true;
        desired = U.bgmTrackFor(s);
        if (desired) U.switchBgm(desired, now);
        else U.silenceBgm(now);
      } else if (!bgmBlocked) {
        U.playBgmPlayer(ip);
      }
      return;
    }
    // 新一局 / 重启这一轮回：从别的曲目切到开场曲
    if (desired.id === 'intro') {
      if (bgmCurrentId !== 'intro') U.switchBgm(desired, now);
      else if (!bgmBlocked) U.playBgmPlayer(bgmPlayers[bgmActive]);
      return;
    }
    if (bgmCurrentId === desired.id) {
      if (!bgmBlocked) U.playBgmPlayer(bgmPlayers[bgmActive]);
      return;
    }
    if (!bgmCurrentId) {
      U.switchBgm(desired, now);
      return;
    }
    // 常规曲：至少播放 20 秒，且目标稳定 3 秒后才切
    if ((now - bgmStartedAt) / 1000 < BGM_MIN_PLAY) return;
    if ((now - bgmDesiredSince) / 1000 < BGM_STABLE) return;
    U.switchBgm(desired, now);
  }

  // 浏览器要求用户先操作一次才能出声：首次点击 / 按键后补播
  function unlockBgm() {
    if (!bgmBlocked) return;
    bgmBlocked = false;
    U.updateBgm();
  }
  document.addEventListener('pointerdown', unlockBgm, true);
  document.addEventListener('keydown', unlockBgm, true);

  // 重新打开游戏（读档 / 导入存档）时，按当前轮回已进行时间决定是否重播开场曲
  function applyBgmLoadRule() {
    var s = Game.state;
    if (!s || !s.run) return;
    s.run.bgmIntroDone = (s.run.elapsed || 0) >= BAL.BGM_INTRO_LOAD_LIMIT;
  }

  U.makeBgmPlayer = makeBgmPlayer;
  U.bgmMasterVolume = bgmMasterVolume;
  U.applyPlayerVolume = applyPlayerVolume;
  U.applyAudioSettings = applyAudioSettings;
  U.playBgmPlayer = playBgmPlayer;
  U.fadeBgmPlayer = fadeBgmPlayer;
  U.updateBgmFades = updateBgmFades;
  U.bgmTrackFor = bgmTrackFor;
  U.switchBgm = switchBgm;
  U.silenceBgm = silenceBgm;
  U.updateBgm = updateBgm;
  U.unlockBgm = unlockBgm;
  U.applyBgmLoadRule = applyBgmLoadRule;
})(typeof window !== 'undefined' ? window : globalThis);
