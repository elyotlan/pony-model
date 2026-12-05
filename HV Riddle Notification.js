// ==UserScript==
// @name         HV Riddle Notification (PLUS)
// @namespace    hv-riddle-notify
// @version      4.50-plus
// @description  小马提醒、防息屏、黑屏省电、胜利结算自动亮屏；适配 JPX-PLUS：控制框自动追踪 jpx 面板下方 + 基于 battle-state 的自动/手动判定；仅在最终结算(finishbattle)时退出自动；waiting 视为一种 auto 状态不退出，中途暂时性转手动仍自动续上
// @match        *://*.hentaiverse.org/*
// @grant        none
// @run-at       document-end
// ==/UserScript==

(function () {
    'use strict';
    console.log('[RiddleNotify] script loaded (PLUS-compatible, auto-track under panel, auto-exit ONLY on finishbattle; waiting treated as auto)');

    const CFG = {
        pollInterval: 500, flashTitle: true, flashInterval: 800,
        systemNotify: true, visualBanner: true,
    };
    const RINGTONE = [
        { f: 1318.51, t: 0.00, d: 0.18, v: 0.5 },
        { f: 1046.50, t: 0.22, d: 0.18, v: 0.5 },
        { f: 1567.98, t: 0.44, d: 0.35, v: 0.5 },
    ];
    const WAVE = 'sine';

    let hasNotified = false, titleTimer = null, bannerTimer = null;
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
        if (document.visibilityState === 'visible' && desiredState === 'auto') {
            requestWakeLock();
            ensureAudioCtx().resume().catch(() => {});
        }
    });

    // ============ 黑屏模式 (Dark Mode) ============
    let darkOverlay = null;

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
            const widget = document.getElementById('ctrl-widget');
            if (widget) widget.style.setProperty('z-index', '2147483641', 'important');
            if (btn) btn.textContent = '🌞';
        } else {
            if (darkOverlay) darkOverlay.style.display = 'none';
            if (btn) btn.textContent = '🌚';
        }
    }

    // 强制修正 jpx 面板层级并检测胜利结算自动亮屏
    setInterval(() => {
        if (!isDarkMode) return;

        const widget = document.getElementById('ctrl-widget');
        if (widget && widget.style.zIndex !== '2147483641') {
            widget.style.setProperty('z-index', '2147483641', 'important');
        }

    }, 1000);

    // ============ 音频 ============
    function ensureAudioCtx() {
        if (!audioCtx) {
            try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
        }
        if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
        return audioCtx;
    }
    function playRingtone() {
        const ctx = ensureAudioCtx(); if (!ctx) return;
        if (ctx.state === 'suspended') ctx.resume();
        const now = ctx.currentTime;
        RINGTONE.forEach((n) => {
            const osc = ctx.createOscillator(), gain = ctx.createGain();
            osc.type = WAVE; osc.frequency.value = n.f;
            const t0 = now + n.t, t1 = t0 + n.d;
            gain.gain.setValueAtTime(0, t0);
            gain.gain.linearRampToValueAtTime(n.v, t0 + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.001, t1);
            osc.connect(gain); gain.connect(ctx.destination);
            osc.start(t0); osc.stop(t1 + 0.02);
        });
    }

    // ============ 模拟按键 (切换 jpx 自动/手动) ============
    // JPX-PLUS 的 keybind `toggleActive` 仍绑定在 'm' 键，沿用按键模拟即可。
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

    let banner = null;
    function startVisualBanner() {
        if (!CFG.visualBanner || banner) return;
        banner = document.createElement('div');
        banner.id = 'hv-riddle-banner';
        banner.textContent = '⚠️ 小马出现 ⚠️';
        banner.style.cssText = 'position: fixed !important; top: 0 !important; left: 0 !important; right: 0 !important; z-index: 2147483647 !important; padding: 15px !important; background: #e00 !important; color: #fff !important; font-size: 24px !important; font-weight: bold !important; text-align: center !important; box-shadow: 0 4px 12px rgba(0,0,0,0.8) !important; pointer-events: none !important;';
        document.body.appendChild(banner);
        let flip = false;
        bannerTimer = setInterval(() => {
            if (!banner) return;
            banner.style.opacity = flip ? '0.3' : '1';
            flip = !flip;
        }, CFG.flashInterval);
    }
    function stopVisualBanner() {
        if (bannerTimer) { clearInterval(bannerTimer); bannerTimer = null; }
        if (banner) { banner.remove(); banner = null; }
    }

    function systemNotify() {
        if (!CFG.systemNotify || !('Notification' in window)) return;
        if (Notification.permission === 'granted') {
            try { new Notification('⚠️小马出现⚠️', { body: '请立刻答题', tag: 'hv-riddle' }); } catch (e) {}
        }
    }

    function notifyRiddle() {
        if (hasNotified) return;
        hasNotified = true;
        if (isDarkMode) toggleDarkMode();
        if (audioUnlocked) { for (let i = 0; i < 3; i++) setTimeout(() => playRingtone(), i * 800); }
        startFlashTitle(); startVisualBanner(); systemNotify();
        if (navigator.vibrate) { try { navigator.vibrate([400, 150, 400, 150, 400]); } catch (e) {} }
    }

    function checkRiddle() {
        const riddle = document.querySelector('#riddlemaster') || document.querySelector('#riddleform');
        if (riddle) { notifyRiddle(); }
        else if (hasNotified) { hasNotified = false; stopFlashTitle(); stopVisualBanner(); }
    }

    // ============ jpx 状态探针 (PLUS 新方式：读 dataset.battleState) ============
    // JPX-PLUS 把面板状态写入 #ctrl-widget 的 data-battle-state：
    //   "auto"   -> 自动战斗中
    //   "manual" -> 手动
    //   "waiting"-> 等待（无场景规则/暂停等）
    // 不再依赖背景颜色。对旧版 jpx 仍保留颜色兜底。
    function isJpxAuto() {
        const widget = document.getElementById('ctrl-widget');
        if (!widget) return false;
        const st = widget.dataset && widget.dataset.battleState;
        if (st) return st === 'auto' || st === 'waiting';  // waiting 也视为一种 auto 状态
        // 兜底：旧版 jpx 用背景色判断
        const bg = getComputedStyle(widget).backgroundColor;
        return bg.includes('68, 255, 68') || bg.includes('255, 255, 85');
    }

    // 读取 jpx 当前战斗状态：'auto' / 'manual' / 'waiting'（旧版按背景色推断兜底）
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
    // 控制框不再自由拖动，而是实时贴合 #ctrl-widget 的下沿、右缘与面板对齐。
    // jpx 面板本身可拖动；面板移动 / 换行 / 换字体导致尺寸变化时，本框跟着重新贴合。
    // 由于面板默认贴屏幕底部，下方若放不下则自动翻到面板上方，保证永远可见。
    const TRACK_GAP = 6;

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
            // 面板尚未出现：先停在左下，等它出现后再贴合
            box.style.setProperty('left', (v.left + margin) + 'px', 'important');
            box.style.setProperty('top', 'auto', 'important');
            box.style.setProperty('bottom', margin + 'px', 'important');
            box.style.setProperty('right', 'auto', 'important');
            return;
        }

        const rect = widget.getBoundingClientRect();
        const bw = box.offsetWidth, bh = box.offsetHeight;

        // 水平：右缘对齐面板右缘，并夹取在视口内
        let left = rect.right - bw;
        left = Math.max(v.left + margin, Math.min(left, v.left + v.width - bw - margin));

        // 垂直：优先放在面板下方
        let top = rect.bottom + gap;
        if (top + bh > v.top + v.height - margin) {
            const above = rect.top - bh - gap;
            // 下方放不下 -> 翻到面板上方；上方也放不下则贴到视口底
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
        // 面板尺寸变化（换行/字体/增减行）时重贴
        if (widget && 'ResizeObserver' in window) {
            try { new ResizeObserver(schedule).observe(widget); } catch (e) {}
        }
        // 面板被拖动时 style(left/top/right/bottom) 会持续变化，MutationObserver 实时捕获
        if (widget && 'MutationObserver' in window) {
            try { new MutationObserver(schedule).observe(widget, { attributes: true, attributeFilter: ['style', 'class'] }); } catch (e) {}
        }

        window.addEventListener('resize', schedule);
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', schedule);
            window.visualViewport.addEventListener('scroll', schedule);
        }

        // 兜底轮询：拖动的瞬间 / 极端环境下观察器漏帧也能拉回正确位置
        setInterval(() => placeUnderWidget(box), 250);
    }

    // ============ 按钮点击逻辑 ============
    function toggleAudioAndAuto() {
        ensureAudioCtx().resume().then(() => {
            if (!audioUnlocked) {
                audioUnlocked = true;
                try { sessionStorage.setItem('hvn_audio_unlocked', '1'); } catch (e) {}
                playRingtone();
                if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
                desiredState = 'auto';
                requestWakeLock();
                if (!isJpxAuto()) simulateJpxToggle();
            } else {
                if (desiredState === 'auto') {
                    desiredState = 'manual';
                    releaseWakeLock();
                } else {
                    desiredState = 'auto';
                    playRingtone();
                    requestWakeLock();
                    if (!isJpxAuto()) simulateJpxToggle();
                }
            }
            updateButtonUI();
        }).catch(e => console.error(e));
    }

    // ============ 监听 DOMContentLoaded (下一关) ============
    document.addEventListener('DOMContentLoaded', () => {
        if (audioUnlocked && desiredState === 'auto') {
            setTimeout(() => {
                if (desiredState === 'auto' && !isJpxAuto()) simulateJpxToggle();
            }, 500);
        }
    });

    // ============ 退出自动：仅最终结算(finishbattle) ============
    // 只有战斗结算图 finishbattle 出现才退出自动（见下方独立轮询）。
    // waiting 视为一种 auto 状态：不退出、也不会被看门狗误按 m 切成手动；
    // 中途暂时性 manual（noAvailableAction 等临时态）同样由看门狗自动续上。
    let battleStateObserver = null;
    let lastBattleState = null;

    function exitAuto(reason) {
        if (!audioUnlocked || desiredState !== 'auto') return;   // 已是手动则什么都不做
        desiredState = 'manual';
        releaseWakeLock();
        updateButtonUI();
        console.log('[RiddleNotify] 检测到「' + reason + '」→ 已退出自动（看门狗暂停；需要时点按钮重新启用）');
    }

    function handleBattleState(state) {
        if (!state || state === lastBattleState) return;
        lastBattleState = state;
        // waiting 视为一种 auto 状态，不再触发退出。
        // 状态变化本身（含 auto->manual 的暂时态）一律不在此处退出，统一交给看门狗续上；
        // 退出只由最终结算 finishbattle 触发（见下方独立轮询）。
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
        // 兜底轮询：本脚本先于 jpx 出现、或属性走位异常时也能感知状态切换
        setInterval(() => handleBattleState(getJpxBattleState()), 600);
    }


    // ============ 看门狗定时器 ============
    setInterval(() => {
        if (!audioUnlocked || desiredState === 'manual') return;
        // waiting 视为 auto：isJpxAuto() 已对 waiting 返回 true，等待期间不会被误按 m 切成手动
        if (!isJpxAuto()) {
            if (Date.now() - lastToggleTime > 3000) simulateJpxToggle();
        }
    }, 1000);

    // ============ 构建追踪控制框 ============
    function updateButtonUI() {
        const btn = document.getElementById('__hv_audio_toggle');
        if (!btn) return;
        if (!audioUnlocked) {
            btn.textContent = '🔊 启动';
            btn.style.setProperty('background', '#e74c3c', 'important');
        } else if (desiredState === 'auto') {
            btn.textContent = '🟢 自动';
            btn.style.setProperty('background', '#27ae60', 'important');
        } else {
            btn.textContent = '🔴 手动';
            btn.style.setProperty('background', '#d35400', 'important');
        }
    }

    function buildControlPanel() {
        if (document.getElementById('__hv_ctrl_panel')) return;

        const box = document.createElement('div');
        box.id = '__hv_ctrl_panel';
        box.style.cssText = 'position: fixed !important; z-index: 2147483646 !important; display: flex !important; flex-direction: column !important; gap: 4px !important; padding: 6px !important; background: rgba(20,20,20,0.82) !important; border: 2px solid #ffffff !important; border-radius: 10px !important; box-shadow: 0 2px 12px rgba(0,0,0,0.8) !important; font-family: system-ui, "Segoe UI", sans-serif !important; max-width: 60vw !important;';

        // 追踪标识（不可拖，随面板走）
        const label = document.createElement('div');
        label.textContent = '⛓ 跟随 jpx 面板';
        label.style.cssText = 'color: #fff !important; font-size: 11px !important; text-align: center !important; letter-spacing: .5px !important; user-select: none !important; opacity: .7 !important;';
        box.appendChild(label);

        const row = document.createElement('div');
        row.style.cssText = 'display: flex !important; gap: 4px !important;';

        const baseBtn = 'flex: 1 1 auto !important; padding: 4px 8px !important; font-size: 13px !important; font-weight: bold !important; cursor: pointer !important; color: #fff !important; border: 1px solid #fff !important; border-radius: 6px !important; white-space: nowrap !important; transition: background .2s !important;';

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
        document.body.appendChild(box);

        updateButtonUI();
        startTracking(box);
    }

    // 快捷键 Alt+S
    document.addEventListener('keydown', (e) => {
        if (e.altKey && e.key.toLowerCase() === 's') {
            if (!audioUnlocked) toggleAudioAndAuto();
        }
    });

    // ============ 启动 ============
    // 同一套 DOM 变化触发：谜题 / finishbattle 结算
    let finishSeen = false;
    let checkQueued = false;

    function checkFinish() {
        const done = document.querySelector('#btcp img[src$="finishbattle.png"], img[src$="finishbattle.png"]');
        if (done) {
            if (!finishSeen) {
                finishSeen = true;
                if (isDarkMode) toggleDarkMode();
                exitAuto('战斗结算 finishbattle');
            }
        } else {
            finishSeen = false;
        }
    }

    function checkAll() {
        checkRiddle();
        checkFinish();
    }

    function queueCheck() {
        if (checkQueued) return;
        checkQueued = true;
        requestAnimationFrame(function () {
            checkQueued = false;
            checkAll();
        });
    }

    checkAll();
    new MutationObserver(queueCheck).observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['src', 'style', 'class']
    });
    // 兜底：极端情况下 observer 没覆盖到的节点
    setInterval(checkAll, 1000);

    // 页面重载后，首次用户手势恢复 WebAudio（浏览器仍要求一次手势）
    function restoreAudioOnGesture() {
        if (audioUnlocked) return;
        let wanted = false;
        try { wanted = sessionStorage.getItem('hvn_audio_unlocked') === '1'; } catch (e) {}
        if (!wanted) return;
        ensureAudioCtx().resume().then(function () {
            audioUnlocked = true;
            desiredState = 'auto';
            updateButtonUI();
            playRingtone();
        }).catch(function () {});
        document.removeEventListener('pointerdown', restoreAudioOnGesture, true);
        document.removeEventListener('keydown', restoreAudioOnGesture, true);
    }
    document.addEventListener('pointerdown', restoreAudioOnGesture, true);
    document.addEventListener('keydown', restoreAudioOnGesture, true);

    window.addEventListener('focus', () => { if (hasNotified) stopFlashTitle(); });

    setTimeout(buildControlPanel, 500);
    setTimeout(bindBattleStateObserver, 600);
})();
