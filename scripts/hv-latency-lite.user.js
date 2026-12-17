// ==UserScript==
// @name         HV Latency Lite
// @namespace    hv-latency-lite
// @version      1.7.6
// @description  延迟探针 v1.7：回合/换页延迟、TPS/事件时间线、整页刷新、自动区分启动与尾声（不计入回合指标）
// @match        *://*.hentaiverse.org/*
// @run-at       document-start
// @grant        none
// @noframes
// @downloadURL  https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-latency-lite.user.js
// @updateURL    https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-latency-lite.user.js
// ==/UserScript==

(function () {
  'use strict';

  var VERSION = '1.7.6';
  var STORE = 'hv_latency_lite_v175';
  var MAX_REQS = 500;
  var MAX_TRANSITIONS = 300;
  var MAX_PAGES = 100;
  var MAX_EVENTS = 300;
  var MAX_LONGTASKS = 100;
  var CONFIG = {
    turnUrlIncludes: ['/json', 'battlesubmit', 's=Battle'],
    pageUrlIncludes: ['s=Battle', 'same-page'],
    captureRespKeys: true,
    capturePenalty: true
  };

  function pnow() { try { return performance.now(); } catch (e) { return Date.now(); } }
  function wall() { return Date.now(); }
  function round(n) { return n == null || !isFinite(n) ? null : Math.round(n * 10) / 10; }
  function stats(a) {
    var x = (a || []).filter(function (v) { return typeof v === 'number' && isFinite(v); }).sort(function (p, q) { return p - q; });
    if (!x.length) return { n: 0, min: null, median: null, p90: null, max: null, avg: null };
    var sum = x.reduce(function (s, v) { return s + v; }, 0);
    return {
      n: x.length,
      min: round(x[0]),
      median: round(x[Math.floor(x.length / 2)]),
      p90: round(x[Math.max(0, Math.ceil(x.length * 0.9) - 1)]),
      max: round(x[x.length - 1]),
      avg: round(sum / x.length)
    };
  }

  var state = null;
  var page = null;
  var prevInfo = null;
  var navTransition = null;
  var xhrTransitions = [];
  var lastPageGetReq = null;
  var lastPageGetTr = null;
  var pageGetLogObserver = null;
  var navCaptured = false;
  var hudHost = null, hudShadow = null, hudBox = null, hudText = null, hudCollapsed = false;
  var HUD_POS_KEY = 'hv_latency_lite_hudpos_v1';
  var HUD_COLLAPSED_KEY = 'hv_latency_lite_hud_collapsed';
  var hudPositioned = false;
  var hudDrag = null;
  var hudMovedUntil = 0;
  var saveTimer = null;
  var hudTimer = null;
  var pageshowHandled = false;

  function freshState() {
    return {
      version: VERSION,
      sessionId: String(Date.now()) + '-' + Math.random().toString(36).slice(2, 9),
      startedAt: wall(),
      pageSeq: 1,
      reqs: [],
      pages: [],
      transitions: [],
      events: [],
      longtasks: [],
      lastTurnEndWall: null
    };
  }

  function trimStateCaps() {
    if (!state) return;
    if (state.reqs && state.reqs.length > MAX_REQS) state.reqs.splice(0, state.reqs.length - MAX_REQS);
    if (state.events && state.events.length > MAX_EVENTS) state.events.splice(0, state.events.length - MAX_EVENTS);
    if (state.longtasks && state.longtasks.length > MAX_LONGTASKS) state.longtasks.splice(0, state.longtasks.length - MAX_LONGTASKS);
    if (state.transitions && state.transitions.length > MAX_TRANSITIONS) state.transitions.splice(0, state.transitions.length - MAX_TRANSITIONS);
    if (state.pages && state.pages.length > MAX_PAGES) {
      var first = state.pages[0];
      state.pages = state.pages.slice(1).slice(-(MAX_PAGES - 1));
      state.pages.unshift(first);
    }
  }
  function saveState() {
    if (!state) return;
    try {
      trimStateCaps();
      var json = JSON.stringify(state);
      if (json.length > 2500000) {
        state.reqs = state.reqs.slice(-200);
        state.events = state.events.slice(-100);
        state.transitions = state.transitions.slice(-100);
        json = JSON.stringify(state);
      }
      sessionStorage.setItem(STORE, json);
    } catch (e) {}
  }

  function scheduleSave() {
    if (saveTimer) return;
    saveTimer = setTimeout(function () { saveTimer = null; saveState(); }, 500);
  }

  function scheduleHUD() {
    if (hudTimer) return;
    hudTimer = setTimeout(function () { hudTimer = null; renderHUD(); }, 250);
  }

  function initState() {
    var prev = null;
    try { prev = JSON.parse(sessionStorage.getItem(STORE) || 'null'); } catch (e) {}
    if (prev && prev.sessionId && Array.isArray(prev.reqs) && Array.isArray(prev.pages)) {
      state = prev;
      state.version = VERSION;
      state.reqs = state.reqs || [];
      state.pages = state.pages || [];
      state.transitions = state.transitions || [];
      state.events = state.events || [];
      state.longtasks = state.longtasks || [];
      state.pageSeq = (state.pageSeq || 0) + 1;
      var last = state.pages && state.pages.length ? state.pages[state.pages.length - 1] : null;
      prevInfo = last ? {
        seq: last.seq,
        url: last.url,
        pagehideAt: last.pagehideAt || null,
        lastTurnEndWall: state.lastTurnEndWall || null
      } : null;
    } else {
      state = freshState();
      prevInfo = null;
    }
    page = {
      seq: state.pageSeq,
      url: location.href,
      startedAt: wall(),
      timeOrigin: (performance && performance.timeOrigin) || (wall() - pnow()),
      pagehideAt: null,
      nav: null,
      firstTurn: null
    };
    state.pages.push(page);
    trimStateCaps();
    saveState();
  }

  function classify(method, url) {
    method = String(method || 'GET').toUpperCase();
    url = String(url || '');
    var cat = 'other';
    var pageLike = /s=Battle/i.test(url);
    if (!pageLike && method === 'GET') {
      try {
        var a = new URL(url, location.href), b = new URL(location.href);
        if (a.origin === b.origin && a.pathname === b.pathname &&
            (a.search === b.search || !a.search || /s=Battle/i.test(a.search))) pageLike = true;
      } catch (e) {}
    }
    if (method === 'POST' && (/\/json(?:\?|$)/i.test(url) || /battlesubmit/i.test(url))) cat = 'turn-post';
    else if (method === 'GET' && pageLike) cat = 'page-get';
    else if (method === 'POST' && /s=Battle/i.test(url)) cat = 'turn-post';
    return { cat: cat, isTurn: cat === 'turn-post' };
  }

  function penaltyFor(rec) {
    var hits = [];
    if (rec.err) hits.push('err:' + rec.err);
    if (rec.status >= 400) hits.push('http:' + rec.status);
    (rec.respKeys || []).forEach(function (k) {
      if (/error|warn|queue|penalty|throttle|limit|rate/i.test(String(k))) hits.push('key:' + k);
    });
    return hits;
  }

  function parseBody(text, rec) {
    if (!CONFIG.captureRespKeys || !text) return;
    var data = null;
    try { if (text.charAt(0) === '{' || text.charAt(0) === '[') data = JSON.parse(text); } catch (e) {}
    if (!data || typeof data !== 'object' || Array.isArray(data)) return;
    rec.respKeys = Object.keys(data);
  }

  function updateNavTransition(firstTurnWall) {
    if (!navTransition) return;
    var tr = navTransition;
    tr.firstTurnWall = round(firstTurnWall);
    tr.firstTurnAfterNavStart = tr.navStartWall != null ? round(firstTurnWall - tr.navStartWall) : null;
    tr.firstTurnAfterDcl = tr.dclWall != null ? round(firstTurnWall - tr.dclWall) : null;
    tr.firstTurnAfterLoad = tr.loadWall != null ? round(firstTurnWall - tr.loadWall) : null;
    tr.totalPrevTurnEndToFirstTurn = tr.prevLastTurnEndWall != null ? round(firstTurnWall - tr.prevLastTurnEndWall) : null;
    tr.firstTurnAfterPagehide = tr.prevPagehideWall != null ? round(firstTurnWall - tr.prevPagehideWall) : null;
    tr.totalPrevPagehideToFirstTurn = tr.prevPagehideWall != null ? round(firstTurnWall - tr.prevPagehideWall) : null;
  }

  function captureNav() {
    if (!page) return;
    var navs = [];
    try { navs = performance.getEntriesByType('navigation') || []; } catch (e) {}
    var nav = navs[0];
    if (!nav) return;
    var base = page.timeOrigin;
    var n = {
      type: nav.type || '',
      redirectCount: nav.redirectCount || 0,
      connect: round(nav.connectEnd > 0 ? nav.connectEnd - nav.connectStart : null),
      requestStart: round(nav.requestStart),
      responseStart: round(nav.responseStart),
      responseEnd: round(nav.responseEnd),
      ttfb: round(nav.responseStart > 0 && nav.requestStart > 0 ? nav.responseStart - nav.requestStart : null),
      download: round(nav.responseEnd > 0 && nav.responseStart > 0 ? nav.responseEnd - nav.responseStart : null),
      domInteractive: round(nav.domInteractive),
      dcl: round(nav.domContentLoadedEventEnd),
      load: round(nav.loadEventEnd),
      transferSize: nav.transferSize || 0,
      encodedBodySize: nav.encodedBodySize || 0
    };
    page.nav = n;
    navCaptured = true;
    if (prevInfo && !navTransition) {
      var tr = {
        type: 'navigation',
        fromPage: prevInfo.seq,
        toPage: page.seq,
        prevUrl: prevInfo.url,
        prevPagehideWall: prevInfo.pagehideAt,
        prevLastTurnEndWall: prevInfo.lastTurnEndWall,
        startup: prevInfo.lastTurnEndWall == null,
        navStartWall: round(base),
        nav: n,
        pagehideToNavStart: prevInfo.pagehideAt != null ? round(Math.max(0, base - prevInfo.pagehideAt)) : null,
        prevTurnEndToNavStart: prevInfo.lastTurnEndWall != null ? round(base - prevInfo.lastTurnEndWall) : null,
        dclWall: null,
        loadWall: null,
        firstTurnWall: null,
        firstTurnAfterNavStart: null,
        firstTurnAfterDcl: null,
        firstTurnAfterLoad: null,
        totalPrevTurnEndToFirstTurn: null
      };
      navTransition = tr;
      state.transitions.push(tr);
      if (state.transitions.length > MAX_TRANSITIONS) state.transitions.splice(0, state.transitions.length - MAX_TRANSITIONS);
    }
    if (navTransition) {
      var nt = navTransition;
      nt.nav = n;
      nt.navStartWall = round(base);
      nt.pagehideToNavStart = nt.prevPagehideWall != null ? round(Math.max(0, base - nt.prevPagehideWall)) : null;
      nt.prevTurnEndToNavStart = nt.prevLastTurnEndWall != null ? round(base - nt.prevLastTurnEndWall) : null;
      nt.dclWall = n.dcl ? round(base + n.dcl) : null;
      nt.loadWall = n.load ? round(base + n.load) : null;
      if (page.firstTurn) updateNavTransition(page.firstTurn.wall);
    }
    saveState();
    renderHUD();
  }

  function describeTarget(el) {
    if (!el || !el.tagName) return '';
    if (el.id) return '#' + el.id;
    var cls = el.className ? String(el.className).trim().split(/\s+/)[0] : '';
    return el.tagName.toLowerCase() + (cls ? '.' + cls : '');
  }

  function attachEventToTr(tr, ev) {
    if (!tr || !ev || ev._tr === tr.pageGetIndex) return;
    ev._tr = tr.pageGetIndex;
    var dt = round(ev.wall - tr.pageGetWall2);
    tr.events = tr.events || [];
    if (tr.events.length < 20) {
      var item = { type: ev.type, dt: dt };
      ['trusted', 'target', 'key', 'repeat'].forEach(function (k) {
        if (ev[k] !== undefined) item[k] = ev[k];
      });
      tr.events.push(item);
    }
    if (ev.type === 'dcl' && tr.firstDclWall == null) {
      tr.firstDclWall = ev.wall;
      tr.gapPageGetToDcl = dt;
    }
    if (ev.type === 'click' && tr.firstClickWall == null) {
      tr.firstClickWall = ev.wall;
      tr.gapPageGetToFirstClick = dt;
      tr.firstClickTarget = ev.target || '';
      tr.firstClickTrusted = !!ev.trusted;
    }
    if (ev.type === 'key' && tr.firstKeyWall == null) {
      tr.firstKeyWall = ev.wall;
      tr.gapPageGetToFirstKey = dt;
      tr.firstKey = ev.key || '';
    }
    if (ev.type === 'log' && tr.firstLogWall == null) {
      tr.firstLogWall = ev.wall;
      tr.gapPageGetToFirstLog = dt;
    }
  }

  function recordEvent(type, detail) {
    if (!state) return;
    var ev = { type: type, wall: wall(), t: round(pnow()), pageSeq: page ? page.seq : 0 };
    if (detail) {
      Object.keys(detail).forEach(function (k) { ev[k] = detail[k]; });
    }
    state.events = state.events || [];
    state.events.push(ev);
    if (state.events.length > MAX_EVENTS) state.events.splice(0, state.events.length - MAX_EVENTS);
    if (lastPageGetTr && lastPageGetTr.nextTurnWall == null) {
      attachEventToTr(lastPageGetTr, ev);
    }
  }

  function stopLogWatch() {
    if (pageGetLogObserver) {
      pageGetLogObserver.disconnect();
      pageGetLogObserver = null;
    }
  }

  function startLogWatch() {
    if (pageGetLogObserver || !document.body) return;
    try {
      pageGetLogObserver = new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
          var el = muts[i].target;
          if (el && el.nodeType !== 1) el = el.parentElement;
          if (el && el.closest && el.closest('#textlog')) {
            recordEvent('log', {});
            stopLogWatch();
            return;
          }
        }
      });
      pageGetLogObserver.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
  }

  function interruptionOf(tr) {
    var evs = tr.events || [];
    var riddle = false;
    evs.forEach(function (e) {
      if (e.type === 'click' && e.trusted && (e.target === '#riddlesubmit' || e.target === 'span' || e.target === 'input')) riddle = true;
    });
    if (riddle || evs.filter(function (e) { return e.type === 'dcl'; }).length > 1) return 'riddle';
    if (evs.some(function (e) { return e.type === 'click' && e.trusted && e.target !== '#hvl-host'; })) return 'user';
    return null;
  }

  function noteTurn(rec) {
    if (!page) return;
    if (!page.firstTurn) {
      page.firstTurn = { wall: rec.w0, t0: rec.t0, index: rec.i };
      if (navTransition) updateNavTransition(rec.w0);
    }
    if (lastPageGetReq) {
      var tr = xhrTransitions.length ? xhrTransitions[xhrTransitions.length - 1] : null;
      if (tr && tr.nextTurnWall == null) {
        (state.events || []).forEach(function (ev) {
          if (ev.wall >= tr.pageGetWall2 && ev.wall <= rec.w0) attachEventToTr(tr, ev);
        });
        tr.nextTurnWall = rec.w0;
        tr.nextTurnT0 = rec.t0;
        tr.gapPageGetToNextTurn = round(rec.w0 - tr.pageGetWall2);
        tr.totalPrevTurnEndToNextTurn = tr.prevTurnEndWall != null ? round(rec.w0 - tr.prevTurnEndWall) : null;
        tr.nextTurnAfterPageGet = round(rec.t0 - tr.pageGetT0);
        if (tr.firstDclWall != null) tr.gapDclToNextTurn = round(rec.w0 - tr.firstDclWall);
        if (tr.firstClickWall != null) tr.gapFirstClickToNextTurn = round(rec.w0 - tr.firstClickWall);
        if (tr.firstKeyWall != null) tr.gapFirstKeyToNextTurn = round(rec.w0 - tr.firstKeyWall);
        if (tr.firstLogWall != null) tr.gapFirstLogToNextTurn = round(rec.w0 - tr.firstLogWall);
        tr.interrupted = interruptionOf(tr);
      }
      lastPageGetReq = null;
      lastPageGetTr = null;
      stopLogWatch();
    }
    scheduleSave();
  }

  function notePageGet(rec) {
    if (!page) return;
    var tr = {
      type: 'xhr-page-get',
      pageSeq: page.seq,
      pageGetIndex: rec.i,
      pageGetUrl: rec.url,
      prevTurnEndWall: state.lastTurnEndWall,
      pageGetWall0: rec.w0,
      pageGetWall2: rec.w2,
      pageGetT0: rec.t0,
      pageGetTStart: rec.tStart,
      pageGetT1: rec.t1,
      pageGetT2: rec.t2,
      pageGetRtt: round(rec.t1 - rec.tStart),
      pageGetTtfb: rec.ttfb,
      pageGetDownload: rec.download,
      gapPrevTurnEndToPageGet: state.lastTurnEndWall != null ? round(Math.max(0, rec.w0 - state.lastTurnEndWall)) : null,
      nextTurnWall: null,
      nextTurnT0: null,
      gapPageGetToNextTurn: null,
      totalPrevTurnEndToNextTurn: null,
      nextTurnAfterPageGet: null
    };
    xhrTransitions.push(tr);
    state.transitions.push(tr);
    if (state.transitions.length > MAX_TRANSITIONS) state.transitions.splice(0, state.transitions.length - MAX_TRANSITIONS);
    (state.events || []).forEach(function (ev) {
      if (ev.wall >= rec.w0) attachEventToTr(tr, ev);
    });
    lastPageGetReq = rec;
    lastPageGetTr = tr;
    startLogWatch();
    scheduleSave();
  }

  function finishReq(rec) {
    if (!state || !page) return;
    rec.pageSeq = page.seq;
    rec.i = state.reqs.length;
    if (!rec.t1) rec.t1 = rec.t2 || rec.t0;
    if (!rec.t2) rec.t2 = rec.t1;
    if (!rec.w1) rec.w1 = rec.w2 || rec.w0;
    if (!rec.w2) rec.w2 = rec.w1;
    rec.ttfb = rec.tHeaders != null && rec.tStart != null ? round(rec.tHeaders - rec.tStart) : null;
    rec.download = rec.tHeaders != null ? round(rec.t1 - rec.tHeaders) : null;
    if (rec.penaltyHits == null) rec.penaltyHits = [];
    state.reqs.push(rec);
    if (state.reqs.length > MAX_REQS) state.reqs.splice(0, state.reqs.length - MAX_REQS);
    if (state.transitions.length > MAX_TRANSITIONS) state.transitions.splice(0, state.transitions.length - MAX_TRANSITIONS);
    if (rec.cat === 'turn-post') {
      state.lastTurnEndWall = rec.w2;
      noteTurn(rec);
    } else if (rec.cat === 'page-get') {
      notePageGet(rec);
    }
    scheduleSave();
    scheduleHUD();
  }

  function installXHR() {
    var proto = XMLHttpRequest.prototype;
    var oOpen = proto.open;
    var oSend = proto.send;
    proto.open = function (method, url) {
      this.__hvl = { method: String(method || 'GET').toUpperCase(), url: String(url || '') };
      return oOpen.apply(this, arguments);
    };
    proto.send = function (body) {
      var self = this;
      var info = this.__hvl || { method: 'GET', url: '' };
      var c = classify(info.method, info.url);
      var rec = {
        kind: 'xhr', cat: c.cat, isTurn: c.isTurn, method: info.method, url: info.url,
        pageSeq: page ? page.seq : 0, i: -1,
        t0: round(pnow()), tStart: null, tHeaders: null, t1: null, t2: null,
        w0: wall(), wStart: null, w1: null, w2: null,
        status: 0, err: null, respLen: 0, reqLen: typeof body === 'string' ? body.length : null,
        penaltyHits: [], respKeys: [], ttfb: null, download: null
      };
      if (rec.cat === 'other') { /* still recorded */ }
      this.addEventListener('loadstart', function () {
        rec.tStart = round(pnow()); rec.wStart = wall();
        if (rec.cat === 'turn-post') {
          try {
            var tps = window.__HV_TPS && window.__HV_TPS.lastTiming;
            if (tps) rec.tps = {
              enter: tps.enter, send: tps.send,
              floor: tps.floor, window: tps.window, slot: tps.slot, recheck: tps.recheck, total: tps.total
            };
          } catch (e) {}
        }
      }, { once: true });
      this.addEventListener('readystatechange', function () {
        if (self.readyState === 2 && rec.tHeaders == null) rec.tHeaders = round(pnow());
      });
      this.addEventListener('loadend', function () {
        var probeStart = pnow();
        rec.t1 = round(probeStart); rec.w1 = wall();
        if (rec.tStart == null) { rec.tStart = rec.t0; rec.wStart = rec.w0; }
        rec.status = self.status || 0;
        var text = '';
        try {
          if (self.responseType === '' || self.responseType === 'text') text = self.responseText || '';
          else if (self.responseType === 'json' && self.response) text = JSON.stringify(self.response);
        } catch (e) {}
        rec.respLen = text.length;
        parseBody(text, rec);
        rec.penaltyHits = penaltyFor(rec);
        rec.t2 = round(pnow()); rec.w2 = wall();
        finishReq(rec);
        rec.probeMs = round(pnow() - probeStart);
      });
      try {
        return oSend.apply(this, arguments);
      } catch (e) {
        rec.err = String(e && e.message ? e.message : e);
        rec.t1 = round(pnow()); rec.w1 = wall(); rec.t2 = rec.t1; rec.w2 = rec.w1;
        finishReq(rec);
        throw e;
      }
    };
  }

  function installFetch() {
    if (typeof window.fetch !== 'function') return;
    var oFetch = window.fetch;
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      var c = classify(method, url);
      var rec = {
        kind: 'fetch', cat: c.cat, isTurn: c.isTurn, method: method, url: url,
        pageSeq: page ? page.seq : 0, i: -1,
        t0: round(pnow()), tStart: null, tHeaders: null, t1: null, t2: null,
        w0: wall(), wStart: null, w1: null, w2: null,
        status: 0, err: null, respLen: 0, reqLen: null,
        penaltyHits: [], respKeys: [], ttfb: null, download: null
      };
      rec.tStart = rec.t0; rec.wStart = rec.w0;
      var p = oFetch.apply(this, arguments);
      p.then(function (resp) {
        rec.tHeaders = round(pnow());
        rec.status = resp.status || 0;
        return resp.clone().text().then(function (text) {
          rec.t1 = round(pnow()); rec.w1 = wall();
          rec.respLen = text.length;
          parseBody(text, rec);
          rec.penaltyHits = penaltyFor(rec);
          rec.t2 = round(pnow()); rec.w2 = wall();
          finishReq(rec);
        });
      }).catch(function (err) {
        rec.err = String(err && err.message ? err.message : err);
        rec.t1 = round(pnow()); rec.w1 = wall(); rec.t2 = rec.t1; rec.w2 = rec.w1;
        finishReq(rec);
      });
      return p;
    };
  }

  function installLongtasks() {
    try {
      if (!window.PerformanceObserver) return;
      var po = new PerformanceObserver(function (list) {
        list.getEntries().forEach(function (e) {
          state.longtasks.push({ start: round(e.startTime), duration: round(e.duration) });
          if (state.longtasks.length > MAX_LONGTASKS) state.longtasks.splice(0, state.longtasks.length - MAX_LONGTASKS);
        });
        saveState();
      });
      po.observe({ entryTypes: ['longtask'] });
    } catch (e) {}
  }

  function bindLifecycle() {
    document.addEventListener('DOMContentLoaded', function (e) {
      recordEvent('dcl', { trusted: !!e.isTrusted });
    }, true);
    document.addEventListener('click', function (e) {
      recordEvent('click', { trusted: !!e.isTrusted, target: describeTarget(e.target) });
    }, true);
    document.addEventListener('keydown', function (e) {
      var t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (!document.querySelector('#battle_main, #textlog')) return;
      recordEvent('key', { key: e.key || '', repeat: !!e.repeat, trusted: !!e.isTrusted });
    }, true);
    window.addEventListener('pagehide', function () {
      stopLogWatch();
      if (page) { page.pagehideAt = wall(); saveState(); }
    });
    window.addEventListener('beforeunload', function () {
      if (page) { page.pagehideAt = wall(); saveState(); }
    });
    window.addEventListener('DOMContentLoaded', function () {
      captureNav();
      setTimeout(captureNav, 0);
      ensureHUD();
      renderHUD();
    });
    window.addEventListener('load', function () {
      captureNav();
      setTimeout(captureNav, 50);
      ensureHUD();
      renderHUD();
    });
    window.addEventListener('pageshow', function () {
      if (pageshowHandled) return;
      pageshowHandled = true;
      captureNav();
      ensureHUD();
      renderHUD();
    });
  }

  function computeSummary() {
    var reqs = state.reqs || [];
    var turns = reqs.filter(function (r) { return r.cat === 'turn-post'; });
    var pageGets = reqs.filter(function (r) { return r.cat === 'page-get'; });
    var rtt = [], ttfb = [], download = [], proc = [], react = [], sendInt = [], realInt = [], queue = [];
    var underSend = 0, underReal = 0, under253 = 0;
    turns.forEach(function (r) {
      if (r.t1 != null && r.tStart != null) rtt.push(r.t1 - r.tStart);
      if (r.ttfb != null) ttfb.push(r.ttfb);
      if (r.download != null) download.push(r.download);
      if (r.t2 != null && r.t1 != null) proc.push(r.t2 - r.t1);
      if (r.tStart != null && r.t0 != null) queue.push(r.tStart - r.t0); // t0 = send() entry, tStart = loadstart event
    });
    for (var i = 1; i < reqs.length; i++) {
      if (reqs[i].cat !== 'turn-post' || reqs[i - 1].cat !== 'turn-post') continue;
      if (reqs[i].pageSeq !== reqs[i - 1].pageSeq) continue;
      var a = reqs[i - 1], b = reqs[i];
      var si = b.t0 - a.t0, ri = b.tStart - a.tStart;
      sendInt.push(si); realInt.push(ri);
      if (si < 253) underSend++;
      if (ri < 253) underReal++;
      react.push(b.t0 - a.t1);
    }
    var allNavs = (state.transitions || []).filter(function (t) { return t.type === 'navigation'; });
    var navs = allNavs.filter(function (t) { return t.prevLastTurnEndWall != null; });
    var startupNavs = allNavs.filter(function (t) { return t.prevLastTurnEndWall == null; });
    var allXpages = (state.transitions || []).filter(function (t) { return t.type === 'xhr-page-get'; });
    var completedX = allXpages.filter(function (t) { return t.nextTurnWall != null; });
    var xpages = completedX.filter(function (t) { return !t.interrupted; });
    var interruptedX = completedX.filter(function (t) { return !!t.interrupted; });
    var pendingXpages = allXpages.filter(function (t) { return t.nextTurnWall == null; });
    var startupPage = null, startupFirstTurn = null;
    for (var pi = 0; pi < (state.pages || []).length; pi++) {
      if (state.pages[pi].firstTurn) { startupPage = state.pages[pi]; startupFirstTurn = state.pages[pi].firstTurn; break; }
    }
    var navStats = {
      count: navs.length,
      navToDcl: stats(navs.map(function (t) { return t.nav && t.nav.dcl; })),
      navToLoad: stats(navs.map(function (t) { return t.nav && t.nav.load; })),
      navTtfb: stats(navs.map(function (t) { return t.nav && t.nav.ttfb; })),
      pagehideToNavStart: stats(navs.map(function (t) { return t.pagehideToNavStart; })),
      prevTurnEndToNavStart: stats(navs.map(function (t) { return t.prevTurnEndToNavStart; })),
      firstTurnAfterDcl: stats(navs.map(function (t) { return t.firstTurnAfterDcl; })),
      firstTurnAfterLoad: stats(navs.map(function (t) { return t.firstTurnAfterLoad; })),
      totalPrevTurnEndToFirstTurn: stats(navs.map(function (t) { return t.totalPrevTurnEndToFirstTurn; }))
    };
    var xpageStats = {
      count: xpages.length,
      pageGetRtt: stats(xpages.map(function (t) { return t.pageGetRtt; })),
      pageGetTtfb: stats(xpages.map(function (t) { return t.pageGetTtfb; })),
      gapPageGetToNextTurn: stats(xpages.map(function (t) { return t.gapPageGetToNextTurn; })),
      totalPrevTurnEndToNextTurn: stats(xpages.map(function (t) { return t.totalPrevTurnEndToNextTurn; })),
      gapPageGetToDcl: stats(xpages.map(function (t) { return t.gapPageGetToDcl; })),
      gapPageGetToFirstClick: stats(xpages.map(function (t) { return t.gapPageGetToFirstClick; })),
      gapPageGetToFirstKey: stats(xpages.map(function (t) { return t.gapPageGetToFirstKey; })),
      gapPageGetToFirstLog: stats(xpages.map(function (t) { return t.gapPageGetToFirstLog; })),
      gapDclToNextTurn: stats(xpages.map(function (t) { return t.gapDclToNextTurn; })),
      gapFirstClickToNextTurn: stats(xpages.map(function (t) { return t.gapFirstClickToNextTurn; })),
      gapFirstKeyToNextTurn: stats(xpages.map(function (t) { return t.gapFirstKeyToNextTurn; })),
      gapFirstLogToNextTurn: stats(xpages.map(function (t) { return t.gapFirstLogToNextTurn; })),
      dclSeen: xpages.filter(function (t) { return t.firstDclWall != null; }).length,
      clickSeen: xpages.filter(function (t) { return t.firstClickWall != null; }).length,
      keySeen: xpages.filter(function (t) { return t.firstKeyWall != null; }).length,
      logSeen: xpages.filter(function (t) { return t.firstLogWall != null; }).length,
      pending: pendingXpages.length,
      interrupted: interruptedX.length,
      interruptedGap: stats(interruptedX.map(function (t) { return t.gapPageGetToNextTurn; })),
      interruptedTotal: stats(interruptedX.map(function (t) { return t.totalPrevTurnEndToNextTurn; }))
    };
    var startup = {
      pageUrl: startupPage ? startupPage.url : null,
      firstTurnAfterNavStart: startupPage && startupFirstTurn ? round(startupFirstTurn.wall - startupPage.timeOrigin) : null,
      firstTurnAfterDcl: startupPage && startupFirstTurn && startupPage.nav && startupPage.nav.dcl != null ? round(startupFirstTurn.wall - (startupPage.timeOrigin + startupPage.nav.dcl)) : null,
      firstTurnAfterLoad: startupPage && startupFirstTurn && startupPage.nav && startupPage.nav.load != null ? round(startupFirstTurn.wall - (startupPage.timeOrigin + startupPage.nav.load)) : null,
      startupNavTransitions: startupNavs.length,
      startupNavFirstTurnAfterLoad: stats(startupNavs.map(function (t) { return t.firstTurnAfterLoad; }))
    };
    var keyFreq = {};
    reqs.forEach(function (r) { (r.respKeys || []).forEach(function (k) { keyFreq[k] = (keyFreq[k] || 0) + 1; }); });
    var penaltySeen = [];
    reqs.forEach(function (r) { if (r.penaltyHits && r.penaltyHits.length) penaltySeen.push({ i: r.i, hits: r.penaltyHits }); });
    var byKind = {}; reqs.forEach(function (r) { byKind[r.kind] = (byKind[r.kind] || 0) + 1; });
    return {
      byKind: byKind,
      turns: turns.length,
      pageGets: pageGets.length,
      pageLoads: (state.pages || []).length,
      startup: startup,
      navigationTransitions: navStats,
      xhrPageTransitions: xpageStats,
      netRtt: stats(rtt),
      ttfb: stats(ttfb),
      download: stats(download),
      responseProcess: stats(proc),
      probeCost: stats(turns.map(function (r) { return r.probeMs; })),
      localReact: stats(react),
      sendToLoadstart: stats(queue), // tStart - t0: send() call -> loadstart event
      tpsWait: stats(turns.map(function (r) { return r.tps ? r.tps.total : null; })),
      tpsFloor: stats(turns.map(function (r) { return r.tps ? r.tps.floor : null; })),
      tpsWindow: stats(turns.map(function (r) { return r.tps ? r.tps.window : null; })),
      tpsSlot: stats(turns.map(function (r) { return r.tps ? r.tps.slot : null; })),
      tpsRecheck: stats(turns.map(function (r) { return r.tps ? r.tps.recheck : null; })),
      tpsCallLag: stats(turns.map(function (r) { return r.tps ? r.tps.enter - r.t0 : null; })),
      loadstartLag: stats(turns.map(function (r) { return r.tps ? r.tStart - r.tps.send : null; })),
      sendInterval: stats(sendInt),
      realSendInterval: stats(realInt),
      under253_send: underSend,
      under253_real: underReal,
      penaltySeen: penaltySeen,
      respKeyFreq: keyFreq,
      longtasks: state.longtasks || []
    };
  }

  function latestTurn() {
    var t = state.reqs.filter(function (r) { return r.cat === 'turn-post'; });
    return t.length ? t[t.length - 1] : null;
  }
  function latestRoundNav() {
    var a = state.transitions.filter(function (t) { return t.type === 'navigation' && t.prevLastTurnEndWall != null; });
    return a.length ? a[a.length - 1] : null;
  }
  function latestCompletedXhrPage() {
    var a = state.transitions.filter(function (t) { return t.type === 'xhr-page-get' && t.nextTurnWall != null && !t.interrupted; });
    return a.length ? a[a.length - 1] : null;
  }

  function loadHudPos() {
    try {
      var p = JSON.parse(localStorage.getItem(HUD_POS_KEY) || 'null');
      if (p && typeof p.left === 'number' && typeof p.top === 'number') return p;
    } catch (e) {}
    return null;
  }

  function saveHudPos() {
    if (!hudHost) return;
    var r = hudHost.getBoundingClientRect();
    try { localStorage.setItem(HUD_POS_KEY, JSON.stringify({ left: Math.round(r.left), top: Math.round(r.top) })); } catch (e) {}
  }

  function clampHudPos(left, top) {
    var r = hudHost.getBoundingClientRect();
    var w = r.width || hudHost.offsetWidth || 180;
    var h = r.height || hudHost.offsetHeight || 70;
    var maxLeft = Math.max(4, window.innerWidth - w - 4);
    var maxTop = Math.max(4, window.innerHeight - h - 4);
    return { left: Math.max(4, Math.min(left, maxLeft)), top: Math.max(4, Math.min(top, maxTop)) };
  }

  function placeHud(left, top) {
    if (!hudHost) return;
    var p = clampHudPos(left, top);
    hudHost.style.left = p.left + 'px';
    hudHost.style.top = p.top + 'px';
    hudHost.style.right = 'auto';
    hudHost.style.bottom = 'auto';
    hudPositioned = true;
  }

  function restoreHudPos() {
    var p = loadHudPos();
    if (p && hudHost) placeHud(p.left, p.top);
  }

  function clampHudToViewport() {
    if (!hudHost || !hudPositioned) return;
    var r = hudHost.getBoundingClientRect();
    placeHud(r.left, r.top);
  }

  function bindHudDrag() {
    if (!hudShadow || hudShadow.__hvlDragBound) return;
    hudShadow.__hvlDragBound = true;
    hudShadow.addEventListener('pointerdown', function (e) {
      if (e.button && e.button !== 0) return;
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('button')) return;
      if (!t.closest('.box, .mini')) return;
      var r = hudHost.getBoundingClientRect();
      hudDrag = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        left: r.left,
        top: r.top,
        moved: false
      };
      e.preventDefault();
    }, { passive: false });

    window.addEventListener('pointermove', function (e) {
      if (!hudDrag || e.pointerId !== hudDrag.id) return;
      var dx = e.clientX - hudDrag.startX;
      var dy = e.clientY - hudDrag.startY;
      if (!hudDrag.moved && Math.abs(dx) + Math.abs(dy) > 4) hudDrag.moved = true;
      if (!hudDrag.moved) return;
      placeHud(hudDrag.left + dx, hudDrag.top + dy);
      e.preventDefault();
    }, { passive: false });

    function endDrag(e) {
      if (!hudDrag || e.pointerId !== hudDrag.id) return;
      var moved = hudDrag.moved;
      hudDrag = null;
      if (moved) {
        hudMovedUntil = Date.now() + 400;
        saveHudPos();
      }
    }
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
  }

  function ensureHUD() {
    if (hudHost || !document.body) return;
    hudHost = document.createElement('div');
    hudHost.id = 'hvl-host';
    hudHost.style.cssText = 'position:fixed;right:8px;bottom:78px;z-index:2147483000;font:11px/1.35 system-ui,sans-serif;touch-action:none;';
    hudShadow = hudHost.attachShadow ? hudHost.attachShadow({ mode: 'open' }) : null;
    if (!hudShadow) return;
    hudShadow.innerHTML = '<style>' +
      '.box{background:rgba(18,18,22,.92);color:#e8e8ea;border:1px solid #555;border-radius:8px;padding:6px 8px;box-shadow:0 3px 12px rgba(0,0,0,.4);max-width:270px;touch-action:none;user-select:none;-webkit-user-select:none}' +
      '.t{font-weight:700;font-size:11px;color:#9ecbff;margin-bottom:2px;display:flex;justify-content:space-between;gap:8px;cursor:grab;touch-action:none}' +
      '.l{white-space:pre-wrap;font:10.5px/1.4 ui-monospace,Consolas,monospace;color:#d6d8e2}' +
      '.b{display:flex;gap:4px;margin-top:4px}' +
      'button{font:10.5px system-ui;padding:2px 7px;border-radius:5px;border:1px solid #666;background:#2c2f3a;color:#fff}' +
      '.mini{background:rgba(18,18,22,.9);color:#9ecbff;border:1px solid #555;border-radius:8px;padding:5px 8px;font:11px system-ui;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}' +
      '</style><div id="wrap"></div>';
    try { hudCollapsed = localStorage.getItem(HUD_COLLAPSED_KEY) === '1'; } catch (e) {}
    document.body.appendChild(hudHost);
    bindHudDrag();
    renderHUD();
    restoreHudPos();
    window.addEventListener('resize', clampHudToViewport);
    window.addEventListener('orientationchange', function () { setTimeout(clampHudToViewport, 150); });
  }

  function setHudCollapsed(on) {
    hudCollapsed = !!on;
    try { localStorage.setItem(HUD_COLLAPSED_KEY, hudCollapsed ? '1' : '0'); } catch (e) {}
    renderHUD();
    setTimeout(clampHudToViewport, 0);
  }

  function renderHUD() {
    if (!hudShadow || !state) return;
    var wrap = hudShadow.getElementById('wrap');
    if (!wrap) return;
    if (hudCollapsed) {
      wrap.innerHTML = '<div class="mini">Late</div>';
      var mini = wrap.firstElementChild;
      if (mini) mini.onclick = function () {
        if (Date.now() < hudMovedUntil) return;
        setHudCollapsed(false);
      };
      return;
    }
    var lt = latestTurn(), ln = latestRoundNav(), lx = latestCompletedXhrPage();
    var s = computeSummary();
    var line = '';
    line += '回合 ' + s.turns + ' · 页 ' + state.pages.length + ' · XHR页 ' + s.pageGets + ' · 导航 ' + s.navigationTransitions.count + '\n';
    if (lt) {
      line += '最近回合 RTT ' + round(lt.t1 - lt.tStart) + ' / TTFB ' + (lt.ttfb == null ? '-' : lt.ttfb) + ' / 反应 ' + (s.localReact.median == null ? '-' : s.localReact.median) + ' / TPS ' + (s.tpsWait.median == null ? '-' : s.tpsWait.median) + ' / 探针 ' + (s.probeCost.median == null ? '-' : s.probeCost.median) + '\n';
      line += 'send ' + round(lt.t0) + ' · real ' + round(lt.tStart) + ' · 间隔 min ' + s.realSendInterval.min + ' / <253 ' + s.under253_real + '\n';
    }
    if (ln) {
      line += '最近整页 导航→DCL ' + (ln.nav && ln.nav.dcl != null ? ln.nav.dcl : '-') + ' · 导航→load ' + (ln.nav && ln.nav.load != null ? ln.nav.load : '-') + '\n';
      line += '上一回合结束→首回合 ' + (ln.totalPrevTurnEndToFirstTurn == null ? '-' : ln.totalPrevTurnEndToFirstTurn) + ' · load→首回合 ' + (ln.firstTurnAfterLoad == null ? '-' : ln.firstTurnAfterLoad);
    } else if (lx) {
      line += '最近XHR换页 RTT ' + lx.pageGetRtt + ' · 页后→下回合 ' + (lx.gapPageGetToNextTurn == null ? '-' : lx.gapPageGetToNextTurn) + ' · 总 ' + (lx.totalPrevTurnEndToNextTurn == null ? '-' : lx.totalPrevTurnEndToNextTurn) + '\n';
      line += '页后→DCL ' + (lx.gapPageGetToDcl == null ? '-' : lx.gapPageGetToDcl) + ' / 首点击 ' + (lx.gapPageGetToFirstClick == null ? '-' : lx.gapPageGetToFirstClick) + ' / DCL→下回合 ' + (lx.gapDclToNextTurn == null ? '-' : lx.gapDclToNextTurn);
    } else {
      line += '等待回合/页面切换…';
    }
    wrap.innerHTML = '<div class="box"><div class="t"><span>HV Latency Lite 1.7.6</span><span id="dot">●</span></div><div class="l" id="txt"></div><div class="b"><button id="exp">导出</button><button id="rst">重置</button><button id="min">—</button></div></div>';
    wrap.querySelector('#txt').textContent = line;
    wrap.querySelector('#exp').onclick = exportNow;
    wrap.querySelector('#min').onclick = function () { setHudCollapsed(true); };
    wrap.querySelector('#rst').onclick = function () {
      if (!confirm('清空本探针的当前抓包会话？')) return;
      resetAll();
    };
    if (hudPositioned) setTimeout(clampHudToViewport, 0);
  }

  function exportNow() {
    if (!state) return;
    var out = {
      version: VERSION,
      ua: navigator.userAgent,
      config: CONFIG,
      sessionId: state.sessionId,
      startedAt: state.startedAt,
      exportedAt: new Date().toISOString(),
      reqs: state.reqs,
      pages: state.pages,
      transitions: state.transitions,
      events: state.events,
      longtasks: state.longtasks,
      summary: computeSummary()
    };
    var blob = new Blob([JSON.stringify(out, null, 0)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'hv-latency-lite-' + Date.now() + '.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
  }

  function resetAll() {
    try { sessionStorage.removeItem(STORE); } catch (e) {}
    state = freshState();
    page = {
      seq: 1, url: location.href, startedAt: wall(),
      timeOrigin: (performance && performance.timeOrigin) || (wall() - pnow()),
      pagehideAt: null, nav: null, firstTurn: null
    };
    state.pages.push(page);
    prevInfo = null;
    navTransition = null;
    xhrTransitions = [];
    lastPageGetReq = null;
    lastPageGetTr = null;
    stopLogWatch();
    navCaptured = false;
    saveState();
    captureNav();
    renderHUD();
  }

  window.__hvLatencyLite = {
    version: VERSION,
    getState: function () { return JSON.parse(JSON.stringify(state)); },
    summary: computeSummary,
    exportData: function () { return JSON.parse(JSON.stringify({ version: VERSION, reqs: state.reqs, pages: state.pages, transitions: state.transitions, events: state.events, summary: computeSummary() })); },
    exportNow: exportNow,
    reset: resetAll
  };

  initState();
  bindLifecycle();
  installXHR();
  installFetch();
  installLongtasks();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { captureNav(); ensureHUD(); renderHUD(); }, { once: true });
  } else {
    captureNav(); ensureHUD(); renderHUD();
  }
})();
