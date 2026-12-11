// ==UserScript==
// @name HV小马提醒
// @namespace hv-riddle-notify
// @version 4.40-plus
// @description 小马提醒、防息屏、黑屏省电、胜利结算自动亮屏 + RE 倒计时内置计时和音频保活；倒计时用系统通知常驻显示剩余分钟；控制框在战斗页或 #attr_table 加点页显示
// @match *://*.hentaiverse.org/*
// @grant none
// @run-at document-end
// @noframes
// @downloadURL  https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/Riddle-Notification.user.js
// @updateURL    https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/Riddle-Notification.user.js
// ==/UserScript==

(function () {
    'use strict';
    console.log('[HV小马提醒] 4.40-plus loaded');

    const CFG = {
        pollInterval: 2000, flashTitle: true, flashInterval: 800,
        systemNotify: true,
        countdownNotify: false, // 倒计时常驻通知（默认关，想要常驻那条再开）
        countdownStepMs: 60000, // 通知更新间隔（分钟级），手表嫌震就改 300000
    };
    // 小马：高音三连，快而尖
    const RIDDLE_TONE = [
        { f: 1318.51, t: 0.00, d: 0.18, v: 0.5 },
        { f: 1046.50, t: 0.22, d: 0.18, v: 0.5 },
        { f: 1567.98, t: 0.44, d: 0.35, v: 0.5 },
    ];
    // RE 到点：低音两连「咚—咚」，闷而慢，和小马完全两个听感
    const RE_TONE = [
        { f: 660, t: 0.00, d: 0.45, v: 0.55 },
        { f: 440, t: 0.55, d: 0.45, v: 0.55 },
    ];
    const RIDDLE_WAVE = 'sine';
    const RE_WAVE = 'triangle';
    // 可选提示音，默认关闭
    const SOUND_ON_LAYER = false;       // 每过一层 / 下一轮
    const SOUND_ON_BATTLE_END = false;  // 战斗彻底结束
    const LAYER_TONE = [
        { f: 880.00, t: 0.00, d: 0.12, v: 0.35 },
    ];
    const BATTLE_END_TONE = [
        { f: 523.25, t: 0.00, d: 0.20, v: 0.40 },
        { f: 392.00, t: 0.24, d: 0.35, v: 0.40 },
    ];


    /* ============ RE 倒计时/保活 状态 ============ */
    const UI_MS = 1000; // 纯计算刷新（label / 倒计时通知 / 媒体标题），不扫 DOM
    const SYNC_MS = 3000; // 页面文本扫描间隔（只在不隐藏时扫）
    const ARM_MIN_REMAIN_MS = 15000; // 首次看到时剩余不足这么多 = 这轮早结束了，不提醒
    const STALE_HITS = 2; // 连续 3 次采样文本没变（约 6 秒）= 页面冻住了
    const SHARED_KEY = 'hv-re-broadcast'; // 跨标签页共用的轮次状态
    let reEndTs = 0;
    let reCount = '';
    let reFired = false; // 这一轮已经提醒过
    let reArmed = false; // 这一轮是不是「亲眼看着开始」的（决定要不要响）
    let reStale = false; // 页面文本被判定为冻结
    let reEl = null; // 上次命中倒计时的元素（缓存，免全量扫描）
    let reSampleKey = ''; // 上次采样到的 "计数|剩余毫秒"
    let reSameHits = 0; // 连续相同文本次数
    let hiddenAt = 0; // 上次进入后台的时间
    let resumedFromHidden = false; // 刚从长时间后台回来，第一次同步要验一下文本有没有动
    let preciseTimer = null;
    let keepAliveOn = false; // 保活是否开启
    let keepAliveAudio = null; // 正在播放的 <audio>（本质是计时器）
    let keepAliveUrl = null; // 它的 blob URL
    let lastPlayAttempt = 0; // play() 重试节流
    let lastFireTime = 0;
    let countdownNote = null; // 倒计时常驻通知句柄
    let lastReadyNote = null; // 上一次「RE 就绪」通知句柄（换轮时收掉，避免越积越多）
    let lastCountdownMinute = null; // 上次显示的分钟数，用于节流
    let lastMediaTitle = null; // 媒体通知（音频详情）上次写过的标题
    let lastMediaArtist = null;

    let hasNotified = false, titleTimer = null;
    let originalTitle = document.title, audioCtx = null;

    let audioUnlocked = false;
    let desiredState = 'manual';
    let lastToggleTime = 0;
    let isDarkMode = false;

    // ============ 防息屏 (Wake Lock) ============
    let wakeLock = null;
    async function requestWakeLock() {
        if ('wakeLock' in navigator && !wakeLock) {
            try {
                wakeLock = await navigator.wakeLock.request('screen');
                console.log('[RiddleNotify] 屏幕已保持常亮');
                wakeLock.addEventListener('release', () => { wakeLock = null; });
            } catch (err) {}
        }
    }
    function releaseWakeLock() {
        if (wakeLock !== null) {
            wakeLock.release().then(() => { wakeLock = null; });
        }
    }

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) { hiddenAt = Date.now(); return; }
        if (desiredState === 'auto') {
            requestWakeLock();
            const ctx = ensureAudioCtx();
            if (ctx) ctx.resume().catch(() => {});
        }
        // 在后台待了 10 秒以上：回来时先看文本有没有动过，没动就是冻结页
        if (Date.now() - hiddenAt > 10000) resumedFromHidden = true;
        syncFromPage();
        if (reEndTs && !reFired && Date.now() >= reEndTs) fire();
    });

    // ============ 黑屏模式 ============
    let darkOverlay = null;
    let darkWidgetRestore = null;

    function firstStackingAncestor(el) {
        let p = el && el.parentElement;
        while (p && p !== document.body) {
            const cs = getComputedStyle(p);
            const z = cs.zoom;
            if (cs.transform !== 'none' || cs.perspective !== 'none' ||
                cs.filter !== 'none' || cs.contain !== 'none' ||
                (cs.position !== 'static' && cs.zIndex !== 'auto') ||
                (z && z !== 'normal' && z !== '1')) {
                return p;
            }
            p = p.parentElement;
        }
        return null;
    }

    function ensureJpxAboveOverlay() {
        if (!isDarkMode) return;
        const widget = document.getElementById('ctrl-widget');
        if (!widget) return;
        widget.style.setProperty('z-index', '2147483641', 'important');
        if (widget.parentElement === document.body) return;
        if (!firstStackingAncestor(widget)) return;
        if (!darkWidgetRestore || !darkWidgetRestore.parent.isConnected) {
            darkWidgetRestore = {
                parent: widget.parentElement,
                next: widget.nextSibling,
                z: widget.style.zIndex,
                zp: widget.style.getPropertyPriority('z-index')
            };
        }
        document.body.appendChild(widget);
    }

    function restoreJpxAfterDark() {
        if (!darkWidgetRestore) return;
        const rec = darkWidgetRestore;
        darkWidgetRestore = null;
        const widget = document.getElementById('ctrl-widget');
        if (!widget) return;
        if (rec.parent && rec.parent.isConnected) {
            try {
                rec.parent.insertBefore(widget, rec.next && rec.next.parentNode === rec.parent ? rec.next : null);
            } catch (e) {
                rec.parent.appendChild(widget);
            }
        }
        if (rec.z) widget.style.setProperty('z-index', rec.z, rec.zp || '');
        else widget.style.removeProperty('z-index');
    }

    function toggleDarkMode() {
        isDarkMode = !isDarkMode;
        const btn = document.getElementById('__hv_dark_toggle');

        if (isDarkMode) {
            if (!darkOverlay) {
                darkOverlay = document.createElement('div');
                darkOverlay.id = 'hv-dark-overlay';
                darkOverlay.style.cssText = 'position: fixed; inset: 0; background: #000; z-index: 2147483640; display: block; pointer-events: none;';
                document.body.appendChild(darkOverlay);
            } else {
                darkOverlay.style.display = 'block';
            }
            ensureJpxAboveOverlay();
            if (btn) btn.textContent = '🌞';
        } else {
            if (darkOverlay) darkOverlay.style.display = 'none';
            if (btn) btn.textContent = '🌚';
            restoreJpxAfterDark();
        }
    }

    // 黑屏期间持续检查：AJAX 重建 #ctrl-widget 或改变父级时立即修正
    setInterval(ensureJpxAboveOverlay, 1000);

    // ============ 音频 ============
    function ensureAudioCtx() {
        if (!audioCtx) {
            try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
        }
        if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
        return audioCtx;
    }
    function playTone(pattern, wave) {
        const ctx = ensureAudioCtx(); if (!ctx) return;
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        const now = ctx.currentTime;
        (pattern || RIDDLE_TONE).forEach((n) => {
            const osc = ctx.createOscillator(), gain = ctx.createGain();
            osc.type = wave || RIDDLE_WAVE; osc.frequency.value = n.f;
            const t0 = now + n.t, t1 = t0 + n.d;
            gain.gain.setValueAtTime(0, t0);
            gain.gain.linearRampToValueAtTime(n.v, t0 + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.001, t1);
            osc.connect(gain); gain.connect(ctx.destination);
            osc.start(t0); osc.stop(t1 + 0.02);
        });
    }
    function playRingtone() { playTone(RIDDLE_TONE, RIDDLE_WAVE); }
    function playUnlockTone() { playTone(RIDDLE_TONE.slice(0, 1), RIDDLE_WAVE); }
    function playLayerTone() {
        if (!audioUnlocked) return;
        playTone(LAYER_TONE, 'sine');
    }
    function playBattleEndTone() {
        if (!audioUnlocked) return;
        playTone(BATTLE_END_TONE, 'triangle');
    }

    // ============ 音频保活（只在有倒计时时开） ============
    // 为什么用「和倒计时一样长的 <audio>」而不是 Web Audio 振荡器：
    //  - 振荡器（OscillatorNode）是 JS 实时算出来的一根正弦音，没有媒体文件、没有
    //    media session；浏览器切后台会挂起 AudioContext，Android 也只当页面在算数，
    //    随时可能把标签页冻掉/回收，通知就跟着没了。
    //  - <audio> 播的是真正的媒体流，Android 视为「正在播放」，进程会保留、通知不会
    //    被回收，而且音频长度正好是剩余倒计时，媒体通知的进度条就是倒计时。
    // 4.27 起体积优化：8bit / 4kHz / 单文件，1 小时倒计时约 14MB（16bit 要 28MB）。
    // 4kHz 是实测浏览器能接受的最低采样率（2kHz 起会 SRC_NOT_SUPPORTED）。
    const KA_RATE = 4000;
    const KA_HZ = 62.5; // 4000/62.5 = 64，整周期，循环/拼接都不爆音
    const KA_AMP = 1; // 8bit：±1 LSB ≈ -42dBFS，听不见但采样非零
    const KA_MAX_MS = 60 * 60 * 1000; // 单文件上限 60 分钟；更长的倒计时直接循环播

    function buildKeepAliveWav(ms) {
        const secs = Math.max(1, Math.min(KA_MAX_MS, ms)) / 1000;
        const samples = Math.max(1, Math.round(secs * KA_RATE));
        const bytes = new Uint8Array(44 + samples); // 8bit：1 字节/采样
        const view = new DataView(bytes.buffer);
        const tag = (o, s) => { for (let i = 0; i < s.length; i++) bytes[o + i] = s.charCodeAt(i); };
        tag(0, 'RIFF'); view.setUint32(4, 36 + samples, true); tag(8, 'WAVE');
        tag(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
        view.setUint16(22, 1, true); view.setUint32(24, KA_RATE, true);
        view.setUint32(28, KA_RATE, true); view.setUint16(32, 1, true);
        view.setUint16(34, 8, true);
        tag(36, 'data'); view.setUint32(40, samples, true);
        // 只算一个周期，然后整块复制：60 分钟只要 9ms
        const per = Math.round(KA_RATE / KA_HZ);
        const cyc = new Uint8Array(per);
        for (let i = 0; i < per; i++) cyc[i] = 128 + Math.round(KA_AMP * Math.sin(2 * Math.PI * i / per));
        for (let off = 0; off < samples; off += per) {
            bytes.set(cyc.subarray(0, Math.min(per, samples - off)), 44 + off);
        }
        return new Blob([bytes], { type: 'audio/wav' });
    }

    function dropKeepAliveAudio() {
        if (keepAliveAudio) {
            try { keepAliveAudio.removeEventListener('ended', onKeepAliveEnded); } catch (e) {}
            try { keepAliveAudio.pause(); } catch (e) {}
            try { keepAliveAudio.remove(); } catch (e) {}
            keepAliveAudio = null;
        }
        if (keepAliveUrl) {
            try { URL.revokeObjectURL(keepAliveUrl); } catch (e) {}
            keepAliveUrl = null;
        }
    }

    function startKeepAliveAudio() {
        if (!keepAliveOn) return;
        if (!reEndTs || reFired) { stopKeepAlive(); return; }
        const remain = reEndTs - Date.now();
        if (remain <= 500) { fire(); return; }

        dropKeepAliveAudio();
        try {
            // 一次性生成整段；超过上限才退化成循环播放（不再有分段接续）
            const looped = remain > KA_MAX_MS;
            const lenMs = looped ? KA_MAX_MS : remain + 3000; // 多留 3 秒，保证音频不会比倒计时先放完
            keepAliveUrl = URL.createObjectURL(buildKeepAliveWav(lenMs));
            const a = new Audio(keepAliveUrl);
            a.loop = looped;
            a.preload = 'auto';
            a.setAttribute('playsinline', '');
            a.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0.01;pointer-events:none;';
            a.addEventListener('ended', onKeepAliveEnded);
            document.body.appendChild(a);
            keepAliveAudio = a;
            lastPlayAttempt = Date.now();
            lastMediaTitle = null; // 换了一个音频元素，媒体通知要重新写标题
            lastMediaArtist = null;
            const p = a.play();
            if (p && p.catch) p.catch(() => {});
            updateMediaSessionMetadata();
        } catch (e) { keepAliveAudio = null; }
    }

    function onKeepAliveEnded() {
        if (!keepAliveOn) return;
        if (!reEndTs || reFired) { stopKeepAlive(); return; }
        // 到点（页面的 JS 定时器被限流时由这里兜底）
        if (Date.now() >= reEndTs - 1500) { fire(); return; }
        startKeepAliveAudio();
    }

    function startKeepAlive() {
        if (!keepAliveOn) { keepAliveOn = true; startKeepAliveAudio(); updateCountdownNotification(); return; }
        // 已经在放就不重建；只有被浏览器暂停了才续播（5 秒节流，别每 500ms 撞一次）
        if (keepAliveAudio && keepAliveAudio.paused) {
            if (Date.now() - lastPlayAttempt < 5000) return;
            lastPlayAttempt = Date.now();
            const p = keepAliveAudio.play();
            if (p && p.catch) p.catch(() => {});
        }
        updateCountdownNotification();
    }

    function stopKeepAlive() {
        keepAliveOn = false;
        dropKeepAliveAudio();
        closeCountdownNotification();
        clearMediaSessionMetadata();
    }

    // ============ 倒计时通知（走 Notification，不走 MediaSession） ============
    // 安卓火狐不会把 mediaSession.metadata 显示成通知；真正能进通知栏的是
    // new Notification()——「小马出现」和「RE 到点」两个提醒本来就是靠它工作的，
    // 所以倒计时也走同一条路。同一 tag 覆盖更新，分钟数变化才重发。
    function closeCountdownNotification() {
        if (countdownNote) { try { countdownNote.close(); } catch (e) {} }
        countdownNote = null;
        lastCountdownMinute = null;
    }

    function updateCountdownNotification() {
        if (!CFG.countdownNotify) return;
        if (!('Notification' in window) || Notification.permission !== 'granted') return;

        const active = audioUnlocked && desiredState === 'auto' && reEndTs && !reFired;
        if (!active) { closeCountdownNotification(); return; }

        const remain = Math.max(0, reEndTs - Date.now());
        const minutes = Math.max(1, Math.ceil(remain / 60000));
        const stepMin = Math.max(1, Math.round((CFG.countdownStepMs || 60000) / 60000));
        if (lastCountdownMinute !== null && minutes <= lastCountdownMinute &&
            lastCountdownMinute - minutes < stepMin) return;
        lastCountdownMinute = minutes;

        // 靠 tag 覆盖更新，不要先 close 旧的：后台里 close 成功、new 失败就整条没了
        try {
            countdownNote = new Notification('RE 倒计时 ' + minutes + ' 分钟', {
                body: '到 ' + fmtClock(reEndTs) + ' 结束 · 第 ' + reCount + ' 轮',
                tag: 'hv-re-countdown',
                silent: true
            });
        } catch (e) { lastCountdownMinute = null; } // 建失败就下一轮重试
    }

    // ============ 音频详情 / 媒体通知（MediaSession） ============
    // 保活音频一播，安卓就会显示「正在播放」那条媒体通知；不写 metadata 时它只能
    // 拿标题去兜底，于是显示 blob:/页面网址。这里把标题换成倒计时结束的时间。
    // 用手机本地时间，不做时区换算。
    function fmtClock(ts) {
        const d = new Date(ts);
        return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }

    function updateMediaSessionMetadata() {
        if (!('mediaSession' in navigator)) return;
        if (!keepAliveOn || !reEndTs || reFired) return;

        const minutes = Math.max(1, Math.ceil(Math.max(0, reEndTs - Date.now()) / 60000));
        const title = 'RE 到 ' + fmtClock(reEndTs) + ' 结束';
        const artist = '还剩 ' + minutes + ' 分钟' + (reCount ? ' · RE #' + reCount : '');
        if (title === lastMediaTitle && artist === lastMediaArtist) return;
        lastMediaTitle = title;
        lastMediaArtist = artist;

        try {
            let meta = null;
            if (typeof MediaMetadata === 'function') {
                try { meta = new MediaMetadata({ title: title, artist: artist, album: '小马看门狗' }); } catch (e) { meta = null; }
            }
            if (!meta) meta = { title: title, artist: artist, album: '小马看门狗' };
            navigator.mediaSession.metadata = meta; // 每次都换新对象，火狐才会刷新
        } catch (e) {}
    }

    function clearMediaSessionMetadata() {
        if (!('mediaSession' in navigator)) return;
        try { navigator.mediaSession.metadata = null; } catch (e) {}
        // 明确告诉系统「没有在放了」，否则安卓偶尔会把「正在播放」那条通知留在通知栏里
        try { navigator.mediaSession.playbackState = 'none'; } catch (e) {}
        lastMediaTitle = null;
        lastMediaArtist = null;
    }

    // ============ RE 倒计时读取 ============
    function parseCountdownText(text) {
        const t = (text || '').trim();
        if (!t || t.length > 40) return null;
        const m = t.match(/(\d{1,2})[:：](\d{2})(?![\d:：])\s*\[\s*(\d+)\s*\]/);
        if (!m) return null;
        const mm = parseInt(m[1], 10), ss = parseInt(m[2], 10);
        if (mm > 99 || ss > 59) return null;
        return { remainMs: (mm * 60 + ss) * 1000, count: m[3] };
    }

    function findReCountdown() {
        // 绝大多数时候倒计时都是同一个元素，只读它，不再全量扫 DOM
        if (reEl && reEl.isConnected) {
            const r = parseCountdownText(reEl.textContent);
            if (r) return r;
            reEl = null;
        }
        const nodes = document.querySelectorAll('div,a,span,td,th,li,p,b,font,button');
        for (const el of nodes) {
            const r = parseCountdownText(el.textContent);
            if (r) { reEl = el; return r; }
        }
        return null;
    }

    // ============ 跨标签页：同一轮只响一次 ============
    function readShared() {
        try { return JSON.parse(localStorage.getItem(SHARED_KEY) || 'null'); } catch (e) { return null; }
    }
    function writeShared(v) {
        try { localStorage.setItem(SHARED_KEY, JSON.stringify(v)); return true; } catch (e) { return false; }
    }
    function noteRound(count, endTs) {
        const st = readShared() || {};
        st.count = count;
        st.endTs = endTs;
        st.updatedAt = Date.now();
        writeShared(st);
    }
    function claimFire(count) {
        const now = Date.now();
        const st = readShared() || {};
        // 只拦「同一轮、几乎同时」的重复：别的标签页也会在同一时刻到点，
        // 90 秒内已经响过就说明这轮被抢了；不同轮次至少隔几分钟，不会被误拦。
        // 不再比较计数大小——[计数] 不保证单调，比大小会把后续提醒永久拦死。
        if (st.firedAt && now - st.firedAt < 90000) return false;
        const token = now + '-' + Math.random().toString(36).slice(2);
        st.firedCount = count;
        st.firedAt = now;
        st.token = token;
        st.updatedAt = now;
        if (!writeShared(st)) return true; // localStorage 不可用就各自响
        const back = readShared() || {};
        return back.token === token; // 谁写进去谁负责响
    }

    // ============ 一轮的生命周期 ============
    function beginRound(r, now) {
        reCount = r.count;
        reStale = false;
        reFired = false;
        reEndTs = now + r.remainMs;
        reArmed = r.remainMs > ARM_MIN_REMAIN_MS;

        if (!reArmed) {
            // 一进来就剩不到 15 秒（含停在 00:00）：这轮早结束了，只显示不提醒
            reEndTs = now;
            reFired = true;
            stopKeepAlive();
            updatePanelLabel();
            return;
        }

        noteRound(r.count, reEndTs);
        armPrecise();
        if (audioUnlocked && desiredState === 'auto') startKeepAlive();
        updatePanelLabel();
    }

    function markStale() {
        reStale = true;
        reFired = true;
        reEndTs = 0;
        if (preciseTimer) { clearTimeout(preciseTimer); preciseTimer = null; }
        stopKeepAlive();
        updatePanelLabel();
    }

    function syncFromPage() {
        if (document.hidden) return;

        const r = findReCountdown();
        if (!r) return; // 页面上没倒计时（比如战斗中）：保持现状

        const now = Date.now();
        const key = r.count + '|' + r.remainMs;
        if (key === reSampleKey) reSameHits++;
        else { reSampleKey = key; reSameHits = 0; }

        if (resumedFromHidden) {
            resumedFromHidden = false;
            // 后台待了很久，回来文本却和走之前一模一样 => 这个页面的倒计时是冻的
            if (reSameHits > 0) { markStale(); return; }
        }

        if (reStale) {
            if (r.count !== reCount) beginRound(r, now); // 只有计数前进才重新开始
            return;
        }
        if (reSameHits >= STALE_HITS && !reFired) { markStale(); return; } // 3 秒一次采样，连着 3 次没变 = 冻结

        if (r.count !== reCount) { beginRound(r, now); return; }
        if (reFired) return;

        // 同一轮：用页面时间重新对表，别自己跑偏
        reEndTs = now + r.remainMs;
        armPrecise();
        if (reArmed && audioUnlocked && desiredState === 'auto') startKeepAlive();
    }

    function armPrecise() {
        if (preciseTimer) clearTimeout(preciseTimer);
        const delay = Math.max(0, reEndTs - Date.now());
        preciseTimer = setTimeout(fire, delay);
    }

    function fire() {
        if (!reEndTs || reFired) return;
        if (Date.now() < reEndTs - 500) return;
        if (Date.now() - lastFireTime < 3000) { reFired = true; return; }

        // 跨标签页抢占：同一轮只让一个页面响
        if (!claimFire(reCount)) {
            reFired = true;
            stopKeepAlive();
            updatePanelLabel();
            return;
        }

        reFired = true;
        lastFireTime = Date.now();
        stopKeepAlive();

        if (audioUnlocked) {
            for (let i = 0; i < 2; i++) setTimeout(() => playTone(RE_TONE, RE_WAVE), i * 1200);
        }
        // tag 带上轮次：每轮都是新通知，不会被安卓当成「同一条更新」而静默替换
        const readyTag = 're-ready-' + (reCount || 'x');
        if (lastReadyNote) { try { lastReadyNote.close(); } catch (e) {} }
        lastReadyNote = systemNotify('⏱ RE 就绪', '倒计时已结束，可以进战斗了', readyTag);
        if (navigator.vibrate) { try { navigator.vibrate([200, 100, 200]); } catch (e) {} }
        updatePanelLabel();
    }

    // ============ 模拟按键 ============
    function simulateJpxToggle() {
        lastToggleTime = Date.now();
        const event = new KeyboardEvent('keydown', {
            key: 'm', code: 'KeyM', keyCode: 77, which: 77, bubbles: true, cancelable: true
        });
        document.dispatchEvent(event);
    }

    // ============ 视觉与通知 ============
    function startFlashTitle() {
        if (titleTimer || !CFG.flashTitle) return;
        originalTitle = document.title;
        let flip = false;
        titleTimer = setInterval(() => {
            document.title = flip ? ('⚠️小马出现⚠️ ' + originalTitle) : originalTitle;
            flip = !flip;
        }, CFG.flashInterval);
    }
    function stopFlashTitle() {
        if (titleTimer) { clearInterval(titleTimer); titleTimer = null; }
        document.title = originalTitle;
    }

    function systemNotify(title, body, tag) {
        if (!CFG.systemNotify || !('Notification' in window)) return null;
        if (Notification.permission !== 'granted') return null;
        try {
            return new Notification(title || '⚠️小马出现⚠️', { body: body || '请立刻答题', tag: tag || 'hv-riddle' });
        } catch (e) { return null; }
    }

    function notifyRiddle() {
        if (hasNotified) return;
        hasNotified = true;
        if (isDarkMode) toggleDarkMode();
        if (audioUnlocked) { for (let i = 0; i < 3; i++) setTimeout(() => playTone(RIDDLE_TONE, RIDDLE_WAVE), i * 800); }
        startFlashTitle(); systemNotify('⚠️小马出现⚠️', '请立刻答题', 'hv-riddle');
        if (navigator.vibrate) { try { navigator.vibrate([400, 150, 400, 150, 400]); } catch (e) {} }
    }

    function checkRiddle() {
        const riddle = document.querySelector('#riddlemaster') || document.querySelector('#riddleform');
        if (riddle) { notifyRiddle(); }
        else if (hasNotified) { hasNotified = false; stopFlashTitle(); }
    }

    // ============ jpx 状态探针 ============
    function isJpxAuto() {
        const widget = document.getElementById('ctrl-widget');
        if (!widget) return false;
        const st = widget.dataset && widget.dataset.battleState;
        if (st) return st === 'auto' || st === 'waiting';
        const bg = getComputedStyle(widget).backgroundColor;
        return bg.includes('68, 255, 68') || bg.includes('255, 255, 85');
    }
    function getJpxBattleState() {
        const widget = document.getElementById('ctrl-widget');
        if (!widget) return null;
        if (widget.dataset && widget.dataset.battleState) return widget.dataset.battleState;
        const bg = getComputedStyle(widget).backgroundColor;
        if (bg.includes('255, 255, 85')) return 'waiting';
        if (bg.includes('68, 255, 68')) return 'auto';
        return 'manual';
    }

    // ============ 自动追踪 jpx 面板下方 ============
    const TRACK_GAP = 6;
    const BASE_W = 196;
    const UI_FIT = 0.82;
    const SCALE_MIN = 0.55, SCALE_MAX = 1.0;

    function applyUIScale(box, s) {
        const px = (base) => (base * s).toFixed(2) + 'px';
        box.style.setProperty('padding', px(6), 'important');
        box.style.setProperty('gap', px(4), 'important');
        box.style.setProperty('border-width', px(2), 'important');
        box.style.setProperty('border-radius', px(10), 'important');
        const refs = box.__refs; if (!refs) return;
        if (refs.label) {
            refs.label.style.setProperty('font-size', px(11), 'important');
            refs.label.style.setProperty('letter-spacing', px(0.5), 'important');
        }
        if (refs.row) refs.row.style.setProperty('gap', px(4), 'important');
        [refs.darkBtn, refs.audioBtn].forEach(function (b) {
            if (!b) return;
            b.style.setProperty('padding', px(4) + ' ' + px(8), 'important');
            b.style.setProperty('font-size', px(13), 'important');
            b.style.setProperty('border-radius', px(6), 'important');
            b.style.setProperty('border-width', px(1), 'important');
        });
    }

    function viewport() {
        const v = window.visualViewport;
        return {
            left: (v && v.offsetLeft) || 0, top: (v && v.offsetTop) || 0,
            width: (v && v.width) || innerWidth, height: (v && v.height) || innerHeight
        };
    }

    function placeUnderWidget(box) {
        const v = viewport(), margin = 8, gap = TRACK_GAP;
        const widget = document.getElementById('ctrl-widget');
        box.style.setProperty('position', 'fixed', 'important');
        box.style.setProperty('transform', 'none', 'important');
        box.style.setProperty('margin', '0', 'important');

        if (!widget || !widget.isConnected) {
            box.style.setProperty('left', 'auto', 'important');
            box.style.setProperty('right', margin + 'px', 'important');
            box.style.setProperty('top', 'auto', 'important');
            box.style.setProperty('bottom', '80px', 'important');
            return;
        }

        const card = widget.querySelector('.jpx-widget-card') || widget;
        const cardW = Math.round(card.getBoundingClientRect().width);
        if (cardW > 0) box.style.setProperty('width', cardW + 'px', 'important');

        if (cardW > 0) {
            const s = Math.min(SCALE_MAX, Math.max(SCALE_MIN, (cardW / BASE_W) * UI_FIT));
            if (Math.abs(s - (box.__uiScale || 0)) > 0.01) {
                box.__uiScale = s;
                applyUIScale(box, s);
            }
        }

        const rect = widget.getBoundingClientRect();
        const bw = box.offsetWidth, bh = box.offsetHeight;

        let left = rect.right - bw;
        left = Math.max(v.left + margin, Math.min(left, v.left + v.width - bw - margin));

        let top = rect.bottom + gap;
        if (top + bh > v.top + v.height - margin) {
            const above = rect.top - bh - gap;
            top = above >= v.top + margin ? above
                : Math.max(v.top + margin, v.top + v.height - bh - margin);
        }

        box.style.setProperty('left', left + 'px', 'important');
        box.style.setProperty('top', top + 'px', 'important');
        box.style.setProperty('right', 'auto', 'important');
        box.style.setProperty('bottom', 'auto', 'important');
    }

    function startTracking(box) {
        placeUnderWidget(box);
        let raf = 0;
        const schedule = () => {
            if (raf) return;
            raf = requestAnimationFrame(() => { raf = 0; placeUnderWidget(box); });
        };
        const widget = document.getElementById('ctrl-widget');
        if (widget && 'ResizeObserver' in window) {
            try { new ResizeObserver(schedule).observe(widget); } catch (e) {}
        }
        if (widget && 'MutationObserver' in window) {
            try { new MutationObserver(schedule).observe(widget, { attributes: true, attributeFilter: ['style', 'class'] }); } catch (e) {}
        }
        window.addEventListener('resize', schedule);
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', schedule);
            window.visualViewport.addEventListener('scroll', schedule);
        }
        setInterval(() => placeUnderWidget(box), 500);
    }

    // ============ 按钮点击逻辑 ============
    function toggleAudioAndAuto() {
        // AudioContext 只为铃音/保活服务；建不出来也别把整条链断掉
        const ctx = ensureAudioCtx();
        const ready = ctx ? Promise.resolve(ctx.resume()).catch(() => {}) : Promise.resolve();
        ready.then(() => {
            if (!audioUnlocked) {
                audioUnlocked = true;
                try { sessionStorage.setItem('hvn_audio_unlocked', '1'); } catch (e) {}
                playUnlockTone();
                if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
                desiredState = 'auto';
                requestWakeLock();
                if (!isJpxAuto()) simulateJpxToggle();
                if (reEndTs && !reFired) startKeepAlive();
            } else {
                if (desiredState === 'auto') {
                    desiredState = 'manual';
                    playTone(RIDDLE_TONE.slice(1, 2), RIDDLE_WAVE);
                    releaseWakeLock();
                    stopKeepAlive();
                } else {
                    desiredState = 'auto';
                    playUnlockTone();
                    requestWakeLock();
                    if (!isJpxAuto()) simulateJpxToggle();
                    if (reEndTs && !reFired) startKeepAlive();
                }
            }
            updateButtonUI();
            updatePanelLabel();
        }).catch(e => console.error(e));
    }

    document.addEventListener('DOMContentLoaded', () => {
        if (audioUnlocked && desiredState === 'auto') {
            setTimeout(() => {
                if (desiredState === 'auto' && !isJpxAuto()) simulateJpxToggle();
            }, 500);
        }
    });

    // ============ 退出自动：仅最终结算(finishbattle) ============
    let battleStateObserver = null;
    let lastBattleState = null;

    function exitAuto(reason) {
        if (!audioUnlocked || desiredState !== 'auto') return;
        desiredState = 'manual';
        releaseWakeLock();
        stopKeepAlive();
        updateButtonUI();
        updatePanelLabel();
        console.log('[RiddleNotify] 检测到「' + reason + '」→ 已退出自动');
    }

    function handleBattleState(state) {
        if (!state || state === lastBattleState) return;
        lastBattleState = state;
    }

    function bindBattleStateObserver() {
        const widget = document.getElementById('ctrl-widget');
        if (!widget || !widget.isConnected) { setTimeout(bindBattleStateObserver, 500); return; }
        lastBattleState = getJpxBattleState();
        if ('MutationObserver' in window) {
            try {
                battleStateObserver = new MutationObserver(() => handleBattleState(getJpxBattleState()));
                battleStateObserver.observe(widget, { attributes: true, attributeFilter: ['data-battle-state'] });
            } catch (e) {}
        }
        setInterval(() => handleBattleState(getJpxBattleState()), 600);
    }

    let layerSeen = false;
    function checkLayer() {
        const btcp = document.querySelector('#btcp');
        if (!btcp) { layerSeen = false; return; }
        const hidden = btcp.style.visibility === 'hidden' || btcp.style.display === 'none';
        if (hidden) { layerSeen = false; return; }
        const finish = !!btcp.querySelector('img[src$="finishbattle.png"]');
        const cont = !finish && !!btcp.querySelector('img[src*="continue"], img[src$="battlecontinue.png"]');
        if (cont) {
            if (!layerSeen) {
                layerSeen = true;
                if (SOUND_ON_LAYER) playLayerTone();
            }
        } else {
            layerSeen = false;
        }
    }

    let finishSeen = false;
    function checkFinish() {
        const done = document.querySelector('#btcp img[src$="finishbattle.png"], img[src$="finishbattle.png"]');
        if (done) {
            if (!finishSeen) {
                finishSeen = true;
                if (SOUND_ON_BATTLE_END) playBattleEndTone();
                if (isDarkMode) toggleDarkMode();
                exitAuto('战斗结算 finishbattle');
            }
        } else {
            finishSeen = false;
        }
    }

    // ============ 看门狗定时器 ============
    setInterval(() => {
        if (!audioUnlocked || desiredState === 'manual') return;
        if (!isJpxAuto()) {
            if (Date.now() - lastToggleTime > 3000) simulateJpxToggle();
        }
    }, 1000);

    // ============ 页面显隐判定 ============
    function jpxInBattle() {
        return !!document.querySelector('#textlog, #battle_main, #riddlemaster');
    }
    function jpxBattleOver() {
        return !!document.querySelector('img[src$="finishbattle.png"]');
    }
    function jpxRiddleOpen() {
        return !!document.querySelector('#riddlemaster');
    }
    function isCharacterPage() {
        return !!document.querySelector('#attr_table');
    }

    let panelVisible = null;
    const PANEL_NATURAL_DISPLAY = 'flex';
    function updatePanelVisibility() {
        const box = document.getElementById('__hv_ctrl_panel');
        if (!box) return;
        const shouldShow = (jpxInBattle() && !jpxBattleOver() && !jpxRiddleOpen()) || isCharacterPage();
        if (shouldShow === panelVisible) return;
        panelVisible = shouldShow;
        box.style.setProperty('display', shouldShow ? PANEL_NATURAL_DISPLAY : 'none', 'important');
    }

    let panelVisObserver = null;
    function bindPanelVisibilityWatcher() {
        updatePanelVisibility();
        if ('MutationObserver' in window && !panelVisObserver) {
            let scheduled = false;
            try {
                panelVisObserver = new MutationObserver(() => {
                    if (scheduled) return;
                    scheduled = true;
                    setTimeout(() => { scheduled = false; updatePanelVisibility(); }, 200);
                });
                panelVisObserver.observe(document.documentElement, { childList: true, subtree: true });
            } catch (e) {}
        }
        // 定时的兜底扫描已经并到 1 秒的 UI tick 里，这里不再单开定时器
    }

    // ============ 控制框按钮 UI（只显示图标） ============
    function updateButtonUI() {
        const btn = document.getElementById('__hv_audio_toggle');
        if (!btn) return;
        if (!audioUnlocked) {
            btn.textContent = '🔊';
            btn.style.setProperty('background', '#e74c3c', 'important');
        } else if (desiredState === 'auto') {
            btn.textContent = '🟢';
            btn.style.setProperty('background', '#27ae60', 'important');
        } else {
            btn.textContent = '🔴';
            btn.style.setProperty('background', '#d35400', 'important');
        }
    }

    // ============ 控制框 label ============
    function fmt(ms) {
        if (ms < 0) ms = 0;
        const s = Math.floor(ms / 1000);
        return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    }

    function updatePanelLabel() {
        const box = document.getElementById('__hv_ctrl_panel');
        if (!box || !box.__refs || !box.__refs.label) { updateCountdownNotification(); return; }
        const label = box.__refs.label;
        const ka = keepAliveOn ? 'ON' : 'OFF';

        let txt = '';
        if (reStale) {
            txt = '⏱ 页面过期 [' + reCount + ']';
        } else if (reEndTs && !reFired) {
            txt = '⏱ ' + fmt(reEndTs - Date.now()) + ' [' + reCount + '] · 保活' + ka;
        } else if (reEndTs && reFired) {
            txt = '⏱ 已结束 [' + reCount + '] · 保活' + ka;
        } else if (keepAliveOn) {
            txt = '保活ON';
        }

        if (label.textContent !== txt) label.textContent = txt;
        const show = !!txt;
        if (label.__shown !== show) {
            label.__shown = show;
            label.style.display = show ? '' : 'none';
        }

        updateCountdownNotification();
    }

    // ============ 构建追踪控制框 ============
    function buildControlPanel() {
        if (document.getElementById('__hv_ctrl_panel')) return;

        const box = document.createElement('div');
        box.id = '__hv_ctrl_panel';
        box.style.cssText = 'position: fixed !important; z-index: 2147483646 !important; box-sizing: border-box !important; display: flex !important; flex-direction: column !important; gap: 4px !important; padding: 6px !important; background: rgba(20,20,20,0.82) !important; border: 2px solid #ffffff !important; border-radius: 10px !important; box-shadow: 0 2px 12px rgba(0,0,0,0.8) !important; font-family: system-ui, "Segoe UI", sans-serif !important; max-width: 60vw !important; overflow: hidden !important;';

        const label = document.createElement('div');
        label.textContent = '';
        label.style.cssText = 'color: #fff !important; font-size: 11px !important; text-align: center !important; letter-spacing: .5px !important; user-select: none !important; opacity: .85 !important; display: none !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; max-width: 100% !important; box-sizing: border-box !important;';
        box.appendChild(label);

        const row = document.createElement('div');
        row.style.cssText = 'display: flex !important; gap: 4px !important; min-width: 0 !important;';

        const baseBtn = 'flex: 1 1 0 !important; min-width: 0 !important; box-sizing: border-box !important; padding: 4px 8px !important; font-size: 13px !important; font-weight: bold !important; cursor: pointer !important; color: #fff !important; border: 1px solid #fff !important; border-radius: 6px !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; transition: background .2s !important;';

        const darkBtn = document.createElement('button');
        darkBtn.id = '__hv_dark_toggle';
        darkBtn.textContent = '🌚';
        darkBtn.style.cssText = baseBtn + 'background: #333 !important;';
        darkBtn.onclick = toggleDarkMode;

        const audioBtn = document.createElement('button');
        audioBtn.id = '__hv_audio_toggle';
        audioBtn.style.cssText = baseBtn;
        audioBtn.onclick = toggleAudioAndAuto;

        row.appendChild(darkBtn);
        row.appendChild(audioBtn);
        box.appendChild(row);
        box.__refs = { label: label, row: row, darkBtn: darkBtn, audioBtn: audioBtn };
        document.body.appendChild(box);

        updateButtonUI();
        startTracking(box);
        updatePanelVisibility();
        updatePanelLabel();
    }

    document.addEventListener('keydown', (e) => {
        if (e.altKey && e.key.toLowerCase() === 's') {
            if (!audioUnlocked) toggleAudioAndAuto();
        }
    });

    function restoreAudioOnGesture(e) {
        // 控制框里的点击交给按钮自己的 toggleAudioAndAuto 处理，避免先被全局手势恢复成 auto，再被按钮切成 manual
        if (e && e.target && e.target.closest && e.target.closest('#__hv_ctrl_panel, #__hv_audio_toggle')) return;
        if (audioUnlocked) return;
        let wanted = false;
        try { wanted = sessionStorage.getItem('hvn_audio_unlocked') === '1'; } catch (e) {}
        if (!wanted) return;
        const ctx = ensureAudioCtx();
        if (!ctx) return;
        ctx.resume().then(function () {
            audioUnlocked = true;
            desiredState = 'auto';
            updateButtonUI();
            updatePanelLabel();
            playUnlockTone();
        }).catch(function () {});
        document.removeEventListener('pointerdown', restoreAudioOnGesture, true);
        document.removeEventListener('keydown', restoreAudioOnGesture, true);
    }
    document.addEventListener('pointerdown', restoreAudioOnGesture, true);
    document.addEventListener('keydown', restoreAudioOnGesture, true);

    // ============ 启动 ============
    let checkQueued = false;
    function queueDomCheck() {
        // 结算框可能被 JPX 立刻隐藏，先同步抓一次层间/结束状态
        checkLayer();
        checkFinish();
        if (checkQueued) return;
        checkQueued = true;
        requestAnimationFrame(function () {
            checkQueued = false;
            checkRiddle();
            checkLayer();
            checkFinish();
            ensureJpxAboveOverlay();
        });
    }
    checkFinish();
    checkLayer();
    checkRiddle();
    new MutationObserver(queueDomCheck).observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['src', 'style', 'class']
    });
    // 兜底：极端情况下 observer 没覆盖到的节点
    setInterval(function () { checkRiddle(); checkLayer(); checkFinish(); }, CFG.pollInterval);
    window.addEventListener('focus', () => { if (hasNotified) stopFlashTitle(); });

    // 1 秒一次：纯计算，不碰 DOM 树（label / 倒计时通知 / 媒体标题 / 面板显隐）
    setInterval(() => {
        updateMediaSessionMetadata();
        updatePanelLabel();
        updatePanelVisibility();
    }, UI_MS);

    // 3 秒一次：只在可见时扫页面文本，判定新一轮 / 冻结
    setInterval(() => { if (!document.hidden) syncFromPage(); }, SYNC_MS);

    setTimeout(syncFromPage, 300);

    setTimeout(buildControlPanel, 500);
    setTimeout(bindBattleStateObserver, 600);
    setTimeout(bindPanelVisibilityWatcher, 700);
})();
