// ==UserScript==
// @name HV 小马验证码助手 (Assist)
// @namespace hv-pony-assist
// @version 5.15
// @description 在验证码旁给 6 只小马标出模型置信度（绿=很可能，黄=可能）。可选倒计时 N 秒自动提交预测答案（GM 菜单，默认关，合并用户已勾选项）；状态条显示页面倒计时。状态条可点击查看模型输入图；自动保存全部样本，并提供全部样本查看/导出。
// @match *://*.hentaiverse.org/*
// @downloadURL  https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-pony-assist.user.js
// @updateURL    https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-pony-assist.user.js
// @grant GM_xmlhttpRequest
// @grant GM_registerMenuCommand
// @grant GM_getValue
// @grant GM_setValue
// @grant GM_unregisterMenuCommand
// @grant unsafeWindow
// @connect cdn.jsdelivr.net
// @connect raw.githubusercontent.com
// @require https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.0/dist/ort.min.js
// @run-at document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  // ============ 配置 ============
  var MODEL_CONTRACT = '6class-fp32';
  var MODEL_BASES = [
    'https://cdn.jsdelivr.net/gh/elyotlan/pony-model@main/models/',
    'https://raw.githubusercontent.com/elyotlan/pony-model/main/models/'
  ];
  var MODEL_MANIFEST_URLS = MODEL_BASES.map(function (b) { return b + 'model.json'; });
  var MODEL_FALLBACK_TAG = 'v10';
  var MODEL_FALLBACK_FILE = 'model_6class_fp32.onnx';
  var MODEL_TAG = MODEL_FALLBACK_TAG;
  var MODEL_FILE = MODEL_FALLBACK_FILE;
  var MODEL_SHA256 = null;
  var MODEL_URLS = MODEL_BASES.map(function (b) { return b + MODEL_FILE; });
  var MODEL_CACHE_KEY = MODEL_FALLBACK_TAG;
  var sessionTag = MODEL_FALLBACK_TAG;
  var lastModelTag = MODEL_FALLBACK_TAG;
  var sessionUsedFallback = false;
  var sessionManifestResolved = false;
  var sessionModelTags = new WeakMap();
  var CLASSES = ['ts', 'ra', 'fs', 'rd', 'pp', 'aj'];
  var NAMES = { ts: 'Twilight', ra: 'Rarity', fs: 'Fluttershy', rd: 'Rainbow', pp: 'Pinkie', aj: 'Applejack' };
  var TH = { ts: 0.30, ra: 0.15, fs: 0.45, rd: 0.10, pp: 0.55, aj: 0.15 };
  var W = 768, H = 422;
  var MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
  var IDB_NAME = 'hv-pony-model', IDB_STORE = 'files';
  var LEGACY_MISTAKE_STORE = 'mistakes';
  var SAMPLE_STORE = 'samples';
  var MIN_STD = 4.0;        // 低于这个标准差 = 空白图
  var MAX_DIFF = 1.5;       // 两次采样平均差超过这个值 = 还在解码
  var MAX_TRY = 5;          // 最多重试次数

  // ============ 状态 ============
  var session = null;
  var loading = null;
  var lastSrc = '';
  var statusEl = null;
  var canvas = null;
  var ctx = null;
  var busy = false;
  var failSrc = '', failAt = 0;
  var lastProbs = null, lastPred = '', lastPredSrc = '';
  var autoSaveAll = true;
  var AUTO_CFG_KEY = 'hvpony_autosubmit_v1';
  var autoCfg = { enabled: false, remainSec: 1 };
  var autoState = { active: false, src: '', targetRemain: null, deadline: 0, fired: false, note: '' };
  var autoMenuId = null;
  var autoSecMenuId = null;
  var autoSubmitting = false;
  var autoFallbackTimer = null;
  var countdownEl = null;
  var sampleCount = 0;
  var sampleBtn = null;
  var autoSaveMenuId = null;
  var sampleBySrc = {};
  var sampleById = {};
  var sampleIndexReady = false;
  var migrationPromise = null;
  var toolsEl = null;
  var barEl = null;

  function sleep(ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
  }

  function autoInt(v, min, max, def) {
    var n = parseInt(v, 10);
    return (isFinite(n) && n >= min && n <= max) ? n : def;
  }

  function loadAutoCfg() {
    try {
      var v = (typeof GM_getValue === 'function') ? GM_getValue(AUTO_CFG_KEY, null) : null;
      if (v && typeof v === 'object') {
        autoCfg.enabled = !!v.enabled;
        autoCfg.remainSec = autoInt(v.remainSec, 1, 99, 1);
      }
    } catch (e) {}
  }

  function saveAutoCfg() {
    try {
      if (typeof GM_setValue === 'function') GM_setValue(AUTO_CFG_KEY, autoCfg);
    } catch (e) {}
  }

  // ============ IndexedDB 缓存 ============
  function idbOpen() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open(IDB_NAME, 3);
      r.onupgradeneeded = function () {
        var db = r.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
        if (!db.objectStoreNames.contains(SAMPLE_STORE)) db.createObjectStore(SAMPLE_STORE, { keyPath: 'id' });
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function idbGet(key) {
    return idbOpen().then(function (db) {
      return new Promise(function (res) {
        var tx = db.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE).get(key);
        tx.onsuccess = function () { res(tx.result || null); };
        tx.onerror = function () { res(null); };
      });
    }).catch(function () { return null; });
  }
  function idbGetRecord(store, key) {
    return idbOpen().then(function (db) {
      return new Promise(function (res) {
        var tx = db.transaction(store, 'readonly').objectStore(store).get(key);
        tx.onsuccess = function () { res(tx.result || null); };
        tx.onerror = function () { res(null); };
      });
    }).catch(function () { return null; });
  }
  function idbSet(key, buf) {
    return idbOpen().then(function (db) {
      return new Promise(function (res) {
        var tx = db.transaction(IDB_STORE, 'readwrite').objectStore(IDB_STORE);
        tx.put(buf, key);
        tx.onsuccess = function () { res(true); };
        tx.onerror = function () { res(false); };
      });
    }).catch(function () { return false; });
  }

  function idbAll(store) {
    return idbOpen().then(function (db) {
      return new Promise(function (res) {
        var tx = db.transaction(store, 'readonly').objectStore(store).getAll();
        tx.onsuccess = function () { res(tx.result || []); };
        tx.onerror = function () { res([]); };
      });
    }).catch(function () { return []; });
  }
  function idbPut(store, value) {
    return idbOpen().then(function (db) {
      return new Promise(function (res) {
        var req = db.transaction(store, 'readwrite').objectStore(store).put(value);
        req.onsuccess = function () { res(true); };
        req.onerror = function () { res(false); };
      });
    }).catch(function () { return false; });
  }
  function idbKeys(store) {
    return idbOpen().then(function (db) {
      return new Promise(function (res) {
        var tx = db.transaction(store, 'readonly').objectStore(store).getAllKeys();
        tx.onsuccess = function () { res(tx.result || []); };
        tx.onerror = function () { res([]); };
      });
    }).catch(function () { return []; });
  }
  function idbDel(store, key) {
    return idbOpen().then(function (db) {
      return new Promise(function (res) {
        var req = db.transaction(store, 'readwrite').objectStore(store).delete(key);
        req.onsuccess = function () { res(true); };
        req.onerror = function () { res(false); };
      });
    }).catch(function () { return false; });
  }
  function idbClear(store) {
    return idbOpen().then(function (db) {
      return new Promise(function (res) {
        var req = db.transaction(store, 'readwrite').objectStore(store).clear();
        req.onsuccess = function () { res(true); };
        req.onerror = function () { res(false); };
      });
    }).catch(function () { return false; });
  }

  function cleanOldModels() {
    return idbKeys(IDB_STORE).then(function (keys) {
      keys.forEach(function (k) { if (k !== MODEL_CACHE_KEY) idbDel(IDB_STORE, k); });
      if (keys.length > 1) console.log('[hv-pony] 清理旧模型缓存:', keys.filter(function (k) { return k !== MODEL_CACHE_KEY; }));
    });
  }

  // ============ 下载 / 载入模型 ============
  function fetchModel(url) {
    return new Promise(function (res, rej) {
      GM_xmlhttpRequest({
        method: 'GET',
        url: url,
        responseType: 'arraybuffer',
        timeout: 120000,
        onload: function (r) {
          if (r.status >= 200 && r.status < 300 && r.response) res(r.response);
          else rej(new Error('HTTP ' + r.status));
        },
        onerror: function () { rej(new Error('network')); },
        ontimeout: function () { rej(new Error('timeout')); }
      });
    });
  }

  function fetchText(url) {
    return new Promise(function (res, rej) {
      GM_xmlhttpRequest({
        method: 'GET',
        url: url,
        responseType: 'text',
        timeout: 15000,
        onload: function (r) {
          var text = typeof r.response === 'string' ? r.response : r.responseText;
          if (r.status >= 200 && r.status < 300 && typeof text === 'string') res(text);
          else rej(new Error('HTTP ' + r.status));
        },
        onerror: function () { rej(new Error('network')); },
        ontimeout: function () { rej(new Error('timeout')); }
      });
    });
  }

  function validModelManifest(m) {
    return !!(m && typeof m === 'object' &&
      m.contract === MODEL_CONTRACT &&
      typeof m.version === 'string' && /^[a-z0-9][a-z0-9._-]{0,31}$/i.test(m.version) &&
      typeof m.file === 'string' && /^model_[a-z0-9._-]+\.onnx$/i.test(m.file) &&
      typeof m.sha256 === 'string' && /^[0-9a-f]{64}$/i.test(m.sha256) &&
      Array.isArray(m.labels) && m.labels.join(',') === CLASSES.join(','));
  }

  // The stable manifest is the only model URL hard-coded by the userscript.
  // A new compatible weight release only changes model.json + the fixed ONNX file.
  function versionScore(v) {
    var m = /^v?(\d+(?:\.\d+)*)/i.exec(String(v || ''));
    return m ? m[1].split('.').map(Number) : [0];
  }

  function newerVersion(a, b) {
    var x = versionScore(a), y = versionScore(b), n = Math.max(x.length, y.length);
    for (var i = 0; i < n; i++) {
      var d = (x[i] || 0) - (y[i] || 0);
      if (d) return d > 0;
    }
    return false;
  }

  async function resolveModelManifest() {
    var best = null;
    for (var i = 0; i < MODEL_MANIFEST_URLS.length; i++) {
      var url = MODEL_MANIFEST_URLS[i] + '?t=' + Date.now();
      try {
        var m = JSON.parse(await fetchText(url));
        if (!validModelManifest(m)) continue;
        // Compare both mirrors so a stale CDN copy cannot hide a newer raw-GitHub manifest.
        if (!best || newerVersion(m.version, best.tag)) {
          best = {
            tag: m.version,
            file: m.file,
            sha256: m.sha256,
            urls: MODEL_BASES.map(function (b) { return b + m.file; }),
            cacheKey: m.version + '@' + m.sha256.slice(0, 16).toLowerCase()
          };
        }
      } catch (e) { /* try the next mirror */ }
    }
    return best;
  }

  async function verifyModelHash(buf, expected) {
    if (!window.crypto || !crypto.subtle || typeof crypto.subtle.digest !== 'function') return false;
    try {
      var digest = await crypto.subtle.digest('SHA-256', buf);
      var got = Array.from(new Uint8Array(digest)).map(function (x) { return x.toString(16).padStart(2, '0'); }).join('');
      return got === String(expected).toLowerCase();
    } catch (e) { return false; }
  }

  async function loadOldCachedModel(preferredKey) {
    try {
      var keys = await idbKeys(IDB_STORE);
      if (!keys.length) return null;
      keys.sort(function (a, b) {
        return (b === preferredKey) - (a === preferredKey) ||
          (b === MODEL_FALLBACK_TAG) - (a === MODEL_FALLBACK_TAG);
      });
      var buf = await idbGet(keys[0]);
      if (buf) return { buf: buf, key: keys[0] };
    } catch (e) {}
    return null;
  }

  function showInput() {
    if (!canvas) return;
    var url = canvas.toDataURL('image/png');
    var w = window.open();
    if (w) w.document.write('<title>模型输入</title><body style="margin:0;background:#222"><img src="' + url + '" style="width:100%">');
    else setStatus('弹窗被拦截，长按图片可保存', '#c00');
  }

  // 固定悬浮条：不占用谜题面板的任何布局空间；可拖动并记忆位置
  var barGrip = null, barDrag = null, barClampRaf = null;
  var BAR_POS_KEY = 'hvpony.barPosition';

  function barViewport() {
    var v = window.visualViewport;
    return {
      left: v ? v.offsetLeft : 0,
      top: v ? v.offsetTop : 0,
      width: v ? v.width : window.innerWidth,
      height: v ? v.height : window.innerHeight
    };
  }

  function placeBar(left, top) {
    var v = barViewport(), margin = 8;
    var w = barEl.offsetWidth || 0, h = barEl.offsetHeight || 0;
    var maxLeft = v.left + Math.max(margin, v.width - w - margin);
    var maxTop = v.top + Math.max(margin, v.height - h - margin);
    var x = Math.max(v.left + margin, Math.min(maxLeft, left));
    var y = Math.max(v.top + margin, Math.min(maxTop, top));
    barEl.style.left = x + 'px';
    barEl.style.top = y + 'px';
    barEl.style.right = 'auto';
    barEl.style.bottom = 'auto';
    return { left: x, top: y };
  }

  function saveBarPosition(pos) {
    try { localStorage.setItem(BAR_POS_KEY, JSON.stringify(pos)); } catch (e) {}
  }

  function loadBarPosition() {
    try {
      var p = JSON.parse(localStorage.getItem(BAR_POS_KEY) || 'null');
      if (p && isFinite(p.left) && isFinite(p.top)) return placeBar(p.left, p.top);
    } catch (e) {}
    return null;
  }

  function scheduleBarClamp() {
    if (barClampRaf || barDrag) return;
    barClampRaf = requestAnimationFrame(function () {
      barClampRaf = null;
      if (!barEl || !barEl.isConnected || barDrag) return;
      var saved = null;
      try { saved = JSON.parse(localStorage.getItem(BAR_POS_KEY) || 'null'); } catch (e) {}
      if (saved && isFinite(saved.left) && isFinite(saved.top)) placeBar(saved.left, saved.top);
    });
  }

  function bindBarDrag(bar, grip) {
    if (grip.__hvponyBound) return;
    grip.__hvponyBound = true;
    grip.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || e.isPrimary === false || barDrag) return;
      e.preventDefault();
      e.stopPropagation();
      var r = bar.getBoundingClientRect();
      barDrag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        start: { left: r.left, top: r.top },
        latest: null,
        moved: false
      };
      try { grip.setPointerCapture(e.pointerId); } catch (e2) {}
      bar.classList.add('__hv_pony_dragging');
      grip.style.cursor = 'grabbing';
    });
    grip.addEventListener('pointermove', function (e) {
      if (!barDrag || barDrag.id !== e.pointerId) return;
      var dx = e.clientX - barDrag.x, dy = e.clientY - barDrag.y;
      if (!barDrag.moved && Math.hypot(dx, dy) < 4) return;
      e.preventDefault();
      barDrag.moved = true;
      barDrag.latest = placeBar(barDrag.start.left + dx, barDrag.start.top + dy);
    });
    function finish(cancel) {
      if (!barDrag) return;
      var d = barDrag;
      barDrag = null;
      bar.classList.remove('__hv_pony_dragging');
      grip.style.cursor = 'grab';
      if (d.moved && !cancel && d.latest) saveBarPosition(d.latest);
      else if (cancel) placeBar(d.start.left, d.start.top);
      try { if (grip.hasPointerCapture(d.id)) grip.releasePointerCapture(d.id); } catch (e) {}
    }
    grip.addEventListener('pointerup', function (e) { if (barDrag && barDrag.id === e.pointerId) finish(false); });
    grip.addEventListener('pointercancel', function (e) { if (barDrag && barDrag.id === e.pointerId) finish(true); });
    grip.addEventListener('lostpointercapture', function (e) { if (barDrag && barDrag.id === e.pointerId) finish(true); });
    grip.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); });
    window.addEventListener('blur', function () { finish(true); });
    window.addEventListener('resize', scheduleBarClamp);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', scheduleBarClamp);
      window.visualViewport.addEventListener('scroll', scheduleBarClamp);
    }
    if (window.ResizeObserver) {
      try { new ResizeObserver(scheduleBarClamp).observe(bar); } catch (e2) {}
    }
  }

  function ensureGrip(bar) {
    if (barGrip && bar.contains(barGrip)) return barGrip;
    barGrip = document.createElement('div');
    barGrip.id = '__hv_pony_grip';
    barGrip.textContent = '⠿';
    barGrip.title = '拖动状态条';
    barGrip.setAttribute('aria-label', '拖动状态条');
    barGrip.setAttribute('role', 'button');
    barGrip.tabIndex = 0;
    barGrip.style.cssText = 'width:18px;min-width:18px;height:24px;display:flex;align-items:center;justify-content:center;' +
      'cursor:grab;touch-action:none;user-select:none;color:#777;font:16px/1 system-ui,sans-serif;';
    bar.insertBefore(barGrip, bar.firstChild);
    bindBarDrag(bar, barGrip);
    return barGrip;
  }

  function ensureBar() {
    if (barEl && barEl.isConnected) { ensureGrip(barEl); return barEl; }
    barEl = document.createElement('div');
    barEl.id = '__hv_pony_bar';
    var hvm = document.documentElement.classList.contains('hvm');
    var top = hvm ? 'calc(var(--hvm-top, 46px) + 8px)' : '8px';
    barEl.style.cssText = 'position:fixed;left:8px;right:auto;top:' + top + ';bottom:auto;z-index:2147480000;' +
      'display:flex;flex-direction:row;gap:6px;align-items:center;' +
      'background:rgba(250,246,238,.96);border:1px solid #5C0D11;border-radius:8px;' +
      'padding:4px 8px;box-shadow:0 2px 8px rgba(0,0,0,.35);' +
      'font:12px system-ui,sans-serif;color:#333;max-width:92vw;';
    document.body.appendChild(barEl);
    ensureGrip(barEl);
    loadBarPosition();
    return barEl;
  }

  function setStatus(txt, color) {
    if (!statusEl) {
      statusEl = document.createElement('div');
      statusEl.id = '__hv_pony_status';
      statusEl.style.cssText = 'padding:1px 2px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:90vw;';
      statusEl.title = '点击查看模型实际看到的图';
      statusEl.addEventListener('click', function () { showInput(); });
    }
    var bar = ensureBar();
    if (statusEl.parentElement !== bar) bar.appendChild(statusEl);
    statusEl.textContent = txt;
    statusEl.style.color = color || '#333';
    ensureTools();
    scheduleBarClamp();
  }

  function loadSession(force) {
    if (session && !force) return Promise.resolve(session);
    if (loading) return loading;
    loading = (async function () {
      // Resolve into locals first; do not switch the active model until the session is ready.
      var desc = await resolveModelManifest();
      var buf = null, cacheKey = MODEL_FALLBACK_TAG, tag = MODEL_FALLBACK_TAG;
      var file = MODEL_FALLBACK_FILE, sha = null, usedFallback = false, err = null;
      var urls = MODEL_BASES.map(function (b) { return b + MODEL_FALLBACK_FILE; });
      if (desc) {
        tag = desc.tag; file = desc.file; sha = desc.sha256; urls = desc.urls; cacheKey = desc.cacheKey;
        if (!force) {
          buf = await idbGet(cacheKey);
          if (buf && !(await verifyModelHash(buf, sha))) { idbDel(IDB_STORE, cacheKey); buf = null; }
        }
        if (!buf) {
          setStatus(force ? '正在更新模型…' : '发现新模型，下载中…', '#a06000');
          for (var i = 0; i < urls.length; i++) {
            var u = urls[i] + (urls[i].indexOf('?') >= 0 ? '&' : '?') + 'v=' + encodeURIComponent(tag) + '&t=' + Date.now();
            try {
              var got = await fetchModel(u);
              if (!(await verifyModelHash(got, sha))) { err = new Error('模型 SHA-256 不匹配'); continue; }
              buf = got; break;
            } catch (e) { err = e; }
          }
          if (buf) idbSet(cacheKey, buf);
          else {
            var old = await loadOldCachedModel(cacheKey);
            if (old) {
              buf = old.buf; cacheKey = old.key; usedFallback = true;
              if (old.key === MODEL_CACHE_KEY) {
                tag = MODEL_TAG; file = MODEL_FILE; sha = MODEL_SHA256; urls = MODEL_URLS;
              } else {
                tag = String(old.key).split('@')[0]; file = MODEL_FALLBACK_FILE; sha = null;
                urls = MODEL_BASES.map(function (b) { return b + file; });
              }
              console.warn('[hv-pony] 新模型不可用，暂用旧缓存:', old.key);
            }
          }
        }
      } else {
        // No manifest yet (or offline): keep legacy v9 behavior and its old cache key.
        if (!force) buf = await idbGet(cacheKey);
        if (!buf) {
          setStatus(force ? '正在更新模型…' : '首次使用，下载模型中…', '#a06000');
          for (var j = 0; j < urls.length; j++) {
            try { buf = await fetchModel(urls[j] + '?t=' + Date.now()); break; } catch (e) { err = e; }
          }
          if (buf) idbSet(cacheKey, buf);
          else {
            var old2 = await loadOldCachedModel(cacheKey);
            if (old2) {
              buf = old2.buf; cacheKey = old2.key; tag = String(old2.key).split('@')[0]; usedFallback = true;
            }
          }
        }
      }
      if (!buf) throw err || new Error('no model');
      if (typeof ort === 'undefined') throw new Error('onnxruntime 未加载');
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.0/dist/';
      var created = await ort.InferenceSession.create(new Uint8Array(buf), { executionProviders: ['wasm'] });
      // Commit the descriptor and session together.
      sessionModelTags.set(created, tag);
      session = created; sessionTag = tag; lastModelTag = tag; sessionUsedFallback = usedFallback; sessionManifestResolved = !!desc;
      MODEL_TAG = tag; MODEL_FILE = file; MODEL_SHA256 = sha; MODEL_URLS = urls; MODEL_CACHE_KEY = cacheKey;
      cleanOldModels();
      return session;
    })().catch(function (e) { loading = null; throw e; });
    loading.then(function () { loading = null; }, function () {});
    return loading;
  }

  // ============ 取图与采样 ============
  function pickImg() {
    var list = document.querySelectorAll('#riddleimage > img');
    return list.length ? list[list.length - 1] : null;   // 取 DOM 里最后一张（最新插入的）
  }

  function sample(img) {
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      ctx = canvas.getContext('2d', { willReadFrequently: true });
    }
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, 0, 0, W, H);
    var px = ctx.getImageData(0, 0, W, H).data;
    var n = W * H, sum = 0, sum2 = 0;
    for (var i = 0; i < n; i++) {
      var v = (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]) / 3;
      sum += v; sum2 += v * v;
    }
    var mean = sum / n;
    return { data: px, std: Math.sqrt(Math.max(0, sum2 / n - mean * mean)) };
  }

  function meanAbsDiff(a, b) {
    var s = 0, n = a.length / 4;
    for (var i = 0; i < n; i++) {
      s += Math.abs(a[i * 4] - b[i * 4]) + Math.abs(a[i * 4 + 1] - b[i * 4 + 1]) + Math.abs(a[i * 4 + 2] - b[i * 4 + 2]);
    }
    return s / (n * 3);
  }

  // 等图片真正解码完，并且两次采样一致
  async function stableSample(img, src) {
    if (img.decode) {
      try { await img.decode(); } catch (e) { /* 解码失败就走下面的重试 */ }
    }
    if (img.getAttribute('src') !== src) return null;   // 中途换图了
    var a = sample(img);
    if (a.std < MIN_STD) return null;                    // 空白图
    await sleep(120);
    if (img.getAttribute('src') !== src) return null;
    var b = sample(img);
    if (b.std < MIN_STD) return null;
    if (meanAbsDiff(a.data, b.data) > MAX_DIFF) return null;  // 还在渐进细化
    return b;
  }

  // ============ 答案读取 / 差异比较 ============
  function readCheckedBits() {
    var inputs = document.querySelectorAll('input[name="riddleanswer[]"]');
    if (!inputs.length) return '';
    var bits = ['0', '0', '0', '0', '0', '0'];
    inputs.forEach(function (inp) {
      var i = CLASSES.indexOf((inp.value || '').toLowerCase());
      if (i >= 0) bits[i] = inp.checked ? '1' : '0';
    });
    return bits.join('');
  }

  function readAnswer() {
    var out = readCheckedBits();
    return out === '000000' ? '' : out;   // 全空视为还没勾
  }

  function bitDiff(pred, answer) {
    var hard = false, soft = false, detail = [];
    for (var i = 0; i < 6; i++) {
      var p = pred.charAt(i), a = answer.charAt(i);
      if (p === '2') {
        if (a !== '2') { soft = true; detail.push(CLASSES[i] + ':pred2->ans' + a); }
      } else if (p !== a) {
        hard = true; detail.push(CLASSES[i] + ':pred' + p + '->ans' + a);
      }
    }
    return { hard: hard, soft: soft, detail: detail };
  }

  // ============ 样本存储（samples 为唯一数据源） ============
  function fmtTime() {
    var d = new Date();
    function p2(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + '-' + p2(d.getHours()) + p2(d.getMinutes());
  }

  function captureFull() {
    var img = pickImg();
    if (!img || !img.naturalWidth) return null;
    var cv = document.createElement('canvas');
    cv.width = img.naturalWidth;
    cv.height = img.naturalHeight;
    cv.getContext('2d').drawImage(img, 0, 0);
    return cv.toDataURL('image/jpeg', 0.9);
  }

  function escHtml(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function classify(pred, ans) {
    var d = bitDiff(pred, ans);
    return { kind: d.hard ? 'hard' : (d.soft ? 'soft' : 'ok'), diff: d.detail, hard: d.hard, soft: d.soft };
  }

  function kindLabel(k) {
    if (k === 'ok') return '正确';
    if (k === 'hard') return '误判 · hard';
    if (k === 'soft') return '误判 · soft';
    return '未标注';
  }

  function originLabel(src) {
    src = String(src || '');
    return (/alt\.hentaiverse/.test(src) ? 'alt' : '主站') + (/\/isekai\//.test(src) ? ' · 异世界' : '');
  }

  function updateSampleUi() {
    if (sampleBtn) sampleBtn.textContent = '自动存:' + (autoSaveAll ? '开' : '关');
  }

  async function refreshSampleIndex() {
    var all = await idbAll(SAMPLE_STORE);
    sampleBySrc = {};
    sampleById = {};
    sampleCount = all.length;
    all.forEach(function (r) {
      if (r.src) sampleBySrc[r.src] = r;
      if (r.id != null) sampleById[r.id] = r;
    });
    sampleIndexReady = true;
    updateSampleUi();
  }

  async function migrateLegacyMistakes() {
    try { if (localStorage.getItem('hvpony.samplesMigrated') === '1') return; } catch (e) {}
    var old = await idbAll(LEGACY_MISTAKE_STORE);
    if (!old.length) {
      try { localStorage.setItem('hvpony.samplesMigrated', '1'); } catch (e) {}
      return;
    }
    var cur = await idbAll(SAMPLE_STORE);
    var bySrc = {}, byId = {};
    cur.forEach(function (r) { if (r.src) bySrc[r.src] = r; if (r.id != null) byId[r.id] = r; });
    var allOk = true;
    for (var i = 0; i < old.length; i++) {
      var m = old[i];
      if (!m) continue;
      var ans = (m.answer && /^[01]{6}$/.test(m.answer) && m.answer !== '000000') ? m.answer : '';
      var pred = String(m.pred || '');
      var cl = (ans && /^[012]{6}$/.test(pred)) ? classify(pred, ans) : null;
      var kind = cl ? cl.kind : 'unknown';
      var src = m.src || ('legacy-' + m.id);
      var ex = bySrc[src];
      if (ex) {
        if (ans && pred && ex.answer !== ans) {
          ex.answer = ans; ex.pred = pred; ex.probs = m.probs || ex.probs || [];
          ex.kind = kind; ex.diff = cl ? cl.diff : (ex.diff || []); ex.legacy = true;
          var okEx = await idbPut(SAMPLE_STORE, ex);
          if (!okEx) allOk = false;
        }
        continue;
      }
      var rid = m.id;
      if (rid == null || byId[rid]) rid = Date.now() + Math.floor(Math.random() * 100000);
      var rec = {
        id: rid,
        time: m.time || new Date(Number(rid) || Date.now()).toISOString(),
        kind: kind,
        model: 'legacy',
        src: src,
        probs: m.probs || [],
        pred: pred,
        answer: ans,
        diff: cl ? cl.diff : (m.diff || []),
        img: m.img || '',
        legacy: true
      };
      var ok = await idbPut(SAMPLE_STORE, rec);
      if (!ok) { allOk = false; continue; }
      bySrc[src] = rec; byId[rid] = rec;
    }
    if (allOk) {
      await idbClear(LEGACY_MISTAKE_STORE);
      try { localStorage.setItem('hvpony.samplesMigrated', '1'); } catch (e) {}
    }
  }

  async function saveSampleRecord(ans, d) {
    if (!autoSaveAll || !lastPred) return false;
    var img = pickImg();
    if (!img) return false;
    var src = img.getAttribute('src') || '';
    if (!src) return false;
    var dataUrl = captureFull();
    if (!dataUrl) return false;
    var probs = (lastProbs || []).slice();
    var pred = lastPred;
    var modelTag = lastModelTag;
    var kind = d.hard ? 'hard' : (d.soft ? 'soft' : 'ok');
    var detail = d.detail || [];
    if (migrationPromise && !sampleIndexReady) {
      try { await migrationPromise; } catch (e) {}
    }
    var ex = sampleBySrc[src];
    if (ex) {
      var latest = await idbGetRecord(SAMPLE_STORE, ex.id);
      if (latest) ex = latest;
      else { delete sampleBySrc[src]; ex = null; }
    }
    if (ex) {
      ex.answer = ans;
      ex.pred = pred;
      ex.probs = probs;
      ex.kind = kind;
      ex.diff = detail;
      ex.model = modelTag;
      ex.img = dataUrl;
      ex.updatedAt = new Date().toISOString();
      var okUp = await idbPut(SAMPLE_STORE, ex);
      if (okUp) { sampleBySrc[src] = ex; sampleById[ex.id] = ex; }
      return okUp;
    }
    var rec = {
      id: Date.now(),
      time: new Date().toISOString(),
      kind: kind,
      model: modelTag,
      src: src,
      probs: probs,
      pred: pred,
      answer: ans,
      diff: detail,
      img: dataUrl
    };
    var okNew = await idbPut(SAMPLE_STORE, rec);
    if (okNew) {
      sampleBySrc[src] = rec;
      sampleById[rec.id] = rec;
      sampleCount++;
      updateSampleUi();
    }
    return okNew;
  }

  async function exportSamples() {
    if (migrationPromise) { try { await migrationPromise; } catch (e) {} }
    var all = await idbAll(SAMPLE_STORE);
    if (!all.length) { setStatus('还没有保存过样本', '#c00'); return; }
    all.sort(function (a, b) { return a.id - b.id; });
    var blob = new Blob([JSON.stringify({ version: 1, model: sessionTag, exportedAt: new Date().toISOString(), cases: all }, null, 0)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'pony-samples-' + fmtTime() + '.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    setStatus('已导出全部样本：' + all.length + ' 张', '#2c7');
  }

  async function clearSamples() {
    if (migrationPromise) { try { await migrationPromise; } catch (e) {} }
    var all = await idbAll(SAMPLE_STORE);
    if (!all.length) { setStatus('还没有保存过样本', '#c00'); return; }
    if (!window.confirm('确定清空 ' + all.length + ' 条全部样本？\n\n此操作不可恢复，建议先「导出全部样本」。')) return;
    if (!window.confirm('再次确认：真的要清空这 ' + all.length + ' 条吗？')) return;
    await idbClear(SAMPLE_STORE);
    sampleBySrc = {};
    sampleById = {};
    sampleCount = 0;
    updateSampleUi();
    setStatus('已清空全部样本', '#2c7');
  }

  function toggleAutoSaveAll() {
    autoSaveAll = !autoSaveAll;
    try { localStorage.setItem('hvpony.autosaveall', autoSaveAll ? '1' : '0'); } catch (e) {}
    updateSampleUi();
    registerAutoSaveMenu();
    setStatus('自动存全部样本：' + (autoSaveAll ? '开' : '关'), '#2c7');
  }

  // ============ 查看全部样本 ============
  async function viewSamples() {
    if (migrationPromise) { try { await migrationPromise; } catch (e) {} }
    var all = await idbAll(SAMPLE_STORE);
    if (!all.length) { setStatus('还没有保存过样本', '#c00'); return; }
    all.sort(function (a, b) { return b.id - a.id; });
    var nOk = 0, nBad = 0;
    all.forEach(function (c) {
      if (c.kind === 'ok') nOk++;
      else if (c.kind === 'hard' || c.kind === 'soft') nBad++;
    });
    var html = '<!doctype html><meta charset="utf-8"><title>全部样本 ' + all.length + ' 条</title>' +
      '<style>body{margin:0;background:#1b1b1f;color:#e8e8ea;font:13px system-ui,sans-serif}' +
      'h2{padding:10px 12px;margin:0;border-bottom:1px solid #333}' +
      '.filters{display:flex;gap:6px;flex-wrap:wrap;padding:8px 12px;border-bottom:1px solid #2a2a30;position:sticky;top:0;background:#1b1b1f;z-index:5}' +
      '.fbtn{font:13px system-ui;padding:5px 10px;border-radius:6px;border:1px solid #555;background:#2e2e36;color:#e8e8ea;cursor:pointer}' +
      '.fbtn.on{background:#4a4a94;border-color:#7c7cff;color:#fff}' +
      '.fbtn b{font-weight:700;margin-left:2px}' +
      '.c{padding:10px 12px;border-bottom:1px solid #2a2a30}' +
      '.c img{width:100%;max-width:900px;display:block;border-radius:6px;margin-top:6px}' +
      '.m{color:#9a9aa2;margin:4px 0;line-height:1.6}' +
      '.badge{display:inline-block;padding:1px 7px;border-radius:6px;font-weight:700;font-size:11px}' +
      '.bk-ok{background:#1d4d35;color:#8ff0b5}.bk-hard{background:#5a2020;color:#ffb4b4}.bk-soft{background:#5a4c18;color:#ffe27a}.bk-unknown{background:#333846;color:#c4c9dc}' +
      '.ed{display:flex;gap:10px;flex-wrap:wrap;margin:6px 0}' +
      '.ed label{display:flex;align-items:center;gap:4px;background:#26262c;padding:4px 8px;border-radius:6px}' +
      '.ed input{width:18px;height:18px}' +
      'button{font:13px system-ui;padding:5px 12px;border-radius:6px;border:1px solid #555;background:#2e2e36;color:#e8e8ea}' +
      '.msg{color:#4cd07d;margin-left:8px}</style>' +
      '<h2>全部样本 ' + all.length + ' 条（最新在上）· 改完点保存</h2>' +
      '<div class="filters">' +
        '<button class="fbtn on" data-f="all">全部 <b id="n-all">' + all.length + '</b></button>' +
        '<button class="fbtn" data-f="ok">正确 (ok) <b id="n-ok">' + nOk + '</b></button>' +
        '<button class="fbtn" data-f="bad">误判 (hard+soft) <b id="n-bad">' + nBad + '</b></button>' +
      '</div>';
    all.forEach(function (c) {
      var k = (c.kind === 'ok' || c.kind === 'hard' || c.kind === 'soft') ? c.kind : 'unknown';
      var probs = (c.probs || []).map(function (p, i) {
        return ['ts', 'ra', 'fs', 'rd', 'pp', 'aj'][i] + ' ' + Number(p).toFixed(2);
      }).join(' · ');
      var predBits = String(c.pred || '').split('').map(function (v, i) {
        return ['ts', 'ra', 'fs', 'rd', 'pp', 'aj'][i] + (v === '2' ? '?' : v === '1' ? '✓' : '✗');
      }).join(' ');
      var ans = (c.answer && /^[01]{6}$/.test(c.answer)) ? c.answer : String(c.pred || '000000').replace(/2/g, '1');
      var boxes = ['ts', 'ra', 'fs', 'rd', 'pp', 'aj'].map(function (key, i) {
        return '<label><input type="checkbox" value="' + key + '"' + (ans.charAt(i) === '1' ? ' checked' : '') + '>' + key + '</label>';
      }).join('');
      var when = c.time ? new Date(c.time).toLocaleString() : new Date(Number(c.id) || Date.now()).toLocaleString();
      var origin = originLabel(c.src);
      var model = escHtml(c.model || 'legacy');
      html += '<div class="c" id="c' + c.id + '" data-kind="' + k + '">' +
        '<div class="m">' + escHtml(when) + ' · ' + escHtml(origin) + ' · 模型 ' + model +
        ' · <span class="badge bk-' + k + '" id="k' + c.id + '">' + kindLabel(k) + '</span>' +
        '<br>模型：' + predBits +
        '<br><span style="color:#6a6a75">' + probs + '</span>' +
        (c.diff && c.diff.length ? '<br>差异：' + escHtml(c.diff.join(' · ')) : '') + '</div>' +
        '<div class="ed">' + boxes + '</div>' +
        '<div><button onclick="saveCase(' + c.id + ')">保存</button> ' +
        '<button onclick="delCase(' + c.id + ')">删除</button><span class="msg" id="m' + c.id + '"></span></div>' +
        (c.img ? '<img src="' + c.img + '">' : '') + '</div>';
    });
    html += '<scr' + 'ipt>' +
      'var CL=["ts","ra","fs","rd","pp","aj"], current="all";' +
      'function openDB(){return new Promise(function(res,rej){var r=indexedDB.open("hv-pony-model");r.onsuccess=function(){res(r.result);};r.onerror=function(){rej(r.error);};});}' +
      'function readBits(id){var box=document.getElementById("c"+id);var b=CL.map(function(k){var e=box.querySelector("input[value="+JSON.stringify(k)+"]");return e&&e.checked?"1":"0";});return b.join("");}' +
      'function diffOf(pred,ans){var hard=false,soft=false,detail=[];for(var i=0;i<6;i++){var p=pred.charAt(i),a=ans.charAt(i);if(p==="2"){if(a!=="2"){soft=true;detail.push(CL[i]+":pred2->ans"+a);}}else if(p!==a){hard=true;detail.push(CL[i]+":pred"+p+"->ans"+a);}}return {hard:hard,soft:soft,detail:detail};}' +
      'function kindOf(pred,ans){var d=diffOf(pred,ans);return d.hard?"hard":(d.soft?"soft":"ok");}' +
      'function labelOf(k){return k==="ok"?"正确":(k==="hard"?"误判 · hard":(k==="soft"?"误判 · soft":"未标注"));}' +
      'function refreshCounts(){var cards=document.querySelectorAll(".c");var a=cards.length,ok=0,bad=0;cards.forEach(function(el){var k=el.dataset.kind;if(k==="ok")ok++;else if(k==="hard"||k==="soft")bad++;});document.getElementById("n-all").textContent=a;document.getElementById("n-ok").textContent=ok;document.getElementById("n-bad").textContent=bad;}' +
      'function applyFilter(f){current=f;document.querySelectorAll(".fbtn").forEach(function(b){b.classList.toggle("on",b.dataset.f===f);});document.querySelectorAll(".c").forEach(function(el){var k=el.dataset.kind;var show=f==="all"||(f==="ok"&&k==="ok")||(f==="bad"&&(k==="hard"||k==="soft"));el.style.display=show?"":"none";});}' +
      'function saveCase(id){var ans=readBits(id);openDB().then(function(db){return new Promise(function(res){var t=db.transaction("samples","readwrite").objectStore("samples").get(id);t.onsuccess=function(){var rec=t.result;if(!rec){res(null);return;}var d=diffOf(rec.pred||"",ans);rec.answer=ans;rec.kind=d.hard?"hard":(d.soft?"soft":"ok");rec.diff=d.detail;var p=db.transaction("samples","readwrite").objectStore("samples").put(rec);p.onsuccess=function(){res(rec.kind);};p.onerror=function(){res(null);};};});}).then(function(k){if(!k)return;var card=document.getElementById("c"+id);if(card)card.dataset.kind=k;var kb=document.getElementById("k"+id);if(kb){kb.className="badge bk-"+k;kb.textContent=labelOf(k);}document.getElementById("m"+id).textContent="已保存（"+labelOf(k)+"）";refreshCounts();applyFilter(current);});}' +
      'function delCase(id){if(!confirm("删除这条记录？"))return;openDB().then(function(db){var t=db.transaction("samples","readwrite").objectStore("samples").delete(id);t.onsuccess=function(){var e=document.getElementById("c"+id);if(e)e.remove();refreshCounts();applyFilter(current);};});}' +
      'document.querySelectorAll(".fbtn").forEach(function(b){b.addEventListener("click",function(){applyFilter(b.dataset.f);});});' +
      'refreshCounts();applyFilter("all");' +
      '</scr' + 'ipt>';
    var objUrl = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    window.open(objUrl, '_blank');
    setTimeout(function () { URL.revokeObjectURL(objUrl); }, 60000);
  }

  async function updateModel() {
    setStatus('正在更新模型…', '#a06000');
    try {
      if (loading) { try { await loading; } catch (e) {} }
      await loadSession(true);                 // bypass cache and verify fresh bytes first
      if (!sessionManifestResolved) {
        setStatus('未获取到模型清单，暂用兼容通道（' + sessionTag + '）', '#a06000');
        return;
      }
      if (sessionUsedFallback) {
        setStatus('未找到可用的新模型，继续使用旧缓存（' + sessionTag + '）', '#a06000');
        return;
      }
      lastSrc = '';                            // 允许当前这张图重新识别
      if (pickImg()) run();
      setStatus('模型已更新（' + sessionTag + '）', '#2c7');
    } catch (e) {
      setStatus('模型更新失败：' + (e && e.message ? e.message : e), '#c00');
    }
  }

  function registerAutoSaveMenu() {
    if (typeof GM_registerMenuCommand !== 'function') return;
    if (autoSaveMenuId !== null && typeof GM_unregisterMenuCommand === 'function') {
      try { GM_unregisterMenuCommand(autoSaveMenuId); } catch (e) {}
    }
    autoSaveMenuId = GM_registerMenuCommand('自动存全部样本：' + (autoSaveAll ? '开' : '关'), function () {
      toggleAutoSaveAll();
    });
  }

  function registerMenu() {
    if (typeof GM_registerMenuCommand !== 'function') return;
    GM_registerMenuCommand('查看全部样本', function () { viewSamples(); });
    GM_registerMenuCommand('导出全部样本', function () { exportSamples(); });
    GM_registerMenuCommand('清空全部样本', function () { clearSamples(); });
    GM_registerMenuCommand('更新模型', function () { updateModel(); });
    registerAutoSaveMenu();
    registerAutoMenu();
  }

  function ensureTools() {
    if (toolsEl && toolsEl.isConnected) return;
    toolsEl = document.createElement('div');
    toolsEl.id = '__hv_pony_tools';
    toolsEl.style.cssText = 'display:flex;gap:6px;align-items:center;';
    var mk = function (txt, fn) {
      var b = document.createElement('button');
      b.textContent = txt;
      b.style.cssText = 'font:12px system-ui,sans-serif;padding:3px 10px;border-radius:6px;border:1px solid #999;background:#fff;color:#333;';
      b.addEventListener('click', fn);
      toolsEl.appendChild(b);
      return b;
    };
    sampleBtn = mk('自动存:开', function () { toggleAutoSaveAll(); });
    updateSampleUi();
    ensureBar().appendChild(toolsEl);
  }

  // ============ 标注 ============
  function clearMarks() {
    document.querySelectorAll('.__hv_pony_badge').forEach(function (b) { b.remove(); });
    document.querySelectorAll('label.__hv_pony_label').forEach(function (l) {
      l.classList.remove('__hv_pony_label');
      l.style.outline = '';
      l.style.outlineOffset = '';
    });
  }

  function mark(probs) {
    var inputs = document.querySelectorAll('input[name="riddleanswer[]"]');
    inputs.forEach(function (inp) {
      var key = (inp.value || '').toLowerCase();
      var idx = CLASSES.indexOf(key);
      var label = inp.closest('label') || inp.parentElement;
      if (idx < 0 || !label) return;
      var p = probs[idx];
      var th = TH[key];
      var color = null;
      if (p >= Math.max(th, 0.5)) color = '#2ecc71';        // 高置信：绿
      else if (p >= th) color = '#f1c40f';                   // 过阈值但没把握：黄
      if (!color) return;
      label.classList.add('__hv_pony_label');
      label.style.outline = '2px solid ' + color;
      label.style.outlineOffset = '2px';
      var badge = document.createElement('span');
      badge.className = '__hv_pony_badge';
      badge.textContent = (p * 100).toFixed(0) + '%';
      badge.style.cssText = 'display:inline-block;margin-left:6px;padding:1px 6px;border-radius:8px;' +
        'background:' + color + ';color:#000;font:11px/1.4 system-ui,sans-serif;font-weight:600;' +
        'vertical-align:middle;';
      // 放到 label 外面，避免压住名字
      (label.parentElement || label).appendChild(badge);
    });
  }

  // ============ 倒计时自动提交 ============
  function readRiddleCountdown() {
    var counter = document.getElementById('riddlecounter');
    if (!counter) return null;
    var els = counter.querySelectorAll('div');
    var glyphs = 0;
    var digits = [];
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var bg = '';
      try { bg = (getComputedStyle(el).backgroundImage || '') + ' ' + (el.style.backgroundImage || ''); } catch (e) {}
      if (!/12b\.png/i.test(bg)) continue;
      glyphs++;
      var pos = el.style.backgroundPosition || '';
      if (!pos) { try { pos = getComputedStyle(el).backgroundPosition || ''; } catch (e) {} }
      var m = pos.match(/(-?\d+(?:\.\d+)?)px\s+(-?\d+(?:\.\d+)?)px/);
      if (!m) continue;
      var y = parseFloat(m[2]);
      if (Math.abs(y % 12) > 0.01) continue;
      var d = Math.round(-y / 12) || 0;   // 归一化 0 的 -0
      if (d < 0 || d > 9) continue;
      digits.push(d);
    }
    if (glyphs === 1 && digits.length === 1) return digits[0];   // 个位数时游戏只渲染一个数字格（0~9）
    if (glyphs !== 2 || digits.length !== 2) return null;        // 两位不校验 0~30（也可能是 60）
    digits.reverse();                                             // float:right，DOM 顺序与视觉相反
    return digits[0] * 10 + digits[1];
  }

  // 游戏自己用 end_time - Date.now()/1000 - time_skew 算倒计时；time_skew 已经补偿本机时钟偏差。
  function readRiddleEndTime() {
    var w = null;
    try {
      w = (typeof unsafeWindow !== 'undefined' && unsafeWindow) ? unsafeWindow : window;
    } catch (e) { return null; }
    if (!w || w.end_time == null || w.time_skew == null) return null;
    var end = Number(w.end_time);
    var skew = Number(w.time_skew);
    if (!isFinite(end) || !isFinite(skew)) return null;
    var deadline = (end - skew) * 1000;
    var remaining = Math.ceil((deadline - Date.now()) / 1000);
    if (!isFinite(deadline) || !isFinite(remaining) || remaining < 0 || remaining > 600) return null;
    return { deadline: deadline, remaining: Math.max(0, remaining) };
  }

  function readRiddleTimer() {
    var endInfo = readRiddleEndTime();
    if (endInfo) return { remaining: endInfo.remaining, deadline: endInfo.deadline, source: 'end_time' };
    var remaining = readRiddleCountdown();
    if (remaining !== null) return { remaining: remaining, deadline: null, source: 'counter' };
    return { remaining: null, deadline: null, source: '' };
  }

  function ensureCountdownEl() {
    var bar = ensureBar();
    if (countdownEl && countdownEl.isConnected) return countdownEl;
    countdownEl = document.createElement('div');
    countdownEl.id = '__hv_pony_countdown';
    countdownEl.style.cssText = 'padding:1px 5px;border-radius:4px;border:1px solid #9ecbff;background:#eef4ff;color:#204a87;font:11px/1.5 ui-monospace,Consolas,monospace;white-space:nowrap;';
    countdownEl.title = '小马倒计时';
    var first = bar.firstChild;
    bar.insertBefore(countdownEl, first ? first.nextSibling : null);
    return countdownEl;
  }

  function updateCountdownChip(remaining, suffix, source) {
    var riddle = document.getElementById('riddlemaster') || document.getElementById('riddleform');
    if (!riddle) {
      if (countdownEl) countdownEl.style.display = 'none';
      return;
    }
    var el = ensureCountdownEl();
    if (el.style.display !== '') el.style.display = '';
    var txt;
    if (remaining == null) {
      txt = '倒计时 未读到' + (suffix || '');
      el.style.background = '#fff4e0'; el.style.borderColor = '#e0b060'; el.style.color = '#8a5a00';
      el.title = '页面 end_time 与 #riddlecounter 均未读到可用倒计时' + (autoCfg.enabled ? '；自动提交会等倒计时可用后再计时' : '');
    } else {
      txt = '倒计时 ' + remaining + 's' + (suffix || '');
      el.style.background = '#eef8ee'; el.style.borderColor = '#8ccf8c'; el.style.color = '#1c6b1c';
      el.title = (source === 'end_time' ? '由页面 end_time 计算' : '从 #riddlecounter 读取') + '：' + remaining + ' 秒' +
        (autoCfg.enabled ? '；剩余 ' + autoCfg.remainSec + ' 秒时自动提交' : '');
    }
    if (el.textContent !== txt) el.textContent = txt;   // 防止 MutationObserver 死循环
  }

  function autoClearTimer() {
    if (autoFallbackTimer) { clearTimeout(autoFallbackTimer); autoFallbackTimer = null; }
  }

  function autoResetState() {
    autoClearTimer();
    autoState = { active: false, src: '', targetRemain: null, deadline: 0, fired: false, note: '' };
  }

  function autoScheduleFallback() {
    autoClearTimer();
    if (!autoState.active || autoState.fired || !autoCfg.enabled || !(autoState.deadline > 0)) return;
    var delay = Math.max(0, autoState.deadline - Date.now());
    autoFallbackTimer = setTimeout(function () { autoFallbackTimer = null; autoTick(); }, delay + 20);
  }

  function autoApplyTimer(timer) {
    if (!autoState.active || autoState.fired) return;
    if (timer && timer.deadline != null) {
      // end_time 是绝对截止时刻：直接算出“剩余 N 秒”对应的本机时间点。
      autoState.targetRemain = autoCfg.remainSec;
      var deadline = timer.deadline - autoCfg.remainSec * 1000;
      if (autoState.deadline !== deadline) {
        autoState.deadline = deadline;
        autoScheduleFallback();
      }
      return;
    }
    if (autoState.targetRemain !== null || !timer || timer.remaining == null) return;
    // end_time 读不到时的数字兜底：从首次可读的剩余秒数估算触发时刻。
    autoState.targetRemain = autoCfg.remainSec;
    autoState.deadline = Date.now() + Math.max(0, timer.remaining - autoCfg.remainSec) * 1000;
    autoScheduleFallback();
  }

  function autoArm(src) {
    autoClearTimer();
    autoState = { active: true, src: src || '', targetRemain: null, deadline: 0, fired: false, note: '' };
  }

  function tryAutoSubmit(reason) {
    if (!autoCfg.enabled || autoState.fired) return;
    var riddle = document.getElementById('riddlemaster') || document.getElementById('riddleform');
    if (!riddle) { autoResetState(); return; }
    var img = pickImg();
    var src = img ? (img.getAttribute('src') || '') : '';
    var timer = readRiddleTimer();
    var remaining = timer.remaining;
    function skip(msg) {
      autoState.fired = true;
      autoState.note = ' · 未提交';
      autoClearTimer();
      setStatus(msg, '#a06000');
      updateCountdownChip(remaining, autoState.note, timer.source);
    }
    if (!lastPred || !lastPredSrc || !src || lastPredSrc !== src) return skip('自动提交：预测未就绪，未自动提交');
    var predBits = String(lastPred).replace(/2/g, '0');
    if (!/^[01]{6}$/.test(predBits)) return skip('自动提交：预测格式异常，未自动提交');
    var userBits = readCheckedBits();
    if (!userBits) return skip('自动提交：未找到答题选项，未自动提交');
    var bits = '';
    for (var i = 0; i < 6; i++) bits += (userBits.charAt(i) === '1' || predBits.charAt(i) === '1') ? '1' : '0';
    if (bits === '000000') return skip('自动提交：预测全 0，未自动提交');
    autoState.fired = true;
    autoState.note = ' · 已提交';
    autoClearTimer();
    autoSubmitting = true;
    var inputs = document.querySelectorAll('input[name="riddleanswer[]"]');
    inputs.forEach(function (inp) {
      var idx = CLASSES.indexOf((inp.value || '').toLowerCase());
      if (idx < 0) return;
      var want = bits.charAt(idx) === '1';
      if (inp.checked !== want) {
        inp.checked = want;
        inp.dispatchEvent(new Event('change', { bubbles: true }));
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    try { if (typeof window.check_submit_button === 'function') window.check_submit_button(); } catch (e) {}
    var form = document.getElementById('riddleform');
    var btn = document.getElementById('riddlesubmit');
    try {
      if (btn && !btn.disabled) btn.click();
      else if (form && typeof form.requestSubmit === 'function') form.requestSubmit();
      else if (form) form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      setStatus('自动提交：已提交预测答案' + (reason === 'countdown' ? '（倒计时）' : '（定时兜底）'), '#2c7');
    } catch (e) {
      setStatus('自动提交：提交失败：' + (e && e.message ? e.message : e), '#c00');
    } finally {
      setTimeout(function () { autoSubmitting = false; }, 0);
    }
    updateCountdownChip(remaining, autoState.note, timer.source);
  }

  function autoTick() {
    var riddle = document.getElementById('riddlemaster') || document.getElementById('riddleform');
    if (!riddle) {
      if (autoState.active || autoState.fired || autoState.src) autoResetState();
      updateCountdownChip(null);
      return;
    }
    var timer = readRiddleTimer();
    var remaining = timer.remaining;
    updateCountdownChip(remaining, autoState.note || '', timer.source);
    if (!autoCfg.enabled) return;
    var img = pickImg();
    var src = img ? (img.getAttribute('src') || '') : '';
    if (!autoState.active && !autoState.fired) {
      autoArm(src);
    }
    if (autoState.active && src && !autoState.src) autoState.src = src;
    if ((autoState.active || autoState.fired) && src && autoState.src && src !== autoState.src) {
      autoArm(src);
    }
    if (!autoState.active || autoState.fired) return;
    autoApplyTimer(timer);
    if (remaining != null && autoState.targetRemain !== null && remaining <= autoState.targetRemain) {
      tryAutoSubmit('countdown');
      return;
    }
    if (autoState.deadline > 0 && Date.now() >= autoState.deadline) {
      tryAutoSubmit(timer.deadline != null ? 'countdown' : 'fallback');
    }
  }

  function promptAutoSeconds() {
    var def = autoCfg.remainSec;
    var raw;
    try { raw = window.prompt('倒计时剩余几秒时自动提交预测答案？（1-99，当前 ' + def + ' 秒）', String(def)); } catch (e) { raw = null; }
    if (raw === null) return false;
    raw = String(raw).trim();
    if (raw === '') raw = String(def);
    if (!/^\d+$/.test(raw)) { alert('请输入 1-99 的整数'); return false; }
    var n = parseInt(raw, 10);
    if (!(n >= 1 && n <= 99)) { alert('请输入 1-99 的整数'); return false; }
    autoCfg.remainSec = n;
    saveAutoCfg();
    registerAutoMenu();
    autoResetState();
    autoTick();
    return true;
  }

  function toggleAutoSubmit() {
    autoCfg.enabled = !autoCfg.enabled;
    saveAutoCfg();
    autoResetState();
    registerAutoMenu();
    var riddle = document.getElementById('riddlemaster') || document.getElementById('riddleform');
    if (riddle) {
      setStatus(autoCfg.enabled ? '自动提交已开启：倒计时剩余 ' + autoCfg.remainSec + ' 秒时' : '自动提交已关闭',
        autoCfg.enabled ? '#2c7' : '#666');
    }
    autoTick();
  }

  function registerAutoMenu() {
    if (typeof GM_registerMenuCommand !== 'function') return;
    if (typeof GM_unregisterMenuCommand === 'function') {
      if (autoMenuId !== null) { try { GM_unregisterMenuCommand(autoMenuId); } catch (e) {} }
      if (autoSecMenuId !== null) { try { GM_unregisterMenuCommand(autoSecMenuId); } catch (e) {} }
    }
    autoMenuId = GM_registerMenuCommand('自动提交预测：' + (autoCfg.enabled ? '开' : '关'), function () { toggleAutoSubmit(); });
    autoSecMenuId = GM_registerMenuCommand('自动提交倒计时秒数：' + autoCfg.remainSec + ' 秒（点击修改）', function () { promptAutoSeconds(); });
  }

  // ============ 主流程 ============
  async function run() {
    if (busy) return;
    var img = pickImg();
    if (!img || !img.complete || img.naturalWidth === 0) return;

    var src = img.getAttribute('src') || '';
    if (src === lastSrc) return;
    if (src === failSrc && Date.now() - failAt < 3000) return;   // 失败后 3 秒内不反复重试

    busy = true;
    try {
      setStatus('识别中…', '#666');
      var s = null;
      for (var i = 0; i < MAX_TRY; i++) {
        s = await stableSample(img, src);
        if (s) break;
        await sleep(300);
        setStatus('图片还在解码，重试 ' + (i + 1) + '/' + MAX_TRY + '…', '#a06000');
        if (pickImg() !== img) return;   // 换图了就等下一轮
      }
      if (!s) {
        lastSrc = '';
        failSrc = src; failAt = Date.now();
        setStatus('图片未就绪，稍后重试', '#c00');
        return;
      }
      lastSrc = src;

      var sess = await loadSession();
      var runModelTag = sessionModelTags.get(sess) || sessionTag;
      var x = new Float32Array(3 * W * H);
      for (var k = 0; k < W * H; k++) {
        for (var c = 0; c < 3; c++) {
          x[c * W * H + k] = (s.data[k * 4 + c] / 255 - MEAN[c]) / STD[c];
        }
      }
      var t0 = performance.now();
      var out = await sess.run({ input: new ort.Tensor('float32', x, [1, 3, H, W]) });
      var logits = out.logits.data;
      lastModelTag = runModelTag;
      var probs = Array.prototype.map.call(logits, function (v) { return 1 / (1 + Math.exp(-v)); });
      lastProbs = probs;
      lastPred = CLASSES.map(function (c, i) {
        var th = TH[c];
        return probs[i] >= th ? '1' : (probs[i] >= th * 0.6 ? '2' : '0');
      }).join('');
      lastPredSrc = src;
      clearMarks();
      mark(probs);
      var ms = Math.round(performance.now() - t0);
      var hint = CLASSES.map(function (c, i) { return c + ' ' + probs[i].toFixed(2); }).join(' · ');
      setStatus('完成 ' + ms + 'ms · ' + hint, '#2c7');
    } catch (e) {
      lastSrc = '';
      setStatus('识别失败：' + (e && e.message ? e.message : e), '#c00');
    } finally {
      busy = false;
    }
  }

  function check() {
    var riddle = document.getElementById('riddlemaster');
    if (!riddle) {
      if (lastSrc) { clearMarks(); lastSrc = ''; }
      if (barEl) { barEl.remove(); barEl = null; }
      if (statusEl) statusEl.remove();
      updateCountdownChip(null);
      autoTick();
      return;
    }
    // 不能只靠 setInterval(autoTick, 200)：其他脚本清定时器后仍要由 DOM 变化带动刷新。
    autoTick();
    run();
  }

  try {
    var sa = localStorage.getItem('hvpony.autosaveall');
    if (sa === '0') autoSaveAll = false;
  } catch (e) {}
  loadAutoCfg();

  document.addEventListener('submit', function (e) {
    if (!e.target || e.target.id !== 'riddleform') return;
    if (!autoSubmitting) {
      // 用户手动提交：取消这一只的自动提交；记录当前图，换图后仍能重新启用
      autoState.fired = true;
      autoState.note = ' · 已手动提交';
      var mi = pickImg();
      if (mi) autoState.src = mi.getAttribute('src') || autoState.src;
      autoClearTimer();
    }
    var ans = readAnswer();
    if (!ans) return;
    if (!lastPred) return;
    var d = bitDiff(lastPred, ans);
    saveSampleRecord(ans, d).then(function (ok) {
      if (ok && !autoSubmitting) setStatus('已自动存样本（' + (d.hard ? 'hard' : (d.soft ? 'soft' : 'ok')) + '）', '#2c7');
    });
  }, true);

  registerMenu();
  migrationPromise = migrateLegacyMistakes()
    .catch(function (e) { console.warn('[hv-pony] 迁移旧误判失败:', e); })
    .then(refreshSampleIndex)
    .catch(function (e) { console.warn('[hv-pony] 加载样本索引失败:', e); });

  new MutationObserver(function () { check(); }).observe(document.documentElement, { childList: true, subtree: true });
  setInterval(check, 1000);
  setInterval(autoTick, 200);
  document.addEventListener('visibilitychange', function () { autoTick(); });
  check();
  autoTick();
})();
