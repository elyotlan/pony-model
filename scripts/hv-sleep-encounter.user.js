// ==UserScript==
// @name         HV睡眠遭遇战
// @namespace    hv-sleep-encounter
// @version      0.1.7
// @description  睡前开启：每轮完成后随机等 35~45 分钟，点击 HVUT 遭遇战入口，进入后启动 JPX 自动战斗；点击后「未获得链接」则固定 35 分钟后重试，连续两次则停止（不做本地次数计数）。
// @match        *://*.hentaiverse.org/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// @run-at       document-end
// @noframes
// @downloadURL  https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-sleep-encounter.user.js
// @updateURL    https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-sleep-encounter.user.js
// ==/UserScript==

(function () {
  'use strict';

  const CFG = Object.freeze({
    delayMinMinutes: 35,
    delayMaxMinutes: 45,
    noLinkRetryMs: 35 * 60 * 1000,
    enterTimeoutMs: 45 * 1000,
    enterCountdownWaitMs: 1500,
    enterMaxReclicks: 1,
    readyWaitTimeoutMs: 45 * 60 * 1000,
    jpxReadyTimeoutMs: 40 * 1000,
    jpxStartRetryMs: 3000,
    jpxMaxAttempts: 2,
    riddleTimeoutMs: 15 * 60 * 1000,
    finishTimeoutMs: 90 * 1000,
    inactivityTimeoutMs: 20 * 60 * 1000,
    leaseMs: 15 * 1000,
    leaseRenewMs: 3 * 1000,
    tickMs: 1000
  });

  const STORE_KEY = 'hvsleep_state_v1';
  const TAB_KEY = 'hvsleep_tab_v1';
  const ROOT_ID = 'hvsleep-root';
  const LOG = '[HV睡眠遭遇战]';
  const W = (typeof unsafeWindow !== 'undefined' && unsafeWindow) ? unsafeWindow : window;
  const HAS_GM = (typeof GM_getValue === 'function' && typeof GM_setValue === 'function');

  let tabId = getTabId();
  let storageOk = true;
  let capture = null;
  let lastLeaseWrite = 0;
  let alertHooked = false;
  let nativeAlert = null;
  let ui = null;
  let lastUiKey = '';
  let rt = freshRuntime();

  function freshRuntime() {
    return {
      loadedAt: Date.now(),
      startAttempts: 0,
      lastStartAt: 0,
      lastState: null,
      seenActive: false,
      entryEl: null,
      entryCountdownSeenAt: 0,
      entryReclicks: 0,
      entryReclickAt: 0
    };
  }

  function makeId() {
    return 'tab-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function getTabId() {
    try {
      let v = W.sessionStorage.getItem(TAB_KEY);
      if (!v) {
        v = makeId();
        W.sessionStorage.setItem(TAB_KEY, v);
      }
      return v;
    } catch (e) {
      return makeId();
    }
  }

  function makeState() {
    return {
      v: 1,
      enabled: false,
      phase: 'idle',
      nextDueAt: 0,
      dueKind: 'normal',
      noLinkStreak: 0,
      lastResult: null,
      blockedReason: '',
      blockedAt: 0,
      attemptAt: 0,
      enteredAt: 0,
      battleSeenAt: 0,
      finishSeenAt: 0,
      riddleSince: 0,
      lastProgressAt: 0,
      progressSig: '',
      owner: '',
      leaseUntil: 0,
      updatedAt: 0
    };
  }

  function normalizeState(o) {
    const s = makeState();
    if (!o || typeof o !== 'object') { return s; }
    Object.keys(s).forEach((k) => {
      if (o[k] !== undefined && o[k] !== null) { s[k] = o[k]; }
    });
    if (!['idle', 'wait', 'entering', 'battle', 'riddle', 'finishing', 'blocked'].includes(s.phase)) {
      s.phase = s.enabled ? 'wait' : 'idle';
    }
    if (s.lastResult !== null && typeof s.lastResult !== 'object') { s.lastResult = null; }
    return s;
  }

  function readState() {
    try {
      if (!HAS_GM) { return makeState(); }
      const raw = GM_getValue(STORE_KEY, '');
      storageOk = true;
      if (!raw) { return makeState(); }
      return normalizeState(JSON.parse(raw));
    } catch (e) {
      storageOk = false;
      console.error(LOG, '读取状态失败', e);
      return makeState();
    }
  }

  function writeState(s) {
    if (!HAS_GM) { return false; }
    try {
      s.updatedAt = Date.now();
      GM_setValue(STORE_KEY, JSON.stringify(s));
      storageOk = true;
      return true;
    } catch (e) {
      storageOk = false;
      console.error(LOG, '保存状态失败', e);
      return false;
    }
  }

  function normText(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  }

  function fmtClock(ts) {
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return hh + ':' + mm + ':' + ss;
  }

  function fmtRemain(ms) {
    const sec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    if (m >= 60) { return Math.floor(m / 60) + '小时' + (m % 60) + '分'; }
    return m + ':' + String(s).padStart(2, '0');
  }

  function isEncounterUrl() {
    try {
      const u = new URL(location.href);
      return u.searchParams.get('s') === 'Battle' && u.searchParams.get('ss') === 'ba' && u.searchParams.has('encounter');
    } catch (e) {
      return false;
    }
  }

  function isBattleDom() {
    return !!(document.getElementById('textlog') || document.getElementById('battle_main') || document.getElementById('battle_top'));
  }

  function isRiddleNow() {
    return !!(document.querySelector('#riddlemaster') || document.querySelector('#riddleform'));
  }

  function isBattleLike() {
    // 战斗是否仍在进行以页面 DOM 为准：遭遇战结束后的页面可能仍保留 encounter 查询串。
    return isBattleDom() || isRiddleNow();
  }

  function isFinishShown() {
    return !!document.querySelector('#btcp img[src*="finishbattle"]');
  }

  function getJpxWidget() {
    return document.getElementById('ctrl-widget');
  }

  function getJpxState() {
    const w = getJpxWidget();
    if (!w) { return null; }
    const d = (w.dataset && w.dataset.battleState) ? w.dataset.battleState : '';
    if (d) { return d; }
    const bg = getComputedStyle(w).backgroundColor || '';
    if (bg.includes('255, 255, 85')) { return 'waiting'; }
    if (bg.includes('68, 255, 68')) { return 'auto'; }
    return 'manual';
  }

  function getRiddleAutoState() {
    const b = document.getElementById('__hv_audio_toggle');
    return !!(b && String(b.textContent || '').trim() === '🟢');
  }

  function getReControl() {
    const byId = document.getElementById('hvm-encounter');
    if (byId && normText(byId.textContent)) { return byId; }

    const top = document.getElementById('hvut-top');
    if (top) {
      const kids = top.children;
      for (let i = 0; i < kids.length; i++) {
        const d = kids[i];
        if (d.children.length !== 0) { continue; }
        const t = normText(d.textContent);
        if (!t) { continue; }
        if (/就绪|Ready|Expired|已过期|過期|^\d{1,2}:\d{2}/i.test(t)
          || /^(?:Loading|加载中|Checking)/i.test(t)) {
          return d;
        }
      }
    }
    return null;
  }

  function isRedColor(raw) {
    const c = String(raw || '').toLowerCase().replace(/\s+/g, '');
    if (c === '#e00' || c === '#ee0000' || c === 'red') { return true; }
    const m = /^rgba?\((\d+),(\d+),(\d+)/.exec(c);
    if (!m) { return false; }
    const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
    return r >= 150 && g <= 110 && b <= 110 && r >= g + 60 && r >= b + 60;
  }

  function reControlState(el) {
    if (!el) { return 'missing'; }
    const t = normText(el.textContent || el.innerText || '');
    if (/^(?:Loading|加载中|Checking)\b/i.test(t)) { return 'busy'; }
    if (/就绪|Ready|Expired|已过期|過期/i.test(t)) { return 'ready'; }
    if (/\d{1,2}:\d{2}/.test(t)) {
      // HVUT 在 clear=false 时把倒计时按钮设成红字：链接已生成/已保存但尚未进入。
      // 此时点一下和人工点红色倒计时一样，会走 engage() 直接使用已保存的链接。
      let inlineColor = '', computedColor = '';
      try { inlineColor = el.style && el.style.color ? el.style.color : ''; } catch (e) {}
      try { computedColor = getComputedStyle(el).color || ''; } catch (e) {}
      return (isRedColor(inlineColor) || isRedColor(computedColor)) ? 'stored' : 'countdown';
    }
    return 'unknown';
  }

  function isNoLinkMessage(raw) {
    const t = normText(raw);
    if (!t) { return false; }
    if (/Failed to generate a new Random Encounter key/i.test(t)) { return true; }
    if (/It is the dawn of a new day/i.test(t)) { return true; }
    if (/(?:未|沒有|没有|无法|無法|未能|不能).{0,10}(?:获得|獲得|取得|找到|生成).{0,10}(?:链接|鏈接|密钥|密鑰|金钥|key)/i.test(t)) { return true; }
    if (/(?:链接|鏈接).{0,10}(?:未获得|未獲得|未取得|失败|失敗|不存在|已用完|用尽)/i.test(t)) { return true; }
    if (/(?:没有|沒有|无|無)(?:可用的?)?(?:链接|鏈接|密钥|密鑰|遭遇战)/i.test(t)) { return true; }
    if (/(?:no|failed|cannot|could not|unable).{0,18}(?:link|key|encounter)/i.test(t)
      && /(?:link|key|encounter)/i.test(t)) { return true; }
    if (/(?:daily|today).{0,24}(?:limit|maximum|max|exhausted|used up)/i.test(t)) { return true; }
    if (/(?:limit|maximum|max).{0,18}(?:reached|exceeded)/i.test(t)) { return true; }
    if (/遭遇战.{0,10}(?:用完|用盡|用尽|已结束|已結束|不能|无法|無法|新的一天)/i.test(t)) { return true; }
    if (/(?:次数|次數|上限).{0,8}(?:用完|用盡|用尽|达到|達到|已达|已達)/i.test(t)) { return true; }
    if (/已(?:达到|達到).{0,8}(?:上限|限制)/i.test(t)) { return true; }
    return false;
  }

  function isKeyGenerationFailureMessage(raw) {
    const t = normText(raw);
    if (!t) { return false; }
    if (/Failed to generate a new Random Encounter key/i.test(t)) { return true; }
    return /(?:生成|建立|创建|創建).{0,20}(?:遭遇战|遭遇戰).{0,12}(?:密钥|密鑰|金钥|金鑰|key).{0,8}(?:失败|失敗)/i.test(t)
      || /(?:遭遇战|遭遇戰).{0,12}(?:密钥|密鑰|金钥|金鑰).{0,12}(?:生成|建立|创建|創建).{0,8}(?:失败|失敗)/i.test(t);
  }

  function preflightIssues() {
    const issues = [];
    if (!HAS_GM) { issues.push('GM 存储不可用（需要 Tampermonkey 的 GM_getValue / GM_setValue）'); }
    if (!storageOk) { issues.push('GM 存储写入/读取失败'); }
    if (getRiddleAutoState()) {
      issues.push('小马提醒的自动战斗处于开启状态（🟢），请先点它切回关闭（🔴/🔊）后再开睡眠循环');
    }
    // 已经在战斗/谜题/结算页时不需要 HVUT 的遭遇战按钮；从当前这一轮继续接管即可。
    if (!isBattleLike() && !getReControl()) {
      issues.push('未找到 HVUT 的遭遇战按钮；需要启用 HVUT 的随机遭遇战提醒，并在能看到顶部栏的页面开启');
    }
    return issues;
  }

  function blockState(s, kind, message) {
    const t = Date.now();
    s.enabled = false;
    s.phase = 'blocked';
    s.blockedReason = message;
    s.blockedAt = t;
    s.nextDueAt = 0;
    s.dueKind = 'normal';
    s.attemptAt = 0;
    s.enteredAt = 0;
    s.finishSeenAt = 0;
    s.riddleSince = 0;
    s.owner = '';
    s.leaseUntil = 0;
    s.progressSig = '';
    s.lastResult = { at: t, type: kind, message: message };
    writeState(s);
    capture = null;
    rt = freshRuntime();
  }

  function randomDelayMs() {
    const span = CFG.delayMaxMinutes - CFG.delayMinMinutes + 1;
    const minutes = CFG.delayMinMinutes + Math.floor(Math.random() * span);
    return { minutes: minutes, ms: minutes * 60 * 1000 };
  }

  function completeRound(s) {
    const t = Date.now();
    const delay = randomDelayMs();
    s.phase = 'wait';
    s.dueKind = 'normal';
    s.nextDueAt = t + delay.ms;
    s.noLinkStreak = 0;
    s.attemptAt = 0;
    s.enteredAt = 0;
    s.battleSeenAt = 0;
    s.finishSeenAt = 0;
    s.riddleSince = 0;
    s.lastProgressAt = t;
    s.progressSig = '';
    s.lastResult = {
      at: t,
      type: 'success',
      message: '本轮完成；随机等待 ' + delay.minutes + ' 分钟，下次约 ' + fmtClock(s.nextDueAt)
    };
    writeState(s);
    rt = freshRuntime();
  }

  function beginEntry(s, re) {
    const t = Date.now();
    s.phase = 'entering';
    s.attemptAt = t;
    s.enteredAt = 0;
    s.battleSeenAt = 0;
    s.finishSeenAt = 0;
    s.riddleSince = 0;
    s.lastProgressAt = t;
    s.progressSig = '';
    s.lastResult = { at: t, type: 'enter', message: '已点击 HVUT 遭遇战入口，等待跳转' };
    capture = { startedAt: t, nodes: [] };
    if (!writeState(s)) {
      capture = null;
      blockState(s, 'storage', 'GM 存储写入失败，未执行点击');
      return;
    }
    rt = freshRuntime();
    rt.entryEl = re;
    try {
      re.click();
    } catch (e) {
      blockState(s, 'click', '点击 HVUT 遭遇战入口失败：' + (e && e.message ? e.message : e));
    }
  }

  function dismissNoLinkPopup(node) {
    let clicked = false;
    try {
      if (node && node.isConnected && typeof node.click === 'function') {
        node.click();
        clicked = true;
      }
    } catch (e) { /* ignore */ }
    if (!clicked) {
      try {
        document.dispatchEvent(new KeyboardEvent('keydown', {
          key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true
        }));
      } catch (e) { /* ignore */ }
    }
  }

  function applyNoLink(s, text, node) {
    if (!s || !s.enabled || s.phase !== 'entering') { return false; }
    const t = Date.now();
    const n = (Number(s.noLinkStreak) || 0) + 1;
    s.noLinkStreak = n;
    s.attemptAt = 0;
    s.enteredAt = 0;
    s.battleSeenAt = 0;
    s.finishSeenAt = 0;
    s.riddleSince = 0;
    s.progressSig = '';
    s.lastProgressAt = t;
    if (n >= 2) {
      s.enabled = false;
      s.phase = 'blocked';
      s.blockedReason = '连续两次未获得链接：按约定视为今日 24 轮遭遇战已用完，已停止今晚循环。';
      s.blockedAt = t;
      s.nextDueAt = 0;
      s.dueKind = 'normal';
      s.owner = '';
      s.leaseUntil = 0;
      s.lastResult = { at: t, type: 'no_link', message: s.blockedReason };
    } else {
      s.phase = 'wait';
      s.dueKind = 'no_link_retry';
      s.nextDueAt = t + CFG.noLinkRetryMs;
      s.lastResult = { at: t, type: 'no_link', message: '未获得链接；固定 35 分钟后重试（1/2）' };
    }
    writeState(s);
    dismissNoLinkPopup(node);
    capture = null;
    rt = freshRuntime();
    return true;
  }

  function applyKeyGenerationFailure(s) {
    if (!s || !s.enabled || s.phase !== 'entering') { return false; }
    const t = Date.now();
    const n = (Number(s.noLinkStreak) || 0) + 1;
    s.noLinkStreak = n;
    s.attemptAt = 0;
    s.enteredAt = 0;
    s.battleSeenAt = 0;
    s.finishSeenAt = 0;
    s.riddleSince = 0;
    s.progressSig = '';
    s.lastProgressAt = t;
    if (n >= 2) {
      s.enabled = false;
      s.phase = 'blocked';
      s.blockedReason = '连续两次生成遭遇战密钥失败：按约定视为今日 24 轮遭遇战已用完，已停止今晚循环。';
      s.blockedAt = t;
      s.nextDueAt = 0;
      s.dueKind = 'normal';
      s.owner = '';
      s.leaseUntil = 0;
      s.lastResult = { at: t, type: 'keygen_failed', message: s.blockedReason };
    } else {
      s.phase = 'wait';
      s.dueKind = 'no_link_retry';
      s.nextDueAt = t + CFG.noLinkRetryMs;
      s.lastResult = { at: t, type: 'keygen_failed', message: 'HVUT 未能生成新的遭遇战密钥；按未获得链接规则，固定 35 分钟后重试（1/2）' };
    }
    writeState(s);
    // 让 HVUT 自己管理它的错误遮罩；睡眠脚本只识别并改变调度状态，不点遮罩。
    capture = null;
    rt = freshRuntime();
    return true;
  }

  function findNoLinkNodeInCapture() {
    if (!capture) { return null; }
    for (let i = capture.nodes.length - 1; i >= 0; i--) {
      const node = capture.nodes[i];
      if (!node || !node.isConnected) { continue; }
      const text = normText(node.innerText || node.textContent || '');
      if (text && isNoLinkMessage(text)) { return node; }
    }
    return null;
  }

  function findKeyGenerationFailureNodeInCapture() {
    if (!capture) { return null; }
    for (let i = capture.nodes.length - 1; i >= 0; i--) {
      const node = capture.nodes[i];
      if (!node || !node.isConnected) { continue; }
      const text = normText(node.innerText || node.textContent || '');
      if (text && isKeyGenerationFailureMessage(text)) { return node; }
    }
    return null;
  }

  function dispatchJpxM() {
    document.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'm', code: 'KeyM', keyCode: 77, which: 77, bubbles: true, cancelable: true
    }));
  }

  function triggerJpxStart() {
    const info = document.querySelector('#ctrl-widget .jpx-widget-info');
    if (info) {
      try {
        info.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, cancelable: true, composed: true,
          pointerType: 'mouse', button: 0, buttons: 1
        }));
        return true;
      } catch (e) { /* 退回键盘 */ }
    }
    dispatchJpxM();
    return false;
  }

  function progressSignature() {
    const tl = document.getElementById('textlog');
    let len = 0;
    let tail = '';
    if (tl) {
      const txt = tl.textContent || '';
      len = txt.length;
      tail = txt.slice(-160);
    }
    return [len, tail, getJpxState() || '', isRiddleNow() ? 1 : 0].join('|');
  }

  function claimLease(s, now) {
    if (s.owner && s.owner !== tabId && s.leaseUntil > now) { return false; }
    if (s.owner !== tabId || now >= s.leaseUntil - 2000 || now - lastLeaseWrite > CFG.leaseRenewMs) {
      s.owner = tabId;
      s.leaseUntil = now + CFG.leaseMs;
      if (!writeState(s)) { return false; }
      lastLeaseWrite = now;
      const check = readState();
      if (check.owner !== tabId || !check.enabled) { return false; }
      Object.assign(s, check);
    }
    return true;
  }

  function tickWait(s, now) {
    if (!s.nextDueAt) {
      s.nextDueAt = now;
      writeState(s);
      return;
    }
    if (now < s.nextDueAt) { return; }
    if (now - s.nextDueAt > CFG.readyWaitTimeoutMs) {
      blockState(s, 'timeout', '到点后 45 分钟仍未出现可点击的 HVUT 遭遇战就绪状态，已停止。');
      return;
    }
    if (isBattleLike()) { return; }
    const re = getReControl();
    if (!re) { return; }
    const st = reControlState(re);
    // ready：正常请求 HVUT 获取新链接；stored：HVUT 已有保存的链接（红字倒计时/Expired），
    // 直接点它让 HVUT 自己 engage。此前只等 ready，会卡在旧的红色 [1] 倒计时上。
    if (st !== 'ready' && st !== 'stored') { return; }
    beginEntry(s, re);
  }

  function tickEntering(s, now) {
    // 先看本次点击后新出现的失败弹窗。上一轮留下的 encounter URL 仍可能在地址栏，
    // 不能凭它直接认定这次已经成功进入新战斗。
    const keyFail = findKeyGenerationFailureNodeInCapture();
    if (keyFail) {
      applyKeyGenerationFailure(s);
      return;
    }
    const popup = findNoLinkNodeInCapture();
    if (popup) {
      applyNoLink(s, normText(popup.innerText || popup.textContent || ''), popup);
      return;
    }

    // 成功进入必须同时有 encounter URL 和真实战斗 DOM；只有 URL 可能是上一轮的残留。
    if (isEncounterUrl() && isBattleDom()) {
      s.phase = 'battle';
      s.enteredAt = now;
      s.battleSeenAt = now;
      s.noLinkStreak = 0;
      s.lastProgressAt = now;
      s.progressSig = '';
      s.lastResult = { at: now, type: 'entered', message: '已进入遭遇战，等待 JPX 就绪' };
      writeState(s);
      capture = null;
      rt = freshRuntime();
      return;
    }

    let re = rt.entryEl;
    if (re && (!re.isConnected || !normText(re.textContent))) { re = null; }
    if (!re) { re = getReControl(); }
    const entryState = reControlState(re);
    if (entryState === 'countdown' || entryState === 'stored') {
      if (!rt.entryCountdownSeenAt) { rt.entryCountdownSeenAt = now; return; }
      if (rt.entryReclicks < CFG.enterMaxReclicks
        && now - rt.entryCountdownSeenAt >= CFG.enterCountdownWaitMs) {
        rt.entryReclicks += 1;
        rt.entryReclickAt = now;
        s.lastResult = {
          at: now,
          type: 'reclick',
          message: 'HVUT 已拿到链接并显示倒计时，但没有跳转；已自动再点一次入口，直接使用它保存的链接'
        };
        writeState(s);
        try {
          re.click();
        } catch (e) {
          blockState(s, 'click', '自动重试点击 HVUT 遭遇战入口失败：' + (e && e.message ? e.message : e));
        }
        return;
      }
      if (rt.entryReclickAt && now - rt.entryReclickAt < CFG.enterCountdownWaitMs) { return; }
    }

    if (now - s.attemptAt > CFG.enterTimeoutMs) {
      const extra = rt.entryReclicks ? '（已自动重试点击一次入口）' : '';
      blockState(s, 'enter-timeout', '点击遭遇战入口后 45 秒仍未进入战斗页' + extra + '，已停止。');
    }
  }

  function tickActive(s, now) {
    const riddle = isRiddleNow();
    if (riddle) {
      if (s.phase !== 'riddle') {
        s.phase = 'riddle';
        s.riddleSince = now;
        s.lastResult = { at: now, type: 'riddle', message: '小马谜题出现，暂停调度并等待小马助手自动提交' };
        writeState(s);
      } else if (now - (s.riddleSince || now) > CFG.riddleTimeoutMs) {
        blockState(s, 'riddle-timeout', '小马谜题等待超过 15 分钟仍未结束，已停止；不会重试答案或刷新验证码。');
      }
      return;
    }

    if (s.phase === 'riddle') {
      if (isBattleDom()) {
        s.phase = 'battle';
        s.riddleSince = 0;
        s.lastProgressAt = now;
        s.progressSig = '';
        s.lastResult = { at: now, type: 'resume', message: '谜题页已结束，回到战斗，重新启动 JPX' };
        writeState(s);
        rt = freshRuntime();
      } else {
        completeRound(s);
      }
      return;
    }

    if (isFinishShown()) {
      if (s.phase !== 'finishing') {
        s.phase = 'finishing';
        s.finishSeenAt = now;
        s.lastResult = { at: now, type: 'finishing', message: '已看到 finishbattle，等待 JPX 保存并离开战斗' };
        writeState(s);
      } else if (now - s.finishSeenAt > CFG.finishTimeoutMs) {
        blockState(s, 'finish-timeout', '最终结算页停留超过 90 秒仍未离开战斗，已停止，未与 JPX 抢点结算。');
      }
      return;
    }

    if (s.phase === 'finishing') {
      if (!isBattleDom()) {
        completeRound(s);
        return;
      }
      if (now - s.finishSeenAt > CFG.finishTimeoutMs) {
        blockState(s, 'finish-timeout', '最终结算页停留超过 90 秒仍未离开战斗，已停止，未与 JPX 抢点结算。');
      }
      return;
    }

    if (!isBattleDom()) {
      if (s.phase === 'battle' && s.battleSeenAt && now - (s.enteredAt || now) >= 3000) {
        completeRound(s);
      } else if (s.phase === 'battle' && s.battleSeenAt) {
        return;
      } else {
        blockState(s, 'left-battle', '意外离开了遭遇战页面，已停止。');
      }
      return;
    }

    if (s.phase !== 'battle') {
      s.phase = 'battle';
      s.enteredAt = s.enteredAt || now;
      s.lastProgressAt = now;
      s.progressSig = '';
      writeState(s);
    }

    const sig = progressSignature();
    if (sig !== s.progressSig) {
      s.progressSig = sig;
      s.lastProgressAt = now;
      writeState(s);
    }
    if (s.lastProgressAt && now - s.lastProgressAt > CFG.inactivityTimeoutMs) {
      blockState(s, 'stalled', '战斗 20 分钟没有任何进展（日志或 JPX 状态都没变），已停止。');
      return;
    }

    const js = getJpxState();
    if (!js) {
      if (now - Math.max(s.enteredAt || 0, rt.loadedAt) > CFG.jpxReadyTimeoutMs) {
        blockState(s, 'no-jpx', '进入遭遇战后 40 秒仍未出现 JPX 控件，已停止。');
      }
      return;
    }

    if (js === 'auto' || js === 'waiting') {
      rt.seenActive = true;
      rt.startAttempts = 0;
      rt.lastStartAt = 0;
      rt.lastState = js;
      return;
    }

    if (js === 'manual') {
      if (rt.lastState && rt.lastState !== 'manual') {
        rt.startAttempts = 0;
        rt.lastStartAt = 0;
      }
      rt.lastState = 'manual';
      if (rt.lastStartAt && now - rt.lastStartAt < CFG.jpxStartRetryMs) { return; }
      if (rt.startAttempts >= CFG.jpxMaxAttempts) {
        blockState(s, 'jpx-start', '已尝试启动 JPX 两次，但它仍停留在 manual 状态，已停止。');
        return;
      }
      triggerJpxStart();
      rt.startAttempts += 1;
      rt.lastStartAt = now;
      s.lastProgressAt = now;
      s.progressSig = sig;
      writeState(s);
    }
  }

  function tick() {
    try {
      if (!HAS_GM || !storageOk) { renderUi(readState()); return; }
      let s = readState();
      if (!s.enabled) { renderUi(s); return; }
      const t = Date.now();
      if (!claimLease(s, t)) { renderUi(s); return; }

      if (getRiddleAutoState()) {
        blockState(s, 'riddle-auto', '检测到小马提醒的自动战斗已开启（🟢），睡眠遭遇战停止以避免两个脚本抢 JPX。');
        renderUi(readState());
        return;
      }

      if (s.phase === 'wait') { tickWait(s, t); }
      else if (s.phase === 'entering') { tickEntering(s, t); }
      else if (s.phase === 'battle' || s.phase === 'riddle' || s.phase === 'finishing') { tickActive(s, t); }
      renderUi(readState());
    } catch (e) {
      console.error(LOG, 'tick error', e);
    }
  }

  function installAlertHook() {
    if (alertHooked) { return; }
    try {
      nativeAlert = W.alert;
      if (typeof nativeAlert !== 'function') { return; }
      W.alert = function (msg) {
        const text = normText(msg);
        if (isNoLinkMessage(text)) {
          const s = readState();
          if (s.enabled && s.phase === 'entering' && applyNoLink(s, text, null)) { return; }
        }
        return nativeAlert.call(W, msg);
      };
      alertHooked = true;
    } catch (e) { /* 无法拦截时仍靠 DOM 弹窗检测 */ }
  }

  // ---- UI ----

  function buildUi() {
    if (ui || document.getElementById(ROOT_ID)) { return; }
    const root = document.createElement('div');
    root.id = ROOT_ID;
    root.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:2147483630;width:310px;max-width:calc(100vw - 20px);box-sizing:border-box;font:12px/1.45 "Microsoft YaHei","Segoe UI",sans-serif;color:#eef6ff;background:rgba(18,29,43,.94);border:1px solid #6688aa;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.45);';

    const head = document.createElement('div');
    head.style.cssText = 'display:flex;align-items:center;gap:6px;padding:7px 9px;cursor:pointer;user-select:none;border-bottom:1px solid rgba(150,190,230,.25);';
    head.title = '点击折叠/展开';
    const title = document.createElement('div');
    title.textContent = '🌙 睡眠遭遇战';
    title.style.cssText = 'font-weight:700;font-size:13px;flex:1;';
    const fold = document.createElement('span');
    fold.textContent = '▾';
    fold.style.cssText = 'opacity:.75;';
    head.appendChild(title);
    head.appendChild(fold);

    const body = document.createElement('div');
    body.style.cssText = 'padding:8px 9px 9px;';

    const status = document.createElement('div');
    status.id = 'hvsleep-status';
    status.style.cssText = 'font-weight:700;min-height:36px;word-break:break-word;color:#fff;';
    body.appendChild(status);

    const detail = document.createElement('div');
    detail.id = 'hvsleep-detail';
    detail.style.cssText = 'min-height:32px;color:#b8d6ef;margin-top:3px;word-break:break-word;';
    body.appendChild(detail);

    const env = document.createElement('div');
    env.id = 'hvsleep-env';
    env.style.cssText = 'margin-top:5px;padding-top:5px;border-top:1px solid rgba(150,190,230,.2);color:#9fbdd8;font-size:11px;word-break:break-word;';
    body.appendChild(env);

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:6px;margin-top:8px;';
    const start = document.createElement('button');
    start.id = 'hvsleep-start';
    start.type = 'button';
    start.style.cssText = 'flex:1;padding:5px 7px;cursor:pointer;border-radius:5px;border:1px solid #76b900;background:#416c00;color:#fff;font-size:12px;font-weight:700;';
    const stop = document.createElement('button');
    stop.id = 'hvsleep-stop';
    stop.type = 'button';
    stop.textContent = '停止循环';
    stop.style.cssText = 'padding:5px 10px;cursor:pointer;border-radius:5px;border:1px solid #a86e6e;background:#592b2b;color:#fff;font-size:12px;';
    actions.appendChild(start);
    actions.appendChild(stop);
    body.appendChild(actions);

    const note = document.createElement('div');
    note.style.cssText = 'margin-top:6px;color:#8299ae;font-size:10px;line-height:1.4;';
    note.textContent = '请自行确认已开启：JPX 的 Auto finish battle + Auto next round；小马助手自动提交已开启；小马提醒的自动战斗须关闭。脚本不读取 JPX 设置。';
    body.appendChild(note);

    root.appendChild(head);
    root.appendChild(body);
    (document.body || document.documentElement).appendChild(root);

    let open = true;
    try { open = W.localStorage.getItem('hvsleep_ui_open') !== '0'; } catch (e) {}
    function applyOpen() {
      body.style.display = open ? 'block' : 'none';
      fold.textContent = open ? '▾' : '▸';
      try { W.localStorage.setItem('hvsleep_ui_open', open ? '1' : '0'); } catch (e) {}
    }
    applyOpen();
    head.addEventListener('click', () => { open = !open; applyOpen(); });

    start.addEventListener('click', startCycle);
    stop.addEventListener('click', stopCycle);
    ui = { root: root, body: body, status: status, detail: detail, env: env, start: start, stop: stop };
  }

  function describeState(s) {
    const t = Date.now();
    if (!s.enabled) {
      if (s.phase === 'blocked' && s.blockedReason) { return '⛔ 已停止：' + s.blockedReason; }
      return '未启用';
    }
    if (s.phase === 'wait') {
      if (!s.nextDueAt || t >= s.nextDueAt) {
        return s.dueKind === 'no_link_retry' ? '到点：等待重试遭遇战链接' : '到点：等待 HVUT 遭遇战就绪';
      }
      return (s.dueKind === 'no_link_retry' ? '未获得链接重试 ' : '下次进入 ') + fmtRemain(s.nextDueAt - t) + '（' + fmtClock(s.nextDueAt) + '）';
    }
    if (s.phase === 'entering') { return '正在点击遭遇战、等待页面跳转…'; }
    if (s.phase === 'battle') {
      const js = getJpxState();
      if (!js) { return '已进入遭遇战 · 等待 JPX 控件…'; }
      if (js === 'manual') { return '战斗中 · JPX manual（准备/重试启动）'; }
      return '战斗中 · JPX ' + js;
    }
    if (s.phase === 'riddle') { return '小马谜题 · 等待小马助手自动提交…'; }
    if (s.phase === 'finishing') { return '已到最终结算 · 等待 JPX 结束离开…'; }
    return '状态：' + s.phase;
  }

  function envSummary() {
    const riddle = '小马提醒自动 ' + (getRiddleAutoState() ? '开⚠️' : (document.getElementById('__hv_audio_toggle') ? '关' : '未加载'));
    return riddle + ' · JPX 设置：请在 JPX 窗口自行确认';
  }

  function renderUi(s) {
    if (!ui) { return; }
    const statusText = describeState(s);
    const detailText = s.lastResult && s.lastResult.message ? s.lastResult.message : '';
    const envText = envSummary();
    const key = [statusText, detailText, envText, s.enabled, s.phase].join('\u0000');
    if (key === lastUiKey) { return; }
    lastUiKey = key;
    ui.status.textContent = statusText;
    ui.detail.textContent = detailText;
    ui.detail.title = detailText;
    ui.env.textContent = envText;
    const running = !!s.enabled;
    ui.start.textContent = running ? '循环进行中' : (s.phase === 'blocked' ? '重新开启今晚循环' : '开启今晚循环');
    ui.start.disabled = running;
    ui.start.style.opacity = running ? '.65' : '1';
    ui.start.style.cursor = running ? 'default' : 'pointer';
    ui.stop.disabled = !running;
    ui.stop.style.opacity = running ? '1' : '.5';
    ui.stop.style.cursor = running ? 'pointer' : 'default';
  }

  function startCycle() {
    let s = readState();
    if (s.enabled) { return; }
    const issues = preflightIssues();
    if (issues.length) {
      const message = '未开启：' + issues.join('；');
      s.lastResult = { at: Date.now(), type: 'preflight', message: message };
      // 若旧一轮处于 blocked，状态行只读 blockedReason；这里同步改写，避免点按钮后仍显示旧原因。
      s.blockedReason = message;
      s.blockedAt = Date.now();
      writeState(s);
      renderUi(readState());
      return;
    }
    const t = Date.now();
    const inRiddle = isRiddleNow();
    const inFinish = !inRiddle && isFinishShown();
    const inBattle = !inRiddle && !inFinish && isBattleLike();
    s.enabled = true;
    s.noLinkStreak = 0;
    s.blockedReason = '';
    s.blockedAt = 0;
    s.attemptAt = 0;
    s.lastProgressAt = t;
    s.progressSig = '';
    s.owner = '';
    s.leaseUntil = 0;
    if (inRiddle) {
      // 允许在被旧版误停后，直接从当前谜题页重新开启并继续等待。
      s.phase = 'riddle';
      s.riddleSince = t;
      s.finishSeenAt = 0;
      s.enteredAt = t;
      s.battleSeenAt = t;
      s.nextDueAt = 0;
      s.dueKind = 'normal';
      s.lastResult = { at: t, type: 'start', message: '已从当前谜题页继续今晚循环：等待小马助手' };
    } else if (inFinish) {
      s.phase = 'finishing';
      s.finishSeenAt = t;
      s.riddleSince = 0;
      s.enteredAt = t;
      s.battleSeenAt = t;
      s.nextDueAt = 0;
      s.dueKind = 'normal';
      s.lastResult = { at: t, type: 'start', message: '已从当前最终结算页继续今晚循环：等待离开战斗' };
    } else if (inBattle) {
      // 页面已经在这一场遭遇战里：不再点遭遇战入口，直接接管并启动 JPX。
      s.phase = 'battle';
      s.enteredAt = t;
      s.battleSeenAt = t;
      s.finishSeenAt = 0;
      s.riddleSince = 0;
      s.nextDueAt = 0;
      s.dueKind = 'normal';
      s.lastResult = { at: t, type: 'start', message: '已从当前战斗页继续今晚循环：正在接管并启动 JPX' };
    } else {
      s.phase = 'wait';
      s.nextDueAt = t;
      s.dueKind = 'normal';
      s.enteredAt = 0;
      s.battleSeenAt = 0;
      s.finishSeenAt = 0;
      s.riddleSince = 0;
      s.lastResult = { at: t, type: 'start', message: '今晚循环已开启：立即开始第一轮' };
    }
    writeState(s);
    capture = null;
    rt = freshRuntime();
    tick();
  }

  function stopCycle() {
    const s = readState();
    s.enabled = false;
    s.phase = 'idle';
    s.nextDueAt = 0;
    s.dueKind = 'normal';
    s.blockedReason = '';
    s.blockedAt = 0;
    s.attemptAt = 0;
    s.enteredAt = 0;
    s.battleSeenAt = 0;
    s.finishSeenAt = 0;
    s.riddleSince = 0;
    s.noLinkStreak = 0;
    s.owner = '';
    s.leaseUntil = 0;
    s.lastResult = { at: Date.now(), type: 'stop', message: '已手动停止后续循环；若 JPX 当前正在自动战斗，不会由本脚本中断。' };
    writeState(s);
    capture = null;
    rt = freshRuntime();
    renderUi(readState());
  }

  // ---- boot & lifecycle ----

  function boot() {
    buildUi();
    installAlertHook();

    if (typeof MutationObserver !== 'undefined') {
      try {
        new MutationObserver((muts) => {
          if (!capture) { return; }
          for (let i = 0; i < muts.length; i++) {
            const added = muts[i].addedNodes;
            for (let j = 0; j < added.length; j++) {
              const n = added[j];
              if (!n || n.nodeType !== 1) { continue; }
              if (n.id === ROOT_ID || (n.closest && n.closest('#' + ROOT_ID))) { continue; }
              capture.nodes.push(n);
            }
          }
          if (capture.nodes.length > 200) { capture.nodes.splice(0, capture.nodes.length - 200); }
        }).observe(document.documentElement, { childList: true, subtree: true });
      } catch (e) { /* ignore */ }
    }

    window.addEventListener('pagehide', () => {
      try {
        const s = readState();
        if (s.owner === tabId) {
          s.owner = '';
          s.leaseUntil = 0;
          writeState(s);
        }
      } catch (e) { /* ignore */ }
    });
    window.addEventListener('focus', tick);
    window.addEventListener('pageshow', tick);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); } });
    setInterval(tick, CFG.tickMs);
    tick();
  }

  // 自动化测试和人工排查只读入口；不改变正常行为。
  try {
    W.__hvsleep = {
      getState: () => readState(),
      tick: tick,
      start: startCycle,
      stop: stopCycle,
      config: CFG
    };
  } catch (e) { /* ignore */ }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
