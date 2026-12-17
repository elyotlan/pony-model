// ==UserScript==
// @name         HV TPS Trick v4.12 (纯节流器·串行·253ms·计时/槽位优化)
// @namespace    http://tampermonkey.net/
// @version      4.12.0
// @description  HV 服务器上限 4 turns/s（250ms/turn）：只垫 POST /json、间距 253ms、串行发送、1 秒窗口兜底（任意 1000ms 内最多 4 条）；4.12 增加 lastTiming 和事件驱动槽位，节流语义不变
// @author       Buglight
// @match        *://hentaiverse.org/*
// @match        *://alt.hentaiverse.org/*
// @grant        unsafeWindow
// @run-at       document-start
// @downloadURL  https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/HV-TPS-Trick.user.js
// @updateURL    https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/HV-TPS-Trick.user.js
// ==/UserScript==

/*
 * 【依据】HV wiki：服务器限制「每秒最多 4 turn」，1 turn 最短 0.25s，
 * 低于 250ms 的间隔会被服务器排队（防脚本），超过 4 t/s 的部分不产生收益。
 *
 * 【设计】
 *   1) 间距 253ms（测试版）：只比 250ms 硬下限多留 3ms 余量——
 *      问：贴死下限能否抬高有效回合率？若抖动大，两条请求到服务器时
 *      可能被压缩到 <250ms 而触发排队，本测试版就是用来验证这一点的。
 *   2) 1 秒窗口兜底：任意 1000ms 内最多发 4 条，防止任何并发路径/外部脚本
 *      把 4 条挤进同一秒。
 *   3) 串行：同一时刻只允许 1 条在途（MAX_CONCURRENT = 1），
 *      从根上消除「两条请求在 HV 侧互相挤队」。
 *   4) 不因慢响应降速：慢响应是「已经被罚的结果」，不是原因（v4.3~v4.5 的老毛病）。
 *
 * 【4.12 本地 fork，基于 Buglight 4.11】
 *   - 节流语义（253ms / 4条/1000ms / 串行）不变
 *   - acquireSlot 改为事件驱动，不再 5ms 轮询
 *   - 暴露 __HV_TPS.lastTiming：enter/send/floor/window/slot/recheck/total
 */


(function () {
    'use strict';
    if (unsafeWindow.__HV_TPS_V412__) return;
    if (unsafeWindow.__HV_TPS_V411__) {
        console.warn('[HV TPS] v4.12 未启动：检测到 v4.11 仍在运行。请在 Tampermonkey 里停用旧版，然后刷新页面。');
        return;
    }
    if (unsafeWindow.__HV_TPS_V410__) {
        console.warn('[HV TPS] v4.11 未启动：检测到 v4.10 仍在运行。请在 Tampermonkey 里停用旧版，然后刷新页面。');
        return;
    }
    if (unsafeWindow.__HV_TPS_V49__ || unsafeWindow.__HV_TPS_V48__) {
        // 旧版已经跑起来了：宁可本版不启动，也不要两套同时垫延迟
        console.warn('[HV TPS] v4.10 未启动：检测到 v4.9 / v4.8 仍在运行。请在 Tampermonkey 里停用旧版，然后刷新页面。');
        return;
    }
    unsafeWindow.__HV_TPS_V412__ = true;  // 本版标记
    unsafeWindow.__HV_TPS_V411__ = true;  // 让 v4.11 旧版退出
    unsafeWindow.__HV_TPS_V410__ = true;  // 让 v4.10 退出
    unsafeWindow.__HV_TPS_V49__ = true;   // 让 v4.9 退出
    unsafeWindow.__HV_TPS_V48__ = true;   // 让 v4.8 退出
    unsafeWindow.__HV_TPS_V47__ = true;
    unsafeWindow.__HV_TPS_V46__ = true;
    unsafeWindow.__HV_TPS_V451__ = true;
    unsafeWindow.__HV_TPS_V45__ = true;
    unsafeWindow.__HV_TPS_V43__ = true;
    unsafeWindow.__HV_TPS_V42__ = true;
    unsafeWindow.__HV_TPS_V41__ = true;
    unsafeWindow.__HV_TPS_V4__ = true;
    unsafeWindow.__HV_TPS_V3__ = true;

    const CFG = {
        FLOOR: 253,          // 测试版：贴 250ms 硬下限 + 3ms 余量（正式版为 258）
        WINDOW_MS: 1000,     // 兜底窗口长度（ms）
        WINDOW_MAX: 4,       // 窗口内最多发送条数（= 服务器 4 turns/s 上限）
        PRECISE: 4,          // 距目标 4ms 内开始自旋
        MAX_CONCURRENT: 1,   // 串行：等上一条 loadend 再发下一条
        PACE_METHOD: 'POST'
    };

    const RealXHR = unsafeWindow.XMLHttpRequest;
    const now = () => performance.now();

    let lastSendAt = -1e9;
    let active = 0;
    let slotWaiters = [];
    let lastTiming = null;
    const r1 = (x) => Math.round(x * 10) / 10;
    let sent = 0;
    let skipped = 0;
    let timeouts = 0;

    const sendTimes = [];      // 最近若干次发送时刻（窗口兜底用）

    // —— 只读统计（不参与任何决策）——
    const history = [];        // 最近 40 条 RTT
    let samples = 0;
    let locks = 0;             // RTT >= 300 的次数，仅观察
    let lastRtt = null;

    function sleepUntil(t) {
        return new Promise((resolve) => {
            const tick = () => {
                const rem = t - now();
                if (rem <= 0) return resolve();
                if (rem > CFG.PRECISE) setTimeout(tick, rem - CFG.PRECISE);
                else { while (now() < t) { /* spin */ } resolve(); }
            };
            tick();
        });
    }

    // 1 秒窗口兜底：任意 WINDOW_MS 内最多 WINDOW_MAX 条
    async function waitWindow() {
        for (;;) {
            const t = now();
            while (sendTimes.length && t - sendTimes[0] >= CFG.WINDOW_MS) sendTimes.shift();
            if (sendTimes.length < CFG.WINDOW_MAX) return;
            await sleepUntil(sendTimes[0] + CFG.WINDOW_MS);
        }
    }

    function acquireSlot() {
        if (active < CFG.MAX_CONCURRENT) { active++; return Promise.resolve(); }
        return new Promise((resolve) => { slotWaiters.push(resolve); });
    }

    function releaseSlot() {
        if (active > 0) active--;
        while (active < CFG.MAX_CONCURRENT && slotWaiters.length) {
            active++;
            const resolve = slotWaiters.shift();
            resolve();
        }
    }

    // ok=true 正常完成；ok=false 代表 15s 内没有 loadend（超时），不计入 RTT 样本
    function waitLoadEnd(xhr) {
        return new Promise((resolve) => {
            let done = false;
            const finish = (ok) => {
                if (done) return;
                done = true;
                xhr.removeEventListener('loadend', onEnd);
                resolve(ok);
            };
            const onEnd = () => finish(true);
            xhr.addEventListener('loadend', onEnd);
            setTimeout(() => finish(false), 15000);
        });
    }

    function record(rtt) {
        samples++;
        lastRtt = rtt;
        history.push(rtt);
        if (history.length > 40) history.shift();
        if (rtt >= 300) locks++;
    }

    function percent(arr, p) {
        if (!arr.length) return null;
        const a = arr.slice().sort((x, y) => x - y);
        return a[Math.min(a.length - 1, Math.max(0, Math.round((a.length - 1) * p)))];
    }

    const isJson = (u) => /\/json(?:[?#].*)?$/.test(String(u));

    const oOpen = RealXHR.prototype.open;
    const oSend = RealXHR.prototype.send;

    RealXHR.prototype.open = function (m, u, ...rest) {
        try {
            this.__hvM = String(m || '').toUpperCase();
            this.__hvU = String(u || '');
        } catch (e) { /* ignore */ }
        return oOpen.call(this, m, u, ...rest);
    };

    RealXHR.prototype.send = function (...args) {
        let m = '', u = '';
        try { m = this.__hvM || ''; u = this.__hvU || ''; } catch (e) { /* ignore */ }

        // 只有 POST /json 是「战斗动作」，其它一律放行
        if (!isJson(u) || m !== CFG.PACE_METHOD) {
            if (isJson(u)) skipped++;
            return oSend.apply(this, args);
        }

        const xhr = this;
        (async () => {
            const tEnter = now();
            let wFloor = 0, wWindow = 0, wSlot = 0, wRecheck = 0;

            // ① 等间距：距上一次真正发送至少 FLOOR
            let a = now();
            while (now() < lastSendAt + CFG.FLOOR) await sleepUntil(lastSendAt + CFG.FLOOR);
            wFloor = now() - a;

            // ② 1 秒窗口兜底（窗口没名额就等到最老一条过期）
            a = now();
            await waitWindow();
            wWindow = now() - a;

            // ③ 抢槽位（串行，慢响应时不允许堆积）
            a = now();
            await acquireSlot();
            wSlot = now() - a;

            // ④ 拿到槽位后复核：间距 + 窗口（等待期间别的请求可能已经发出）
            a = now();
            while (now() < lastSendAt + CFG.FLOOR) await sleepUntil(lastSendAt + CFG.FLOOR);
            await waitWindow();
            wRecheck = now() - a;

            lastSendAt = now();
            lastTiming = {
                enter: r1(tEnter), send: r1(lastSendAt),
                floor: r1(wFloor), window: r1(wWindow), slot: r1(wSlot), recheck: r1(wRecheck),
                total: r1(lastSendAt - tEnter)
            };
            try { unsafeWindow.__HV_TPS.lastTiming = lastTiming; } catch (e) {}
            sendTimes.push(lastSendAt);
            if (sendTimes.length > CFG.WINDOW_MAX * 2) sendTimes.shift();

            sent++;
            const t0 = now();
            let released = false;
            const release = () => { if (!released) { released = true; releaseSlot(); } };

            try {
                oSend.apply(xhr, args);
            } catch (e) {
                release();
                throw e;
            }

            const ok = await waitLoadEnd(xhr);
            release();
            if (ok) record(now() - t0); else timeouts++;
        })().catch(() => {});

        return undefined;
    };

    unsafeWindow.__HV_TPS = {
        lastTiming: null,
        stats: () => {
            const over = history.filter((x) => x > 280).length;
            return {
                version: '4.12.0',
                pace: 'sequential',   // 与 2.0.3.2 的 parallel-sleep 对照
                floorEff: CFG.FLOOR,
                windowMs: CFG.WINDOW_MS,
                windowMax: CFG.WINDOW_MAX,
                lastRtt: lastRtt === null ? null : Math.round(lastRtt),
                ewma: null,
                baseRtt: null,
                p50: percent(history, 0.5),
                p90: percent(history, 0.9),
                max: history.length ? Math.round(Math.max.apply(null, history)) : null,
                over280: over + '/' + history.length,
                samples,
                locks,
                penaltyCycles: 0,     // 无惩罚机制，字段保留只为面板兼容
                inFlight: active,
                active,
                sent,
                skipped,
                maxConcurrent: CFG.MAX_CONCURRENT,
                keepaliveCount: 0,
                coldSkips: 0,
                timeouts,
                trickUseful: null,
                lastTiming: lastTiming,
                variant: '4.12.0'
            };
        },
        reset: () => {
            history.length = 0; samples = 0; locks = 0; lastRtt = null;
            sent = 0; skipped = 0; active = 0; lastSendAt = -1e9; timeouts = 0;
            sendTimes.length = 0;
            slotWaiters.length = 0;
            lastTiming = null;
            try { unsafeWindow.__HV_TPS.lastTiming = null; } catch (e) {}
        }
    };

    console.info('[HV TPS] v4.12 active（4.11 fork）— 纯节流 + 串行：POST /json 间距 ' + CFG.FLOOR +
        'ms（贴 250ms 硬下限），任意 ' + CFG.WINDOW_MS + 'ms 内最多 ' + CFG.WINDOW_MAX +
        ' 条，并发≤' + CFG.MAX_CONCURRENT + '；stats: __HV_TPS.stats()');
})();
