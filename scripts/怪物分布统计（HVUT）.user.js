// ==UserScript==
// @name         怪物分布统计（HVUT）
// @namespace    HVUT
// @version      1.6.1-compat
// @description  [兼容版·按轮累计] 按怪物类型 / 攻击类型 / 属性 / PL / 训练师统计 HentaiVerse 怪物累计分布，并记录怪物对玩家的伤害分布；可按世界 / 战斗类型 / 难度筛选、可排除原生怪，柱状图与饼图可切换。数据源为 HentaiVerse Monster Database 脚本的本地库（IndexedDB）。
// @homepageURL  https://forums.e-game.org/index.php?showtopic=211883
// @match        *://*.hentaiverse.org/*
// @exclude      *://hentaiverse.org/equip/*
// @exclude      *://alt.hentaiverse.org/equip/*
// @exclude      *://*.hentaiverse.org/isekai/equip/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_addStyle
// @grant        unsafeWindow
// @downloadURL  https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/%E6%80%AA%E7%89%A9%E5%88%86%E5%B8%83%E7%BB%9F%E8%AE%A1%EF%BC%88HVUT%EF%BC%89.user.js
// @updateURL    https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/%E6%80%AA%E7%89%A9%E5%88%86%E5%B8%83%E7%BB%9F%E8%AE%A1%EF%BC%88HVUT%EF%BC%89.user.js
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // 0. 运行环境
  // ---------------------------------------------------------------------------
  const W = (typeof unsafeWindow !== 'undefined' && unsafeWindow) ? unsafeWindow : window;
  if (W.HVUTMonsterStats && W.HVUTMonsterStats.__v === 1) { return; } // 防重复注入

  const GM_get = (typeof GM_getValue === 'function')
    ? GM_getValue
    : (k, d) => { try { const v = localStorage.getItem('hvms__' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
  const GM_set = (typeof GM_setValue === 'function')
    ? GM_setValue
    : (k, v) => { try { localStorage.setItem('hvms__' + k, JSON.stringify(v)); } catch (e) { } };
  const GM_del = (typeof GM_deleteValue === 'function')
    ? GM_deleteValue
    : (k) => { try { localStorage.removeItem('hvms__' + k); } catch (e) { } };

  const STORE_KEY = 'monsterStatsV1';
  const DB_NAME = 'hv-monster-database-script';
  const STORE_NAME_ID = 'MONSTER_NAME_ID_MAP';
  const isIsekai = () => location.pathname.includes('isekai');
  const STORE_NAME_DB = () => isIsekai() ? 'databaseIsekaiV2' : 'databaseV2';

  // --- 战斗维度：世界 / 战斗类型 / 难度（Monster Database 不提供，从页面与 JPXP 的存储读）---
  const WORLD_LABEL = { main: '主世界', isekai: '异世界' };
  const BT_LABEL = {
    Arena: '竞技场', Colosseum: '斗兽场', Grindfest: '无尽战斗',
    ItemWorld: '道具界', Tower: '高塔', Encounter: '随机遭遇', Unknown: '未知'
  };
  const DIFFS = ['Normal', 'Hard', 'Nightmare', 'Hell', 'Nintendo', 'IWBTH', 'PFUDOR'];
  const DIFF_LABEL = { Normal: '普通', Hard: '困难', Nightmare: '噩梦', Hell: '地狱', Nintendo: '任地狱', IWBTH: 'IWBTH', PFUDOR: 'PFUDOR', Unknown: '未知' };
  const JPX_PREFIX = 'jpx_';
  const jpxSuffix = () => (isIsekai() ? '_isekai' : '');

  function jpxLS(key) {
    try { return localStorage.getItem(JPX_PREFIX + key + jpxSuffix()); } catch (e) { return null; }
  }

  function detectBattleType() {
    const tl = document.getElementById('textlog');
    const text = tl ? (tl.textContent || '') : '';
    const m = text.match(/Initializing ([^\n]*?) \.\.\./);
    if (m) {
      const info = m[1];
      const low = info.toLowerCase();
      if (low.indexOf('arena challenge') >= 0 && !/Round 1 \/ 1\)/.test(info)) { return 'Arena'; }
      if (low.indexOf('random encounter') >= 0) { return 'Encounter'; }
      if (low.indexOf('arena challenge') >= 0) { return 'Colosseum'; }
      if (low.indexOf('grindfest') >= 0) { return 'Grindfest'; }
      if (low.indexOf('item world') >= 0) { return 'ItemWorld'; }
      if (low.indexOf('the tower') >= 0) { return 'Tower'; }
    }
    // 战斗中刷新页面后日志会被清掉，靠 URL 参数兜底
    try {
      const p = new URLSearchParams(location.search);
      if (p.get('s') === 'Battle') {
        const ss = p.get('ss');
        if (ss === 'ar') { return 'Arena'; }
        if (ss === 'gr') { return 'Grindfest'; }
        if (ss === 'rb') { return 'Colosseum'; }
        if (ss === 'iw') { return 'ItemWorld'; }
        if (ss === 'tw') { return 'Tower'; }
        if (ss === 'ba') { return p.get('encounter') ? 'Encounter' : 'Unknown'; }
      }
    } catch (e) { }
    // 最后才用 JPXP 记下的上一场类型
    const jp = jpxLS('battleType');
    if (jp === 'Battle1000') { return 'Grindfest'; }
    if (jp === 'Item') { return 'ItemWorld'; }
    if (jp && BT_LABEL[jp]) { return jp; }
    return 'Unknown';
  }

  function detectFloor() {
    const tl = document.getElementById('textlog');
    const text = tl ? (tl.textContent || '') : '';
    const m = text.match(/Floor (\d+)/);
    if (m) { return Number(m[1]); }
    const jp = parseInt(jpxLS('towerFloor'), 10);
    return jp > 0 ? jp : 0;
  }

  // 高塔难度直接由层数决定（HV 的规则，与 JPXP 一致）
  function towerDifficulty(floor) {
    if (!floor) { return 'Unknown'; }
    if (floor <= 6) { return 'Normal'; }
    if (floor <= 13) { return 'Hard'; }
    if (floor <= 19) { return 'Nightmare'; }
    if (floor <= 26) { return 'Hell'; }
    if (floor <= 33) { return 'Nintendo'; }
    if (floor <= 39) { return 'IWBTH'; }
    return 'PFUDOR';
  }

  function detectDifficulty(battleType, floor) {
    // 战斗页顶部有 "PFUDOR Lv.500" 这样的读数
    const rd = document.querySelector('#level_readout > div > div');
    if (rd) {
      const m = (rd.innerText || rd.textContent || '').match(/(\w+) Lv\.\d+/);
      if (m && DIFFS.indexOf(m[1]) >= 0) { return m[1]; }
    }
    if (battleType === 'Tower' && floor) { return towerDifficulty(floor); }
    const jp = jpxLS('difficulty');
    if (jp && DIFFS.indexOf(jp) >= 0) { return jp; }
    return 'Unknown';
  }

  function detectContext() {
    const world = isIsekai() ? 'isekai' : 'main';
    const battleType = detectBattleType();
    const floor = (battleType === 'Tower') ? detectFloor() : 0;
    return { world: world, battleType: battleType, difficulty: detectDifficulty(battleType, floor), floor: floor };
  }

  function ctxKey(ctx) { return ctx.world + '|' + ctx.battleType + '|' + ctx.difficulty; }

  const CLASS_NAMES = ['Arthropod', 'Avion', 'Beast', 'Celestial', 'Daimon', 'Dragonkin', 'Elemental', 'Giant', 'Humanoid', 'Mechanoid', 'Reptilian', 'Sprite', 'Undead', 'Rare', 'Legendary', 'Ultimate', 'Common'];
  const CLASS_CN = {
    Arthropod: '节肢', Avion: '飞禽', Beast: '野兽', Celestial: '天界', Daimon: '魔灵',
    Dragonkin: '龙族', Elemental: '元素', Giant: '巨人', Humanoid: '人形', Mechanoid: '机械',
    Reptilian: '爬行', Sprite: '精怪', Undead: '亡灵', Rare: '稀有', Legendary: '传说',
    Ultimate: '究极', Common: '普通'
  };
  const ATTACK_NAMES = ['Piercing', 'Crushing', 'Slashing', 'Fire', 'Cold', 'Wind', 'Elec', 'Holy', 'Dark', 'Void'];
  const ATTACK_CN = {
    Piercing: '穿刺', Crushing: '打击', Slashing: '斩击', Fire: '火', Cold: '冰',
    Wind: '风', Elec: '雷', Holy: '圣', Dark: '暗', Void: '虚空'
  };
  const ATTACK_SHORT = {
    Piercing: '穿', Crushing: '打', Slashing: '斩', Fire: '火', Cold: '冰',
    Wind: '风', Elec: '雷', Holy: '圣', Dark: '暗', Void: '虚'
  };
  const ATTACK_TYPE_BY_LOWER = {};
  ATTACK_NAMES.forEach((n) => { ATTACK_TYPE_BY_LOWER[n.toLowerCase()] = n; });
  const ELEM_KEYS = [
    { key: '冰', idx: 9 }, { key: '风', idx: 10 }, { key: '雷', idx: 11 },
    { key: '火', idx: 12 }, { key: '暗', idx: 13 }, { key: '圣', idx: 14 }
  ];
  const TIE_LABEL = '全平';           // 六系抗性完全相同的怪
  const ATTR_ORDER = ['冰', '风', '雷', '火', '暗', '圣', TIE_LABEL, '未知'];
  const WEAK_COLOR = '#e2542e';
  const RES_COLOR = '#2b74c4';
  const ELEM_COLORS = { '火': '#e2542e', '冰': '#2f86d6', '雷': '#c9a227', '风': '#14a085', '圣': '#b9a400', '暗': '#8e57a8', '全平': '#9aa7b6', '未知': '#9aa7b6' };
  const PALETTE = ['#2b74c4', '#4a9be8', '#6fb3f0', '#8fc5f7', '#1f5c9f', '#3d8bd4', '#5fa9e6', '#7cbef0', '#164a82', '#2a6aa8', '#4b8fc8', '#9ed3f7', '#b9e2fb', '#d5effd', '#a9d5fb', '#c4e4fd'];

  // ---------------------------------------------------------------------------
  // 1. 存储：{ v, total, last }
  // ---------------------------------------------------------------------------
  function emptyCounts() {
    return {
      members: 0,
      byClass: {}, byAttack: {}, byWeak: {}, byRes: {}, byPL: {}, byTrainer: {},
      seen: {},
      // 怪物对玩家造成的伤害：byDamage[怪物类型] = { sum, hits, byType: { 伤害类型: {sum,hits} } }
      byDamage: {}
    };
  }
  function emptyTotal() {
    const s = emptyCounts();
    s.battles = 0;
    s.rounds = 0;
    // nat = 其中「原生怪」(Rare / Legendary / Ultimate) 那一份，用于勾选「排除原生怪」时做减法
    s.nat = emptyCounts();
    return s;
  }
  function emptyLast() {
    return { token: '', startAt: 0, url: '', world: 'main', battleType: 'Unknown', difficulty: 'Unknown', floor: 0, monsters: {} };
  }
  function emptyScope() {
    return emptyTotal();
  }
  function loadStore() {
    let s = GM_get(STORE_KEY, null);
    if (!s || typeof s !== 'object' || (s.v !== 1 && s.v !== 2)) {
      s = { v: 2, total: emptyTotal(), groups: {}, last: emptyLast() };
    }
    if (!s.total) { s.total = emptyTotal(); }
    if (!s.groups || typeof s.groups !== 'object') { s.groups = {}; }
    if (!s.last) { s.last = emptyLast(); }
    if (!s.last.monsters) { s.last.monsters = {}; }
    if (!s.last.world) { s.last.world = 'main'; }
    if (!s.last.battleType) { s.last.battleType = 'Unknown'; }
    if (!s.last.difficulty) { s.last.difficulty = 'Unknown'; }
    if (!s.last.floor) { s.last.floor = 0; }
    if (typeof s.total.rounds !== 'number') { s.total.rounds = 0; }
    Object.keys(s.groups).forEach((k) => {
      const g = s.groups[k];
      if (g && typeof g === 'object' && typeof g.rounds !== 'number') { g.rounds = 0; }
    });
    s.v = 2;
    // 清理历史空场次：旧版把「打开战斗页」就记一场，但怪物解码全部失败，留下一堆
    // members=0 的空分桶（场次在涨、只次永远是 0）。页面加载时清一次，此时 ensureBattle
    // 还没跑，不会误伤当前这场；total.battles 跟着分桶重算。
    const gkeys = Object.keys(s.groups);
    if (gkeys.length) {
      let sum = 0;
      gkeys.forEach((k) => {
        const g = s.groups[k];
        if (!g || typeof g !== 'object') { return; }
        if (!g.members) { delete s.groups[k]; return; }
        sum += g.battles || 0;
      });
      s.total.battles = sum;
    }
    // 旧版没有伤害字段：补齐空桶，不清旧累计数据；伤害从本版开始累计。
    s.total = ensureScope(s.total);
    Object.keys(s.groups).forEach((k) => {
      const g = s.groups[k];
      if (g && typeof g === 'object') { s.groups[k] = ensureScope(g); }
    });
    return s;
  }

  // 作用域 = total（全量，不分维度）或 groups 里的一个「世界|类型|难度」桶
  function scopeOf(key) {
    if (!store.groups[key]) { store.groups[key] = emptyScope(); }
    return store.groups[key];
  }
  const SCOPE_KEYS = ['byClass', 'byAttack', 'byWeak', 'byRes', 'byPL', 'byTrainer', 'seen'];
  function emptyDamageBucket() { return { sum: 0, hits: 0, byType: {} }; }
  function ensureDamageStats(c) {
    if (!c.byDamage || typeof c.byDamage !== 'object') { c.byDamage = {}; }
    Object.keys(c.byDamage).forEach((cls) => {
      let d = c.byDamage[cls];
      if (!d || typeof d !== 'object') { d = c.byDamage[cls] = emptyDamageBucket(); }
      if (!Number.isFinite(d.sum)) { d.sum = 0; }
      if (!Number.isFinite(d.hits)) { d.hits = 0; }
      if (!d.byType || typeof d.byType !== 'object') { d.byType = {}; }
      Object.keys(d.byType).forEach((type) => {
        let t = d.byType[type];
        if (!t || typeof t !== 'object') { t = d.byType[type] = { sum: 0, hits: 0 }; }
        if (!Number.isFinite(t.sum)) { t.sum = 0; }
        if (!Number.isFinite(t.hits)) { t.hits = 0; }
      });
    });
  }
  function addDamageStat(c, cls, type, amount) {
    const n = Number(amount);
    if (!c || !Number.isFinite(n) || n <= 0) { return; }
    ensureDamageStats(c);
    if (!cls) { cls = '未知'; }
    let d = c.byDamage[cls];
    if (!d) { d = c.byDamage[cls] = emptyDamageBucket(); }
    d.sum += n; d.hits += 1;
    const key = ATTACK_TYPE_BY_LOWER[String(type || '').toLowerCase()] || 'Unknown';
    let t = d.byType[key];
    if (!t) { t = d.byType[key] = { sum: 0, hits: 0 }; }
    t.sum += n; t.hits += 1;
  }
  function mergeDamageStats(dst, src) {
    ensureDamageStats(dst);
    ensureDamageStats(src);
    Object.keys(src.byDamage).forEach((cls) => {
      const s = src.byDamage[cls];
      if (!s || (!s.sum && !s.hits)) { return; }
      let d = dst.byDamage[cls];
      if (!d) { d = dst.byDamage[cls] = emptyDamageBucket(); }
      d.sum += s.sum || 0; d.hits += s.hits || 0;
      Object.keys(s.byType || {}).forEach((type) => {
        const st = s.byType[type];
        if (!st) { return; }
        let t = d.byType[type];
        if (!t) { t = d.byType[type] = { sum: 0, hits: 0 }; }
        t.sum += st.sum || 0; t.hits += st.hits || 0;
      });
    });
  }
  function ensureCounts(c) {
    SCOPE_KEYS.forEach((k) => { if (!c[k] || typeof c[k] !== 'object') { c[k] = {}; } });
    if (typeof c.members !== 'number') { c.members = 0; }
    ensureDamageStats(c);
    return c;
  }
  function ensureScope(scope) {
    ensureCounts(scope);
    if (typeof scope.battles !== 'number') { scope.battles = 0; }
    if (typeof scope.rounds !== 'number') { scope.rounds = 0; }
    if (!scope.nat || typeof scope.nat !== 'object') { scope.nat = emptyCounts(); }
    ensureCounts(scope.nat);
    return scope;
  }
  // 原生怪 = 野外随机生成的 Rare / Legendary / Ultimate，其余是玩家训练怪
  const NATIVE_CLASSES = ['Rare', 'Legendary', 'Ultimate'];
  function isNative(cls) { return NATIVE_CLASSES.indexOf(cls) >= 0; }

  function bumpCounts(c, meta, sign) {
    ensureCounts(c);
    c.members = Math.max(0, (c.members || 0) + sign);
    const add = (obj, k) => {
      if (!k) { return; }
      const v = (obj[k] || 0) + sign;
      if (v > 0) { obj[k] = v; } else { delete obj[k]; }
    };
    add(c.byClass, meta.cls);
    add(c.byAttack, meta.attack);
    add(c.byWeak, meta.weak);
    add(c.byRes, meta.res);
    add(c.byPL, plBucket(meta.pl));
    add(c.byTrainer, meta.trainer || '(自然生成)');
    const id = String(meta.id);
    const sv = (c.seen[id] || 0) + sign;
    if (sv > 0) { c.seen[id] = sv; } else { delete c.seen[id]; }
  }
  function bump(scope, meta, sign) {
    ensureScope(scope);
    bumpCounts(scope, meta, sign);
    if (isNative(meta.cls)) { bumpCounts(scope.nat, meta, sign); }
  }
  function mergeCounts(dst, src) {
    ensureCounts(dst);
    ensureCounts(src);
    dst.members += src.members || 0;
    SCOPE_KEYS.forEach((k) => {
      const o = src[k] || {};
      Object.keys(o).forEach((kk) => { dst[k][kk] = (dst[k][kk] || 0) + o[kk]; });
    });
    mergeDamageStats(dst, src);
  }
  function mergeScope(dst, src) {
    ensureScope(dst);
    ensureScope(src);
    dst.battles += src.battles || 0;
    mergeCounts(dst, src);
    mergeCounts(dst.nat, src.nat);
  }
  // 兼容版：把整份统计的序列化/写盘挪出关键路径（JPX 结算那一刻不要抢主线程）
  let savePending = false, saveTimer = null, lastSaved = null;
  function saveStore(s) {
    savePending = true;
    if (saveTimer) { return; }
    saveTimer = setTimeout(() => {
      saveTimer = null;
      if (!savePending) { return; }
      savePending = false;
      const run = () => { try { GM_set(STORE_KEY, s); } catch (e) { } };
      if (typeof requestIdleCallback === 'function') { requestIdleCallback(run, { timeout: 2000 }); } else { setTimeout(run, 60); }
    }, 250);
  }
  window.addEventListener('pagehide', () => { try { if (savePending) { GM_set(STORE_KEY, store); } } catch (e) { } }, { passive: true });
  let store = loadStore();

  // ---------------------------------------------------------------------------
  // 2. 怪物数据库（HentaiVerse Monster Database 的 IndexedDB，只读）
  // ---------------------------------------------------------------------------
  let dbPromise = null;
  function openDb() {
    if (dbPromise) { return dbPromise; }
    dbPromise = new Promise((resolve) => {
      try {
        if (!window.indexedDB) { resolve(null); return; }
      } catch (e) { resolve(null); return; }

      const finish = (db) => {
        if (db) { db.onversionchange = () => db.close(); }
        resolve(db);
      };
      const doOpen = () => {
        let req;
        try { req = indexedDB.open(DB_NAME); } catch (e) { finish(null); return; }
        let settled = false;
        req.onsuccess = () => {
          if (settled) { return; }
          settled = true;
          finish(req.result);
        };
        req.onerror = () => { if (!settled) { settled = true; finish(null); } };
        req.onblocked = () => { if (!settled) { settled = true; finish(null); } };
        req.onupgradeneeded = () => {
          // 库不存在时不要替它建库，直接放弃这次打开
          if (!settled) { settled = true; }
          try { req.transaction.abort(); } catch (e) { }
          finish(null);
        };
      };

      // 先确认库存在，避免 open 时凭空创建空库（Chrome 71+ 支持 databases()）
      if (indexedDB.databases) {
        indexedDB.databases().then((list) => {
          const has = Array.isArray(list) && list.some((d) => d && d.name === DB_NAME);
          if (has) { doOpen(); } else { finish(null); }
        }).catch(() => { doOpen(); });
      } else {
        doOpen();
      }
    });
    return dbPromise;
  }

  function idbGet(storeName, key) {
    return openDb().then((db) => {
      if (!db || !db.objectStoreNames.contains(storeName)) { return null; }
      return new Promise((resolve) => {
        let tx;
        try { tx = db.transaction(storeName, 'readonly'); } catch (e) { resolve(null); return; }
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result === undefined ? null : req.result);
        req.onerror = () => resolve(null);
        tx.onabort = () => resolve(null);
      });
    });
  }

  // Monster Database 往 IndexedDB 里写的是**普通对象**（{"0":名字,"2":类型,"3":PL,…}），
  // 不是数组；早期/其它来源可能是数组。两种都按数字下标取值。
  function decodeMonster(id, arr) {
    if (!arr || typeof arr !== 'object') { return null; }
    const classIdx = Number(arr[2]);
    const attackIdx = Number(arr[4]);
    const meta = {
      id: id,
      name: arr[0] || '',
      cls: CLASS_NAMES[classIdx] || ('未知类型#' + classIdx),
      attack: ATTACK_NAMES[attackIdx] || ('未知攻击#' + attackIdx),
      pl: Number(arr[3]) || 0,
      trainer: (arr[5] === undefined || arr[5] === null || arr[5] === '') ? '(自然生成)' : String(arr[5]),
      weak: '未知', weakVal: null,
      res: '未知', resVal: null
    };
    let weak = null, res = null;
    for (let i = 0; i < ELEM_KEYS.length; i++) {
      const v = Number(arr[ELEM_KEYS[i].idx]);
      if (!Number.isFinite(v)) { continue; }
      if (!weak || v < weak.val) { weak = { key: ELEM_KEYS[i].key, val: v }; }
      if (!res || v > res.val) { res = { key: ELEM_KEYS[i].key, val: v }; }
    }
    if (weak && res) {
      if (weak.val === res.val) {
        // 六系抗性完全相同 → 没有「最弱 / 最抗」之分；
        // 若不给它单独一档，会因为遍历顺序（冰在最前）而永远落到「冰」，让两张图看起来一模一样
        meta.weak = TIE_LABEL; meta.weakVal = weak.val;
        meta.res = TIE_LABEL; meta.resVal = res.val;
      } else {
        meta.weak = weak.key; meta.weakVal = weak.val;
        meta.res = res.key; meta.resVal = res.val;
      }
    }
    return meta;
  }

  const metaCache = new Map(); // name -> meta | null
  let dbMissing = false;

  function getMonsterByName(name) {
    if (metaCache.has(name)) { return Promise.resolve(metaCache.get(name)); }
    return idbGet(STORE_NAME_ID, name).then((id) => {
      if (id === null || id === undefined) {
        metaCache.set(name, null);
        return null;
      }
      return idbGet(STORE_NAME_DB(), id).then((arr) => {
        const meta = decodeMonster(id, arr);
        metaCache.set(name, meta);
        return meta;
      });
    }).catch(() => null);
  }

  // ---------------------------------------------------------------------------
  // 3. 战斗采集
  // ---------------------------------------------------------------------------
  function inBattle() {
    return !!(document.getElementById('textlog') && (document.getElementById('battle_right') || document.getElementById('battle_top')));
  }

  function newBattleToken() {
    return 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  let battleToken = null;
  let battleStartedAt = 0;
  let battleCtx = null;
  let battleInitSig = '';
  let battleLogLen = 0;
  let battleNames = [];
  let battleRound = 0;

  // 伤害日志：保存上次看到的整个 textlog 文本快照，用「旧快照后缀 = 新快照前缀」找追加行。
  // 能在 AJAX 重写/截断/整表换节点时仍不重复计数。
  let damageLogInit = false;
  let damageLogSeen = [];
  let pendingDamage = [];

  // 同一个页面里连打多场（JPX 的 ajaxRound 不刷新页面）时，光看「有没有 battleToken」
  // 会把整段会话当成一场，于是场次和怪物数永远停住。用日志里的 "Initializing … ..."
  // 当战斗指纹：它变了就是新的一场。
  // 当前场上怪物名（走和采集同一套清洗），用来判断「换了一层」
  function currentNames() {
    const out = [];
    const nodes = document.querySelectorAll('#battle_right .btm1, .btm1');
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i].querySelector('.btm3');
      if (!n) { continue; }
      let s = '';
      Array.prototype.slice.call(n.childNodes).forEach((c) => {
        if (c.nodeType === 1 && /^mon/.test((c.dataset && c.dataset.field) || '')) { return; }
        s += c.textContent || '';
      });
      const name = cleanMonsterLabel(s);
      if (name) { out.push(name); }
    }
    return out;
  }

  // JPX 自己解析后写进 localStorage 的轮次（preDoBattle 里写的，ajax 换轮也会写）。
  // 结构 {current, total}，主站键 jpx_roundInfo，异世界键 jpx_roundInfo_isekai。
  function jpxRoundState() {
    try {
      const order = location.href.indexOf('isekai') >= 0
        ? ['jpx_roundInfo_isekai', 'jpx_roundInfo']
        : ['jpx_roundInfo', 'jpx_roundInfo_isekai'];
      for (let i = 0; i < order.length; i++) {
        const raw = localStorage.getItem(order[i]);
        if (!raw) { continue; }
        const r = JSON.parse(raw);
        const cur = Number(r && r.current);
        if (cur > 0) { return { current: cur, total: Number(r && r.total) || 0, key: order[i] }; }
      }
    } catch (e) { /* 没装 JPX 或格式变了 */ }
    return null;
  }

  // JPX 每轮把场上怪物（id/name/level/maxHP）写进 jpx_monsterData[_isekai]，
  // 这是官方名，拿去查库不用清洗，比扫 .btm3 可靠得多。
  function jpxMonsterList() {
    try {
      const order = location.href.indexOf('isekai') >= 0
        ? ['jpx_monsterData_isekai', 'jpx_monsterData']
        : ['jpx_monsterData', 'jpx_monsterData_isekai'];
      for (let i = 0; i < order.length; i++) {
        const raw = localStorage.getItem(order[i]);
        if (!raw) { continue; }
        const arr = JSON.parse(raw);
        if (!Array.isArray(arr) || !arr.length) { continue; }
        const out = [];
        for (let k = 0; k < arr.length; k++) {
          const m = arr[k] || {};
          const name = String(m.name || '').trim();
          const id = Number(m.id) || 0;
          if (name) { out.push({ id: id, name: name }); }
        }
        if (out.length) { return out; }
      }
    } catch (e) { /* 同上 */ }
    return [];
  }

  // 当前轮次：三个来源各取一次，然后取最大。
  // 只信单一来源会出事：JPX 的 localStorage 可能还没刷新（或停在上一场），
  // 日志可能只有最近几行；取最大能保证「轮次只会往上走」，不会因为某个源过期被压回去。
  function currentRound() {
    let best = 0;
    const consider = (v) => { const n = Number(v) || 0; if (n > best) { best = n; } };
    try {
      const st = jpxRoundState();
      if (st) { consider(st.current); }
    } catch (e) { /* ignore */ }
    const log = document.getElementById('textlog');
    if (log) {
      const txt = log.textContent || '';
      const all = txt.match(/Round (\d+) \/ (\d+)/g);
      if (all && all.length) {
        const last = all[all.length - 1].match(/Round (\d+) \/ (\d+)/);
        if (last) { consider(last[1]); }
      }
    }
    const panel = document.getElementById('jpx-panel');
    if (panel) {
      const m = (panel.textContent || '').match(/Round[:\s]*(\d+)/);
      if (m) { consider(m[1]); }
    }
    return best;
  }

  function battleInitSignature() {
    const log = document.getElementById('textlog');
    if (!log) { return ''; }
    const txt = (log.textContent || '').replace(/\s+/g, ' ');
    const all = txt.match(/Initializing [^.]{0,80}\.\.\./g);
    return all && all.length ? all[all.length - 1] : '';
  }
  let ctxTries = 0;

  function ensureBattle() {
    if (!inBattle()) { return false; }
    if (!battleToken) {
      battleToken = newBattleToken();
      battleStartedAt = Date.now();
      battleCtx = detectContext();
      ctxTries = 0;
      store.last = {
        token: battleToken, startAt: battleStartedAt, url: location.href,
        world: battleCtx.world, battleType: battleCtx.battleType,
        difficulty: battleCtx.difficulty, floor: battleCtx.floor, monsters: {}
      };
      store.total.battles = (store.total.battles || 0) + 1;
      const g = ensureScope(scopeOf(ctxKey(battleCtx)));
      g.battles += 1;
      saveStore(store);
    }
    return true;
  }

  // 战斗刚开始时日志可能还没渲染出来，类型/难度先记成「未知」；这里补正并迁移分桶
  function refineBattleContext() {
    if (!battleCtx || !battleToken || ctxTries >= 6) { return false; }
    if (battleCtx.battleType !== 'Unknown' && battleCtx.difficulty !== 'Unknown') { return false; }
    ctxTries += 1;
    const now = detectContext();
    const next = {
      world: battleCtx.world,
      battleType: battleCtx.battleType === 'Unknown' ? now.battleType : battleCtx.battleType,
      difficulty: battleCtx.difficulty === 'Unknown' ? now.difficulty : battleCtx.difficulty,
      floor: battleCtx.floor || now.floor
    };
    if (next.battleType === battleCtx.battleType && next.difficulty === battleCtx.difficulty) { return false; }

    const oldKey = ctxKey(battleCtx);
    const newKey = ctxKey(next);
    const oldG = store.groups[oldKey];
    const newG = ensureScope(scopeOf(newKey));
    if (oldG) {
      oldG.battles = Math.max(0, (oldG.battles || 0) - 1);
      if (!oldG.battles && !oldG.members) { delete store.groups[oldKey]; }
      Object.keys(store.last.monsters || {}).forEach((id) => { bump(oldG, store.last.monsters[id], -1); });
    }
    newG.battles += 1;
    Object.keys(store.last.monsters || {}).forEach((id) => { bump(newG, store.last.monsters[id], 1); });

    battleCtx = next;
    store.last.world = next.world;
    store.last.battleType = next.battleType;
    store.last.difficulty = next.difficulty;
    store.last.floor = next.floor;
    saveStore(store);
    return true;
  }

  // .btm3 里不只有名字。打玩家训练的怪（Grindfest / 道具界 / 高塔）时，游戏会额外塞进
  // 「攻击类型, PL」，textContent 拼起来就成了 "LucoaPiercing, 2250" —— 拿这串去查
  // MONSTER_NAME_ID_MAP 必然查不到（诊断文件里 9 只怪全栽在这上面）。
  // 所以这里按「先子节点、再整体文本、最后清洗版」给出候选串，逐个去库里试。
  const ATTACK_SUFFIXES = ['Slashing', 'Piercing', 'Crushing', 'Fire', 'Cold', 'Wind', 'Elec', 'Holy', 'Dark', 'Void'];

  function cleanMonsterLabel(raw) {
    let t = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    if (!t) { return ''; }
    t = t.replace(/[,，]\s*\d+\s*$/, '').trim();
    for (let i = 0; i < ATTACK_SUFFIXES.length; i++) {
      const w = ATTACK_SUFFIXES[i];
      if (t.length > w.length && t.slice(-w.length) === w) { return t.slice(0, -w.length).trim(); }
    }
    return t;
  }

  function readBattleCandidates() {
    const groups = [];
    const seen = new Set();
    const nodes = document.querySelectorAll('#battle_right .btm1 .btm3, .btm1 .btm3');
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const list = [];
      const push = (v) => {
        const s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
        if (s && list.indexOf(s) < 0) { list.push(s); }
      };
      const kids = node.children || [];
      for (let k = 0; k < kids.length; k++) { push(kids[k].textContent); }
      push(node.textContent);
      push(cleanMonsterLabel(node.textContent));
      const sig = list.join('\u0001');
      if (!list.length || seen.has(sig)) { continue; }
      seen.add(sig);
      groups.push(list);
    }
    return groups;
  }

  // 依次拿候选串去查，第一个命中的就是真名。
  function resolveAny(cands) {
    const step = (i) => {
      if (i >= cands.length) { return Promise.resolve(null); }
      return getMonsterByName(cands[i]).then((m) => m || step(i + 1));
    };
    return step(0);
  }

  function addToTotal(meta) {
    bump(store.total, meta, 1);
    if (battleCtx) { bump(scopeOf(ctxKey(battleCtx)), meta, 1); }
  }

  // PL 上限是 2250，这一档单列（2200-2299 会被拆成 2200-2249 与 2250+）
  const PL_CAP = 2250;
  const PL_CAP_LABEL = '2250 上限';
  function plBucket(pl) {
    const n = Number(pl) || 0;
    if (!n) { return '未记录'; }
    if (n >= PL_CAP) { return PL_CAP_LABEL; }
    const b = Math.floor(n / 100) * 100;
    return b + '-' + (b + 99);
  }

  let collecting = false;
  // 结算画面一出，立刻停手：JPX 要在这几百毫秒内读到 #btcp 和 finishbattle.png 才能落库
  function visible(el) {
    if (!el) { return false; }
    if (el.getClientRects && el.getClientRects().length === 0) { return false; }
    return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  }

  // 结算判定：以前只看「#btcp 可见」，但某些主题/布局下它在整场战斗里都算可见，
  // 于是采集每 1.2 秒都提前 return，最后只记到开场那一两次（50 层只读 2 轮就是这么来的）。
  // 现在以「战斗日志里真的出现胜负结论」为主，finishbattle 图标为辅。
  function onResultScreen() {
    try {
      const log = document.getElementById('textlog');
      const txt = log ? (log.textContent || '') : '';
      if (/You are Victorious!|You have been defeated|You were defeated/i.test(txt)) { return true; }
      const fin = document.querySelector('img[src$="finishbattle.png"]');
      return visible(fin);
    } catch (e) { return false; }
  }

  function collectBattle() {
    if (onResultScreen() || collecting) { return Promise.resolve(); }
    // 换层判据（三重，任一命中即新一场）：
    // ① 日志里的 Initializing 行变了；② 日志被清空重写（长度骤降）；③ 场上怪物全换了
    const roundProbe = currentRound();
    const sig = battleInitSignature();
    const logEl = document.getElementById('textlog');
    const logLen = logEl ? (logEl.textContent || '').length : 0;
    const nowNames = currentNames();
    let nextBattle = false;
    // 换场只认「轮次回退」（50 → 1）。
    // 之前还看 Initializing 变化、日志变短、怪物名零重合——这三条在竞技场里**每层都成立**
    // （每层换一批怪、日志每层重写），于是每层都被当成新的一场，场次虚增、轮次基线反复清零，
    // 才会出现「2 场 83 轮」这种数。
    if (battleToken && battleRound && roundProbe && roundProbe < battleRound) { nextBattle = true; }
    if (nextBattle) {
      flushPendingDamage(true);
      pendingDamage = [];
      battleToken = null;
      battleCtx = null;
      battleNames = [];
      battleRound = 0;
    }
    if (sig) { battleInitSig = sig; }
    if (!ensureBattle()) { return Promise.resolve(); }
    // 每轮各自累计：轮次一变就清掉「本场已记」，让同一批怪在新一轮里再记一次
    const roundNow = currentRound();
    if (roundNow && !battleRound) {
      // 新的一场：把基线对齐到当前轮，只记 1 轮，绝不拿 42 去当「差了多少轮」
      battleRound = roundNow;
      store.last.monsters = {};
      store.total.rounds = (store.total.rounds || 0) + 1;
      const sc0 = scopeOf(ctxKey(battleCtx));
      ensureScope(sc0);
      sc0.rounds = (sc0.rounds || 0) + 1;
      saveStore(store);
    } else if (roundNow && roundNow > battleRound) {
      // 漏采几轮就补几轮，但一次最多补 5，避免某个源跳变把总数灌爆
      const step = Math.min(roundNow - battleRound, 5);
      store.last.monsters = {};
      store.total.rounds = (store.total.rounds || 0) + step;
      const sc = scopeOf(ctxKey(battleCtx));
      ensureScope(sc);
      sc.rounds = (sc.rounds || 0) + step;
      battleRound = roundNow;
      saveStore(store);
    }
    refineBattleContext();
    flushPendingDamage();
    collecting = true;
    const jpxMonsters = jpxMonsterList();
    const groups = jpxMonsters.length
      ? jpxMonsters.map((m) => [m.name])
      : readBattleCandidates();
    if (!groups.length) { collecting = false; return Promise.resolve(); }

    return Promise.all(groups.map(resolveAny)).then((list) => {
      let changed = false;
      for (let i = 0; i < list.length; i++) {
        const meta = list[i];
        if (!meta) { continue; }
        const key = String(meta.id);
        if (!store.last.monsters[key]) {
          store.last.monsters[key] = meta;
          addToTotal(meta);
          changed = true;
        }
      }
      if (changed) {
        store.last.url = location.href;
        battleLogLen = logLen;
        battleNames = nowNames.slice();
        saveStore(store);
        if (panelEl && panelVisible) { refreshPanel(); }
      }
    }).catch(() => { /* 数据源不可用时静默 */ }).then(() => { collecting = false; });
  }

  // ---- 怪物 → 玩家伤害：逐条读取 textlog ----
  function contextReadyForDamage(force) {
    if (!battleCtx || !battleToken) { return false; }
    if (force) { return true; }
    return (battleCtx.battleType !== 'Unknown' && battleCtx.difficulty !== 'Unknown') || ctxTries >= 6;
  }
  function flushPendingDamage(force) {
    if (!pendingDamage.length || !contextReadyForDamage(force)) { return; }
    const arr = pendingDamage;
    pendingDamage = [];
    const key = ctxKey(battleCtx);
    for (let i = 0; i < arr.length; i++) {
      const ev = arr[i];
      addDamageStat(store.total, ev.cls, ev.type, ev.amount);
      addDamageStat(scopeOf(key), ev.cls, ev.type, ev.amount);
    }
    hvmsDebug.damageHits += arr.length;
    saveStore(store);
    if (panelEl && panelVisible) { refreshPanel(); }
  }
  function addBattleDamage(meta, type, amount) {
    const n = Number(amount);
    if (!(n > 0) || !battleCtx || !battleToken) { return; }
    pendingDamage.push({ cls: (meta && meta.cls) || '未知', type: type || 'Unknown', amount: n });
    if (contextReadyForDamage(false)) { flushPendingDamage(); }
  }
  function activeMetaForName(name) {
    const ms = (store.last && store.last.monsters) || {};
    const keys = Object.keys(ms);
    for (let i = 0; i < keys.length; i++) {
      const m = ms[keys[i]];
      if (m && m.name === name) { return m; }
    }
    const cached = metaCache.get(name);
    return cached || null;
  }
  // 只认「怪物 → 玩家」的受伤行。玩家打怪、护盾吸收、反击等行要么以 You/Your 开头，
  // 要么没有 you 作目标，都会被排除。伤害类型从日志里的 "... <Type> damage" 读取。
  function parseIncomingDamage(raw) {
    const t = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    if (!t || /^You\b/i.test(t) || !/\byou\b/i.test(t) || !/\bdamage\b/i.test(t)) { return null; }
    const am = t.match(/^(.+?)\s+(?:hits|crits|glances|uses|casts)\b/i);
    if (!am) { return null; }
    const name = am[1].trim();
    if (!name) { return null; }
    const hits = [];
    const re = /([\d,]+)\s*(?:points?\s+of\s+)?([A-Za-z]+)\s+damage\b/ig;
    let m;
    while ((m = re.exec(t))) {
      const type = ATTACK_TYPE_BY_LOWER[(m[2] || '').toLowerCase()];
      if (!type) { continue; }
      const n = Number(m[1].replace(/,/g, ''));
      if (n > 0) { hits.push({ type: type, amount: n }); }
    }
    if (!hits.length) {
      const gm = t.match(/([\d,]+)\s+(?:points?\s+of\s+)?damage\b/i);
      if (gm) {
        const n = Number(gm[1].replace(/,/g, ''));
        if (n > 0) { hits.push({ type: 'Unknown', amount: n }); }
      }
    }
    return hits.length ? { name: name, hits: hits } : null;
  }
  function noteDamageEvent(parsed) {
    const token = battleToken;
    const active = activeMetaForName(parsed.name);
    if (active) {
      for (let i = 0; i < parsed.hits.length; i++) {
        addBattleDamage(active, parsed.hits[i].type, parsed.hits[i].amount);
      }
      return;
    }
    resolveAny([parsed.name]).then((meta) => {
      if (token !== battleToken) { return; }
      const use = meta || { cls: '未知' };
      for (let i = 0; i < parsed.hits.length; i++) {
        addBattleDamage(use, parsed.hits[i].type, parsed.hits[i].amount);
      }
    }).catch(() => { /* 静默 */ });
  }
  function scanDamageLog() {
    const log = document.getElementById('textlog');
    if (!log || !inBattle()) { return; }
    const trs = log.querySelectorAll('tr');
    const rows = [];
    for (let i = 0; i < trs.length; i++) {
      rows.push(String(trs[i].textContent || '').replace(/\s+/g, ' ').trim());
    }
    if (!damageLogInit) {
      damageLogInit = true;
      damageLogSeen = rows;
      return;
    }
    // 上次快照的后缀和这次快照的前缀最长匹配 = 已看过且仍在表里的行。
    let overlap = 0;
    const max = Math.min(damageLogSeen.length, rows.length);
    for (let k = max; k > 0; k--) {
      let ok = true;
      for (let j = 0; j < k; j++) {
        if (damageLogSeen[damageLogSeen.length - k + j] !== rows[j]) { ok = false; break; }
      }
      if (ok) { overlap = k; break; }
    }
    for (let i = overlap; i < rows.length; i++) {
      const ev = parseIncomingDamage(rows[i]);
      if (ev) { noteDamageEvent(ev); }
    }
    damageLogSeen = rows;
  }

  let battleTimer = null;
  // 常驻哨兵：不管面板开没开，只要进了战斗页就保证采集在跑。
  // 之前只在 boot 时判一次 inBattle()，战斗 DOM 稍晚出现就永远不采，非得点开面板才补上。
  let lifecycleTimer = null;
  function watchBattleLifecycle() {
    if (lifecycleTimer) { return; }
    lifecycleTimer = setInterval(() => {
      if (inBattle() && !onResultScreen()) {
        if (!battleTimer) { startBattleWatcher(); }
      } else if (battleTimer && !inBattle()) {
        clearInterval(battleTimer);
        battleTimer = null;
      }
    }, 1500);
    if (inBattle()) { startBattleWatcher(); }
  }

  function startBattleWatcher() {
    if (battleTimer) { return; }
    if (!inBattle()) { return; }
    battleTimer = setInterval(() => {
      if (onResultScreen()) { scanDamageLog(); flushPendingDamage(true); return; }
      if (!inBattle()) {
        clearInterval(battleTimer);
        battleTimer = null;
        return;
      }
      if (!collecting) { collectBattle().then(scanDamageLog).catch(() => { /* 静默 */ }); }
    }, 1200);
    collectBattle().then(scanDamageLog).catch(() => { /* 静默 */ });
  }

  // ---------------------------------------------------------------------------
  // 4. 统计与图表
  // ---------------------------------------------------------------------------
  // 筛选：世界 / 战斗类型 / 难度（只作用于累计视图；空串 = 全部）
  const FILTER_KEY = 'monsterStatsFilterV1';
  let filter = { world: '', type: '', diff: '', excludeNative: true };
  (function loadFilter() {
    const f = GM_get(FILTER_KEY, null);
    if (f && typeof f === 'object') {
      filter.world = typeof f.world === 'string' ? f.world : '';
      filter.type = typeof f.type === 'string' ? f.type : '';
      filter.diff = typeof f.diff === 'string' ? f.diff : '';
      filter.excludeNative = (typeof f.excludeNative === 'boolean') ? f.excludeNative : true;
    }
  })();
  function saveFilter() { GM_set(FILTER_KEY, filter); }
  function filterOn() { return !!(filter.world || filter.type || filter.diff); }
  function matchKey(key) {
    const parts = key.split('|');
    if (filter.world && parts[0] !== filter.world) { return false; }
    if (filter.type && parts[1] !== filter.type) { return false; }
    if (filter.diff && parts[2] !== filter.diff) { return false; }
    return true;
  }
  function rawScoped() {
    let base;
    if (!filterOn()) {
      base = store.total;
    } else {
      base = emptyTotal();
      Object.keys(store.groups).forEach((k) => { if (matchKey(k)) { mergeScope(base, store.groups[k]); } });
    }
    return ensureScope(base);
  }
  // 排除原生怪：每个维度都减去 nat 那一份（battles 不减，场次是战斗次数不是怪物数）
  function excludeNativeView(base) {
    if (!filter.excludeNative) { return base; }
    const nat = base.nat || emptyCounts();
    if (!nat.members) { return base; }
    const out = emptyTotal();
    out.battles = base.battles;
    // 轮次与「图鉴种数」是统计量，不参与「原生怪」扣减，必须原样带过来；
    // 之前漏了这两行，勾了「排除原生怪」就永远显示 0 轮。
    out.rounds = base.rounds || 0;
    out.seen = base.seen || {};
    out.members = Math.max(0, base.members - (nat.members || 0));
    SCOPE_KEYS.forEach((k) => {
      const src = base[k] || {};
      const sub = nat[k] || {};
      Object.keys(src).forEach((kk) => {
        const v = (src[kk] || 0) - (sub[kk] || 0);
        if (v > 0) { out[k][kk] = v; }
      });
    });
    const bd = base.byDamage || {};
    const nd = nat.byDamage || {};
    Object.keys(bd).forEach((cls) => {
      const a = bd[cls] || {};
      const b = nd[cls] || {};
      const sum = Math.max(0, (a.sum || 0) - (b.sum || 0));
      const hits = Math.max(0, (a.hits || 0) - (b.hits || 0));
      if (!sum && !hits) { return; }
      const bucket = emptyDamageBucket();
      bucket.sum = sum; bucket.hits = hits;
      const at = a.byType || {};
      const bt = b.byType || {};
      Object.keys(at).forEach((type) => {
        const st = Math.max(0, (at[type].sum || 0) - ((bt[type] && bt[type].sum) || 0));
        const ht = Math.max(0, (at[type].hits || 0) - ((bt[type] && bt[type].hits) || 0));
        if (st || ht) { bucket.byType[type] = { sum: st, hits: ht }; }
      });
      out.byDamage[cls] = bucket;
    });
    out.nat = nat;
    return out;
  }
  function scopedTotal() { return excludeNativeView(rawScoped()); }

  function aggregateStored(obj) {
    return Object.keys(obj || {}).map((k) => ({ label: k, count: obj[k] }))
      .sort((a, b) => b.count - a.count || String(a.label).localeCompare(String(b.label)));
  }

  // 伤害分布：每行是该怪物类型的总伤害/命中次数，及该类内部伤害类型最高的那个。
  // 占比列 = 该类总伤害 / 当前筛选后所有怪物造成的伤害总和。
  function damageTotals(t) {
    const out = { sum: 0, hits: 0 };
    const d = (t && t.byDamage) || {};
    Object.keys(d).forEach((cls) => {
      out.sum += d[cls].sum || 0;
      out.hits += d[cls].hits || 0;
    });
    return out;
  }
  function attackTypeSort(type) {
    const i = ATTACK_NAMES.indexOf(type);
    return i < 0 ? 99 : i;
  }
  function topAttackText(bucket) {
    const bt = bucket.byType || {};
    const items = Object.keys(bt).filter((k) => (bt[k] && bt[k].sum) > 0)
      .map((k) => ({ type: k, sum: bt[k].sum }))
      .sort((a, b) => b.sum - a.sum || attackTypeSort(a.type) - attackTypeSort(b.type));
    if (!items.length || !bucket.sum) { return '未知'; }
    const topSum = items[0].sum;
    const tops = items.filter((x) => x.sum === topSum).map((x) => ATTACK_SHORT[x.type] || ATTACK_CN[x.type] || x.type);
    return tops.join('/') + (tops.length > 1 ? ' 各' : '') + pct(topSum, bucket.sum);
  }
  function damageRows(t) {
    return Object.keys(t.byDamage || {}).map((cls) => {
      const d = t.byDamage[cls];
      return {
        label: cls,
        sum: d.sum || 0,
        hits: d.hits || 0,
        avg: d.hits ? (d.sum || 0) / d.hits : 0,
        top: topAttackText(d),
        count: d.sum || 0
      };
    }).filter((r) => r.sum > 0 || r.hits > 0)
      .sort((a, b) => b.avg - a.avg || b.sum - a.sum || String(a.label).localeCompare(String(b.label)));
  }
  function fmtInt(n) { return Math.round(Number(n) || 0).toLocaleString('en-US'); }
  function fmtAvg(n) {
    const v = Number(n) || 0;
    if (v >= 100) { return fmtInt(v); }
    return v.toLocaleString('en-US', { maximumFractionDigits: 1 });
  }
  function fmtCompact(n) {
    n = Number(n) || 0;
    if (n >= 1e8) { return (n / 1e8).toFixed(1).replace(/\.0$/, '') + '亿'; }
    if (n >= 1e4) { return (n / 1e4).toFixed(1).replace(/\.0$/, '') + '万'; }
    return fmtInt(n);
  }

  function plSortKey(label) {
    if (label === '未记录') { return -1; }
    if (label === PL_CAP_LABEL) { return PL_CAP; }
    return parseInt(label, 10) || 0;
  }

  function dimLabel(dim, attrMode) {
    switch (dim) {
      case 'class': return '怪物类型';
      case 'attack': return '攻击类型';
      case 'attr':
        if (attrMode === 'both') { return '属性（最弱 / 最抗 对比）'; }
        return attrMode === 'res' ? '属性（最抗元素）' : '属性（最弱元素）';
      case 'pl': return 'PL 分布（每 100 一档，2250 上限单列）';
      case 'trainer': return '训练师';
      case 'damage': return '伤害分布';
      default: return dim;
    }
  }

  function labelText(dim, label) {
    if (dim === 'damage') { return labelText('class', label); }
    if (dim === 'class') { return CLASS_CN[label] ? (label + ' · ' + CLASS_CN[label]) : label; }
    if (dim === 'attack') { return ATTACK_CN[label] ? (label + ' · ' + ATTACK_CN[label]) : label; }
    if (dim === 'attr') {
      if (label === '未知') { return '未知'; }
      if (label === TIE_LABEL) { return '全平（六系相同）'; }
      return label + '属性';
    }
    if (dim === 'pl') {
      if (label === '未记录') { return '未记录'; }
      if (label === PL_CAP_LABEL) { return 'PL 2250（上限）'; }
      return 'PL ' + label;
    }
    return label;
  }

  function colorFor(dim, label, index) {
    if (dim === 'attr' && ELEM_COLORS[label]) { return ELEM_COLORS[label]; }
    return PALETTE[index % PALETTE.length];
  }

  // ---- 柱状图（DOM） ----
  function renderBars(rows, total, dim) {
    const wrap = document.createElement('div');
    wrap.className = 'hvms-bars';
    if (!rows.length) {
      wrap.innerHTML = '<div class="hvms-empty">暂无数据 —— 战斗中会自动累积，或等怪物数据库下载完成。</div>';
      return wrap;
    }
    const max = rows.reduce((m, r) => Math.max(m, r.count), 0) || 1;
    rows.slice(0, 24).forEach((r, i) => {
      const row = document.createElement('div');
      row.className = 'hvms-bar-row';
      const label = document.createElement('span');
      label.className = 'hvms-bar-label';
      label.textContent = labelText(dim, r.label);
      label.title = label.textContent;
      const track = document.createElement('div');
      track.className = 'hvms-bar-track';
      const fill = document.createElement('div');
      fill.className = 'hvms-bar-fill';
      fill.style.width = Math.max(2, (r.count / max) * 100).toFixed(2) + '%';
      fill.style.backgroundColor = colorFor(dim, r.label, i);
      track.appendChild(fill);
      const val = document.createElement('span');
      val.className = 'hvms-bar-val';
      val.textContent = r.count + ' (' + pct(r.count, total) + ')';
      row.appendChild(label);
      row.appendChild(track);
      row.appendChild(val);
      wrap.appendChild(row);
    });
    if (rows.length > 24) {
      const more = document.createElement('div');
      more.className = 'hvms-empty';
      more.textContent = '另有 ' + (rows.length - 24) + ' 项未显示（见右侧表格）';
      wrap.appendChild(more);
    }
    return wrap;
  }

  function pct(n, total) {
    if (!total) { return '0%'; }
    const p = (n / total) * 100;
    return (p >= 10 ? p.toFixed(0) : p.toFixed(1)) + '%';
  }

  // ---- 「最弱 / 最抗」对比：同一批怪，两种口径放一起看 ----
  function attrCompareRows(t) {
    const w = t.byWeak || {};
    const r = t.byRes || {};
    const keys = [];
    ATTR_ORDER.forEach((k) => { if (w[k] || r[k]) { keys.push(k); } });
    Object.keys(w).concat(Object.keys(r)).forEach((k) => { if (keys.indexOf(k) < 0) { keys.push(k); } });
    return keys.map((k) => ({
      label: k,
      weak: w[k] || 0,
      res: r[k] || 0,
      diff: (w[k] || 0) - (r[k] || 0)
    })).sort((a, b) => (b.weak + b.res) - (a.weak + a.res) || ATTR_ORDER.indexOf(a.label) - ATTR_ORDER.indexOf(b.label));
  }

  function renderBarsDual(rows, total) {
    const wrap = document.createElement('div');
    wrap.className = 'hvms-bars hvms-bars-dual';
    const tip = document.createElement('div');
    tip.className = 'hvms-dual-tip';
    tip.innerHTML = '<span class="hvms-dot" style="background:' + WEAK_COLOR + '"></span>上条 = 作为「最弱元素」的只次'
      + '<span class="hvms-dot" style="background:' + RES_COLOR + '"></span>下条 = 作为「最抗元素」的只次';
    wrap.appendChild(tip);
    if (!rows.length) {
      wrap.innerHTML += '<div class="hvms-empty">暂无数据 —— 战斗中会自动累积，或等怪物数据库下载完成。</div>';
      return wrap;
    }
    const max = rows.reduce((m, r) => Math.max(m, r.weak, r.res), 0) || 1;
    rows.forEach((r) => {
      const row = document.createElement('div');
      row.className = 'hvms-bar-row hvms-bar-dual';
      const label = document.createElement('span');
      label.className = 'hvms-bar-label';
      label.textContent = labelText('attr', r.label);
      label.title = label.textContent;
      const tracks = document.createElement('div');
      tracks.className = 'hvms-dual-tracks';
      [[r.weak, WEAK_COLOR], [r.res, RES_COLOR]].forEach(([v, color]) => {
        const track = document.createElement('div');
        track.className = 'hvms-bar-track';
        const fill = document.createElement('div');
        fill.className = 'hvms-bar-fill';
        fill.style.width = Math.max(v ? 2 : 0, (v / max) * 100).toFixed(2) + '%';
        fill.style.backgroundColor = color;
        track.appendChild(fill);
        tracks.appendChild(track);
      });
      const val = document.createElement('span');
      val.className = 'hvms-bar-val hvms-dual-val';
      val.textContent = r.weak + ' / ' + r.res;
      val.title = '最弱 ' + r.weak + ' 只次（' + pct(r.weak, total) + '）· 最抗 ' + r.res + ' 只次（' + pct(r.res, total) + '）';
      row.appendChild(label);
      row.appendChild(tracks);
      row.appendChild(val);
      wrap.appendChild(row);
    });
    return wrap;
  }

  function renderPieDual(rows, total) {
    const box = document.createElement('div');
    box.className = 'hvms-pie-box';
    if (!rows.length) {
      box.innerHTML = '<div class="hvms-empty">暂无数据 —— 战斗中会自动累积，或等怪物数据库下载完成。</div>';
      return box;
    }
    const canvas = document.createElement('canvas');
    canvas.className = 'hvms-pie-canvas hvms-pie-dual';
    const legend = document.createElement('div');
    legend.className = 'hvms-pie-legend';
    const head = document.createElement('div');
    head.className = 'hvms-legend-row hvms-dual-tip';
    head.innerHTML = '<span class="hvms-dot" style="background:' + WEAK_COLOR + '"></span>内圈 = 最弱元素'
      + '<span class="hvms-dot" style="background:' + RES_COLOR + '"></span>外圈 = 最抗元素';
    legend.appendChild(head);
    rows.forEach((r) => {
      const line = document.createElement('div');
      line.className = 'hvms-legend-row';
      const dot = document.createElement('span');
      dot.className = 'hvms-dot';
      dot.style.backgroundColor = ELEM_COLORS[r.label] || '#9aa7b6';
      const txt = document.createElement('span');
      txt.className = 'hvms-legend-text';
      txt.textContent = labelText('attr', r.label) + ' · 弱 ' + r.weak + ' / 抗 ' + r.res;
      txt.title = txt.textContent;
      line.appendChild(dot);
      line.appendChild(txt);
      legend.appendChild(line);
    });
    box.appendChild(canvas);
    box.appendChild(legend);

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const cw = canvas.clientWidth || 320;
      const ch = canvas.clientHeight || 320;
      canvas.width = Math.max(1, Math.round(cw * dpr));
      canvas.height = Math.max(1, Math.round(ch * dpr));
      const ctx = canvas.getContext('2d');
      if (!ctx) { return; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);
      const cx = cw / 2, cy = ch / 2;
      const outer = Math.min(cw, ch) / 2 - 8;
      const inner = outer * 0.62;
      const ring = (key, r0, r1) => {
        const sum = rows.reduce((s, x) => s + x[key], 0) || 1;
        let angle = -Math.PI / 2;
        rows.forEach((x) => {
          const v = x[key];
          if (!v) { return; }
          const sweep = (v / sum) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(cx, cy, r1, angle, angle + sweep);
          ctx.arc(cx, cy, r0, angle + sweep, angle, true);
          ctx.closePath();
          ctx.fillStyle = ELEM_COLORS[x.label] || '#9aa7b6';
          ctx.globalAlpha = key === 'weak' ? 1 : 0.55;
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          angle += sweep;
        });
      };
      ring('res', inner, outer);
      ring('weak', inner * 0.46, inner);
      ctx.beginPath();
      ctx.arc(cx, cy, inner * 0.44, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.fillStyle = '#14406b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold ' + Math.max(11, Math.round(outer * 0.17)) + 'px sans-serif';
      ctx.fillText(String(total), cx, cy - 5);
      ctx.font = Math.max(9, Math.round(outer * 0.1)) + 'px sans-serif';
      ctx.fillStyle = '#55708c';
      ctx.fillText('只次', cx, cy + outer * 0.13);
    };
    requestAnimationFrame(() => { requestAnimationFrame(draw); });
    return box;
  }

  // ---- 饼图（Canvas） ----
  function renderPie(rows, total, dim, unitLabel) {
    const box = document.createElement('div');
    box.className = 'hvms-pie-box';
    if (!rows.length) {
      box.innerHTML = '<div class="hvms-empty">暂无数据 —— 战斗中会自动累积，或等怪物数据库下载完成。</div>';
      return box;
    }
    // 最多 12 片，其余合并
    let items = rows.map((r, i) => ({ label: r.label, count: r.count, color: colorFor(dim, r.label, i) }));
    if (items.length > 12) {
      const rest = items.slice(12);
      items = items.slice(0, 12);
      items.push({ label: '其他 (' + rest.length + ' 项)', count: rest.reduce((s, r) => s + r.count, 0), color: '#c9d6e4' });
    }

    const canvas = document.createElement('canvas');
    canvas.className = 'hvms-pie-canvas';
    const legend = document.createElement('div');
    legend.className = 'hvms-pie-legend';
    items.forEach((it) => {
      const line = document.createElement('div');
      line.className = 'hvms-legend-row';
      const dot = document.createElement('span');
      dot.className = 'hvms-dot';
      dot.style.backgroundColor = it.color;
      const txt = document.createElement('span');
      txt.className = 'hvms-legend-text';
      txt.textContent = labelText(dim, it.label) + ' · ' + it.count + ' (' + pct(it.count, total) + ')';
      txt.title = txt.textContent;
      line.appendChild(dot);
      line.appendChild(txt);
      legend.appendChild(line);
    });
    box.appendChild(canvas);
    box.appendChild(legend);

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const cw = canvas.clientWidth || 320;
      const ch = canvas.clientHeight || 320;
      canvas.width = Math.max(1, Math.round(cw * dpr));
      canvas.height = Math.max(1, Math.round(ch * dpr));
      const ctx = canvas.getContext('2d');
      if (!ctx) { return; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);
      const cx = cw / 2, cy = ch / 2;
      const radius = Math.min(cw, ch) / 2 - 8;
      const sum = items.reduce((s, it) => s + it.count, 0) || 1;
      let angle = -Math.PI / 2;
      items.forEach((it) => {
        const sweep = (it.count / sum) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radius, angle, angle + sweep);
        ctx.closePath();
        ctx.fillStyle = it.color;
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        angle += sweep;
      });
      // 空心圆心，显示总数
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 0.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.fillStyle = '#14406b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold ' + Math.max(12, Math.round(radius * 0.22)) + 'px sans-serif';
      ctx.fillText(dim === 'damage' ? fmtCompact(total) : String(total), cx, cy - 6);
      ctx.font = Math.max(10, Math.round(radius * 0.12)) + 'px sans-serif';
      ctx.fillStyle = '#55708c';
      ctx.fillText(unitLabel || '只次', cx, cy + radius * 0.16);
    };
    // 等布局生效后再画
    requestAnimationFrame(() => { requestAnimationFrame(draw); });
    return box;
  }

  // ---------------------------------------------------------------------------
  // 5. 面板
  // ---------------------------------------------------------------------------
  const CSS = `
  #hvms-overlay { position: fixed; inset: 0; z-index: 2147483000; background: rgba(10, 30, 60, .35); display: flex; align-items: center; justify-content: center; font-family: "Microsoft YaHei", "Segoe UI", Tahoma, Arial, sans-serif; }
  #hvms-panel { position: absolute; width: 920px; max-width: calc(100vw - 24px); height: 660px; max-height: calc(100vh - 24px); display: flex; flex-direction: column; background: #f3f8fd; color: #14406b; border: 2px solid #9cc4e8; border-radius: 10px; box-shadow: 0 18px 48px rgba(16, 60, 110, .35); overflow: hidden; }
  .hvms-head { display: flex; align-items: center; gap: 10px; padding: 10px 14px; background: #dbeafb; border-bottom: 1px solid #9cc4e8; cursor: move; user-select: none; }
  .hvms-title { font-weight: 700; font-size: 15px; letter-spacing: .5px; margin-right: auto; }
  .hvms-seg { display: inline-flex; border: 1px solid #9cc4e8; border-radius: 6px; overflow: hidden; background: #fff; }
  .hvms-seg button { border: 0; background: transparent; color: #14406b; font-size: 12px; padding: 5px 10px; cursor: pointer; font-family: inherit; }
  .hvms-seg button + button { border-left: 1px solid #cfe0f2; }
  .hvms-seg button.on { background: #2b74c4; color: #fff; }
  .hvms-close { border: 0; background: transparent; color: #2b74c4; font-size: 16px; width: 28px; height: 28px; border-radius: 6px; cursor: pointer; }
  .hvms-close:hover { background: #c9def5; }
  .hvms-tabs { display: flex; gap: 4px; padding: 8px 14px 0; flex-wrap: wrap; }
  .hvms-tabs button { border: 1px solid #9cc4e8; border-bottom: 0; background: #eaf2fb; color: #2b74c4; border-radius: 6px 6px 0 0; padding: 6px 12px; font-size: 12px; cursor: pointer; font-family: inherit; }
  .hvms-tabs button.on { background: #fff; color: #14406b; font-weight: 700; box-shadow: inset 0 -2px 0 #2b74c4; }
  .hvms-subline { display: flex; align-items: center; gap: 10px; min-height: 26px; padding: 0 16px; font-size: 12px; color: #55708c; }
  .hvms-subline .hvms-hint { margin-left: auto; }
  .hvms-filters { display: flex; align-items: center; gap: 12px; padding: 6px 14px 0; font-size: 12px; color: #55708c; flex-wrap: wrap; }
  .hvms-filter { display: inline-flex; align-items: center; gap: 5px; }
  .hvms-filter select { font-family: inherit; font-size: 12px; color: #14406b; background: #fff; border: 1px solid #9cc4e8; border-radius: 5px; padding: 2px 4px; outline: none; }
  .hvms-filter select:disabled { opacity: .45; cursor: not-allowed; }
  .hvms-fhint { margin-left: auto; color: #7d92a8; }
  .hvms-native { cursor: pointer; user-select: none; color: #27527d; }
  .hvms-native input { margin: 0 1px 0 0; vertical-align: -2px; cursor: pointer; }
  .hvms-native-note { color: #7d92a8; }
  .hvms-badge { display: inline-block; padding: 1px 8px; border-radius: 10px; background: #e2eefb; color: #2b74c4; border: 1px solid #cfe0f2; }
  .hvms-warn { color: #b42318; }
  .hvms-body { flex: 1; display: flex; gap: 12px; padding: 8px 14px 0; min-height: 0; }
  .hvms-chartarea { flex: 1; min-width: 0; overflow: auto; background: #fff; border: 1px solid #d5e5f5; border-radius: 8px; padding: 12px; }
  .hvms-tablewrap { width: 380px; overflow: auto; background: #fff; border: 1px solid #d5e5f5; border-radius: 8px; }
  .hvms-table { width: 100%; border-collapse: collapse; font-size: 12px; }
  .hvms-table th { position: sticky; top: 0; background: #eaf2fb; color: #2b74c4; text-align: left; padding: 7px 9px; font-weight: 700; border-bottom: 1px solid #cfe0f2; }
  .hvms-table td { padding: 6px 9px; border-bottom: 1px solid #eef4fb; }
  .hvms-table tr:hover td { background: #f5faff; }
  .hvms-table .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .hvms-table .nm { word-break: break-word; }
  .hvms-bars { display: flex; flex-direction: column; gap: 9px; }
  .hvms-bar-row { display: flex; align-items: center; gap: 8px; font-size: 12px; }
  .hvms-bar-label { width: 150px; flex: 0 0 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #27527d; }
  .hvms-bar-track { flex: 1; height: 16px; background: #edf4fb; border-radius: 4px; overflow: hidden; }
  .hvms-bar-fill { height: 100%; border-radius: 4px; transition: width .3s ease; }
  .hvms-bar-val { width: 86px; flex: 0 0 86px; text-align: right; color: #55708c; font-variant-numeric: tabular-nums; }
  .hvms-dual-tip { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 4px; font-size: 11px; color: #55708c; }
  .hvms-dual-tip .hvms-dot + .hvms-dot { margin-left: 8px; }
  .hvms-bar-dual { gap: 10px; }
  .hvms-dual-tracks { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
  .hvms-bar-dual .hvms-bar-track { flex: 0 0 9px; height: 9px; }
  .hvms-dual-val { width: 96px; flex: 0 0 96px; }
  .hvms-pie-dual { flex-basis: 260px; width: 260px; height: 260px; }
  .hvms-pie-box { display: flex; align-items: center; gap: 14px; height: 100%; }
  .hvms-pie-canvas { width: 300px; height: 300px; flex: 0 0 300px; }
  .hvms-pie-legend { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; font-size: 12px; max-height: 320px; overflow: auto; }
  .hvms-legend-row { display: flex; align-items: center; gap: 7px; }
  .hvms-dot { width: 10px; height: 10px; border-radius: 3px; flex: 0 0 10px; }
  .hvms-legend-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .hvms-foot { padding: 8px 16px 10px; font-size: 12px; color: #55708c; display: flex; align-items: center; gap: 12px; }
  .hvms-foot .spacer { flex: 1; }
  .hvms-foot button { border: 1px solid #cfe0f2; background: #fff; color: #2b74c4; border-radius: 6px; padding: 4px 10px; font-size: 12px; cursor: pointer; font-family: inherit; }
  .hvms-foot button.danger { color: #b42318; border-color: #f0c4be; }
  .hvms-foot button.danger.armed { background: #b42318; color: #fff; }
  .hvms-empty { padding: 24px 12px; color: #7d92a8; font-size: 12px; text-align: center; }
  #hvms-fab { position: fixed; right: 14px; bottom: 14px; z-index: 2147482000; width: 42px; height: 42px; border-radius: 50%; border: 2px solid #9cc4e8; background: #fff; color: #2b74c4; font-size: 18px; cursor: pointer; box-shadow: 0 4px 14px rgba(16, 60, 110, .25); display: flex; align-items: center; justify-content: center; }
  #hvms-fab:hover { background: #dbeafb; }
  `;

  let styleInjected = false;
  function injectStyle() {
    if (styleInjected) { return; }
    styleInjected = true;
    if (typeof GM_addStyle === 'function') { GM_addStyle(CSS); return; }
    const style = document.createElement('style');
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  let panelEl = null;
  let panelVisible = false;
  let dim = 'class';      // class | attack | attr | pl | trainer | damage
  let attrMode = 'weak';  // weak | res
  let chart = 'bar';      // bar | pie
  let armedClear = false;
  let armedTimer = null;

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text !== undefined) { n.textContent = text; }
    return n;
  }

  function buildPanel() {
    if (panelEl) { return panelEl; }
    injectStyle();

    const overlay = el('div');
    overlay.id = 'hvms-overlay';
    const panel = el('div');
    panel.id = 'hvms-panel';

    // 标题栏
    const head = el('div', 'hvms-head');
    head.appendChild(el('span', 'hvms-title', '📊 怪物分布统计'));

    const chartSeg = el('div', 'hvms-seg');
    [['bar', '柱状图'], ['pie', '饼图']].forEach(([c, t]) => {
      const b = el('button', c === chart ? 'on' : '', t);
      b.dataset.c = c;
      b.addEventListener('click', () => { chart = c; render(); });
      chartSeg.appendChild(b);
    });
    head.appendChild(chartSeg);

    const close = el('button', 'hvms-close', '✕');
    close.title = '关闭';
    close.addEventListener('click', hidePanel);
    head.appendChild(close);
    panel.appendChild(head);

    // 维度 tabs
    const tabs = el('div', 'hvms-tabs');
    [['class', '怪物类型'], ['attack', '攻击类型'], ['attr', '属性'], ['pl', 'PL 分布'], ['trainer', '训练师'], ['damage', '伤害分布']].forEach(([d, t]) => {
      const b = el('button', d === dim ? 'on' : '', t);
      b.dataset.d = d;
      b.addEventListener('click', () => { dim = d; render(); });
      tabs.appendChild(b);
    });
    panel.appendChild(tabs);

    // 筛选行：世界 / 战斗类型 / 难度（累计视图生效）
    const filterBar = el('div', 'hvms-filters');
    filterBar.id = 'hvms-filters';
    const mkSelect = (labelText, key, options) => {
      const wrap = el('label', 'hvms-filter');
      wrap.appendChild(el('span', '', labelText));
      const sel = document.createElement('select');
      sel.dataset.f = key;
      options.forEach(([v, t]) => {
        const o = document.createElement('option');
        o.value = v;
        o.textContent = t;
        sel.appendChild(o);
      });
      sel.value = filter[key];
      sel.addEventListener('change', () => {
        filter[key] = sel.value;
        saveFilter();
        render();
      });
      wrap.appendChild(sel);
      filterBar.appendChild(wrap);
      return sel;
    };
    mkSelect('世界', 'world', [['', '全部'], ['main', '主世界'], ['isekai', '异世界']]);
    mkSelect('战斗类型', 'type', [['', '全部']].concat(Object.keys(BT_LABEL).map((k) => [k, BT_LABEL[k]])));
    mkSelect('难度', 'diff', [['', '全部']].concat(DIFFS.map((d) => [d, DIFF_LABEL[d]])).concat([['Unknown', '未知']]));
    // 原生怪（Rare / Legendary / Ultimate）默认排除
    const natWrap = el('label', 'hvms-filter hvms-native');
    natWrap.title = 'Rare / Legendary / Ultimate 是野外原生怪，勾上后统计里不计它们';
    const natBox = document.createElement('input');
    natBox.type = 'checkbox';
    natBox.id = 'hvms-nat';
    natBox.checked = filter.excludeNative !== false;
    natBox.addEventListener('change', () => { filter.excludeNative = natBox.checked; saveFilter(); render(); });
    natWrap.appendChild(natBox);
    natWrap.appendChild(el('span', '', '排除原生怪'));
    filterBar.appendChild(natWrap);
    const fhint = el('span', 'hvms-fhint', '');
    fhint.id = 'hvms-filter-hint';
    filterBar.appendChild(fhint);
    panel.appendChild(filterBar);

    const subline = el('div', 'hvms-subline');
    subline.id = 'hvms-subline';
    panel.appendChild(subline);

    const body = el('div', 'hvms-body');
    const chartArea = el('div', 'hvms-chartarea');
    chartArea.id = 'hvms-chartarea';
    const tableWrap = el('div', 'hvms-tablewrap');
    tableWrap.id = 'hvms-tablewrap';
    body.appendChild(chartArea);
    body.appendChild(tableWrap);
    panel.appendChild(body);

    const foot = el('div', 'hvms-foot');
    foot.id = 'hvms-foot';
    panel.appendChild(foot);

    overlay.appendChild(panel);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) { hidePanel(); } });

    makeDraggable(panel, head);

    document.body.appendChild(overlay);
    panelEl = overlay;
    return overlay;
  }

  function makeDraggable(panel, handle) {
    let sx = 0, sy = 0, px = 0, py = 0, dragging = false;
    handle.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) { return; }
      dragging = true;
      sx = e.clientX; sy = e.clientY;
      const rect = panel.getBoundingClientRect();
      px = rect.left; py = rect.top;
      panel.style.left = px + 'px';
      panel.style.top = py + 'px';
      panel.style.margin = '0';
      e.preventDefault();
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) { return; }
      panel.style.left = (px + e.clientX - sx) + 'px';
      panel.style.top = (py + e.clientY - sy) + 'px';
    });
    window.addEventListener('mouseup', () => { dragging = false; });
  }

  function render() {
    if (!panelEl) { return; }

    // tabs 高亮
    panelEl.querySelectorAll('.hvms-tabs button').forEach((b) => {
      b.classList.toggle('on', b.dataset.d === dim);
    });
    panelEl.querySelectorAll('.hvms-seg button').forEach((b) => {
      if (b.dataset.c) { b.classList.toggle('on', b.dataset.c === chart); }
    });
    // 属性子行的「最弱/最抗/对比」分段
    panelEl.querySelectorAll('#hvms-subline .hvms-seg button').forEach((b) => {
      if (b.dataset.m) { b.classList.toggle('on', b.dataset.m === attrMode); }
    });

    // 筛选行：三个下拉 + 「排除原生怪」勾选
    panelEl.querySelectorAll('#hvms-filters select').forEach((sel) => {
      sel.value = filter[sel.dataset.f] || '';
    });
    const natBox = panelEl.querySelector('#hvms-nat');
    if (natBox) { natBox.checked = filter.excludeNative !== false; }
    const fhint = panelEl.querySelector('#hvms-filter-hint');
    if (fhint) {
      fhint.textContent = filterOn() ? '已按筛选条件合并' : '全部战斗';
    }

    // 子行：属性模式 / 数据源提示
    const subline = panelEl.querySelector('#hvms-subline');
    subline.textContent = '';
    subline.appendChild(el('span', '', dimLabel(dim, attrMode)));
    if (dim === 'attr') {
      const seg = el('div', 'hvms-seg');
      [['weak', '最弱元素'], ['res', '最抗元素'], ['both', '对比']].forEach(([m, t]) => {
        const b = el('button', m === attrMode ? 'on' : '', t);
        b.dataset.m = m;
        b.addEventListener('click', () => { attrMode = m; render(); });
        seg.appendChild(b);
      });
      subline.appendChild(seg);
    }
    const hint = el('span', 'hvms-hint');
    if (dbMissing) { hint.textContent = '⚠ 未找到怪物数据库，请先安装 HentaiVerse Monster Database 脚本'; }
    else if (inBattle()) { hint.textContent = '战斗中每轮自动并入累计（按怪物去重）'; }
    subline.appendChild(hint);

    // 正在打的时候，把这一场的世界 / 类型 / 难度和已识别数当徽章显示
    if (inBattle() && store.last && store.last.token) {
      const L = store.last;
      const ctxt = [WORLD_LABEL[L.world] || '主世界', BT_LABEL[L.battleType] || '未知'];
      if (L.difficulty && L.difficulty !== 'Unknown') { ctxt.push(DIFF_LABEL[L.difficulty] || L.difficulty); }
      if (L.battleType === 'Tower' && L.floor) { ctxt.push(L.floor + ' 层'); }
      const n = Object.keys(L.monsters || {}).length;
      if (n) { ctxt.push('本场已识别 ' + n + ' 只'); }
      subline.insertBefore(el('span', 'hvms-badge', ctxt.join(' · ')), hint);
    }
    if (dim === 'damage') {
      subline.insertBefore(el('span', 'hvms-badge', '怪物 → 玩家 · 攻击类型按该类内部分布'), hint);
    }

    // 数据（只统计累计）
    const t = scopedTotal();
    const isDual = dim === 'attr' && attrMode === 'both';
    const isDamage = dim === 'damage';
    let rows;
    if (dim === 'class') { rows = aggregateStored(t.byClass); }
    else if (dim === 'attack') { rows = aggregateStored(t.byAttack); }
    else if (dim === 'attr') { rows = isDual ? attrCompareRows(t) : aggregateStored(attrMode === 'res' ? t.byRes : t.byWeak); }
    else if (dim === 'pl') { rows = aggregateStored(t.byPL); }
    else if (dim === 'trainer') { rows = aggregateStored(t.byTrainer); }
    else if (dim === 'damage') { rows = damageRows(t); }
    else { rows = []; }
    if (dim === 'pl') { rows.sort((a, b) => plSortKey(b.label) - plSortKey(a.label) || b.count - a.count); }
    const dmgTotals = isDamage ? damageTotals(t) : null;
    const total = isDamage ? dmgTotals.sum : t.members;

    // 图表
    const chartArea = panelEl.querySelector('#hvms-chartarea');
    chartArea.textContent = '';
    if (isDual) {
      chartArea.appendChild(chart === 'pie' ? renderPieDual(rows, total) : renderBarsDual(rows, total));
    } else {
      chartArea.appendChild(chart === 'pie' ? renderPie(rows, total, dim, isDamage ? '伤害' : '只次') : renderBars(rows, total, dim));
    }

    // 表格
    const tableWrap = panelEl.querySelector('#hvms-tablewrap');
    tableWrap.textContent = '';
    if (rows.length) {
      const table = el('table', 'hvms-table');
      const thead = document.createElement('thead');
      const tr = document.createElement('tr');
      const heads = isDamage ? ['怪物类型', '平均伤害', '攻击类型', '占比']
        : (isDual ? ['元素', '最弱', '最抗', '净差'] : [dimLabel(dim, attrMode).replace(/（.*?）/, ''), '数量', '占比']);
      heads.forEach((h, i) => {
        const th = el('th', i === 0 ? 'nm' : 'num', h);
        tr.appendChild(th);
      });
      thead.appendChild(tr);
      table.appendChild(thead);
      const tbody = document.createElement('tbody');
      rows.forEach((r) => {
        const row = document.createElement('tr');
        // 表格第一列要跟左边图表一致：class 用「Giant · 巨人」，attr 才加「属性」后缀
        row.appendChild(el('td', 'nm', labelText(isDual ? 'attr' : dim, r.label)));
        if (isDamage) {
          row.appendChild(el('td', 'num', fmtAvg(r.avg)));
          row.appendChild(el('td', 'num', r.top));
          row.appendChild(el('td', 'num', pct(r.sum, total)));
          row.title = '总伤害 ' + fmtInt(r.sum) + ' · 命中 ' + r.hits + ' 次 · 平均 ' + fmtAvg(r.avg);
        } else if (isDual) {
          row.appendChild(el('td', 'num', String(r.weak)));
          row.appendChild(el('td', 'num', String(r.res)));
          row.appendChild(el('td', 'num', (r.diff > 0 ? '+' : '') + r.diff));
        } else {
          row.appendChild(el('td', 'num', String(r.count)));
          row.appendChild(el('td', 'num', pct(r.count, total)));
        }
        tbody.appendChild(row);
      });
      table.appendChild(tbody);
      tableWrap.appendChild(table);
    } else {
      tableWrap.appendChild(el('div', 'hvms-empty', '暂无数据'));
    }

    // 底栏
    const foot = panelEl.querySelector('#hvms-foot');
    foot.textContent = '';
    const raw = rawScoped();
    const excluded = (filter.excludeNative !== false) ? ((raw.nat && raw.nat.members) || 0) : 0;
    const prefix = filterOn() ? '筛选累计' : '累计';
    // 口径按「种族」算，不按怪物 id：主人要的是巨人/龙族/天界……这十几类
    const raceCount = Object.keys(t.byClass || {}).filter((k) => k && k !== '未知').length;
    if (isDamage) {
      foot.appendChild(el('span', '', prefix + '伤害：' + fmtInt(dmgTotals.sum) + ' · ' + fmtInt(dmgTotals.hits) + ' 次命中'));
    } else {
      foot.appendChild(el('span', '', prefix + '：' + t.battles + ' 场 · ' + (t.rounds || 0) + ' 轮 · ' + t.members + ' 只次 · 共 ' + raceCount + ' 类怪物'));
    }
    if (excluded) {
      foot.appendChild(el('span', 'hvms-native-note', '已排除原生怪 ' + excluded + ' 只次'));
    }
    if (filterOn() && (isDamage ? !dmgTotals.hits : !t.members)) {
      foot.appendChild(el('span', 'hvms-warn', '该组合暂无记录'));
    }
    foot.appendChild(el('span', 'spacer'));

    const clear = el('button', armedClear ? 'danger armed' : 'danger', armedClear ? '再点一次确认清空' : '清空累计数据');
    clear.addEventListener('click', () => {
      if (!armedClear) {
        armedClear = true;
        clearTimeout(armedTimer);
        armedTimer = setTimeout(() => { armedClear = false; render(); }, 3000);
        render();
        return;
      }
      armedClear = false;
      clearTimeout(armedTimer);
      store.total = emptyTotal();
      store.groups = {};
      store.last = emptyLast();
      battleToken = null;
      battleCtx = null;
      battleInitSig = '';
      battleLogLen = 0;
      battleNames = [];
      battleRound = 0;
      pendingDamage = [];
      damageLogInit = false;
      damageLogSeen = [];
      hvmsDebug.damageHits = 0;
      saveStore(store);
      render();
    });
    foot.appendChild(clear);

    const refresh = el('button', '', '刷新');
    refresh.addEventListener('click', () => { collectBattle().then(() => { scanDamageLog(); render(); }); });
    foot.appendChild(refresh);
  }

  function showPanel() {
    buildPanel();
    panelEl.style.display = 'flex';
    panelVisible = true;
    // 进战斗页刷新一次（可能本场还没采集到）
    collectBattle().then(() => render());
    render();
    if (inBattle()) { startBattleWatcher(); }
  }

  function hidePanel() {
    if (panelEl) { panelEl.style.display = 'none'; }
    panelVisible = false;
  }

  function refreshPanel() {
    if (panelVisible) { render(); }
  }

  function togglePanel() {
    if (panelVisible) { hidePanel(); } else { showPanel(); }
  }

  // ---------------------------------------------------------------------------
  // 6. 入口：战斗页悬浮按钮
  // ---------------------------------------------------------------------------
  function addFab() {
    if (document.getElementById('hvms-fab')) { return; }
    if (!document.body) { return; }
    // 已并入 HVUT 齿轮菜单（主界面与战斗页都有），不再显示悬浮球
    if (document.getElementById('hvut-top')) { return; }
    const fab = document.createElement('button');
    fab.id = 'hvms-fab';
    fab.type = 'button';
    fab.title = '怪物分布统计';
    fab.textContent = '📊';
    fab.addEventListener('click', togglePanel);
    document.body.appendChild(fab);
  }

  // 把「📊 怪物分布统计」挂进 HVUT 右上角齿轮的悬浮菜单（不改 HVUT 本体）
  // 结构：div > #hvut-top-config-icon(齿轮) + div.hvut-top-sub.hvut-top-config(菜单)
  // 菜单由 #hvut-top 的首次 mouseenter 触发 _top.create() 时才生成，所以这里主动派发一次。
  function installHvutEntry() {
    if (onResultScreen()) { return true; }
    if (document.getElementById('hvms-hvut-entry')) { return true; }
    const top = document.getElementById('hvut-top');
    if (!top) { return false; }
    const gear = top.querySelector('#hvut-top-config-icon');
    if (!gear) { return false; }
    if (!top.querySelector('.hvut-top-config')) {
      try { top.dispatchEvent(new MouseEvent('mouseenter')); } catch (e) { }
    }
    const menu = top.querySelector('.hvut-top-config');
    if (!menu) { return false; }
    const item = document.createElement('div');
    item.id = 'hvms-hvut-entry';
    item.textContent = '📊 怪物分布统计';
    item.title = '怪物累计分布（可筛选世界/战斗类型/难度）· 柱状图 / 饼图';
    item.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      showPanel();
    });
    menu.appendChild(item);
    return true;
  }

  function watchHvutEntry() {
    if (installHvutEntry()) { return; }
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (installHvutEntry() || tries > 60) { clearInterval(timer); }
    }, 1500);
    document.addEventListener('pointerover', () => {
      if (installHvutEntry()) { clearInterval(timer); }
    }, { passive: true });
  }

  function boot() {
    // 战斗页：数据采集 + 悬浮入口（战斗页 HVUT 主界面不加载，齿轮不可用）
    if (inBattle()) {
      ensureBattle();
      startBattleWatcher();
      addFab();
      // 战斗页 DOM 可能晚到，稍后再试几次
      let tries = 0;
      const t = setInterval(() => {
        tries += 1;
        if (!inBattle() || onResultScreen() || document.getElementById('hvms-fab') || tries > 20) { clearInterval(t); }
        if (tries === 1 || !document.getElementById('hvms-fab')) { addFab(); }
      }, 1000);
    } else {
      // 非战斗页：往 HVUT 齿轮菜单挂入口
      watchHvutEntry();
    }
    // 战斗 DOM 常常比脚本晚到（ajaxRound 尤其如此），常驻哨兵兜底
    watchBattleLifecycle();
    // 键盘快捷键：Shift + M（不影响游戏输入框）
    document.addEventListener('keydown', (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) { return; }
      if (e.shiftKey && !e.ctrlKey && !e.altKey && (e.key === 'M' || e.key === 'm')) {
        togglePanel();
      }
    });
  }

  // 暴露给 HVUT 齿轮菜单
  W.HVUTMonsterStats = {
    __v: 1,
    open: showPanel,
    close: hidePanel,
    toggle: togglePanel,
    refresh: () => collectBattle().then(() => { scanDamageLog(); if (panelVisible) { render(); } }),
    getStore: () => store
  };

  // ---------- JPX 写盘事件：一层一事件 ----------
  // JPX 每换一层都会写 jpx_roundInfo 再写 jpx_monsterData（实测 2/2、3/3……每层各写一次）。
  // 采样（1.2s 轮询）会漏层，50 层只记 6 轮就是这么来的；直接挂 setItem 才是一层不落。
  // 控制台 __hvms 可查：hook 触发了多少层、累计多少只
  const hvmsDebug = { rounds: 0, added: 0, lastRound: 0, at: 0, damageHits: 0 };
  try { W.__hvms = hvmsDebug; } catch (e) { /* ignore */ }

  function addRounds(n) {
    if (!n) { return; }
    store.total.rounds = (store.total.rounds || 0) + n;
    if (battleCtx) {
      const sc = scopeOf(ctxKey(battleCtx));
      ensureScope(sc);
      sc.rounds = (sc.rounds || 0) + n;
    }
  }

  function applyJpxRound(list, roundNow) {
    try {
      const r0 = roundNow || currentRound();
      // 轮次回退 = 换了一把：必须先拆掉旧的 battleToken，否则 ensureBattle 会把新场算进旧场
      if (battleRound && r0 && r0 < battleRound) {
        flushPendingDamage(true);
        pendingDamage = [];
        battleToken = null;
        battleCtx = null;
        battleRound = 0;
      }
      if (!ensureBattle()) { return; }
      const r = r0;
      if (!battleRound) { battleRound = r || 1; addRounds(1); }
      else if (r && r > battleRound) { addRounds(Math.min(r - battleRound, 3)); battleRound = r; }
      hvmsDebug.rounds += 1;
      hvmsDebug.lastRound = r;
      store.last.monsters = {};
      const groups = (list || []).map(function (m) { return [String((m && m.name) || '')]; })
        .filter(function (g) { return g[0]; });
      if (!groups.length) { saveStore(store); return; }
      Promise.all(groups.map(resolveAny)).then(function (metas) {
        for (let i = 0; i < metas.length; i++) {
          const meta = metas[i];
          if (!meta) { continue; }
          const key = String(meta.id);
          if (!store.last.monsters[key]) {
            store.last.monsters[key] = meta;
            addToTotal(meta);
            hvmsDebug.added += 1;
          }
        }
        hvmsDebug.at = Date.now();
        saveStore(store);
        if (panelEl && panelVisible) { refreshPanel(); }
      }).catch(function () { /* 静默 */ });
    } catch (e) { /* 绝不影响游戏 */ }
  }

  function installJpxHook() {
    try {
      const sw = (typeof unsafeWindow !== 'undefined' && unsafeWindow) || window;
      if (!sw || !sw.Storage || !sw.Storage.prototype) { return; }
      const proto = sw.Storage.prototype;
      if (proto.__hvmsHooked) { return; }
      const orig = proto.setItem;
      proto.setItem = function (k, v) {
        const ret = orig.apply(this, arguments);
        try {
          if (k === 'jpx_monsterData' || k === 'jpx_monsterData_isekai') {
            const arr = JSON.parse(v);
            let rn = 0;
            try {
              // 用「正在被写的那个 Storage」读轮次，避免拿到沙箱里过期/隔离的副本
              const rk = (sw.location && sw.location.href.indexOf('isekai') >= 0) ? 'jpx_roundInfo_isekai' : 'jpx_roundInfo';
              const raw = this.getItem(rk) || this.getItem('jpx_roundInfo') || this.getItem('jpx_roundInfo_isekai');
              const st = raw ? JSON.parse(raw) : null;
              rn = Number(st && st.current) || 0;
            } catch (e) { rn = 0; }
            if (Array.isArray(arr) && arr.length) { applyJpxRound(arr, rn); }
          }
        } catch (e) { /* 忽略 */ }
        return ret;
      };
      proto.__hvmsHooked = true;
    } catch (e) { /* 沙箱不允许就退回采样 */ }
  }
  installJpxHook();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
