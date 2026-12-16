// ==UserScript==
// @name HV 小马验证码助手 (Assist)
// @namespace hv-pony-assist
// @version 5.7
// @description 在验证码旁给 6 只小马标出模型置信度（绿=很可能，黄=可能），只提示不提交。状态条可点击查看模型输入图；可自动保存全部验证码样本与选项。
// @match *://*.hentaiverse.org/*
// @downloadURL  https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-pony-assist.user.js
// @updateURL    https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-pony-assist.user.js
// @grant GM_xmlhttpRequest
// @grant GM_registerMenuCommand
// @connect cdn.jsdelivr.net
// @connect raw.githubusercontent.com
// @require https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.0/dist/ort.min.js
// @run-at document-end
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  // ============ 配置 ============
  var MODEL_TAG = 'v6';
  var MODEL_URLS = [
    'https://cdn.jsdelivr.net/gh/elyotlan/pony-model@main/models/model_v6_fp32.onnx',
    'https://raw.githubusercontent.com/elyotlan/pony-model/main/models/model_v6_fp32.onnx'
  ];
  var CLASSES = ['ts', 'ra', 'fs', 'rd', 'pp', 'aj'];
  var NAMES = { ts: 'Twilight', ra: 'Rarity', fs: 'Fluttershy', rd: 'Rainbow', pp: 'Pinkie', aj: 'Applejack' };
  var TH = { ts: 0.30, ra: 0.15, fs: 0.45, rd: 0.10, pp: 0.55, aj: 0.15 };
  var W = 768, H = 422;
  var MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
  var IDB_NAME = 'hv-pony-model', IDB_STORE = 'files';
  var MISTAKE_STORE = 'mistakes';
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
  var lastProbs = null, lastPred = '';
  var lastSavedId = 0;
  var savedSrcs = {};
  var autoSoft = true;
  var autoSaveAll = true;
  var sampleCount = 0;
  var sampleBtn = null;
  var autoSaveMenuId = null;
  var sampleSrcs = {};
  var softMenuId = null;
  var toolsEl = null, saveBtn = null, expBtn = null, mistakeCount = 0;
  var barEl = null;

  function sleep(ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
  }

  // ============ IndexedDB 缓存 ============
  function idbOpen() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open(IDB_NAME, 3);
      r.onupgradeneeded = function () {
        var db = r.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
        if (!db.objectStoreNames.contains(MISTAKE_STORE)) db.createObjectStore(MISTAKE_STORE, { keyPath: 'id' });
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
      keys.forEach(function (k) { if (k !== MODEL_TAG) idbDel(IDB_STORE, k); });
      if (keys.length > 1) console.log('[hv-pony] 清理旧模型缓存:', keys.filter(function (k) { return k !== MODEL_TAG; }));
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
    if (force) { session = null; loading = null; }
    if (session) return Promise.resolve(session);
    if (loading) return loading;
    loading = (async function () {
      var buf = force ? null : await idbGet(MODEL_TAG);
      if (!buf) {
        setStatus(force ? '正在更新模型…' : '首次使用，下载模型中…', '#a06000');
        var err = null;
        for (var i = 0; i < MODEL_URLS.length; i++) {
          // 强制更新时加时间戳，绕过 CDN / 浏览器缓存
          var u = MODEL_URLS[i] + (force ? ((MODEL_URLS[i].indexOf('?') >= 0 ? '&' : '?') + 't=' + Date.now()) : '');
          try { buf = await fetchModel(u); break; } catch (e) { err = e; }
        }
        if (!buf) throw err || new Error('no model');
        idbSet(MODEL_TAG, buf);
      }
      if (typeof ort === 'undefined') throw new Error('onnxruntime 未加载');
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.0/dist/';
      session = await ort.InferenceSession.create(new Uint8Array(buf), { executionProviders: ['wasm'] });
      cleanOldModels();
      return session;
    })().catch(function (e) { loading = null; throw e; });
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
  function readAnswer() {
    var inputs = document.querySelectorAll('input[name="riddleanswer[]"]');
    if (!inputs.length) return '';
    var bits = ['0', '0', '0', '0', '0', '0'];
    inputs.forEach(function (inp) {
      var i = CLASSES.indexOf((inp.value || '').toLowerCase());
      if (i >= 0) bits[i] = inp.checked ? '1' : '0';
    });
    var out = bits.join('');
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

  async function backfillAnswer(id, ans) {
    var all = await idbAll(MISTAKE_STORE);
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === id) {
        if (!all[i].answer) { all[i].answer = ans; idbPut(MISTAKE_STORE, all[i]); }
        return;
      }
    }
  }

  // ============ 误判保存 ============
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

  async function refreshMistakeCount() {
    var all = await idbAll(MISTAKE_STORE);
    mistakeCount = all.length;
    if (expBtn) expBtn.textContent = '导出误判 (' + mistakeCount + ')';
  }

  function updateSampleUi() {
    if (sampleBtn) sampleBtn.textContent = '自动存:' + (autoSaveAll ? '开' : '关');
  }

  async function refreshSampleCount() {
    var all = await idbAll(SAMPLE_STORE);
    sampleCount = all.length;
    all.forEach(function (r) { if (r.src) sampleSrcs[r.src] = 1; });
    updateSampleUi();
  }

  async function saveSampleRecord(ans, d) {
    if (!autoSaveAll || !lastPred) return false;
    var img = pickImg();
    if (!img) return false;
    var src = img.getAttribute('src') || '';
    if (!src || sampleSrcs[src]) return false;
    var dataUrl = captureFull();
    if (!dataUrl) return false;
    sampleSrcs[src] = 1;
    var rec = {
      id: Date.now(),
      time: new Date().toISOString(),
      kind: d && d.hard ? 'hard' : (d && d.soft ? 'soft' : 'ok'),
      model: MODEL_TAG,
      src: src,
      probs: lastProbs,
      pred: lastPred,
      answer: ans,
      diff: d && d.detail ? d.detail : [],
      img: dataUrl
    };
    var ok = await idbPut(SAMPLE_STORE, rec);
    if (!ok) { delete sampleSrcs[src]; return false; }
    sampleCount++;
    updateSampleUi();
    return true;
  }

  async function exportSamples() {
    var all = await idbAll(SAMPLE_STORE);
    if (!all.length) { setStatus('还没有保存过样本', '#c00'); return; }
    all.sort(function (a, b) { return a.id - b.id; });
    var blob = new Blob([JSON.stringify({ version: 1, model: MODEL_TAG, exportedAt: new Date().toISOString(), cases: all }, null, 0)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'pony-samples-' + fmtTime() + '.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    setStatus('已导出全部样本：' + all.length + ' 张', '#2c7');
  }

  async function clearSamples() {
    var all = await idbAll(SAMPLE_STORE);
    if (!all.length) { setStatus('还没有保存过样本', '#c00'); return; }
    if (!window.confirm('确定清空 ' + all.length + ' 条全部样本？\n\n此操作不可恢复，建议先「导出全部样本」。')) return;
    if (!window.confirm('再次确认：真的要清空这 ' + all.length + ' 条吗？')) return;
    await idbClear(SAMPLE_STORE);
    sampleSrcs = {};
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

  async function saveMistake() {
    if (!lastProbs) { setStatus('还没有识别结果，先等识别完成', '#c00'); return; }
    var dataUrl = captureFull();
    if (!dataUrl) { setStatus('取图失败，无法保存', '#c00'); return; }
    var src = (pickImg() || {}).src || '';
    var rec = {
      id: Date.now(),
      time: new Date().toISOString(),
      kind: 'manual',
      src: src,
      probs: lastProbs,
      pred: lastPred,
      answer: readAnswer(),
      diff: [],
      img: dataUrl
    };
    lastSavedId = rec.id;
    if (src) savedSrcs[src] = 1;
    var ok = await idbPut(MISTAKE_STORE, rec);
    await refreshMistakeCount();
    setStatus(ok ? ('已存误判，共 ' + mistakeCount + ' 张') : '保存失败', ok ? '#2c7' : '#c00');
  }

  async function exportMistakes() {
    var all = (await idbAll(MISTAKE_STORE)).filter(function (r) { return r.kind !== 'ok'; });
    if (!all.length) { setStatus('没有需要导出的误判（改对的已自动剔除）', '#c00'); return; }
    var blob = new Blob([JSON.stringify({ version: 1, cases: all })], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'pony-mistakes-' + fmtTime() + '.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  async function viewMistakes() {
    var all = await idbAll(MISTAKE_STORE);
    if (!all.length) { setStatus('还没有存过误判', '#c00'); return; }
    all.sort(function (a, b) { return b.id - a.id; });
    var html = '<!doctype html><meta charset="utf-8"><title>误判 ' + all.length + ' 条</title>' +
      '<style>body{margin:0;background:#1b1b1f;color:#e8e8ea;font:13px system-ui,sans-serif}' +
      'h2{padding:10px 12px;margin:0;border-bottom:1px solid #333}' +
      '.c{padding:10px 12px;border-bottom:1px solid #2a2a30}' +
      '.c img{width:100%;max-width:900px;display:block;border-radius:6px;margin-top:6px}' +
      '.m{color:#9a9aa2;margin:4px 0;line-height:1.6}' +
      '.ed{display:flex;gap:10px;flex-wrap:wrap;margin:6px 0}' +
      '.ed label{display:flex;align-items:center;gap:4px;background:#26262c;padding:4px 8px;border-radius:6px}' +
      '.ed input{width:18px;height:18px}' +
      'button{font:13px system-ui;padding:5px 12px;border-radius:6px;border:1px solid #555;background:#2e2e36;color:#e8e8ea}' +
      '.msg{color:#4cd07d;margin-left:8px}</style>' +
      '<h2>误判 ' + all.length + ' 条（最新在上）· 改完点保存</h2>';
    all.forEach(function (c) {
      var probs = (c.probs || []).map(function (p, i) {
        return ['ts', 'ra', 'fs', 'rd', 'pp', 'aj'][i] + ' ' + p.toFixed(2);
      }).join(' · ');
      var predBits = (c.pred || '').split('').map(function (v, i) {
        return ['ts', 'ra', 'fs', 'rd', 'pp', 'aj'][i] + (v === '2' ? '?' : v === '1' ? '✓' : '✗');
      }).join(' ');
      var ans = c.answer && c.answer.length === 6 ? c.answer : (c.pred || '000000').replace(/2/g, '1');
      var boxes = ['ts', 'ra', 'fs', 'rd', 'pp', 'aj'].map(function (k, i) {
        return '<label><input type="checkbox" value="' + k + '"' + (ans.charAt(i) === '1' ? ' checked' : '') + '>' + k + '</label>';
      }).join('');
      html += '<div class="c" id="c' + c.id + '">' +
        '<div class="m">' + new Date(c.id).toLocaleString() + ' · <b id="k' + c.id + '">' + (c.kind || 'manual') + '</b>' +
        '<br>模型：' + predBits +
        '<br><span style="color:#6a6a75">' + probs + '</span></div>' +
        '<div class="ed">' + boxes + '</div>' +
        '<div><button onclick="saveCase(' + c.id + ')">保存</button> ' +
        '<button onclick="delCase(' + c.id + ')">删除</button><span class="msg" id="m' + c.id + '"></span></div>' +
        '<img src="' + c.img + '"></div>';
    });
    html += '<scr' + 'ipt>' +
      'var CL=["ts","ra","fs","rd","pp","aj"];' +
      'function openDB(){return new Promise(function(res){var r=indexedDB.open("hv-pony-model");r.onsuccess=function(){res(r.result);};});}' +
      'function readBits(id){var box=document.getElementById("c"+id);var b=CL.map(function(k){var e=box.querySelector("input[value="+JSON.stringify(k)+"]");return e&&e.checked?"1":"0";});return b.join("");}' +
      'function kindOf(pred,ans){var hard=false,soft=false;for(var i=0;i<6;i++){var p=pred.charAt(i),a=ans.charAt(i);if(p==="2"){if(a!=="2")soft=true;}else if(p!==a)hard=true;}return hard?"hard":(soft?"soft":"ok");}' +
      'function saveCase(id){var ans=readBits(id);openDB().then(function(db){return new Promise(function(res){var t=db.transaction("mistakes","readwrite").objectStore("mistakes").get(id);t.onsuccess=function(){var rec=t.result;if(!rec){res(null);return;}rec.answer=ans;rec.kind=kindOf(rec.pred||"",ans);var p=db.transaction("mistakes","readwrite").objectStore("mistakes").put(rec);p.onsuccess=function(){res(rec.kind);};};});}).then(function(k){if(k){document.getElementById("k"+id).textContent=k;document.getElementById("m"+id).textContent="已保存（"+k+"）";}});}' +
      'function delCase(id){if(!confirm("删除这条记录？"))return;openDB().then(function(db){var t=db.transaction("mistakes","readwrite").objectStore("mistakes").delete(id);t.onsuccess=function(){var e=document.getElementById("c"+id);if(e)e.remove();};});}' +
      '</scr' + 'ipt>';
    var objUrl = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    window.open(objUrl, '_blank');
    setTimeout(function () { URL.revokeObjectURL(objUrl); }, 60000);
  }

  async function clearMistakes() {
    var all = await idbAll(MISTAKE_STORE);
    if (!all.length) { setStatus('还没有存过误判', '#c00'); return; }
    if (!window.confirm('确定清空 ' + all.length + ' 条误判？\n\n此操作不可恢复，建议先「导出误判」。')) return;
    if (!window.confirm('再次确认：真的要清空这 ' + all.length + ' 条吗？')) return;
    await idbClear(MISTAKE_STORE);
    await refreshMistakeCount();
    setStatus('已清空误判', '#2c7');
  }

  async function updateModel() {
    setStatus('正在更新模型…', '#a06000');
    try {
      await idbDel(IDB_STORE, MODEL_TAG);     // 清掉本地缓存，强制重新下载
      session = null; loading = null;
      await loadSession(true);
      lastSrc = '';                            // 允许当前这张图重新识别
      if (pickImg()) await run();
      setStatus('模型已更新（当前验证码已重新识别）', '#2c7');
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

  function registerSoftMenu() {
    if (typeof GM_registerMenuCommand !== 'function') return;
    if (softMenuId !== null && typeof GM_unregisterMenuCommand === 'function') {
      try { GM_unregisterMenuCommand(softMenuId); } catch (e) {}
    }
    softMenuId = GM_registerMenuCommand('自动存黄色：' + (autoSoft ? '开' : '关'), function () {
      autoSoft = !autoSoft;
      try { localStorage.setItem('hvpony.autosoft', autoSoft ? '1' : '0'); } catch (e) {}
      registerSoftMenu();
      setStatus('自动存黄色：' + (autoSoft ? '开' : '关'), '#2c7');
    });
  }

  function registerMenu() {
    if (typeof GM_registerMenuCommand !== 'function') return;
    GM_registerMenuCommand('查看误判', function () { viewMistakes(); });
    GM_registerMenuCommand('导出误判', function () { exportMistakes(); });
    GM_registerMenuCommand('清空误判', function () { clearMistakes(); });
    GM_registerMenuCommand('更新模型', function () { updateModel(); });
    GM_registerMenuCommand('导出全部样本', function () { exportSamples(); });
    GM_registerMenuCommand('清空全部样本', function () { clearSamples(); });
    registerAutoSaveMenu();
    registerSoftMenu();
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
    saveBtn = mk('存误判', function () { saveMistake(); });
    sampleBtn = mk('自动存:开', function () { toggleAutoSaveAll(); });
    updateSampleUi();
    ensureBar().appendChild(toolsEl);
    refreshMistakeCount();
    refreshSampleCount();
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
      var x = new Float32Array(3 * W * H);
      for (var k = 0; k < W * H; k++) {
        for (var c = 0; c < 3; c++) {
          x[c * W * H + k] = (s.data[k * 4 + c] / 255 - MEAN[c]) / STD[c];
        }
      }
      var t0 = performance.now();
      var out = await sess.run({ input: new ort.Tensor('float32', x, [1, 3, H, W]) });
      var logits = out.logits.data;
      var probs = Array.prototype.map.call(logits, function (v) { return 1 / (1 + Math.exp(-v)); });
      lastProbs = probs;
      lastPred = CLASSES.map(function (c, i) {
        var th = TH[c];
        return probs[i] >= th ? '1' : (probs[i] >= th * 0.6 ? '2' : '0');
      }).join('');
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
      if (lastSrc) { clearMarks(); lastSrc = ''; if (barEl) { barEl.remove(); barEl = null; } else if (statusEl) statusEl.remove(); }
      return;
    }
    run();
  }

  try {
    var sv = localStorage.getItem('hvpony.autosoft');
    if (sv === '0') autoSoft = false;
    var sa = localStorage.getItem('hvpony.autosaveall');
    if (sa === '0') autoSaveAll = false;
  } catch (e) {}

  document.addEventListener('submit', function (e) {
    if (!e.target || e.target.id !== 'riddleform') return;
    var ans = readAnswer();
    if (!ans) return;
    if (lastSavedId) { backfillAnswer(lastSavedId, ans); lastSavedId = 0; }
    if (!lastPred) return;
    var d = bitDiff(lastPred, ans);
    saveSampleRecord(ans, d);
    if (!d.hard && !d.soft) return;
    if (!d.hard && !autoSoft) return;
    var img = pickImg();
    var src = img ? (img.getAttribute('src') || '') : '';
    if (src && savedSrcs[src]) return;
    var dataUrl = captureFull();
    if (!dataUrl) return;
    var rec = {
      id: Date.now(),
      time: new Date().toISOString(),
      kind: d.hard ? 'hard' : 'soft',
      src: src,
      probs: lastProbs,
      pred: lastPred,
      answer: ans,
      diff: d.detail,
      img: dataUrl
    };
    idbPut(MISTAKE_STORE, rec);
    if (src) savedSrcs[src] = 1;
    setStatus((d.hard ? '已自动存误判（模型判错）' : '已自动存边界样本（黄色）'), '#2c7');
  }, true);

  registerMenu();
  refreshSampleCount();

  new MutationObserver(function () { check(); }).observe(document.documentElement, { childList: true, subtree: true });
  setInterval(check, 1000);
  check();
})();
