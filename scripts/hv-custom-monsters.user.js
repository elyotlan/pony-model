// ==UserScript==
// @name         HV 自定义怪物图鉴
// @namespace    hv-custom-monsters
// @version      1.1.0
// @description  为 HV 纸娃娃添加本地自定义怪物图鉴；自建怪物只进入所选种族的普通随机池
// @author       lead
// @match        *://hentaiverse.org/*
// @match        *://alt.hentaiverse.org/*
// @match        *://*.hentaiverse.org/*
// @run-at       document-start
// @downloadURL  https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-custom-monsters.user.js
// @updateURL    https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-custom-monsters.user.js
// @grant        none
// ==/UserScript==

(function () {
'use strict';

const DB_NAME = 'hv-custom-monsters';
const DB_VERSION = 1;
const STORE = 'monsters';
const MAX_DIM = 512;
const MAX_FILE_BYTES = 15 * 1024 * 1024;
const RACES = [
  ['arthropod', '节肢动物'], ['avion', '鸟类'], ['beast', '野兽'],
  ['celestial', '天界'], ['daimon', '恶魔'], ['dragonkin', '龙族'],
  ['elemental', '元素'], ['giant', '巨人'], ['humanoid', '人型'],
  ['mechanoid', '机械'], ['reptilian', '爬虫'], ['sprite', '妖精'], ['undead', '不死']
];
const RACE_LABEL = Object.fromEntries(RACES);

let records = [];
let loaded = false;
let dbPromise = null;
let publishRevision = 0;
let pendingPublish = false;
let currentRace = 'all';
let editingId = null;
let draftImage = null;
let ui = null;
let launchRaf = 0;
let launchWatched = false;
let observedLaunchAnchor = null;
let observedLaunchGuard = null;
let launchResizeObserver = null;
let launchAttrObserver = null;
let launchAnchorAttrObserver = null;
let launchBodyObserver = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    let req;
    try { req = indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { reject(e); return; }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('无法打开 IndexedDB'));
  });
  return dbPromise;
}

async function dbAll() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
    req.onerror = () => reject(req.error);
  });
}

async function dbPut(rec) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(rec);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function dbDelete(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function idForRecord() {
  let id = '';
  do {
    id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  } while (records.some((r) => r.id === id));
  return id;
}

function validId(id) { return typeof id === 'string' && /^[a-z0-9]{4,32}$/i.test(id); }

function battleActive() {
  return !!(document.getElementById('pane_monster') && document.getElementById('battle_left'));
}

function makeSnapshot() {
  const usable = records.filter((r) => r.enabled !== false && RACE_LABEL[r.race] && validId(r.id) &&
    typeof r.dataUrl === 'string' && (r.dataUrl.startsWith('data:image/png;base64,') || r.dataUrl.startsWith('data:image/webp;base64,')) &&
    r.width > 0 && r.height > 0 && r.width <= 4096 && r.height <= 4096);
  publishRevision = Math.max(Date.now(), publishRevision + 1);
  return {
    version: publishRevision,
    entries: usable.map((r) => ({ id: r.id, name: r.name, race: r.race, src: r.dataUrl, width: r.width, height: r.height, enabled: true }))
  };
}

function publish(force) {
  if (!loaded) return false;
  if (!force && battleActive()) {
    pendingPublish = true;
    updateStatus();
    return false;
  }
  window.__HVPD_CUSTOM_MONSTERS__ = makeSnapshot();
  pendingPublish = false;
  try {
    if (typeof window.__hvpdCustomMonstersRefresh === 'function') window.__hvpdCustomMonstersRefresh();
  } catch (e) { /* 纸娃娃尚未加载，下一次排版会读取新快照 */ }
  updateStatus();
  return true;
}

function updateStatus() {
  const enabled = records.filter((r) => r.enabled !== false).length;
  const base = '共 ' + records.length + ' 只，启用 ' + enabled + ' 只';
  const note = pendingPublish ? '；战斗中修改将在离开战斗后生效' : '';
  document.querySelectorAll('.hvcm-status').forEach((el) => { el.textContent = base + note; });
}

async function reloadRecords() {
  records = (await dbAll()).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN'));
  loaded = true;
}

function onLibraryChanged() {
  publish(false);
  renderRaces();
  renderGrid();
  updateStatus();
}

/* ---------- image normalisation ---------- */

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || ''));
    fr.onerror = () => reject(fr.error || new Error('读取图片失败'));
    fr.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('浏览器无法解码这张图片'));
    img.src = src;
  });
}

async function normalizeImageFile(file) {
  if (!file) throw new Error('请选择图片');
  if (!/^image\/(png|jpeg|webp|gif)$/i.test(file.type || '')) throw new Error('仅支持 PNG、WebP、JPG、GIF');
  if (file.size > MAX_FILE_BYTES) throw new Error('图片不能超过 15 MB');
  const raw = await readFileAsDataURL(file);
  const img = await loadImage(raw);
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) throw new Error('图片尺寸无效');
  const scale = Math.min(1, MAX_DIM / Math.max(iw, ih));
  const w = Math.max(1, Math.round(iw * scale));
  const h = Math.max(1, Math.round(ih * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建画布');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  return { dataUrl: canvas.toDataURL('image/png'), width: w, height: h };
}

/* ---------- UI ---------- */

const CSS = `
#hvcm-launch { position:fixed; left:0; top:0; margin:0; z-index:2147482999; display:inline-flex; align-items:center; justify-content:center; box-sizing:border-box; height:30px; min-width:46px; padding:0 9px; border:1.5px solid #5C0D11; border-radius:4px; background:linear-gradient(#fff6cf,#ffd65a 60%,#f2b632); color:#5C0D11; font:700 13px/1 Tahoma,Arial,"Microsoft YaHei",sans-serif; box-shadow:0 1px 3px rgba(0,0,0,.35); cursor:pointer; opacity:.88; white-space:nowrap; touch-action:manipulation; user-select:none; }
#hvcm-launch[hidden] { display:none !important; }
#hvcm-launch:hover { opacity:1; }
#hvcm-launch.hvcm-inline { position:static; left:auto; top:auto; z-index:auto; display:inline-flex; margin:0; padding:0 8px; height:auto; min-width:0; flex:none; border-width:1px; border-radius:4px; font:700 8pt/15px Tahoma,Arial,"Microsoft YaHei",sans-serif; box-shadow:0 1px 2px rgba(92,13,17,.4); opacity:1; }
#hvcm-launch.hvcm-inline:hover { background:linear-gradient(#fffbe6,#ffe189 60%,#f6c24a); }
#hvcm-overlay, #hvcm-editor { position:fixed; inset:0; z-index:2147483200; background:rgba(30,15,5,.56); display:none; align-items:center; justify-content:center; padding:10px; box-sizing:border-box; font:13px/1.45 Verdana,"Microsoft YaHei",sans-serif; color:#2a2320; }
#hvcm-editor { z-index:2147483210; background:rgba(30,15,5,.38); }
#hvcm-overlay.open, #hvcm-editor.open { display:flex; }
.hvcm-panel { width:min(980px, 97vw); height:min(86vh, 820px); max-height:calc(100dvh - 20px); display:flex; flex-direction:column; background:#F2EFE2; border:2px solid #5C0D11; border-radius:12px; box-shadow:0 14px 48px rgba(0,0,0,.35); overflow:hidden; }
.hvcm-head { display:flex; align-items:center; gap:10px; padding:9px 12px; background:#E7E2D2; border-bottom:1px solid #5C0D11; flex:none; }
.hvcm-head strong { font-size:15px; color:#5C0D11; }
.hvcm-head .hvcm-status { font-size:10.5px; color:#7a6a58; margin-left:auto; text-align:right; }
.hvcm-x { width:34px; height:34px; flex:none; border:1px solid #B9A98F; border-radius:8px; background:#FBF8EC; color:#5C0D11; font-size:20px; line-height:1; cursor:pointer; }
.hvcm-tools { padding:8px 10px 7px; border-bottom:1px solid rgba(92,13,17,.18); background:#F7F3E7; flex:none; }
.hvcm-actions { display:flex; flex-wrap:wrap; gap:6px; align-items:center; margin-bottom:7px; }
.hvcm-btn { min-height:30px; box-sizing:border-box; padding:0 10px; border:1px solid #B9A98F; border-radius:8px; background:#FBF8EC; color:#5C0D11; font:700 11.5px/1 Verdana,"Microsoft YaHei",sans-serif; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:4px; white-space:nowrap; }
.hvcm-btn.primary { background:#7A2521; border-color:#5C0D11; color:#fff; }
.hvcm-btn.danger { color:#9b1c16; border-color:#d4a09a; }
.hvcm-btn:disabled { opacity:.45; cursor:default; }
.hvcm-races { display:flex; gap:5px; overflow-x:auto; padding-bottom:2px; scrollbar-width:thin; }
.hvcm-race { flex:none; border:1px solid #C9B99F; border-radius:15px; background:#FBF8EC; color:#5C0D11; min-height:27px; padding:0 9px; font:700 11px/1 Verdana,"Microsoft YaHei",sans-serif; cursor:pointer; white-space:nowrap; }
.hvcm-race.on { background:#7A2521; color:#fff; border-color:#5C0D11; }
.hvcm-race small { font-weight:400; opacity:.75; margin-left:3px; }
.hvcm-body { flex:1 1 auto; min-height:0; overflow:auto; padding:10px; -webkit-overflow-scrolling:touch; }
.hvcm-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(148px,1fr)); gap:9px; }
.hvcm-card { min-width:0; background:#FBF8EC; border:1px solid #CDBE9F; border-radius:10px; padding:7px; display:flex; flex-direction:column; gap:5px; box-shadow:0 1px 2px rgba(0,0,0,.06); }
.hvcm-card.off { opacity:.58; }
.hvcm-thumb { height:132px; display:flex; align-items:center; justify-content:center; background:repeating-conic-gradient(#e5e0d2 0% 25%, #f0ecdf 0% 50%) 50% / 16px 16px; border:1px solid #DDD2BA; border-radius:6px; overflow:hidden; }
.hvcm-thumb img { display:block; max-width:100%; max-height:124px; width:auto; height:auto; object-fit:contain; }
.hvcm-name { font-weight:700; font-size:12px; color:#3a1a14; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.hvcm-sub { display:flex; align-items:center; justify-content:space-between; gap:4px; font-size:10px; color:#7a6a58; }
.hvcm-pill { border-radius:9px; padding:1px 6px; background:#EDE4CF; color:#5C0D11; white-space:nowrap; }
.hvcm-pill.off { background:#d7d2c5; color:#777; }
.hvcm-card-actions { display:flex; gap:4px; margin-top:2px; }
.hvcm-card-actions .hvcm-btn { flex:1 1 auto; min-height:27px; padding:0 4px; font-size:10.5px; }
.hvcm-empty { padding:42px 14px; text-align:center; color:#7a6a58; font-size:13px; line-height:1.8; }
.hvcm-empty b { color:#5C0D11; }
.hvcm-form { width:min(430px, 94vw); max-height:calc(100dvh - 22px); overflow:auto; box-sizing:border-box; background:#F2EFE2; border:2px solid #5C0D11; border-radius:12px; box-shadow:0 14px 48px rgba(0,0,0,.35); padding:12px; }
.hvcm-form h3 { margin:0 0 10px; font-size:15px; color:#5C0D11; }
.hvcm-field { margin:0 0 10px; }
.hvcm-field > label, .hvcm-field > .hvcm-label { display:block; margin-bottom:4px; color:#5C0D11; font-weight:700; font-size:12px; }
.hvcm-field input[type=text], .hvcm-field select { width:100%; box-sizing:border-box; min-height:36px; border:1px solid #B9A98F; border-radius:8px; background:#FBF8EC; color:#2a2320; padding:5px 8px; font:13px/1.3 Verdana,"Microsoft YaHei",sans-serif; }
.hvcm-pick { display:flex; align-items:flex-start; gap:10px; }
.hvcm-preview { width:142px; height:142px; flex:none; display:flex; align-items:center; justify-content:center; background:repeating-conic-gradient(#e5e0d2 0% 25%, #f0ecdf 0% 50%) 50% / 16px 16px; border:1px solid #C9B99F; border-radius:8px; overflow:hidden; color:#7a6a58; font-size:11px; text-align:center; }
.hvcm-preview img { display:block; max-width:136px; max-height:136px; width:auto; height:auto; object-fit:contain; }
.hvcm-pick-side { flex:1 1 auto; min-width:0; font-size:11px; line-height:1.6; color:#7a6a58; }
.hvcm-pick-side .hvcm-btn { margin-bottom:5px; }
.hvcm-hint { color:#7a6a58; font-size:10.5px; line-height:1.55; }
.hvcm-form-foot { display:flex; justify-content:flex-end; gap:7px; margin-top:12px; }
.hvcm-check { display:flex; align-items:center; gap:6px; font-size:12px; color:#5C0D11; }
.hvcm-msg { min-height:16px; margin-top:4px; color:#9b1c16; font-size:11px; }
.hvcm-import { display:none; }
@media (max-width:520px) {
  #hvcm-overlay { padding:5px; }
  .hvcm-panel { width:98vw; height:calc(100dvh - 10px); max-height:none; border-radius:10px; }
  .hvcm-head { padding:7px 9px; }
  .hvcm-head strong { font-size:13px; }
  .hvcm-head .hvcm-status { font-size:9.5px; }
  .hvcm-body { padding:7px; }
  .hvcm-grid { grid-template-columns:repeat(2,minmax(0,1fr)); gap:7px; }
  .hvcm-thumb { height:118px; }
  .hvcm-thumb img { max-height:110px; }
  .hvcm-form { padding:10px; }
}
`;

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function injectUi() {
  if (document.getElementById('hvcm-launch')) return;
  const style = document.createElement('style');
  style.id = 'hvcm-style';
  style.textContent = CSS;
  document.head.appendChild(style);

  const launch = document.createElement('button');
  launch.id = 'hvcm-launch';
  launch.type = 'button';
  launch.textContent = 'diy';
  launch.title = '打开自定义怪物图鉴';
  launch.setAttribute('aria-label', '打开自定义怪物图鉴');
  launch.hidden = true;
  document.body.appendChild(launch);

  const wrap = document.createElement('div');
  wrap.innerHTML =
    '<div id="hvcm-overlay" role="dialog" aria-modal="true" aria-label="自定义怪物图鉴">' +
      '<div class="hvcm-panel">' +
        '<div class="hvcm-head"><strong>自定义怪物图鉴</strong><span class="hvcm-status">正在读取…</span><button class="hvcm-x" data-hvcm="close-gallery" type="button" aria-label="关闭">×</button></div>' +
        '<div class="hvcm-tools">' +
          '<div class="hvcm-actions">' +
            '<button class="hvcm-btn primary" data-hvcm="add" type="button">＋ 添加怪物</button>' +
            '<button class="hvcm-btn" data-hvcm="export" type="button">导出备份</button>' +
            '<button class="hvcm-btn" data-hvcm="import" type="button">导入备份</button>' +
            '<input class="hvcm-import" data-hvcm="import-file" type="file" accept="application/json,.json">' +
          '</div>' +
          '<div class="hvcm-races" data-hvcm="races"></div>' +
        '</div>' +
        '<div class="hvcm-body"><div class="hvcm-grid" data-hvcm="grid"></div><div class="hvcm-empty" data-hvcm="empty"></div></div>' +
      '</div>' +
    '</div>' +
    '<div id="hvcm-editor" role="dialog" aria-modal="true" aria-label="编辑自定义怪物">' +
      '<form class="hvcm-form" data-hvcm="form">' +
        '<h3 data-hvcm="form-title">添加怪物</h3>' +
        '<div class="hvcm-field"><span class="hvcm-label">图片</span>' +
          '<div class="hvcm-pick"><div class="hvcm-preview" data-hvcm="preview">尚未选择</div>' +
            '<div class="hvcm-pick-side"><label class="hvcm-btn">选择图片<input data-hvcm="file" type="file" accept="image/png,image/webp,image/jpeg,image/gif" hidden></label><div class="hvcm-hint">支持 PNG / WebP / JPG / GIF，取首帧并缩到最长边 ' + MAX_DIM + 'px，统一保存为透明 PNG。</div></div>' +
          '</div></div>' +
        '<div class="hvcm-field"><label for="hvcm-name">名称</label><input id="hvcm-name" data-hvcm="name" type="text" maxlength="30" autocomplete="off" placeholder="例如：雪地小狼"></div>' +
        '<div class="hvcm-field"><label for="hvcm-race">种族随机池</label><select id="hvcm-race" data-hvcm="race">' +
          RACES.map(([v, l]) => '<option value="' + v + '">' + l + '</option>').join('') +
        '</select><div class="hvcm-hint">只加入该种族的普通随机池；不会进入稀有、Boss、系统怪或未知种族兜底池。</div></div>' +
        '<div class="hvcm-field"><label class="hvcm-check"><input data-hvcm="enabled" type="checkbox" checked> 启用（只会在下一场战斗生效）</label></div>' +
        '<div class="hvcm-hint">战斗里会按原图比例自动缩放并摆进怪物栏；透明 PNG 效果最好。</div>' +
        '<div class="hvcm-msg" data-hvcm="msg"></div>' +
        '<div class="hvcm-form-foot"><button class="hvcm-btn" data-hvcm="cancel" type="button">取消</button><button class="hvcm-btn primary" data-hvcm="save" type="submit">保存</button></div>' +
      '</form>' +
    '</div>';
  document.body.appendChild(wrap);

  ui = {
    launch,
    overlay: document.getElementById('hvcm-overlay'),
    editor: document.getElementById('hvcm-editor'),
    form: wrap.querySelector('[data-hvcm="form"]'),
    title: wrap.querySelector('[data-hvcm="form-title"]'),
    preview: wrap.querySelector('[data-hvcm="preview"]'),
    file: wrap.querySelector('[data-hvcm="file"]'),
    name: wrap.querySelector('[data-hvcm="name"]'),
    race: wrap.querySelector('[data-hvcm="race"]'),
    enabled: wrap.querySelector('[data-hvcm="enabled"]'),
    msg: wrap.querySelector('[data-hvcm="msg"]'),
    races: wrap.querySelector('[data-hvcm="races"]'),
    grid: wrap.querySelector('[data-hvcm="grid"]'),
    empty: wrap.querySelector('[data-hvcm="empty"]'),
    importFile: wrap.querySelector('[data-hvcm="import-file"]')
  };

  launch.addEventListener('click', openGallery);
  wrap.addEventListener('click', onWrapClick);
  wrap.addEventListener('change', onWrapChange);
  wrap.querySelector('[data-hvcm="form"]').addEventListener('submit', onSave);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (ui.editor.classList.contains('open')) closeEditor();
    else if (ui.overlay.classList.contains('open')) closeGallery();
  });
  renderRaces();
  renderGrid();
  updateStatus();
  setupLaunchWatchers();
}

function launchVisible(el) {
  if (!el || !el.isConnected || el.hidden) return false;
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

function scheduleLaunchPlacement() {
  if (launchRaf) return;
  const raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
  launchRaf = raf(function () { launchRaf = 0; placeLaunch(); });
}

function watchLaunchAnchor(anchor) {
  const guard = anchor && anchor.id === 'hvpd-bpk2' ? document.querySelector('#hvm-top .hvm-main-status') : null;
  if (observedLaunchAnchor === anchor && observedLaunchGuard === guard) return;
  if (launchResizeObserver) {
    for (const old of [observedLaunchAnchor, observedLaunchGuard]) {
      if (old) { try { launchResizeObserver.unobserve(old); } catch (e) {} }
    }
    for (const now of [anchor, guard]) {
      if (now) { try { launchResizeObserver.observe(now); } catch (e) {} }
    }
  }
  if (launchAnchorAttrObserver) {
    launchAnchorAttrObserver.disconnect();
    if (anchor) {
      launchAnchorAttrObserver.observe(anchor, { attributes: true, attributeFilter: ['style', 'class', 'hidden', 'data-ok'] });
      if (anchor.parentElement) launchAnchorAttrObserver.observe(anchor.parentElement, { attributes: true, attributeFilter: ['style', 'class'] });
      if (guard) launchAnchorAttrObserver.observe(guard, { attributes: true, attributeFilter: ['style', 'class'] });
    }
  }
  observedLaunchAnchor = anchor;
  observedLaunchGuard = guard;
}

function battleObstacleRects() {
  const group = document.querySelector('#hvm-top .hvm-main-status');
  let nodes = [];
  if (launchVisible(group)) nodes = [group];
  else {
    nodes = [...document.querySelectorAll('#hvm-top .hvm-chip[data-act="stamina"], #hvm-top #hvm-encounter, #hvm-top #hvm-re-mirror')];
  }
  const rects = [];
  for (const el of nodes) {
    if (!launchVisible(el)) continue;
    const r = el.getBoundingClientRect();
    rects.push(r);
  }
  return rects;
}

/* Keep the entry beside the CG book:
   equipment toolbar -> just before the CG button;
   battle top bar -> fixed just after #hvpd-bpk2. */
function placeLaunch() {
  if (!ui || !ui.launch) return;
  const launch = ui.launch;
  const battleBook = document.getElementById('hvpd-bpk2');
  const equipBook = document.querySelector('#hvpd .bar [data-a="book"]');
  let anchor = null;
  let mode = '';
  if (launchVisible(battleBook)) { anchor = battleBook; mode = 'battle'; }
  else if (launchVisible(equipBook)) { anchor = equipBook; mode = 'equipment'; }
  else if (battleBook && battleBook.isConnected) { anchor = battleBook; mode = 'battle'; }
  else if (equipBook) { anchor = equipBook; mode = 'equipment'; }

  if (!anchor) {
    if (launch.parentNode !== document.body) document.body.appendChild(launch);
    launch.classList.remove('hvcm-inline');
    launch.hidden = true;
    launch.style.left = '';
    launch.style.top = '';
    launch.style.minWidth = '';
    launch.style.height = '';
    watchLaunchAnchor(null);
    return;
  }

  // Keep observing a temporarily hidden CG button, so the entry returns with it.
  watchLaunchAnchor(anchor);
  if (!launchVisible(anchor)) {
    if (launch.parentNode !== document.body) document.body.appendChild(launch);
    launch.classList.remove('hvcm-inline');
    launch.hidden = true;
    launch.style.left = '';
    launch.style.top = '';
    launch.style.minWidth = '';
    launch.style.height = '';
    return;
  }

  const r = anchor.getBoundingClientRect();
  launch.style.minWidth = r.width + 'px';
  launch.style.height = r.height + 'px';
  if (mode === 'equipment') {
    const bar = anchor.parentNode;
    if (bar && (launch.parentNode !== bar || launch.nextElementSibling !== anchor)) bar.insertBefore(launch, anchor);
    launch.classList.add('hvcm-inline');
    launch.hidden = false;
    launch.style.left = '';
    launch.style.top = '';
  } else {
    if (launch.parentNode !== document.body) document.body.appendChild(launch);
    launch.classList.remove('hvcm-inline');
    launch.hidden = false;
    let left = r.right + 4;
    const ownWidth = Math.max(r.width, launch.getBoundingClientRect().width);
    // In a crowded top bar, stay to the right of the CG book but clear the centered status group.
    const obstacles = battleObstacleRects();
    for (let pass = 0; pass < 2; pass++) {
      for (const ob of obstacles) {
        const overlapsY = r.top < ob.bottom && r.top + r.height > ob.top;
        const overlapsX = left < ob.right && left + ownWidth > ob.left;
        if (overlapsY && overlapsX) left = Math.max(left, ob.right + 4);
      }
    }
    launch.style.left = left + 'px';
    launch.style.top = r.top + 'px';
  }
}

function setupLaunchWatchers() {
  if (launchWatched) return;
  launchWatched = true;
  if (window.MutationObserver) {
    launchBodyObserver = new MutationObserver(scheduleLaunchPlacement);
    launchBodyObserver.observe(document.body, { childList: true, subtree: true });
    launchAttrObserver = new MutationObserver(scheduleLaunchPlacement);
    launchAttrObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });
    launchAnchorAttrObserver = new MutationObserver(scheduleLaunchPlacement);
  }
  if (window.ResizeObserver) launchResizeObserver = new ResizeObserver(scheduleLaunchPlacement);
  window.addEventListener('resize', scheduleLaunchPlacement, { passive: true });
  window.addEventListener('orientationchange', scheduleLaunchPlacement, { passive: true });
  window.addEventListener('load', scheduleLaunchPlacement, { once: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', scheduleLaunchPlacement, { passive: true });
  }
  scheduleLaunchPlacement();
}

function openGallery() {
  if (!ui) injectUi();
  renderRaces();
  renderGrid();
  updateStatus();
  ui.overlay.classList.add('open');
}

function closeGallery() {
  if (!ui) return;
  if (ui.editor.classList.contains('open')) closeEditor();
  ui.overlay.classList.remove('open');
}

function renderRaces() {
  if (!ui) return;
  const counts = {};
  records.forEach((r) => { counts[r.race] = (counts[r.race] || 0) + 1; });
  let html = '<button type="button" class="hvcm-race' + (currentRace === 'all' ? ' on' : '') + '" data-hvcm-race="all">全部<small>' + records.length + '</small></button>';
  RACES.forEach(([v, l]) => {
    html += '<button type="button" class="hvcm-race' + (currentRace === v ? ' on' : '') + '" data-hvcm-race="' + v + '">' + l + '<small>' + (counts[v] || 0) + '</small></button>';
  });
  ui.races.innerHTML = html;
}

function renderGrid() {
  if (!ui) return;
  const list = records.filter((r) => currentRace === 'all' || r.race === currentRace);
  if (!list.length) {
    ui.grid.innerHTML = '';
    ui.empty.style.display = 'block';
    ui.empty.innerHTML = currentRace === 'all'
      ? '<b>还没有自定义怪物</b><br>点「＋ 添加怪物」选择一张透明 PNG，指定它所属的种族池。'
      : '<b>这个种族池还是空的</b><br>点「＋ 添加怪物」，或切换到「全部」查看其它种族。';
    return;
  }
  ui.empty.style.display = 'none';
  ui.grid.innerHTML = list.map((r) => {
    const off = r.enabled === false;
    return '<div class="hvcm-card' + (off ? ' off' : '') + '">' +
      '<div class="hvcm-thumb"><img src="' + esc(r.dataUrl) + '" alt="' + esc(r.name) + '" loading="lazy"></div>' +
      '<div class="hvcm-name" title="' + esc(r.name) + '">' + esc(r.name) + '</div>' +
      '<div class="hvcm-sub"><span class="hvcm-pill">' + esc(RACE_LABEL[r.race] || r.race) + '</span><span class="hvcm-pill' + (off ? ' off' : '') + '">' + (off ? '已停用' : '已启用') + '</span></div>' +
      '<div class="hvcm-card-actions">' +
        '<button type="button" class="hvcm-btn" data-hvcm-card="toggle" data-id="' + esc(r.id) + '">' + (off ? '启用' : '停用') + '</button>' +
        '<button type="button" class="hvcm-btn" data-hvcm-card="edit" data-id="' + esc(r.id) + '">编辑</button>' +
        '<button type="button" class="hvcm-btn danger" data-hvcm-card="delete" data-id="' + esc(r.id) + '">删除</button>' +
      '</div></div>';
  }).join('');
}

function openEditor(rec) {
  editingId = rec ? rec.id : null;
  draftImage = rec ? { dataUrl: rec.dataUrl, width: rec.width, height: rec.height } : null;
  ui.title.textContent = rec ? '编辑怪物' : '添加怪物';
  ui.name.value = rec ? rec.name : '';
  ui.race.value = rec ? rec.race : (currentRace !== 'all' ? currentRace : 'beast');
  ui.enabled.checked = rec ? rec.enabled !== false : true;
  ui.file.value = '';
  ui.msg.textContent = '';
  renderPreview();
  ui.editor.classList.add('open');
  setTimeout(() => { try { ui.name.focus(); } catch (e) {} }, 0);
}

function closeEditor() {
  if (!ui) return;
  ui.editor.classList.remove('open');
  editingId = null;
  draftImage = null;
  ui.file.value = '';
  ui.msg.textContent = '';
}

function renderPreview() {
  if (!ui) return;
  if (!draftImage) { ui.preview.textContent = '尚未选择'; return; }
  ui.preview.innerHTML = '<img src="' + esc(draftImage.dataUrl) + '" alt="预览">';
}

function onWrapClick(e) {
  const t = e.target.closest ? e.target.closest('[data-hvcm], [data-hvcm-race], [data-hvcm-card]') : null;
  if (!t) {
    if (e.target === ui.overlay) closeGallery();
    return;
  }
  const act = t.getAttribute('data-hvcm');
  if (act === 'close-gallery') { closeGallery(); return; }
  if (act === 'add') { openEditor(null); return; }
  if (act === 'export') { exportBackup(); return; }
  if (act === 'import') { ui.importFile.click(); return; }
  if (act === 'cancel') { closeEditor(); return; }
  const race = t.getAttribute('data-hvcm-race');
  if (race) { currentRace = race; renderRaces(); renderGrid(); return; }
  const cardAct = t.getAttribute('data-hvcm-card');
  if (cardAct) {
    const rec = records.find((r) => r.id === t.getAttribute('data-id'));
    if (!rec) return;
    if (cardAct === 'edit') { openEditor(rec); return; }
    if (cardAct === 'toggle') {
      rec.enabled = rec.enabled === false;
      rec.updatedAt = Date.now();
      dbPut(rec).then(onLibraryChanged).catch(showError);
      return;
    }
    if (cardAct === 'delete') {
      if (!window.confirm('删除自定义怪物「' + rec.name + '」？\n已下载或备份的图片不受影响。')) return;
      dbDelete(rec.id).then(reloadRecords).then(onLibraryChanged).catch(showError);
    }
  }
}

async function onWrapChange(e) {
  const t = e.target;
  if (!t || !t.getAttribute) return;
  const act = t.getAttribute('data-hvcm');
  if (act === 'file' && t.files && t.files[0]) {
    const file = t.files[0];
    ui.msg.textContent = '正在处理图片…';
    try {
      draftImage = await normalizeImageFile(file);
      ui.msg.textContent = '';
      renderPreview();
    } catch (err) {
      ui.msg.textContent = err && err.message ? err.message : String(err);
    }
    t.value = '';
    return;
  }
  if (act === 'import-file' && t.files && t.files[0]) {
    const file = t.files[0];
    t.value = '';
    try {
      const added = await importBackupFile(file);
      await reloadRecords();
      onLibraryChanged();
      if (ui) window.alert('已导入 ' + added + ' 只自定义怪物。');
    } catch (err) {
      window.alert('导入失败：' + (err && err.message ? err.message : String(err)));
    }
  }
}

async function onSave(e) {
  e.preventDefault();
  const name = ui.name.value.trim();
  const race = ui.race.value;
  if (!draftImage) { ui.msg.textContent = '请先选择一张图片'; return; }
  if (!name) { ui.msg.textContent = '请填写名称'; return; }
  if (!RACE_LABEL[race]) { ui.msg.textContent = '请选择有效的种族池'; return; }
  const now = Date.now();
  const prev = editingId ? records.find((r) => r.id === editingId) : null;
  const rec = {
    id: prev ? prev.id : idForRecord(),
    name: name.slice(0, 30),
    race: race,
    dataUrl: draftImage.dataUrl,
    width: draftImage.width,
    height: draftImage.height,
    enabled: !!ui.enabled.checked,
    createdAt: prev ? prev.createdAt : now,
    updatedAt: now
  };
  try {
    await dbPut(rec);
    await reloadRecords();
    closeEditor();
    onLibraryChanged();
  } catch (err) {
    ui.msg.textContent = '保存失败：' + (err && err.message ? err.message : String(err));
  }
}

function exportBackup() {
  const payload = { format: 'hv-custom-monsters', version: 1, exportedAt: new Date().toISOString(), entries: records };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const d = new Date();
  const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  a.href = url;
  a.download = 'hv-custom-monsters-' + stamp + '.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function importBackupFile(file) {
  if (file.size > 80 * 1024 * 1024) throw new Error('备份文件过大');
  const parsed = JSON.parse(await file.text());
  const list = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.entries) ? parsed.entries : null;
  if (!list) throw new Error('不是有效的自定义怪物备份');
  const used = new Set(records.map((r) => r.id));
  let added = 0;
  for (const src of list) {
    if (!src || !RACE_LABEL[src.race]) continue;
    if (typeof src.dataUrl !== 'string' || !(src.dataUrl.startsWith('data:image/png;base64,') || src.dataUrl.startsWith('data:image/webp;base64,'))) continue;
    const w = +src.width, h = +src.height;
    if (!(w > 0 && h > 0 && w <= 4096 && h <= 4096)) continue;
    let id = validId(src.id) && !used.has(src.id) ? src.id : idForRecord();
    while (used.has(id)) id = idForRecord();
    used.add(id);
    const name = String(src.name || '未命名').trim().slice(0, 30) || '未命名';
    const now = Date.now();
    await dbPut({
      id: id, name: name, race: src.race, dataUrl: src.dataUrl, width: w, height: h,
      enabled: src.enabled !== false, createdAt: +src.createdAt || now, updatedAt: now
    });
    added++;
  }
  if (!added) throw new Error('备份里没有可导入的怪物');
  return added;
}

function showError(err) {
  window.alert('自定义怪物图鉴：' + (err && err.message ? err.message : String(err)));
}

function init() {
  injectUi();
  openDb().then(dbAll).then((list) => {
    records = list.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN'));
    loaded = true;
    publish(true);
    renderRaces();
    renderGrid();
    updateStatus();
  }).catch((err) => {
    updateStatus();
    showError(err);
  });
  setInterval(() => { if (pendingPublish && !battleActive()) publish(true); }, 1000);
  window.__HVPD_CUSTOM_GALLERY__ = { open: openGallery, close: closeGallery, publish: () => publish(false) };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
else init();

})();
