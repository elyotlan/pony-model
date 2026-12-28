// ==UserScript==
// @name         HV 手机竖屏 UI
// @namespace    hv-portrait
// @version      0.9.116
// @description  把 HentaiVerse 的固定横屏页面重排成手机竖屏布局（自适应宽度、上下滚动、触屏导航，兼容 HVUT/装备助手）
// @author       lead
// @match        *://hentaiverse.org/*
// @match        *://alt.hentaiverse.org/*
// @match        *://*.hentaiverse.org/*
// @exclude      *://hentaiverse.org/equip/*
// @exclude      *://alt.hentaiverse.org/equip/*
// @exclude      *://hentaiverse.org/isekai/equip/*
// @exclude      *://alt.hentaiverse.org/isekai/equip/*
// @run-at       document-start
// @downloadURL  https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-portrait.user.js
// @updateURL    https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-portrait.user.js
// @grant        none
// ==/UserScript==

(function () {
const CSS_TEXT = `
/* ===== HV Portrait UI v0.1 ===== */
html.hvm { overflow-x:hidden !important; --hvm-bg:#E3E0D1; --hvm-panel:#EDEBDF; --hvm-line:#5C0D11; --hvm-accent:#9B4E03; --hvm-top:46px; --hvm-bottom:46px; width:100%; -webkit-text-size-adjust:100%; }
html.hvm body { width:100% !important; max-width:100% !important; margin:0 !important; padding:var(--hvm-top) 0 calc(var(--hvm-bottom) + env(safe-area-inset-bottom)) !important; display:block !important; background:var(--hvm-bg) !important; text-align:left !important; font-size:12px !important; overflow-x:hidden !important; }
html.hvm #csp { width:100% !important; max-width:720px !important; height:auto !important; min-height:calc(100dvh - var(--hvm-top) - var(--hvm-bottom)) !important; margin:0 auto !important; border:0 !important; background:var(--hvm-panel) !important; display:flex !important; flex-direction:column !important; position:relative !important; }
html.hvm #mainpane { width:100% !important; height:auto !important; max-width:100% !important; padding:8px !important; overflow:visible !important; box-sizing:border-box !important; flex:1 0 auto !important; }
html.hvm #navbar { display:none !important; }
html.hvm #hvut-top { display:none !important; }
html.hvm #popup_box { position:fixed !important; left:8px !important; right:8px !important; top:auto !important; bottom:calc(var(--hvm-bottom) + env(safe-area-inset-bottom) + 6px) !important; width:auto !important; height:auto !important; max-height:46vh !important; overflow:auto !important; z-index:2100 !important; box-sizing:border-box !important; }
html.hvm #confirm_outer { position:fixed !important; inset:0 !important; z-index:2200 !important; background:rgba(40,20,10,.45) !important; display:flex !important; align-items:center !important; justify-content:center !important; }
html.hvm #confirm_outer[style*="hidden"] { display:none !important; }
html.hvm #confirm_inner { width:min(94vw,460px) !important; max-height:82vh !important; overflow:auto !important; }
html.hvm #infopane, html.hvm .nc { max-width:100% !important; }
html.hvm .csps { display:none !important; }
html.hvm .cspp { height:auto !important; max-height:56vh !important; overflow:auto !important; -webkit-overflow-scrolling:touch !important; }
html.hvm img { max-width:100%; }
html.hvm table { border-collapse:collapse; }

/* top bar */
#hvm-top { position:fixed; top:0; left:0; right:0; height:var(--hvm-top); z-index:3000; background:linear-gradient(#F4F1E5,#E7E3D4); border-bottom:1px solid #5C0D11; box-shadow:0 1px 3px rgba(0,0,0,.12); }
#hvm-top .hvm-in { max-width:720px; height:100%; margin:0 auto; display:flex; align-items:center; gap:6px; padding:0 8px; box-sizing:border-box; }
#hvm-top button, #hvm-top a.hvm-chip { -webkit-appearance:none; appearance:none; border:1px solid #B9A98F; background:#FBF8EC; color:#5C0D11; border-radius:8px; font:700 11px/1 Verdana,"Microsoft YaHei",sans-serif; padding:0 6px; height:30px; display:inline-flex; align-items:center; justify-content:center; gap:4px; white-space:nowrap; }
#hvm-top button.hvm-menu { width:36px; padding:0; font-size:17px; }
#hvm-top .hvm-title { flex:1 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; text-align:center; font:700 14px/1 Verdana,"Microsoft YaHei",sans-serif; color:#5C0D11; }
#hvm-top a.hvm-chip { text-decoration:none; font-weight:700; }
#hvm-top .hvm-chip small { font-weight:400; opacity:.65; }

/* bottom tabs */
#hvm-tabs { position:fixed; left:0; right:0; bottom:0; height:calc(var(--hvm-bottom) + env(safe-area-inset-bottom)); padding-bottom:env(safe-area-inset-bottom); z-index:3000; background:linear-gradient(#EFEBDD,#E3DFD0); border-top:1px solid #5C0D11; display:flex; }
#hvm-tabs a, #hvm-tabs button { flex:1 1 0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px; color:#5C0D11; text-decoration:none; font:700 10px/1 Verdana,"Microsoft YaHei",sans-serif; opacity:.75; }
#hvm-tabs a b, #hvm-tabs button b { font-size:18px; line-height:20px; font-weight:400; }
#hvm-tabs button { border:0; margin:0; padding:0; background:transparent; color:inherit; font:inherit; -webkit-appearance:none; appearance:none; }
#hvm-tabs a.on, #hvm-tabs button.on { opacity:1; color:#9B4E03; background:rgba(155,78,3,.08); }

/* drawer */
#hvm-drawer { position:fixed; inset:0; z-index:4000; display:none; }
#hvm-drawer.open { display:block; }
#hvm-drawer .hvm-mask { position:absolute; inset:0; background:rgba(30,15,5,.5); }
#hvm-drawer .hvm-panel { position:absolute; top:0; left:0; bottom:0; width:min(86vw,400px); background:#F2EFE2; border-right:2px solid #5C0D11; box-shadow:4px 0 18px rgba(0,0,0,.25); display:flex; flex-direction:column; }
#hvm-drawer .hvm-dhead { display:flex; align-items:center; gap:8px; padding:10px 12px; border-bottom:1px solid #5C0D11; background:#E7E2D2; }
#hvm-drawer .hvm-dhead strong { flex:1; font:700 15px/1.2 Verdana,"Microsoft YaHei",sans-serif; }
#hvm-drawer .hvm-dhead button { width:36px; height:36px; border:1px solid #B9A98F; background:#FBF8EC; border-radius:8px; font-size:18px; }
#hvm-drawer .hvm-dbody { flex:1 1 auto; overflow:auto; padding:6px 0 18px; -webkit-overflow-scrolling:touch; }
#hvm-drawer h4 { margin:12px 14px 4px; font:700 12px/1.4 Verdana,"Microsoft YaHei",sans-serif; color:#9B4E03; letter-spacing:.5px; }
#hvm-drawer a.hvm-link, #hvm-drawer button.hvm-link { display:flex; align-items:center; gap:8px; width:100%; box-sizing:border-box; padding:11px 14px; border:0; border-bottom:1px solid #5C0D1114; background:transparent; color:#5C0D11; text-decoration:none; font:700 14px/1.3 Verdana,"Microsoft YaHei",sans-serif; text-align:left; }
#hvm-drawer a.hvm-link:active, #hvm-drawer button.hvm-link:active { background:rgba(155,78,3,.12); }
#hvm-drawer .hvm-note { margin:10px 14px; font:400 11px/1.5 Verdana,"Microsoft YaHei",sans-serif; color:#7a6a58; }
#hvm-drawer .hvm-switch { margin-left:auto; width:38px; height:22px; border-radius:11px; background:#C9C1AE; position:relative; flex:0 0 auto; }
#hvm-drawer .hvm-switch::after { content:''; position:absolute; top:2px; left:2px; width:18px; height:18px; border-radius:50%; background:#fff; transition:.15s; }
#hvm-drawer button.hvm-link[aria-pressed="true"] .hvm-switch { background:#7A8C4B; }
#hvm-drawer button.hvm-link[aria-pressed="true"] .hvm-switch::after { left:18px; }

/* ===== character / equipment ===== */
html.hvm #eqch_outer { height:auto !important; padding:0 !important; display:flex !important; flex-direction:column !important; gap:8px; }
html.hvm #eqch_left, html.hvm #eqch_stats { width:100% !important; height:auto !important; float:none !important; position:static !important; }
html.hvm #eqch_left { display:flex !important; flex-direction:column !important; gap:6px; }
html.hvm #persona_outer { width:100% !important; padding:0 !important; }
html.hvm #persona_outer select { width:100% !important; max-width:100% !important; height:38px; font-size:14px !important; }
html.hvm #persona_outer select > option { font-size:14px !important; width:auto !important; }
html.hvm #persona_new, html.hvm #persona_used { margin:6px auto !important; }
html.hvm #attr_outer { width:100% !important; padding:4px 0 0 !important; }
html.hvm #attr_table { width:100% !important; table-layout:fixed; }
html.hvm #attr_table > tbody > tr > td { height:40px !important; padding:1px 0 !important; }
html.hvm #attr_table > tbody > tr > td:nth-child(1){ width:23% !important; }
html.hvm #attr_table > tbody > tr > td:nth-child(2){ width:12% !important; }
html.hvm #attr_table > tbody > tr > td:nth-child(3){ width:9% !important; padding-left:0 !important; }
html.hvm #attr_table > tbody > tr > td:nth-child(4){ width:9% !important; }
html.hvm #attr_table > tbody > tr > td:nth-child(5){ width:8% !important; text-align:center !important; }
html.hvm #attr_table > tbody > tr > td:nth-child(6){ width:9% !important; padding:2px 2px 0 0 !important; }
html.hvm #attr_table > tbody > tr > td:nth-child(7){ width:8% !important; text-align:center !important; }
html.hvm #attr_table > tbody > tr > td:nth-child(8){ width:22% !important; }
html.hvm #attr_table .fc4 { font-size:13px !important; }
html.hvm #attr_table img { width:26px !important; height:26px !important; padding:0 !important; }
html.hvm #pabonus { width:100% !important; margin:6px 0 0 !important; }
html.hvm #prof_outer { width:100% !important; padding:6px 0 0 !important; }
html.hvm #prof_outer > div { width:100% !important; float:none !important; height:auto !important; margin-top:8px; }
html.hvm #prof_outer table { width:100% !important; height:auto !important; }
html.hvm #prof_outer table td:nth-child(1){ width:auto !important; }
html.hvm #prof_outer table td:nth-child(2){ width:90px !important; }
html.hvm #stats_scrollable { height:auto !important; max-height:none !important; overflow:visible !important; border:0 !important; border-radius:0 !important; padding:0 !important; margin:0 !important; }
html.hvm #stats_scrollable .spc { width:100% !important; padding:8px 0 2px !important; box-sizing:border-box; }
html.hvm #stats_scrollable table { width:100% !important; margin-bottom:6px; }
html.hvm #stats_scrollable td { padding:3px 2px !important; font-size:12px !important; min-width:0 !important; }
html.hvm #eqch_stats { border-top:2px ridge #5C0D12; padding-top:6px; }
html.hvm #eqsh, html.hvm #eqsl { margin:4px auto !important; }
html.hvm #eqsb { height:auto !important; max-height:none !important; overflow:visible !important; }
html.hvm .eqb { width:100% !important; height:auto !important; box-sizing:border-box; padding:8px 10px !important; margin:6px 0 !important; }
html.hvm .eqb > div:first-child .fc4 { font-size:12px !important; }
html.hvm .eqb > div:last-child { font-size:12px !important; line-height:1.35; white-space:normal !important; }
html.hvm .eqb .eqempty { font-size:12px !important; }
html.hvm .hvut-eq-buttons { width:100% !important; max-width:100% !important; flex-wrap:wrap !important; box-sizing:border-box; padding:0 2px; }
html.hvm .hvut-eq-buttons input[type=button], html.hvm .hvut-eq-buttons input[type=text] { min-height:32px; }
html.hvm #hvmepp-overlay { position:fixed !important; top:var(--hvm-top) !important; left:0 !important; right:0 !important; width:100% !important; max-height:calc(100dvh - var(--hvm-top) - var(--hvm-bottom)) !important; z-index:2500 !important; }

/* ===== armory ===== */
html.hvm #armory_outer { height:auto !important; display:flex !important; flex-direction:column !important; }
html.hvm #armory_left { display:flex !important; order:0; flex-direction:row !important; flex-wrap:wrap !important; padding:0 !important; overflow:visible !important; position:relative !important; top:auto !important; z-index:30 !important; background:var(--hvm-panel) !important; border-bottom:1px solid #5C0D11; }
html.hvm #armory_left > a { flex:0 0 auto !important; }
html.hvm #armory_left > div:empty:not(.hvut-side) { display:none !important; }
html.hvm .armory_tab { padding:11px 12px !important; font-size:13px !important; border-radius:0 !important; border:0 !important; white-space:nowrap; }
html.hvm .armory_tab.armory_cur { background:rgba(155,78,3,.14) !important; box-shadow:inset 0 -3px #9B4E03; }
html.hvm #armory_right { width:100% !important; display:flex !important; flex-direction:column !important; }
html.hvm #filterbar { display:flex !important; padding:4px 6px !important; font-size:13px !important; overflow-x:auto !important; justify-content:flex-start !important; flex-wrap:nowrap !important; gap:3px; -webkit-overflow-scrolling:touch; }
html.hvm #filterbar > a { flex:0 0 auto !important; }
html.hvm #filterbar .cfb, html.hvm #filterbar .cfbs { padding:4px 8px; }
html.hvm #equipselect_outer { display:flex !important; height:auto !important; flex-direction:column !important; }
html.hvm #equipselect_right { display:flex !important; flex-direction:column !important; order:-1; width:100% !important; max-height:44vh; overflow:auto !important; border-bottom:1px solid #5C0D11; box-sizing:border-box; }
html.hvm #equipinfo { display:block !important; flex:none !important; max-height:30vh; overflow:auto !important; padding:0 8px !important; box-sizing:border-box; }
html.hvm #equipinfo table { max-width:100% !important; }
html.hvm #itemlist { max-height:16vh; overflow:auto !important; font-size:12px !important; }
html.hvm #equipselect_left { display:flex !important; flex-direction:column !important; width:100% !important; flex:none !important; padding:6px 8px !important; box-sizing:border-box; }
html.hvm #equiplist { height:54vh !important; max-height:54vh !important; overflow:auto !important; -webkit-overflow-scrolling:touch; padding-right:0 !important; }
html.hvm #equipselect_left td, html.hvm #equipselect_left th { padding:9px 2px !important; font-size:12px !important; }
html.hvm #equipselect_left td:first-child { width:auto !important; }
html.hvm #equipselect_left td:last-child { width:74px !important; white-space:nowrap; }
html.hvm #equipselect_left tr.eqselall th { position:sticky; top:0; z-index:3; background:#EDEBDF; }
html.hvm #equipaction { position:sticky !important; bottom:0; z-index:20; background:#EDEBDF; border-top:1px solid #5C0D11; padding:6px 8px !important; }
html.hvm #equipaction input[type=submit] { width:100% !important; min-height:44px !important; font-size:14px !important; }
html.hvm #confirm_inner { background:#F2EFE2; border:2px solid #5C0D11; border-radius:10px; }
html.hvm #confirm_header, html.hvm #confirm_body { padding:6px 10px; }

/* ===== battle ===== */
html.hvm #battle_top { width:100% !important; height:auto !important; padding:2px 2px 0 !important; box-sizing:border-box; text-align:left !important; }
html.hvm #pane_effects { width:100% !important; height:auto !important; float:none !important; margin:0 !important; padding:0 !important; display:flex !important; flex-wrap:wrap !important; gap:2px; align-items:center; }
html.hvm #pane_effects img { width:28px; height:28px; }
html.hvm #pane_effects .effect-duration { font-size:9px; }
html.hvm #battle_main { width:100% !important; display:flex !important; flex-direction:column !important; gap:6px; }
html.hvm #battle_left, html.hvm #battle_right { width:100% !important; height:auto !important; float:none !important; margin:0 !important; overflow:visible !important; padding:0 !important; }
html.hvm #battle_left { order:1; }
html.hvm #battle_right { order:2; border-top:2px ridge #5C0D12; padding-top:6px !important; }
html.hvm #pane_action { width:100% !important; height:auto !important; padding:0 !important; margin:0 0 4px !important; display:flex !important; gap:2px; }
html.hvm #pane_action > div { width:auto !important; float:none !important; flex:1 1 0; min-width:0; }
html.hvm #pane_action img { width:100%; max-width:58px; height:auto; }
html.hvm #pane_vitals { margin:0 !important; transform-origin:top left; }
html.hvm #pane_quickbar { width:100% !important; height:auto !important; }
html.hvm #quickbar { width:100% !important; height:auto !important; padding:0 !important; display:flex !important; flex-wrap:wrap !important; }

html.hvm img.btqi { left:2px; top:5px; }
html.hvm img.btqb { left:-5px; top:-4px; }
html.hvm #infopane { width:100% !important; height:auto !important; min-height:54px; max-height:28vh; box-sizing:border-box; overflow:auto !important; padding:4px 6px !important; }
html.hvm #infopane div[style*="width:601px"] { width:auto !important; float:none !important; }
html.hvm .bttp { width:100% !important; height:40vh !important; min-height:200px; overflow:auto !important; box-sizing:border-box; }
html.hvm #pane_log { height:30vh !important; min-height:150px; }
html.hvm #textlog { width:100% !important; }
html.hvm #textlog td { font-size:12px !important; line-height:1.35; }
html.hvm table.btp { width:100% !important; }
html.hvm td.bts, html.hvm td.btsp { width:50% !important; padding:4px 2px !important; font-size:12px; }
html.hvm div.btsd { padding-left:2px !important; float:none !important; }
html.hvm div.bti1 { width:100% !important; box-sizing:border-box; font-size:12px; }
html.hvm div.bti2 { width:24px; }
html.hvm div.bti3 { width:auto !important; flex:1; }
html.hvm:not(.hvm-paperdoll) #pane_monster { width:100% !important; }
html.hvm:not(.hvm-paperdoll) div.btm1 { width:100% !important; height:auto !important; min-height:50px; box-sizing:border-box; margin:6px 0 !important; }
html.hvm:not(.hvm-paperdoll) div.btm2 { width:58px !important; height:auto !important; }
html.hvm:not(.hvm-paperdoll) div.btm3 { width:calc(100% - 58px) !important; padding:2px 4px 0 !important; box-sizing:border-box; }
html.hvm:not(.hvm-paperdoll) div.btm3 span { position:static !important; float:right; font-size:11px; }
html.hvm:not(.hvm-paperdoll) div.btm3 > div { white-space:normal !important; }
html.hvm:not(.hvm-paperdoll) div.btm4 { width:100% !important; clear:both; float:none !important; margin:0 !important; padding:0 4px; display:flex !important; gap:2px; height:auto !important; }
html.hvm:not(.hvm-paperdoll) div.btm5 { width:120px !important; flex:0 0 auto; }
html.hvm:not(.hvm-paperdoll) div.btm6 { display:none !important; }
html.hvm:not(.hvm-paperdoll) div.btm1 .monster-hp { font-size:11px; text-align:right; padding:0 6px 2px; }
html.hvm:not(.hvm-paperdoll) #ta_monster_1, html.hvm:not(.hvm-paperdoll) #ta_monster_2 { display:none !important; }
html.hvm #expholder { position:relative !important; top:auto !important; left:auto !important; width:100% !important; height:14px !important; margin-top:6px; }
html.hvm #expholder > img:first-child { width:100% !important; }
html.hvm #pane_completion { font-size:12px; }

/* plugin floats */
html.hvm #ctrl-widget { z-index:2400 !important; }
html.hvm #__hv_ctrl_panel { z-index:2399 !important; }
html.hvm .hvut-cfg-div { width:100% !important; padding:0 10px !important; box-sizing:border-box; }

/* ===== HVUT battle / armory side panel ===== */
html.hvm .hvut-bt-outer,
html.hvm .hvut-bt-on.hvut-bt-outer { width:100% !important; margin-left:0 !important; margin-right:0 !important; }
html.hvm .hvut-bt-on.hvut-bt-left,
html.hvm .hvut-bt-on.hvut-bt-right { margin-left:0 !important; margin-right:0 !important; }
html.hvm #hvut-bt-div { position:static !important; left:auto !important; right:auto !important; bottom:auto !important; width:100% !important; height:auto !important; margin:6px 0 0 !important; visibility:visible !important; white-space:normal !important; display:none; }
html.hvm .hvut-bt-on #hvut-bt-div { display:block !important; }
html.hvm #hvut-bt-div > ul { position:relative !important; left:0 !important; right:auto !important; top:auto !important; bottom:auto !important; width:100% !important; height:auto !important; min-height:0 !important; margin:0 0 6px !important; padding:20px 6px 6px !important; box-sizing:border-box; display:flex !important; flex-flow:column !important; }
html.hvm #hvut-bt-div > ul::before { font-size:12px; }
html.hvm .hvut-bt-equip li { height:auto !important; min-height:30px; }
html.hvm .hvut-bt-equip li > a { width:100% !important; white-space:normal !important; overflow:visible !important; text-overflow:clip !important; font-size:12px !important; line-height:1.35; }
html.hvm .hvut-bt-equip li > span:nth-child(2) { width:auto !important; min-width:78px; flex:0 0 auto; }
html.hvm .hvut-bt-equip li > span:nth-child(3) { flex:1 1 auto; min-width:0; }
html.hvm .hvut-bt-items { flex-flow:row wrap !important; width:100% !important; }
html.hvm .hvut-bt-items li { flex:1 1 30% !important; min-width:0; }
html.hvm .hvut-bt-repair { flex-flow:row wrap !important; justify-content:flex-start !important; gap:4px !important; width:100% !important; padding-bottom:8px !important; }
html.hvm #arena_outer, html.hvm #rob_outer, html.hvm #towerstart, html.hvm #grindfest { width:100% !important; height:auto !important; margin:0 !important; }
html.hvm .hvut-bt-outer #arena_list { width:100% !important; table-layout:fixed; }
html.hvm .hvut-bt-outer #arena_list th,
html.hvm .hvut-bt-outer #arena_list td { padding:3px 2px !important; font-size:11px !important; white-space:normal; }
html.hvm .hvut-bt-outer #arena_list tr > * { width:auto !important; }

/* HVUT armory side buttons (装备代码/一键出售/分解...) */
html.hvm .hvm-side-wrap { position:static !important; width:100% !important; flex:1 1 100% !important; order:99; }
html.hvm .hvm-side-wrap > .hvut-side,
html.hvm #armory_left > .hvut-side { position:static !important; width:100% !important; flex:1 1 100%; display:flex !important; flex-direction:row !important; flex-wrap:wrap !important; align-items:center; gap:2px; margin:2px 0 0 !important; padding:2px 0 !important; border-top:1px dashed rgba(92,13,17,.25); }
html.hvm .hvm-side-wrap > .hvut-side input,
html.hvm #armory_left > .hvut-side input { width:auto !important; min-height:30px; margin:0 !important; padding:0 6px !important; font-size:11px !important; white-space:normal; }
html.hvm .hvm-side-wrap > .hvut-side .hvut-side-margin,
html.hvm #armory_left > .hvut-side .hvut-side-margin { margin-bottom:0 !important; }

/* ===== HV 装备助手 floating panels ===== */
html.hvm #eqch_stats #hv-damage-panel,
html.hvm #eqch_stats #hv-mage-panel,
html.hvm #eqch_stats #hv-warrior-panel { position:static !important; left:auto !important; right:auto !important; top:auto !important; bottom:auto !important; width:100% !important; max-width:100% !important; margin:8px 0 0 !important; box-sizing:border-box; }
html.hvm #eqch_stats { position:relative !important; }

/* generic fallback pages */
html.hvm #item_outer, html.hvm #itshop_outer, html.hvm #market_outer, html.hvm #monster_outer, html.hvm #mmail_outer, html.hvm #ability_outer, html.hvm #settings_outer, html.hvm #train_outer { width:100% !important; height:auto !important; display:flex !important; flex-direction:column !important; }
html.hvm #item_outer > div, html.hvm #itshop_outer > div, html.hvm #market_outer > div, html.hvm #monster_outer > div, html.hvm #mmail_outer > div, html.hvm #ability_outer > div { width:auto !important; max-width:100% !important; min-width:0 !important; align-self:stretch !important; height:auto !important; float:none !important; margin:0 0 8px !important; padding:0 !important; }
html.hvm #monster_list { width:100% !important; height:auto !important; }
html.hvm #settings_outer { overflow:visible !important; }
html.hvm #settings_outer table { width:100% !important; }
html.hvm #settings_outer td, html.hvm #settings_outer th { padding:6px 3px !important; }



/* overflow guards */
html.hvm #eqch_left, html.hvm #eqch_stats, html.hvm #attr_outer, html.hvm #prof_outer, html.hvm #stats_scrollable, html.hvm #eqsb { min-width:0 !important; }
html.hvm #stats_scrollable table { table-layout:fixed; }
html.hvm #stats_scrollable td:nth-child(1){ width:34% !important; }
html.hvm #stats_scrollable td:nth-child(2){ width:66% !important; word-break:break-word; }
html.hvm #attr_table td { overflow:visible; }
html.hvm .hvm-in { overflow:hidden; }



/* neutralise HVUT character-page 2-column expansion on mobile */
html.hvm #stats_scrollable { column-count:auto !important; columns:auto !important; height:auto !important; line-height:normal !important; padding:0 !important; overflow:visible !important; }
html.hvm .hvut-ch-break { break-before:auto !important; }
html.hvm .hvut-ch-expand .hvut-ch-break ~ table { width:100% !important; }
html.hvm .hvut-ch-expand .hvut-ch-break ~ table tr { display:table-row !important; width:auto !important; }




/* equipment page / paper-doll interaction fixes */
html.hvm #eqch_stats { margin-left:0 !important; }
html.hvm #stats_scrollable { display:block !important; flex-wrap:nowrap !important; column-count:auto !important; columns:auto !important; }
html.hvm #eqsb.hvpd-rows { height:auto !important; max-height:none !important; overflow:visible !important; position:static !important; }
html.hvm #eqsb.hvpd-rows > .eqb { display:block !important; }
html.hvm #hv-easter-egg { display:none !important; }

/* battle: kill inline absolute positioning from battle js */
html.hvm #battle_right { position:static !important; }
html.hvm #pane_skill, html.hvm #pane_magic, html.hvm #pane_item { height:40vh !important; min-height:200px !important; }



/* hide paper-doll / helper overlays that escape the viewport */

/* equipment rows: children carry a fixed 650px width from the desktop CSS */
html.hvm .eqb { overflow:visible !important; }
html.hvm .eqb > div, html.hvm .eqb > div > div { width:100% !important; max-width:100% !important; box-sizing:border-box; }
html.hvm .eqb > div:last-child { white-space:normal !important; overflow-wrap:anywhere; }
html.hvm .eqb .hvut-eq-info { position:absolute !important; right:6px !important; top:6px !important; width:auto !important; }
html.hvm .eqb > div:first-child { padding-right:120px; }
html.hvm .eqb > div:first-child .fc4 { display:block !important; }

/* purchase: static help blurb wastes the detail slot */

/* battle: monster rows as a grid */
html.hvm:not(.hvm-paperdoll) div.btm1 { display:grid !important; grid-template-columns:58px minmax(0,1fr); grid-template-areas:"num name" "bars bars" "hp hp"; column-gap:4px; padding:5px 6px !important; }
html.hvm:not(.hvm-paperdoll) div.btm2 { grid-area:num; width:52px !important; float:none !important; }
html.hvm:not(.hvm-paperdoll) div.btm3 { grid-area:name; float:none !important; width:auto !important; padding:0 !important; min-width:0; font-size:11px !important; }
html.hvm:not(.hvm-paperdoll) div.btm3 span[data-field] { display:block !important; float:none !important; text-align:right; font-size:11px !important; }
html.hvm:not(.hvm-paperdoll) div.btm4 { grid-area:bars; float:none !important; width:100% !important; }
html.hvm:not(.hvm-paperdoll) div.btm1 .monster-hp { grid-area:hp; justify-self:end; position:static !important; font-size:10px !important; }
html.hvm .bttp { height:auto !important; max-height:42vh !important; min-height:0 !important; }
html.hvm #pane_log { height:32vh !important; }



/* shop page: two 400px panes must stack */
html.hvm #itshop_outer { display:flex !important; flex-direction:column !important; width:100% !important; height:auto !important; }
html.hvm .itshop_pane { width:100% !important; height:auto !important; float:none !important; margin-bottom:8px; }
html.hvm .itshop_pane > div { height:auto !important; }
html.hvm #itshop_outer .cspp, html.hvm #itshop_outer .csps + div { height:auto !important; max-height:48vh !important; }
html.hvm #itshop_outer table { width:100% !important; }
html.hvm #itshop_outer td { font-size:12px !important; }



html.hvm #pane_vitals { overflow:hidden; }


html.hvm .itshop_pane { display:block !important; min-height:300px !important; }
html.hvm .itshop_pane > div { display:block !important; height:auto !important; }
html.hvm #item_pane, html.hvm #shop_pane { display:block !important; width:100% !important; height:auto !important; min-height:260px !important; max-height:46vh !important; overflow:auto !important; }
html.hvm .itshop_pane table { width:100% !important; }
html.hvm .eqb > div:first-child { min-height:20px; }
html.hvm .eqb > div:last-child { margin-top:5px; line-height:1.4; }




/* armory detail content is authored for a 440px pane */
html.hvm #equipinfo .showequip, html.hvm #equipinfo table { width:100% !important; max-width:100% !important; table-layout:fixed; }
html.hvm #equipinfo td, html.hvm #equipinfo th { white-space:normal !important; overflow-wrap:anywhere; font-size:12px; }
html.hvm #equipinfo img { max-width:100% !important; }
html.hvm #equipinfo .showequip > div:first-child { font-size:13px; }


html.hvm .itshop_pane > div { position:static !important; width:100% !important; max-width:100% !important; }
html.hvm .itshop_pane table, html.hvm #item_pane, html.hvm #shop_pane { width:100% !important; }
html.hvm .itshop_pane td { width:auto !important; white-space:normal; }
html.hvm .itshop_pane td:last-child { width:64px !important; white-space:nowrap; }


html.hvm #itshop_outer .itemlist { text-align:left !important; }
html.hvm #itshop_outer .itemlist td:first-child { text-align:left !important; }
html.hvm #itshop_outer .itemlist td:last-child { text-align:right !important; }
html.hvm #attr_table td[colspan] img { width:auto !important; height:30px !important; max-width:150px; }


/* compact attribute table on narrow phones */
@media (max-width: 400px) {
  html.hvm #attr_table .fc4 { font-size:11px !important; }
  html.hvm #attr_table > tbody > tr > td:nth-child(1){ width:20% !important; }
  html.hvm #attr_table > tbody > tr > td:nth-child(2){ width:11% !important; }
  html.hvm #attr_table > tbody > tr > td:nth-child(3){ width:8% !important; }
  html.hvm #attr_table > tbody > tr > td:nth-child(4){ width:8% !important; }
  html.hvm #attr_table > tbody > tr > td:nth-child(5){ width:7% !important; }
  html.hvm #attr_table > tbody > tr > td:nth-child(6){ width:8% !important; }
  html.hvm #attr_table > tbody > tr > td:nth-child(7){ width:7% !important; }
  html.hvm #attr_table > tbody > tr > td:nth-child(8){ width:24% !important; }
  html.hvm #attr_table img { width:22px !important; height:22px !important; }
}
/* footer row: apply button + remaining exp */
html.hvm #attr_table > tbody > tr:last-child { display:block !important; }
html.hvm #attr_table > tbody > tr:last-child > td { border:0; padding:2px 0 !important; height:auto !important; }
html.hvm #attr_table > tbody > tr:last-child > td[colspan="4"] { display:none !important; }
html.hvm #attr_table > tbody > tr:last-child > td[colspan="3"] { display:block !important; width:100% !important; text-align:center; }
html.hvm #attr_table > tbody > tr:last-child > td[colspan="3"] img { width:auto !important; height:34px !important; max-width:100%; }
html.hvm #attr_table > tbody > tr:last-child > td#remaining_exp { display:block !important; width:100% !important; text-align:right; }

/* battle bars scale with the row on narrow phones */
html.hvm:not(.hvm-paperdoll) div.btm4 { padding:0 !important; }
html.hvm:not(.hvm-paperdoll) div.btm5 { width:calc((100% - 4px) / 3) !important; min-width:0 !important; }
html.hvm:not(.hvm-paperdoll) div.btm5 .chbd { width:100% !important; }




html.hvm #attr_table > tbody > tr:last-child > td#remaining_exp { display:flex !important; justify-content:flex-end; align-items:center; width:100% !important; }
html.hvm .hvut-ch-div { position:static !important; margin:6px 0 0 !important; text-align:right !important; font-size:12px !important; }
html.hvm .hvut-ch-div input { min-height:32px; }




/* native plugin top-right area: encounter + settings gear */
#hvm-native { display:flex; align-items:center; gap:4px; flex:0 0 auto; min-width:0; }
#hvm-encounter { max-width:74px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; border:1px solid #B9A98F; background:#FBF8EC; color:#5C0D11; border-radius:8px; font:700 11px/1 Verdana,"Microsoft YaHei",sans-serif; padding:0 6px; height:32px; display:none; align-items:center; cursor:pointer; }
#hvm-encounter.show { display:inline-flex; }
#hvm-encounter.hot { color:#C00; }
.hvm-native-gear { position:relative; width:34px; height:30px; display:flex; align-items:center; justify-content:center; border:1px solid #B9A98F; border-radius:8px; background:#FBF8EC; cursor:pointer; flex:0 0 auto; }
.hvm-native-gear > span { display:flex; align-items:center; justify-content:center; width:100%; height:100%; }
.hvm-native-gear svg { width:20px; height:20px; }
.hvm-native-gear .hvut-top-sub { position:fixed !important; top:calc(var(--hvm-top) + 2px) !important; right:8px !important; left:auto !important; width:min(92vw, 380px) !important; max-height:68vh; overflow:auto !important; padding:6px !important; z-index:5000 !important; background:#F2EFE2 !important; box-shadow:0 6px 24px rgba(0,0,0,.25); visibility:hidden; }
.hvm-native-gear.hvm-open .hvut-top-sub,
.hvm-native-gear:hover .hvut-top-sub { visibility:visible !important; }
.hvm-native-gear .hvut-top-sub > div { margin:4px !important; padding:8px 6px !important; text-align:left; font-size:13px !important; border-bottom:1px solid rgba(92,13,17,.12); }

/* attribute add-point step */
#hvm-attr-step { display:flex; align-items:center; justify-content:flex-end; gap:5px; margin:6px 0 4px; }
#hvm-attr-step span { font:700 11px/1.2 Verdana,"Microsoft YaHei",sans-serif; color:#8a7660; }
#hvm-attr-step button { min-width:46px; min-height:34px; padding:0 8px; border:1px solid #B9A98F; border-radius:8px; background:#FBF8EC; color:#5C0D11; font:700 12px/1 Verdana,"Microsoft YaHei",sans-serif; }
#hvm-attr-step button.on { background:#5C0D11; border-color:#5C0D11; color:#F2EFE2; }





@media (max-width: 380px) {
  #hvm-top .hvm-in { gap:3px; padding:0 4px; }
  #hvm-top .hvm-title { font-size:12px; }
  #hvm-encounter { max-width:66px; font-size:10px; padding:0 4px; }
}


/* ===== battle fixes v0.3 ===== */
html.hvm #battle_left { display:block !important; }
html.hvm #pane_log { height:30vh !important; min-height:120px !important; }

html.hvm img.btqi { left:3px; top:2px; }
html.hvm img.btqb { left:0; top:0; }
html.hvm:not(.hvm-paperdoll) div.btm1 { grid-template-columns:52px minmax(0,1fr) auto; grid-template-areas:"num name debuff" "num bars debuff" "num hp debuff"; column-gap:4px; padding:3px 6px !important; min-height:48px !important; }
html.hvm:not(.hvm-paperdoll) div.btm4 { grid-area:bars; flex-direction:column !important; width:120px !important; gap:1px !important; justify-self:start; }
html.hvm:not(.hvm-paperdoll) div.btm5 { width:120px !important; flex:0 0 auto !important; }
html.hvm:not(.hvm-paperdoll) div.btm5 .chbd { width:120px !important; }
html.hvm:not(.hvm-paperdoll) div.btm6 { display:flex !important; grid-area:debuff; position:static !important; left:auto !important; top:auto !important; width:auto !important; max-width:110px; height:auto !important; flex-wrap:wrap; justify-content:flex-end; align-items:center; gap:1px; margin:0 !important; }
html.hvm:not(.hvm-paperdoll) div.btm6 img { width:18px; height:18px; }
html.hvm:not(.hvm-paperdoll) div.btm6 .effect-duration { font-size:9px; }

/* ===== ability page ===== */
html.hvm #ability_outer { width:100% !important; padding:0 !important; }
html.hvm #ability_top { width:100% !important; height:auto !important; margin:0 !important; overflow:visible !important; }
html.hvm #ability_top .ability_slotbar { display:flex !important; flex-wrap:wrap !important; height:auto !important; min-height:32px; gap:2px; margin:2px 0; }
html.hvm #ability_top .ability_slotbar > div { float:none !important; margin:0 !important; }
html.hvm #ability_bot { display:flex !important; flex-direction:column !important; width:100% !important; height:auto !important; }
html.hvm #ability_bot > div { width:100% !important; height:auto !important; float:none !important; }
html.hvm #ability_treelist { display:flex !important; flex-wrap:wrap !important; gap:2px; height:auto !important; }
html.hvm #ability_treelist > div { float:none !important; margin:0 !important; }
html.hvm #ability_treepane { width:100% !important; height:auto !important; overflow:visible !important; }
html.hvm #ability_treepane table { width:100% !important; table-layout:fixed; }
html.hvm #ability_treepane td, html.hvm #ability_treepane th { padding:2px 1px !important; font-size:11px !important; }
html.hvm #ability_treepane img { max-width:28px; }
html.hvm #ability_info { position:fixed !important; left:8px !important; right:8px !important; bottom:calc(var(--hvm-bottom) + env(safe-area-inset-bottom) + 8px) !important; z-index:2000 !important; max-height:40vh; overflow:auto; box-sizing:border-box; }

/* ===== shrine ===== */
html.hvm #shrine_outer { width:100% !important; height:auto !important; display:flex !important; flex-direction:column !important; }
html.hvm #shrine_left, html.hvm #shrine_right { width:100% !important; height:auto !important; float:none !important; padding:0 !important; }
html.hvm #shrine_right { margin-top:10px; border-top:1px solid #5C0D11; }
html.hvm #shrine_outer table { width:100% !important; }
html.hvm #shrine_outer > .hvut-side { position:static !important; width:100% !important; flex:1 1 100%; flex-direction:row !important; flex-wrap:wrap !important; gap:3px; margin:4px 0 !important; }

/* ===== item inventory / shop: keep two columns ===== */
html.hvm #item_outer { display:flex !important; flex-direction:row !important; align-items:flex-start !important; width:100% !important; height:auto !important; gap:4px; }
html.hvm #item_outer > #item_left, html.hvm #item_outer > #item_right { width:calc(50% - 2px) !important; height:auto !important; float:none !important; margin:0 !important; display:block !important; }
html.hvm #item_outer .cspp { height:auto !important; max-height:58vh !important; overflow:auto !important; }
html.hvm #item_outer table { width:100% !important; }
html.hvm #item_outer td, html.hvm #item_outer th { padding:2px 1px !important; font-size:10px !important; }
html.hvm #itshop_outer { display:flex !important; flex-direction:row !important; flex-wrap:wrap !important; align-items:flex-start !important; width:100% !important; height:auto !important; gap:4px; }
html.hvm #itshop_outer > .itshop_pane { width:calc(50% - 2px) !important; min-height:0 !important; margin:0 !important; float:none !important; }
html.hvm #item_pane, html.hvm #shop_pane { max-height:58vh !important; height:auto !important; }
html.hvm .itshop_pane table { width:100% !important; }
html.hvm .itshop_pane td { font-size:10px !important; padding:2px 1px !important; }

/* stamina range chip */
#hvm-top .hvm-chip[data-act="stamina"] { flex-direction:column; gap:1px; height:34px; line-height:1.05; padding:1px 6px; }
#hvm-top .hvm-stamina-main { display:inline-flex; align-items:center; justify-content:center; gap:3px; min-height:20px; line-height:1; white-space:nowrap; }
#hvm-top .hvm-stamina-icon { width:auto; height:auto; max-width:none; max-height:none; display:block; flex:0 0 auto; }
#hvm-top .hvm-stamina-value { font:700 12px/1 Verdana,"Microsoft YaHei",sans-serif; }
#hvm-top .hvm-range { position:static !important; inset:auto !important; display:block !important; border:0 !important; background:transparent !important; padding:0 !important; width:auto !important; font:700 9px/1 Verdana,"Microsoft YaHei",sans-serif !important; }


/* ===== ability v0.3.1 ===== */
html.hvm #ability_top { height:auto !important; min-height:140px; overflow:visible !important; }
html.hvm #ability_top .ability_slotbar { display:block !important; position:relative !important; width:100% !important; height:46px !important; overflow-x:auto !important; overflow-y:hidden !important; white-space:nowrap !important; margin:0 0 4px !important; -webkit-overflow-scrolling:touch; }
html.hvm #ability_top .ability_slotbar > div { position:relative !important; }
html.hvm #ability_top .ability_slotbar > div { float:none !important; display:inline-block !important; vertical-align:top; margin:0 0 0 4px !important; }
html.hvm #ability_top > div:not(.ability_slotbar) { display:inline-block !important; margin:2px 4px !important; position:static !important; }
html.hvm #ability_treelist { display:flex !important; flex-wrap:wrap !important; width:100% !important; height:auto !important; padding:2px 0 !important; border:0 !important; }
html.hvm #ability_treelist > div { float:none !important; margin:0 !important; }
html.hvm #ability_treepane > div { display:flex !important; flex-wrap:wrap !important; align-items:center !important; width:100% !important; height:auto !important; padding:5px 0 !important; border-bottom:1px solid rgba(92,13,17,.18); gap:2px 6px; }
html.hvm #ability_treepane > div > div { float:none !important; height:auto !important; }
html.hvm #ability_treepane > div > div:first-child { flex:1 1 100%; text-align:left !important; }
html.hvm #ability_treepane .ability_slotbox { width:44px !important; height:46px !important; flex:0 0 44px; }
html.hvm #ability_treepane .aw10 { display:flex !important; flex:0 0 auto; width:auto !important; height:auto !important; }
html.hvm #ability_treepane .aw10 > div { width:10px; height:8px; margin:0 1px; background-size:auto 100% !important; }

/* shop: quantity controls below the two panes */
html.hvm #itshop_outer > #itshop_touter { flex:1 1 100% !important; width:100% !important; margin-top:6px; position:static !important; display:block !important; order:99; }
html.hvm #itshop_touter #itshop_t1, html.hvm #itshop_touter #itshop_t2 { display:flex !important; flex-wrap:wrap !important; justify-content:center; gap:4px; }
html.hvm #itshop_touter input[type=text] { width:56px !important; }

/* keep item names on one line in the two-column lists */
html.hvm #item_outer .itemlist td:first-child, html.hvm #item_outer .itemlist th:first-child,
html.hvm .itshop_pane .itemlist td:first-child { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
html.hvm #item_outer hv-source-text, html.hvm .itshop_pane hv-source-text { font-size:10px !important; }




/* hide the page title: the header has no room with stamina range + encounter + gear */
#hvm-top .hvm-title { display:none !important; }
#hvm-top .hvm-in { gap:5px; }

/* ability rows: force flow and left alignment */
html.hvm #ability_treepane > div { margin:0 !important; }
html.hvm #ability_treepane > div > div { position:static !important; }
html.hvm #ability_treepane > div > div:first-child,
html.hvm #ability_treepane > div > div:first-child div { text-align:left !important; }

/* two-column item/shop tables must fit 50% width */
html.hvm #item_outer .itemlist, html.hvm .itshop_pane .itemlist { table-layout:fixed !important; width:100% !important; }
html.hvm #item_outer .itemlist td, html.hvm .itshop_pane .itemlist td { overflow:hidden !important; white-space:nowrap !important; text-overflow:ellipsis !important; }
html.hvm #item_outer .itemlist td:first-child, html.hvm .itshop_pane .itemlist td:first-child { width:auto !important; }
html.hvm #item_outer .itemlist td:last-child, html.hvm .itshop_pane .itemlist td:last-child { width:44px !important; text-align:right !important; }
html.hvm #item_outer .itemlist td > div, html.hvm .itshop_pane .itemlist td > div { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }


/* ability rows as clean cards */
html.hvm #ability_treepane > div {
  display:grid !important;
  grid-template-columns:46px minmax(0,1fr) auto auto;
  grid-template-areas:"name name name name" "slot bars status reset";
  column-gap:6px; row-gap:2px; align-items:center;
  padding:5px 0 !important;
}
html.hvm #ability_treepane > div > div:nth-child(1){ grid-area:name; }
html.hvm #ability_treepane > div > div:nth-child(2){ grid-area:slot; }
html.hvm #ability_treepane > div > div:nth-child(3){ grid-area:bars; }
html.hvm #ability_treepane > div > div:nth-child(4){ grid-area:status; text-align:right; }
html.hvm #ability_treepane > div > div:nth-child(5){ grid-area:reset; }


/* ===== v0.4 ===== */
/* home: two proficiency tables side by side */
html.hvm #prof_outer { display:flex !important; gap:6px; align-items:flex-start; }
html.hvm #prof_outer > div { flex:1 1 0 !important; width:auto !important; min-width:0; margin:0 !important; }
html.hvm #prof_outer table { width:100% !important; }
html.hvm #prof_outer td:first-child { width:auto !important; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
html.hvm #prof_outer td:last-child { width:70px !important; }

/* battle: monster cards at half width, left aligned */
html.hvm:not(.hvm-paperdoll) #pane_monster { width:100% !important; }
html.hvm:not(.hvm-paperdoll) div.btm1 { width:100% !important; }
html.hvm #battle_right { border-top:2px ridge #5C0D12; }

/* battle result overlay must stay in the viewport */
html.hvm #pane_completion.hvm-show {
  position:fixed !important; left:8px !important; right:8px !important;
  top:auto !important; bottom:calc(var(--hvm-bottom) + env(safe-area-inset-bottom) + 8px) !important;
  max-height:48vh !important;
  z-index:2600 !important; overflow:auto !important; box-sizing:border-box;
  background:#F2EFE2 !important; border:2px solid #5C0D11 !important; border-radius:10px; padding:10px !important;
}

/* battle mode bar (Arena / Blood Ring / GrindFest / Item World / Tower) */
#hvm-battle-nav { position:relative; top:auto; z-index:28; display:flex; gap:4px; overflow-x:auto; padding:4px 2px; margin:0 0 6px; background:var(--hvm-panel); border-bottom:1px solid #5C0D11; -webkit-overflow-scrolling:touch; }
#hvm-battle-nav a { flex:0 0 auto; padding:7px 10px; border:1px solid #B9A98F; border-radius:8px; background:#FBF8EC; color:#5C0D11; text-decoration:none; font:700 12px/1 Verdana,"Microsoft YaHei",sans-serif; white-space:nowrap; }
#hvm-battle-nav a.on { background:#5C0D11; border-color:#5C0D11; color:#F2EFE2; }

/* ability slots: longer boxes + horizontal scrolling, special slots in third row */
html.hvm #ability_top .ability_slotbar { display:flex !important; flex-wrap:wrap !important; height:auto !important; min-height:32px; gap:2px; margin:2px 0; }
html.hvm #ability_top .ability_slotbar > div { float:none !important; margin:0 !important; }
html.hvm #ability_treelist { flex-wrap:nowrap !important; overflow-x:auto !important; -webkit-overflow-scrolling:touch; }
html.hvm #ability_treelist > div { flex:0 0 118px; }

/* shrine: HVUT offering results panel below, full width */
html.hvm #shrine_outer > .hvut-ss-results {
  position:static !important; left:auto !important; top:auto !important; right:auto !important;
  width:100% !important; height:auto !important; max-height:none !important;
  margin-top:10px !important; box-sizing:border-box;
}


/* proficiency columns */
html.hvm #prof_outer table { table-layout:fixed; }
html.hvm #prof_outer td { font-size:11px; padding:2px 1px; }
html.hvm #prof_outer td:first-child { width:auto; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
html.hvm #prof_outer td:last-child { width:54px; text-align:right; }
html.hvm #prof_outer > div > div:first-child { font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }

/* JPX full-screen record / result pages should fit the viewport */
html.hvm .jpx-records-page {
  position:fixed !important; left:8px !important; right:8px !important;
  top:calc(var(--hvm-top) + 8px) !important; bottom:calc(var(--hvm-bottom) + env(safe-area-inset-bottom) + 8px) !important;
  width:auto !important; max-width:none !important; height:auto !important; max-height:none !important;
  margin:0 !important; z-index:2700 !important; overflow:auto !important; box-sizing:border-box;
}


/* shrine: left aligned, full width */
html.hvm #shrine_outer { display:block !important; width:100% !important; height:auto !important; margin:0 !important; padding:0 !important; text-align:left !important; }
html.hvm #shrine_left, html.hvm #shrine_right { width:100% !important; height:auto !important; float:none !important; text-align:left !important; padding:0 !important; }
html.hvm #shrine_left table, html.hvm #shrine_right table { width:100% !important; margin:0 !important; table-layout:fixed; }
html.hvm #shrine_left td, html.hvm #shrine_right td { text-align:left !important; padding:3px 2px !important; }
html.hvm #shrine_left td:last-child, html.hvm #shrine_right td:last-child { text-align:right !important; }
html.hvm #shrine_outer .hvut-side { position:static !important; width:100% !important; flex-direction:row !important; flex-wrap:wrap !important; margin:4px 0 !important; }
html.hvm #shrine_outer .hvut-side input { min-height:30px; }


html.hvm #shrine_left td:first-child, html.hvm #shrine_left td:first-child *,
html.hvm #shrine_right td:first-child, html.hvm #shrine_right td:first-child * { text-align:left !important; }
html.hvm #shrine_left td:last-child, html.hvm #shrine_left td:last-child * { text-align:right !important; }


/* shrine table must fit the phone width */
html.hvm #shrine_left table, html.hvm #shrine_right table { table-layout:fixed !important; width:100% !important; min-width:0 !important; }
html.hvm #shrine_left td:nth-child(1), html.hvm #shrine_right td:nth-child(1) { width:auto !important; }
html.hvm #shrine_left td:nth-child(2) { width:48px !important; }
html.hvm #shrine_left td:nth-child(3) { width:32px !important; }
html.hvm #shrine_left td:nth-child(4) { width:42px !important; }
html.hvm #shrine_left td:nth-child(5) { width:80px !important; }
html.hvm #shrine_left td:first-child div, html.hvm #shrine_right td:first-child div { text-align:left !important; }
html.hvm #shrine_left td input[type=text] { width:40px !important; }


html.hvm #ability_treepane .aw5,
html.hvm #ability_treepane .aw10 { width:120px !important; flex:0 0 120px !important; display:flex !important; overflow:hidden !important; }
html.hvm #ability_treepane .aw5 > div,
html.hvm #ability_treepane .aw10 > div { flex:1 1 0 !important; width:auto !important; height:8px; margin:0 1px; background-size:100% 100% !important; }
#hvm-ability-special { display:flex !important; flex-wrap:wrap; gap:4px; align-items:center; width:100%; min-height:50px; margin:0 0 6px; padding:4px 0; border-bottom:1px dashed rgba(92,13,17,.25); }
#hvm-ability-special::before { content:'特殊槽位'; font:700 11px/1 Verdana,"Microsoft YaHei",sans-serif; color:#8a7660; margin-right:4px; }
#hvm-ability-special > div { float:none !important; margin:0 !important; }

/* paper doll fit */


html.hvm #eqch_left, html.hvm #eqch_stats { max-width:100% !important; }




/* Paper Doll reset/helper floating buttons in battle */

/* riddle captcha display */
html.hvm #riddlemaster { width:100% !important; font-size:13px; }
html.hvm #riddler1, html.hvm #riddler2 { width:100% !important; flex-wrap:wrap; gap:4px; }
html.hvm #riddleimage img { max-width:100% !important; height:auto; }


/* explicit monster grid placement */
html.hvm:not(.hvm-paperdoll) div.btm1 { display:grid !important; grid-template-columns:46px minmax(0,1fr) 96px !important; grid-template-rows:auto auto auto !important; grid-template-areas:none !important; column-gap:4px; padding:2px 5px !important; min-height:44px !important; height:auto !important; margin:4px 0 !important; }
html.hvm:not(.hvm-paperdoll) div.btm2 { grid-column:1 !important; grid-row:1 / 4 !important; width:46px !important; }
html.hvm:not(.hvm-paperdoll) div.btm3 { grid-column:2 !important; grid-row:1 !important; width:auto !important; min-width:0 !important; font-size:11px !important; line-height:1.25 !important; }
html.hvm:not(.hvm-paperdoll) div.btm4 { grid-column:2 !important; grid-row:2 !important; width:120px !important; display:flex !important; flex-direction:column !important; gap:1px !important; }
html.hvm:not(.hvm-paperdoll) div.btm1 .monster-hp { grid-column:2 !important; grid-row:3 !important; justify-self:start !important; white-space:nowrap !important; font-size:9px !important; padding:0 !important; }
html.hvm:not(.hvm-paperdoll) div.btm6 { grid-column:3 !important; grid-row:1 / 4 !important; max-width:96px !important; align-self:center !important; }
html.hvm:not(.hvm-paperdoll) div.btm4 { height:auto !important; }


/* player vitals must reserve layout height */
html.hvm #pane_vitals { display:block !important; overflow:hidden !important; margin-bottom:30px !important; }

/* JPX final revenue flows after the native finish button inside #btcp */
html.hvm #jpx-final-revenue {
  position:static !important; inset:auto !important;
  width:100% !important; max-width:100% !important;
  max-height:none !important; overflow:visible !important;
  z-index:auto !important; box-sizing:border-box;
  background:transparent !important; border:0 !important; padding:0 !important;
  margin:8px 0 0 !important;
}
html.hvm #jpx-final-revenue #revenue-records-table { width:100% !important; max-width:100% !important; }




/* ability slot bars: all 20 per bar wrap, each bar own row */
html.hvm #ability_top .ability_slotbar {
  display:flex !important; flex-wrap:wrap !important;
  float:none !important; clear:both !important;
  width:100% !important; height:auto !important; min-height:46px !important;
  overflow:visible !important; white-space:normal !important;
  margin:0 0 6px !important; gap:2px;
}


/* force every ability slot bar onto its own left-aligned row (special slots third row) */
html.hvm #ability_top { display:block !important; }
html.hvm #ability_top .ability_slotbar {
  position:static !important; left:auto !important; right:auto !important; top:auto !important;
  margin-left:0 !important; margin-right:0 !important;
  transform:none !important; float:none !important; clear:both !important;
}


/* tower page: long paragraphs fit + nav wraps */
html.hvm #towerstart { width:100% !important; max-width:100% !important; box-sizing:border-box; }
html.hvm #towerstart > p { width:100% !important; max-width:100% !important; box-sizing:border-box; font-size:12px; line-height:1.45; }
html.hvm #hvm-battle-nav { flex-wrap:wrap !important; overflow:visible !important; }
html.hvm #hvm-battle-nav a { font-size:11px; padding:6px 8px; }

/* battle finish button inside #btcp */
html.hvm #pane_completion #btcp {
  width:100% !important; min-width:0 !important; max-width:100% !important;
  height:auto !important; max-height:none !important; box-sizing:border-box; overflow:auto !important;
}
html.hvm #pane_completion #btcp img { max-width:100% !important; height:auto !important; cursor:pointer; }
html.hvm #pane_completion #btcp > div { max-width:100% !important; }

/* JPX battle stats table inside log must fit */
html.hvm #combat-records-table { width:100% !important; font-size:10px !important; }
html.hvm #combat-records-table th, html.hvm #combat-records-table td { padding:2px 3px !important; white-space:normal !important; }
html.hvm .jpx-record-detail-scroll { max-width:100% !important; overflow:auto !important; box-sizing:border-box; }


/* give the special slot row breathing room before the category row */
html.hvm #ability_top { padding-bottom:44px !important; }
html.hvm #ability_treelist { margin-top:22px !important; clear:both !important; }


/* completed battle: make #btcp flow inside the overlay so the finish button is visible */
html.hvm #pane_completion #btcp {
  position:static !important; left:auto !important; top:auto !important; right:auto !important;
  margin:0 auto !important; display:block !important;
}

/* monster cards: half width, debuff outside on the right, shorter */
html.hvm:not(.hvm-paperdoll) #pane_monster { width:100% !important; }
html.hvm:not(.hvm-paperdoll) div.btm1 {
  display:block !important; position:relative !important;
  width:50% !important; min-height:44px !important; height:auto !important;
  margin:4px 0 !important; padding:2px 4px !important;
}
html.hvm:not(.hvm-paperdoll) div.btm2 { float:left !important; width:40px !important; height:auto !important; }
html.hvm:not(.hvm-paperdoll) div.btm3 { margin-left:44px !important; width:auto !important; min-width:0 !important; padding:0 !important; font-size:10.5px !important; line-height:1.2 !important; }
html.hvm:not(.hvm-paperdoll) div.btm4 { margin-left:44px !important; width:110px !important; display:flex !important; flex-direction:column !important; gap:1px !important; }
html.hvm:not(.hvm-paperdoll) div.btm5 { width:110px !important; }
html.hvm:not(.hvm-paperdoll) div.btm5 .chbd { width:110px !important; height:8px !important; overflow:hidden !important; }

html.hvm:not(.hvm-paperdoll) div.btm1 .monster-hp { margin-left:44px !important; font-size:9px !important; text-align:left !important; white-space:nowrap !important; }
html.hvm:not(.hvm-paperdoll) div.btm6 {
  position:absolute !important; left:calc(100% + 8px) !important; top:0 !important;
  width:calc(50vw - 16px) !important; max-width:160px !important; min-height:40px !important;
  display:flex !important; flex-wrap:wrap !important; align-content:flex-start !important;
  gap:2px !important; margin:0 !important; padding:2px !important;
}
html.hvm:not(.hvm-paperdoll) div.btm6 img { width:20px !important; height:20px !important; }


/* HVUT 加点模拟: 按钮可见 + 模拟页做成全屏手机页面 */
html.hvm #ability_outer input[value="加点模拟"] {
  position:fixed !important; left:auto !important; right:8px !important;
  top:auto !important; bottom:calc(var(--hvm-bottom) + env(safe-area-inset-bottom) + 8px) !important;
  width:auto !important; min-height:36px; padding:0 12px !important;
  z-index:2550 !important; white-space:nowrap;
}
html.hvm .hvut-ab-calc {
  position:fixed !important; left:0 !important; right:0 !important;
  top:var(--hvm-top) !important; bottom:var(--hvm-bottom) !important;
  width:100% !important; height:auto !important;
  flex-direction:column !important;
  align-items:stretch !important; justify-content:flex-start !important;
  overflow:auto !important; box-sizing:border-box; padding:8px !important;
  z-index:2600 !important; background:#f2efe2 !important;
}
html.hvm .hvut-ab-calc > div { width:100% !important; height:auto !important; margin:4px 0 !important; }
html.hvm .hvut-ab-calc .hvut-ab-ul,
html.hvm .hvut-ab-calc .hvut-ab-table { width:100% !important; }
html.hvm .hvut-ab-calc .hvut-side { flex-direction:row !important; flex-wrap:wrap !important; position:static !important; width:100% !important; }
html.hvm .hvut-ab-calc .hvut-side input { min-height:34px; }

/* finish / next buttons inside completion */
html.hvm #pane_completion #btcp img { display:block !important; margin:8px auto !important; }
html.hvm #pane_completion #btcp input[type=button],
html.hvm #pane_completion #btcp button { min-height:40px; margin:6px auto !important; display:block; }



/* unlock cost badge for locked ability slots */
html.hvm .hvm-slot-cost {
  position:absolute !important; right:0 !important; top:0 !important;
  min-width:12px; padding:1px 2px; border-radius:2px;
  background:#5c0d11; color:#fff; font:700 9px/1.1 Verdana,"Microsoft YaHei",sans-serif;
  text-align:center; z-index:6; pointer-events:none;
}


html.hvm .hvut-ab-calc table { width:100% !important; max-width:100% !important; font-size:10px !important; }
html.hvm .hvut-ab-calc th, html.hvm .hvut-ab-calc td { padding:2px 3px !important; }
html.hvm .hvut-ab-calc .hvut-ab-category { width:90px !important; margin-left:4px !important; }


/* final authority: ability bars flow in order, never absolute over points */
html.hvm body #ability_top .ability_slotbar {
  position:static !important; display:flex !important; flex-wrap:wrap !important;
  top:auto !important; left:auto !important; right:auto !important;
  height:auto !important; min-height:46px !important; width:100% !important;
  white-space:normal !important; overflow:visible !important;
  margin:0 0 6px !important; float:none !important; clear:both !important;
}


/* every ability progress bar width class (aw3/aw5/aw7/aw10...) */
html.hvm #ability_treepane div[class^="aw"],
html.hvm #ability_treepane div[class*=" aw"] {
  width:120px !important; flex:0 0 120px !important; display:flex !important; overflow:hidden !important;
}
html.hvm #ability_treepane div[class^="aw"] > div,
html.hvm #ability_treepane div[class*=" aw"] > div {
  flex:1 1 0 !important; width:auto !important; height:8px; margin:0 1px; background-size:100% 100% !important;
}

/* debuff outside card: fit right half, bigger, click guard */
html.hvm:not(.hvm-paperdoll) div.btm6 {
  left:calc(100% + 4px) !important;
  width:calc(50vw - 28px) !important; max-width:calc(50vw - 28px) !important;
  box-sizing:border-box !important; padding:2px !important; gap:3px !important;
  min-height:44px !important; z-index:6 !important; pointer-events:auto !important;
}
html.hvm:not(.hvm-paperdoll) div.btm6 img { width:26px !important; height:26px !important; }
html.hvm:not(.hvm-paperdoll) div.btm6 .effect-duration { font-size:10px !important; }

/* JPX live proficiency: pin to bottom of every page */
html.hvm #proficiency-record {
  position:fixed !important; left:8px !important; right:8px !important;
  top:auto !important; bottom:calc(var(--hvm-bottom) + env(safe-area-inset-bottom) + 4px) !important;
  z-index:2400 !important; white-space:normal !important;
  font-size:10px !important; background:rgba(249,246,236,.94); padding:2px 6px; border-radius:4px;
}

/* JPX quickbar cooldown: use native layout, remove only its border */
html.hvm #quickbar .btqs .cooldown { border:0 !important; }

/* active battle: no battle-mode nav, no bottom tabs */
html.hvm.hvm-fighting #hvm-battle-nav { display:none !important; }
html.hvm.hvm-fighting #hvm-tabs { display:none !important; }
html.hvm.hvm-fighting { --hvm-bottom:0px !important; }
html.hvm.hvm-fighting body { padding-bottom:8px !important; }


/* active battle via CSS :has as well as JS class */


/* ability bar segments must ignore label min-width */
html.hvm #ability_treepane div[class^="aw"] > div,
html.hvm #ability_treepane div[class*=" aw"] > div { min-width:0 !important; overflow:hidden !important; }
html.hvm #ability_treepane div[class^="aw"] > div > span,
html.hvm #ability_treepane div[class*=" aw"] > div > span { display:none !important; }

/* hide empty completion box when JPX already hid #btcp */
html.hvm #pane_completion.hvm-show:has(> #btcp[style*="visibility: hidden"]) { display:none !important; }

/* buff duration moved below icon */
html.hvm .hvm-effect-cell { position:relative !important; display:inline-flex !important; width:30px !important; height:30px !important; align-items:center !important; justify-content:center !important; vertical-align:top; flex:0 0 30px; }
html.hvm .hvm-effect-cell > img { max-width:28px !important; max-height:28px !important; }
html.hvm .hvm-effect-cell > .effect-duration {
  position:absolute !important; left:auto !important; top:auto !important; right:0 !important; bottom:0 !important;
  width:auto !important; min-width:12px !important; height:12px !important; line-height:12px !important;
  padding:0 2px !important; font-size:9px !important; text-align:center !important;
  background:rgba(0,0,0,.68) !important; color:#fff !important; border-radius:2px !important; z-index:3 !important;
}


/* debuff box: never wider than right half, hide when empty */
html.hvm:not(.hvm-paperdoll) #pane_monster .btm6 {
  width:calc(50vw - 28px) !important;
  min-width:0 !important; max-width:calc(50vw - 28px) !important;
  left:calc(100% + 4px) !important; box-sizing:border-box !important;
}
html.hvm:not(.hvm-paperdoll) #pane_monster .btm6:empty { display:none !important; }

/* monster bars: fill and track overlay, not side by side */
html.hvm:not(.hvm-paperdoll) div.btm5 .chbd { position:relative !important; width:110px !important; height:8px !important; overflow:hidden !important; }


/* monster cards halve height again */
html.hvm:not(.hvm-paperdoll) div.btm1 { padding:1px 4px !important; margin:2px 0 !important; min-height:0 !important; }
html.hvm:not(.hvm-paperdoll) div.btm2 { width:34px !important; }
html.hvm:not(.hvm-paperdoll) div.btm2 div { font-size:9px !important; line-height:1.05 !important; }
html.hvm:not(.hvm-paperdoll) div.btm3 { margin-left:38px !important; font-size:10px !important; line-height:1.15 !important; }
html.hvm:not(.hvm-paperdoll) div.btm4 { margin-left:38px !important; width:100px !important; gap:0 !important; }
html.hvm:not(.hvm-paperdoll) div.btm5 { width:100px !important; }
html.hvm:not(.hvm-paperdoll) div.btm5 .chbd { width:100px !important; height:6px !important; }

html.hvm:not(.hvm-paperdoll) div.btm1 .monster-hp { margin-left:38px !important; font-size:8px !important; line-height:1.1 !important; }


/* armory modify: stack the three desktop columns */
html.hvm #equipmodify_outer { display:flex !important; flex-direction:column !important; width:100% !important; height:auto !important; }
html.hvm #equipmodify_left, html.hvm #equipmodify_middle, html.hvm #equipmodify_right {
  width:100% !important; height:auto !important; max-width:100% !important;
}
html.hvm #equipmodify_middle, html.hvm #equipmodify_right { margin-top:8px; }
html.hvm #equipinfo { width:100% !important; height:auto !important; max-height:none !important; }
html.hvm #eqstats { width:100% !important; }
html.hvm #equipaction { width:100% !important; height:auto !important; }


/* battle log: JPX damage stats must scroll inside the log, not expand page */
html.hvm #pane_log #jpx-final-combat { max-height:220px !important; overflow:auto !important; }
html.hvm #pane_log .jpx-record-detail-scroll { max-height:190px !important; overflow:auto !important; }
html.hvm #pane_log #combat-records-table { width:100% !important; font-size:9px !important; }

/* completion: finish + revenue scroll inside the fixed overlay */
html.hvm #pane_completion #btcp {
  max-height:calc(48vh - 12px) !important;
  overflow:auto !important;
}

/* skill detail as a stable overlay (dynamic content must not reflow battle) */
html.hvm #pane_skill {
  position:fixed !important; left:8px !important; right:8px !important;
  top:auto !important; bottom:calc(var(--hvm-bottom) + env(safe-area-inset-bottom) + 8px) !important;
  max-height:55vh !important; overflow:auto !important;
  z-index:2500 !important; background:#f2efe2 !important;
  border:2px solid #5c0d11 !important; border-radius:8px; box-sizing:border-box;
}
html.hvm #pane_skill td.bts { height:34px !important; }

html.hvm:not(.hvm-paperdoll) #pane_monster .btm6 { justify-content:flex-start !important; align-content:flex-start !important; }
/* compact ability header: special slots + points + reset in one row */
html.hvm #ability_top {
  display:flex !important; flex-wrap:wrap !important;
  align-items:center !important; column-gap:6px !important; row-gap:3px !important;
  padding-bottom:10px !important;
}
html.hvm #ability_top .ability_slotbar { flex:1 0 100% !important; margin:0 !important; }
html.hvm #ability_top .ability_slotbar:nth-of-type(3) {
  flex:0 0 auto !important; width:auto !important; min-height:0 !important; margin:0 !important;
}
html.hvm #ability_top > div:not(.ability_slotbar) {
  flex:0 0 auto !important; width:auto !important; display:inline-flex !important;
  align-items:center !important; margin:0 !important; padding:0 2px !important;
  font-size:11px !important; line-height:1.2 !important; white-space:nowrap !important;
  min-height:28px;
}
html.hvm #ability_top > div:not(.ability_slotbar) img { max-height:26px !important; width:auto !important; }
html.hvm #ability_top { column-gap:3px !important; }
html.hvm #ability_top > div:not(.ability_slotbar) { font-size:9.5px !important; padding:0 !important; min-height:0 !important; }
html.hvm #ability_top > div:not(.ability_slotbar) img { max-height:22px !important; max-width:68px !important; }
html.hvm #ability_top > div:not(.ability_slotbar) { min-height:40px !important; }
/* native message boxes (messagebox_outer) */
html.hvm #messagebox_outer {
  position:fixed !important; left:0 !important; top:0 !important; right:0 !important; bottom:0 !important;
  width:auto !important; height:auto !important; z-index:2800 !important;
  display:flex !important; align-items:center !important; justify-content:center !important;
  background:rgba(35,18,8,.45) !important; padding:12px !important; box-sizing:border-box !important;
}
html.hvm #messagebox_inner {
  position:relative !important; left:auto !important; top:auto !important;
  width:min(94vw,460px) !important; max-width:94vw !important; height:auto !important; max-height:72vh !important;
  overflow:auto !important; margin:0 auto !important; box-sizing:border-box !important;
}
html.hvm #messagebox_inner input[type=button], html.hvm #messagebox_inner button,
html.hvm #messagebox_inner a { min-height:40px !important; display:inline-flex !important; align-items:center !important; justify-content:center !important; }
/* tap-open HVUT gear menu after it is moved into the header */
html.hvm .jpx-hvut-config .hvut-top-config.hvm-open, html.hvm body > .hvut-top-config.hvm-open {
  visibility:visible !important; display:block !important;
  position:fixed !important; top:var(--hvm-top) !important; right:8px !important; left:auto !important;
  width:min(72vw,230px) !important; max-height:60vh !important; overflow:auto !important;
  z-index:3200 !important; box-sizing:border-box; background:#fbf8ec !important;
  border:2px solid #5c0d11 !important; border-radius:8px; box-shadow:0 6px 18px rgba(0,0,0,.25);
}
html.hvm .jpx-hvut-config .hvut-top-config.hvm-open, html.hvm body > .hvut-top-config.hvm-open > div {
  min-height:40px !important; display:flex !important; align-items:center !important; padding:0 10px !important;
}
html.hvm .jpx-hvut-config .hvut-top-config.hvm-open, html.hvm body > .hvut-top-config.hvm-open > div + div { border-top:1px solid #e2d6c4; }
/* uniform action category labels (native PNGs replaced by text) */
html.hvm #pane_action > div { position:relative !important; display:flex !important; align-items:center !important; justify-content:center !important; height:34px !important; }
html.hvm #pane_action > div > img.hvm-act-img { opacity:0 !important; width:100% !important; height:100% !important; max-width:none !important; }
html.hvm #pane_action .hvm-act-label { position:absolute !important; inset:0 !important; display:flex !important; align-items:center !important; justify-content:center !important; font:700 11px/1.15 Verdana,"Microsoft YaHei",sans-serif !important; color:#5C0D11 !important; text-align:center !important; pointer-events:none !important; white-space:nowrap !important; }
html.hvm #pane_action > div:has(img[src*="_s"]) .hvm-act-label { color:#9B4E03 !important; background:rgba(155,78,3,.12) !important; border-radius:4px !important; }
/* keep native action PNGs, uniform scale by height */
html.hvm #pane_action { display:flex !important; flex-wrap:nowrap !important; justify-content:space-between !important; overflow:visible !important; gap:2px !important; }
html.hvm #pane_action > div { flex:0 0 auto !important; width:auto !important; height:34px !important; display:flex !important; align-items:center !important; justify-content:center !important; }
html.hvm #pane_action > div > img, html.hvm #pane_action > div > img.hvm-act-img { opacity:1 !important; width:auto !important; height:11px !important; max-width:none !important; object-fit:contain !important; }
html.hvm #pane_action .hvm-act-label { display:none !important; }
/* final compact monster layout: 10 fixed slots, colored bars restored */
html.hvm:not(.hvm-paperdoll) #pane_monster .btm1 { height:50px !important; min-height:50px !important; max-height:50px !important; margin:1px 0 !important; padding:1px 3px !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm2 { width:34px !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm3 { margin-left:38px !important; font-size:9.5px !important; line-height:1.1 !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm4 { margin-left:38px !important; width:100px !important; gap:0 !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm5 { width:100px !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm5 .chbd { position:relative !important; width:100px !important; height:6px !important; overflow:hidden !important; }

html.hvm:not(.hvm-paperdoll) #pane_monster .monster-hp { margin-left:38px !important; font-size:8px !important; line-height:1.1 !important; }
html.hvm .hvm-mon-slot { width:50% !important; height:50px !important; margin:1px 0 !important; border:1px dashed rgba(92,13,17,.16) !important; box-sizing:border-box !important; }
html.hvm, html.hvm body { text-size-adjust:100% !important; -webkit-text-size-adjust:100% !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm1 { height:48px !important; min-height:48px !important; max-height:48px !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm3 { height:14px !important; max-height:14px !important; overflow:hidden !important; white-space:nowrap !important; font-size:8.5px !important; line-height:1.05 !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm3 .fc2, html.hvm:not(.hvm-paperdoll) #pane_monster .btm3 .fc4 { font-size:8.5px !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm4 { margin-top:0 !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm5 .chbd { height:5px !important; }

html.hvm:not(.hvm-paperdoll) #pane_monster .monster-hp { font-size:7px !important; line-height:8px !important; margin-top:0 !important; }
html.hvm .hvm-mon-slot { height:48px !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm4 { height:24px !important; max-height:24px !important; overflow:hidden !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm5 { height:8px !important; max-height:8px !important; line-height:0 !important; margin:0 !important; padding:0 !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm5 .chbd { height:5px !important; margin:1px 0 2px !important; }
html.hvm #pane_log { height:280px !important; min-height:280px !important; max-height:280px !important; overflow:auto !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm1 { height:56px !important; min-height:56px !important; max-height:56px !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm4 { height:36px !important; max-height:36px !important; overflow:visible !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm5 { height:12px !important; max-height:12px !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm5 .chbd { height:12px !important; width:100px !important; margin:0 !important; }

html.hvm .hvm-mon-slot { height:56px !important; }
/* native-style card flow */
html.hvm:not(.hvm-paperdoll) #pane_monster .btm1 { position:relative !important; height:56px !important; min-height:56px !important; max-height:56px !important; padding:1px 3px !important; margin:2px 0 !important; overflow:visible !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm2 { float:left !important; width:36px !important; height:51px !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm3 { float:left !important; width:calc(100% - 36px) !important; height:16px !important; max-height:16px !important; line-height:16px !important; overflow:hidden !important; white-space:nowrap !important; margin:0 !important; padding:0 !important; font-size:9px !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm4 { float:none !important; clear:left !important; width:110px !important; height:36px !important; max-height:36px !important; margin:-1px 0 0 36px !important; overflow:visible !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm5 { float:left !important; width:110px !important; height:12px !important; margin:0 !important; padding:0 !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm5 .chbd { width:110px !important; height:12px !important; margin:0 !important; }

html.hvm:not(.hvm-paperdoll) #pane_monster .monster-hp { position:absolute !important; right:3px !important; bottom:1px !important; margin:0 !important; font-size:7px !important; line-height:8px !important; }
html.hvm .hvm-mon-slot { height:56px !important; }
/* final explicit grid card */
html.hvm:not(.hvm-paperdoll) #pane_monster .btm1 { display:grid !important; grid-template-columns:34px minmax(0,1fr) !important; grid-template-rows:14px 36px 6px !important; height:56px !important; min-height:56px !important; max-height:56px !important; padding:1px 3px !important; margin:2px 0 !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm2 { grid-column:1 !important; grid-row:1 / 3 !important; float:none !important; width:34px !important; height:auto !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm3 { grid-column:2 !important; grid-row:1 !important; float:none !important; width:auto !important; height:14px !important; line-height:14px !important; overflow:hidden !important; white-space:nowrap !important; margin:0 !important; padding:0 !important; font-size:9px !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm4 { grid-column:2 !important; grid-row:2 !important; float:none !important; clear:none !important; width:100px !important; height:36px !important; margin:0 !important; overflow:visible !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm5 { float:none !important; display:block !important; width:100px !important; height:12px !important; margin:0 !important; padding:0 !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm5 .chbd { width:100px !important; height:12px !important; margin:0 !important; }

html.hvm:not(.hvm-paperdoll) #pane_monster .monster-hp { grid-column:2 !important; grid-row:3 !important; position:static !important; justify-self:end !important; margin:0 !important; font-size:7px !important; line-height:6px !important; }
html.hvm .hvm-mon-slot { height:56px !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm1 { height:62px !important; min-height:62px !important; max-height:62px !important; grid-template-rows:14px 36px 10px !important; box-sizing:border-box !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .monster-hp { line-height:9px !important; font-size:7px !important; }
html.hvm .hvm-mon-slot { height:62px !important; }
/* paperdoll draws the real cards; hide our placeholder outlines so they don't look like card bounds */
html.hvm.hvm-paperdoll #pane_monster > .hvm-mon-slot { display:none !important; }
/* readable buffs/debuffs */
html.hvm #pane_effects .hvm-effect-cell { width:40px !important; height:40px !important; flex:0 0 40px !important; }
html.hvm #pane_effects .hvm-effect-cell > img { max-width:36px !important; max-height:36px !important; }
html.hvm #pane_effects .hvm-effect-cell > .effect-duration { font-size:11px !important; line-height:13px !important; height:13px !important; min-width:16px !important; padding:0 3px !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm6 img { width:32px !important; height:32px !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm6 .effect-duration { font-size:12px !important; line-height:14px !important; height:14px !important; min-width:22px !important; padding:0 3px !important; }
html.hvm #pane_skill, html.hvm #pane_magic, html.hvm #pane_item {
  position:absolute !important; left:0 !important; right:0 !important;
  top:var(--hvm-log-top, 280px) !important; bottom:auto !important;
  height:280px !important; max-height:280px !important;
  overflow:auto !important; z-index:2000 !important; box-sizing:border-box !important;
}
/* native-like buff layout: preserve small numbers and show every icon */
html.hvm #pane_effects { display:flex !important; flex-wrap:wrap !important; align-items:flex-start !important; height:auto !important; min-height:34px !important; overflow:visible !important; gap:2px !important; }
html.hvm #pane_effects .hvm-effect-cell { width:34px !important; height:46px !important; flex:0 0 34px !important; display:flex !important; flex-direction:column !important; align-items:center !important; position:relative !important; }
html.hvm #pane_effects .hvm-effect-cell > img { width:30px !important; height:32px !important; max-width:none !important; }
html.hvm #pane_effects .hvm-effect-cell > .effect-duration { position:static !important; width:34px !important; height:14px !important; line-height:14px !important; min-width:0 !important; padding:0 !important; font-size:10px !important; background:transparent !important; color:#3a2417 !important; border-radius:0 !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm6 .effect-duration { font-size:10px !important; line-height:13px !important; height:13px !important; min-width:18px !important; padding:0 2px !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm6 img { width:26px !important; height:26px !important; }
html.hvm #pane_log { display:block !important; }
html.hvm #pane_skill, html.hvm #pane_magic, html.hvm #pane_item { background:#f2efe2 !important; border:2px solid #5c0d11 !important; border-radius:6px !important; }
/* infopane: prevent icon wrap and stop height jumping */
html.hvm #infopane { height:92px !important; min-height:92px !important; max-height:92px !important; overflow:auto !important; box-sizing:border-box !important; }
html.hvm #infopane > div[style*="position:relative"] { overflow:hidden !important; }
html.hvm #infopane > div[style*="position:relative"] > div:first-child { width:calc(100% - 40px) !important; float:left !important; box-sizing:border-box !important; }
html.hvm #infopane > div[style*="position:relative"] > div:nth-child(2) { float:right !important; width:32px !important; height:32px !important; margin-top:2px !important; }
/* reserve exactly 10 monster rows: card 62 + 2*2 margin = 66px */
html.hvm:not(.hvm-paperdoll) #pane_monster { height:660px !important; min-height:660px !important; max-height:660px !important; overflow:visible !important; }
html.hvm #pane_completion.hvm-show { position:static !important; max-height:none !important; height:auto !important; overflow:visible !important; width:auto !important; margin:10px 8px 24px !important; }
html.hvm #pane_completion.hvm-show #btcp { max-height:none !important; height:auto !important; overflow:visible !important; }
html.hvm #pane_completion.hvm-show #btcp > div { max-height:none !important; overflow:visible !important; }
/* completion width / revenue table fit */
html.hvm #pane_completion.hvm-show { width:calc(100% - 16px) !important; padding:8px !important; }
html.hvm #pane_completion table { width:100% !important; max-width:100% !important; table-layout:fixed !important; border-collapse:collapse !important; }
html.hvm #pane_completion th, html.hvm #pane_completion td { font-size:10px !important; line-height:1.25 !important; padding:2px 3px !important; white-space:normal !important; word-break:break-word !important; }
html.hvm #pane_completion #revenue-records-table, html.hvm #pane_completion #combat-records-table { width:100% !important; max-width:100% !important; }
html.hvm #pane_completion img { max-width:100% !important; height:auto !important; }
/* slightly shrink the whole battle page */
html.hvm #battle_main { width:108.7% !important; zoom:0.92; transform-origin:top left !important; }
html.hvm .jpx-record-detail-scroll { width:100% !important; max-width:100% !important; overflow:visible !important; }
html.hvm #pane_completion #revenue-records-table,
html.hvm #pane_completion #combat-records-table,
html.hvm #pane_completion #combat-records-use-table { width:100% !important; min-width:0 !important; max-width:100% !important; table-layout:fixed !important; }
html.hvm #pane_completion #revenue-records-table td,
html.hvm #pane_completion #revenue-records-table th { font-size:9px !important; padding:1px 2px !important; word-break:break-word !important; white-space:normal !important; }
html.hvm #pane_completion #combat-records-table td,
html.hvm #pane_completion #combat-records-table th { font-size:8.5px !important; padding:1px 2px !important; white-space:normal !important; }
html.hvm #pane_completion #combat-records-table { width:100% !important; min-width:0 !important; table-layout:fixed !important; font-size:8px !important; }
html.hvm #pane_completion #combat-records-table td, html.hvm #pane_completion #combat-records-table th { font-size:8px !important; padding:1px 2px !important; word-break:break-all !important; overflow:hidden !important; }
html.hvm #pane_completion #combat-records-use-table { width:100% !important; min-width:0 !important; font-size:9px !important; }
html.hvm #battle_main { width:111.1% !important; zoom:0.9 !important; }

html.hvm #pane_completion #combat-records-table { zoom:0.9; }
html.hvm, html.hvm body, html.hvm #battle_main { overflow-anchor:none !important; }
#hvm-persona-proxy { width:auto !important; min-width:56px !important; padding:0 6px !important; font:700 10px/1 Verdana,"Microsoft YaHei",sans-serif !important; white-space:nowrap !important; }
#hvm-persona-proxy.hvm-native-gear { height:30px !important; }
/* riddle right breathing room */
html.hvm #riddlemaster { padding-right:14px !important; box-sizing:border-box !important; margin-right:4px !important; }
html.hvm #riddleimage img { max-width:calc(100% - 18px) !important; height:auto !important; }
/* keep HVUT bottom info above the fixed bottom tabs */
html.hvm:not(.hvm-fighting) #hvut-bottom {
  position:fixed !important; top:auto !important; bottom:calc(var(--hvm-bottom) + env(safe-area-inset-bottom, 0px)) !important;
  left:0 !important; right:0 !important; width:100% !important; z-index:2400 !important;
  background:#F2EFE2 !important; box-shadow:0 -3px 10px rgba(0,0,0,.22) !important;
  overflow-x:auto !important; white-space:nowrap !important; font-size:10px !important; line-height:18px !important;
}
html.hvm:not(.hvm-fighting) #csp { padding-bottom:calc(var(--hvm-bottom) + 46px) !important; }
/* armory pages: 50% scale */
html.hvm.hvm-armory #csp { zoom:0.5 !important; width:200% !important; transform-origin:top left !important; }
#hvm-drawer .hvm-zoom-control { margin:8px 0 10px; padding:10px 12px; border:1px solid #B9A98F; border-radius:10px; background:#FBF8EC; }
#hvm-drawer .hvm-zoom-control label { display:flex; justify-content:space-between; align-items:center; font:700 13px/1.2 Verdana,"Microsoft YaHei",sans-serif; color:#5C0D11; }
#hvm-drawer .hvm-zoom-control output { font-size:14px; color:#9B4E03; }
#hvm-drawer .hvm-zoom-control input[type=range] { width:100%; margin:10px 0 6px; accent-color:#5C0D11; }
#hvm-drawer .hvm-zoom-control button { min-height:36px; padding:0 12px; border:1px solid #B9A98F; border-radius:8px; background:#F2EFE2; color:#5C0D11; font:700 12px/1 Verdana,"Microsoft YaHei",sans-serif; }
#hvm-native { flex:1 1 auto !important; min-width:0 !important; overflow-x:auto !important; overflow-y:hidden !important; -webkit-overflow-scrolling:touch !important; scrollbar-width:none !important; }
#hvm-native::-webkit-scrollbar { display:none !important; }
#hvm-drawer .hvm-zoom-note { margin-top:6px; font-size:11px; line-height:1.3; color:#7a6a58; }
/* quickbar source 2x, so with 50% global zoom it renders at the old 100% */



/* whole topbar scrolls horizontally */
#hvm-top .hvm-in { overflow-x:auto !important; overflow-y:hidden !important; flex-wrap:nowrap !important; scrollbar-width:none !important; -webkit-overflow-scrolling:touch !important; }
#hvm-top .hvm-in::-webkit-scrollbar { display:none !important; }
#hvm-native { overflow:visible !important; flex:0 0 auto !important; }
/* use native monster bar images: keep their inline widths, only size the container */
html.hvm:not(.hvm-paperdoll) #pane_monster .btm5 .chbd { position:relative !important; width:120px !important; height:12px !important; overflow:hidden !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm5 .chbd img { position:absolute !important; left:0 !important; top:0 !important; height:12px !important; max-width:none !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm5 { width:120px !important; }
/* spacing adjustments */
html.hvm #quickbar { column-gap:0px !important; row-gap:0px !important; }
html.hvm #pane_skill td.bts { height:24px !important; padding:2px 4px !important; }
html.hvm #pane_skill table.btp td { line-height:1.15 !important; }
html.hvm #pane_item .bti1 { min-height:64px !important; padding:8px 6px !important; margin:4px 0 !important; border-bottom:1px solid rgba(92,13,17,.12) !important; }
html.hvm #pane_item .bti3 { min-height:48px !important; display:flex !important; align-items:center !important; }
html.hvm #pane_item .bti3 > div { width:100% !important; }
/* quickbar source 2x; gap = half icon (30px) */
html.hvm #quickbar div.btqs { width:58px !important; height:58px !important; }
html.hvm #quickbar div.btqs img.btqi { width:51px !important; height:51px !important; left:3px !important; top:3px !important; }
html.hvm #quickbar div.btqs img.btqb { width:58px !important; height:58px !important; left:0 !important; top:0 !important; }
html.hvm #quickbar { column-gap:0px !important; row-gap:0px !important; }
/* tighten spell rows as well */
html.hvm #pane_magic td.bts { height:24px !important; padding:2px 4px !important; }
html.hvm #pane_magic table.btp td { line-height:1.15 !important; }
/* shrine trophy rows: compact card-like rows */
html.hvm #shrine_left table { table-layout:fixed !important; width:100% !important; border-collapse:separate !important; border-spacing:0 !important; }
html.hvm #shrine_left td { padding:5px 3px !important; vertical-align:middle !important; border-bottom:1px solid rgba(92,13,17,.10) !important; line-height:1.2 !important; }
html.hvm #shrine_left tr:nth-child(even) td { background:rgba(92,13,17,.035) !important; }
html.hvm #shrine_left td:nth-child(1) { width:auto !important; white-space:normal !important; font-size:11px !important; }
html.hvm #shrine_left td:nth-child(2) { width:42px !important; text-align:right !important; }
html.hvm #shrine_left td:nth-child(3) { width:30px !important; }
html.hvm #shrine_left td:nth-child(4) { width:28px !important; text-align:right !important; }
html.hvm #shrine_left td:nth-child(5) { width:134px !important; white-space:nowrap !important; }
html.hvm #shrine_left td:nth-child(5) input[type=text] { width:30px !important; height:30px !important; padding:0 2px !important; }
html.hvm #shrine_left td:nth-child(5) input[type=button] { min-height:30px !important; padding:0 5px !important; margin:1px !important; font-size:10px !important; }
html.hvm #shrine_left tr { height:auto !important; }
/* armory: let details grow, and make the bottom list long */
html.hvm.hvm-armory #equipinfo, html.hvm.hvm-armory #equipblurb, html.hvm.hvm-armory #equipselect_right, html.hvm.hvm-armory #equipaction { height:auto !important; max-height:none !important; overflow:visible !important; }
html.hvm.hvm-armory #equiplist { height:520px !important; max-height:520px !important; overflow:auto !important; }
html.hvm.hvm-armory #equipselect_left { min-height:520px !important; }
html.hvm.hvm-armory #armory_outer, html.hvm.hvm-armory #armory_left, html.hvm.hvm-armory #armory_right, html.hvm.hvm-armory #equipselect_outer, html.hvm.hvm-armory #equipselect_left, html.hvm.hvm-armory #equipselect_right { height:auto !important; max-height:none !important; overflow:visible !important; }
html.hvm.hvm-armory #equiplist { height:600px !important; max-height:600px !important; }
html.hvm.hvm-armory #equipselect_left { min-height:600px !important; }
html.hvm.hvm-armory #equipinfo, html.hvm.hvm-armory #equipblurb { min-height:0 !important; height:auto !important; max-height:none !important; overflow:visible !important; }
html.hvm.hvm-armory #equiplist table, html.hvm.hvm-armory #equiplist tbody { width:100% !important; }
/* audit cleanup: non-battle pages must clear the fixed bottom tabs */
html.hvm:not(.hvm-fighting) #csp { padding-bottom:80px !important; }
/* ability slot rows wrap instead of clipping on the right */
html.hvm #ability_top .ability_slotbar { display:flex !important; flex-wrap:wrap !important; width:100% !important; height:auto !important; overflow:visible !important; white-space:normal !important; }
html.hvm #ability_top .ability_slotbar > div { flex:0 0 auto !important; display:inline-flex !important; }
/* monster lab table must fit the phone width */
html.hvm #monsterlab_outer { max-width:100% !important; overflow-x:auto !important; }
html.hvm #monsterlab_outer table { width:100% !important; max-width:100% !important; table-layout:fixed !important; }
html.hvm #monsterlab_outer td, html.hvm #monsterlab_outer th { overflow:hidden !important; text-overflow:ellipsis !important; white-space:nowrap !important; }
/* paper doll settings bar: fit/wrap inside the phone */
#hvpd-bpo .bar, .hvpd-exo .bar { max-width:calc(100vw - 8px) !important; white-space:normal !important; height:auto !important; overflow:visible !important; display:flex !important; flex-wrap:wrap !important; row-gap:2px !important; left:0 !important; }
#hvpd-bpo .bar button, #hvpd-bpo .bar select, .hvpd-exo .bar button, .hvpd-exo .bar select { margin-top:3px !important; }
/* battle layout no extra width/zoom restriction (global zoom already handles it) */
html.hvm.hvm-fighting #battle_main { width:100% !important; zoom:1 !important; }
#hvm-persona-proxy { max-width:110px !important; overflow:hidden !important; text-overflow:ellipsis !important; }
/* mail alert in menu button */
#hvm-top button.hvm-menu { position:relative !important; }
#hvm-top button.hvm-menu.hvm-has-mail { background:#FFE3E0 !important; border-color:#B3261E !important; color:#B3261E !important; }
#hvm-top button.hvm-menu.hvm-has-mail::after { content:attr(data-mail); position:absolute; top:-4px; right:-4px; min-width:16px; height:16px; padding:0 3px; box-sizing:border-box; border-radius:8px; background:#D00000; color:#fff; font:700 10px/16px Verdana,sans-serif; text-align:center; animation:hvm-mail-blink .6s ease-in-out 8 alternate; }
@keyframes hvm-mail-blink { from { opacity:1; } to { opacity:.25; } }
#hvm-drawer .hvm-link.hvm-mail-alert { background:#FFE3E0 !important; color:#B3261E !important; border-color:#B3261E !important; font-weight:700; }
/* generic horizontal escape for offscreen absolute content */
html.hvm, html.hvm body { overflow-x:auto !important; -webkit-overflow-scrolling:touch !important; }
html.hvm #csp { overflow:visible !important; }
/* HVUT popup_text fixed 1236px wrapper */
body > div[style*="width:1236px"] { width:100vw !important; height:100dvh !important; max-width:100vw !important; max-height:100dvh !important; left:0 !important; top:0 !important; padding:8px !important; box-sizing:border-box !important; overflow:auto !important; }
body > div[style*="width:1236px"] textarea { min-width:0 !important; width:100% !important; max-width:100% !important; height:60vh !important; box-sizing:border-box !important; }
/* armory pin/store/protect/lock row must not cover HVUT/MMK menus */
#equipaction { position:static !important; top:auto !important; z-index:auto !important; }
#hvpd-bpo, #hvpd-exo { max-width:100vw !important; }
.hv-tip { width:auto !important; max-width:calc(100vw - 16px) !important; left:8px !important; right:8px !important; box-sizing:border-box !important; max-height:70vh !important; overflow:auto !important; }
#riddleimage img { touch-action:none !important; }
/* fit HVUT popup_text wrapper regardless of style spacing */
body > div[style*="1236px"] { width:100vw !important; height:100dvh !important; max-width:100vw !important; max-height:100dvh !important; left:0 !important; top:0 !important; padding:8px !important; box-sizing:border-box !important; overflow:auto !important; }
body > div[style*="1236px"] textarea { min-width:0 !important; width:100% !important; max-width:100% !important; height:60vh !important; box-sizing:border-box !important; }

body > div[style*="1236px"] > div { width:100% !important; max-width:100% !important; box-sizing:border-box !important; }
/* proficiency headers were clipped to 6px */
html.hvm #prof_outer > div > div:first-child,
html.hvm #prof_outer > div > div:first-child > div,
html.hvm #prof_outer > div > div:first-child .fc4 { height:auto !important; min-height:16px !important; line-height:16px !important; overflow:visible !important; }
html.hvm #prof_outer > div > div:first-child .fc4 div { font-size:11px !important; text-align:center !important; }
/* center the six primary attributes */

html.hvm #prof_outer > div > div:first-child,
html.hvm #prof_outer > div > div:first-child > div,
html.hvm #prof_outer > div > div:first-child .fc4 { height:auto !important; min-height:32px !important; line-height:32px !important; overflow:visible !important; }
html.hvm #prof_outer > div > div:first-child .fc4 div { font-size:22px !important; text-align:center !important; }
/* adapt to JPX+ effect-duration negative margin */
html.hvm .hvm-effect-cell > .effect-duration { margin-left:0 !important; margin-right:0 !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm6 .effect-duration { left:0 !important; right:auto !important; width:100% !important; min-width:0 !important; text-align:center !important; }
html.hvm #pane_effects .hvm-effect-cell > .effect-duration { margin-left:0 !important; margin-right:0 !important; }
html.hvm #hvm-hscroll-spacer { display:block !important; height:1px !important; pointer-events:none !important; }/* let JPX+ position monster effect durations */
html.hvm:not(.hvm-paperdoll) #pane_monster .btm6 { display:block !important; white-space:normal !important; line-height:1 !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm6 > img { display:inline-block !important; vertical-align:top !important; width:26px !important; height:26px !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm6 .effect-duration {
  display:inline-block !important; position:relative !important;
  left:auto !important; right:auto !important; top:auto !important; bottom:auto !important;
  width:30px !important; min-width:0 !important; margin-left:0 !important; margin-right:-30px !important;
  height:auto !important; padding:0 !important; background:transparent !important; color:inherit !important;
  font-size:10px !important; line-height:normal !important; text-align:center !important; vertical-align:top !important; z-index:1 !important;
}
html.hvm:not(.hvm-paperdoll) #pane_monster .btm6 .hvm-effect-cell { display:contents !important; }
/* let JPX+ position player effect durations too */
html.hvm #pane_effects .hvm-effect-cell { display:contents !important; }
html.hvm #pane_effects .hvm-effect-cell > .effect-duration,
html.hvm #pane_effects > .effect-duration {
  display:inline-block !important; position:relative !important;
  left:auto !important; right:auto !important; top:auto !important; bottom:auto !important;
  width:30px !important; min-width:0 !important; margin-left:0 !important; margin-right:-30px !important;
  height:auto !important; padding:0 !important; background:transparent !important; color:inherit !important;
  font-size:10px !important; line-height:normal !important; text-align:center !important; vertical-align:top !important; z-index:1 !important;
}
/* monster detail: native desktop width, about 3x native height */
html.hvm.hvm-ml-detail #monster_outer { width:1066px !important; max-width:none !important; min-width:1066px !important; height:auto !important; min-height:1962px !important; margin-left:0 !important; overflow:visible !important; }
html.hvm.hvm-ml-detail #monster_outer > * { max-width:none !important; }
html.hvm.hvm-ml-detail #monster_outer table { width:auto !important; max-width:none !important; }
html.hvm.hvm-ml-detail .hvut-ml-up-table { width:1180px !important; max-width:none !important; }
/* monster lab list: mobile cards, detail page unaffected */
/* lab list: native CSS width, still under global zoom (case 1) */
html.hvm:not(.hvm-ml-detail) #monster_outer { width:1066px !important; min-width:1066px !important; max-width:none !important; margin-left:130px !important; display:block !important; position:relative !important; height:auto !important; overflow:visible !important; }
html.hvm:not(.hvm-ml-detail) #monster_list { width:1066px !important; min-width:1066px !important; max-width:none !important; height:auto !important; overflow:visible !important; }
html.hvm:not(.hvm-ml-detail) #monster_list > div { width:1066px !important; max-width:none !important; }
html.hvm:not(.hvm-ml-detail) #monster_outer, html.hvm:not(.hvm-ml-detail) #monster_list { height:auto !important; max-height:none !important; overflow:visible !important; }
html.hvm:not(.hvm-ml-detail) #monster_list .cspp { height:auto !important; max-height:none !important; overflow:visible !important; }
html.hvm:not(.hvm-ml-detail) #slot_pane { width:1066px !important; min-width:1066px !important; max-width:none !important; height:90dvh !important; min-height:90dvh !important; max-height:none !important; white-space:nowrap !important; overflow-y:auto !important; }

/* generic large overlays: lift above #csp zoom */
html.hvm body > .hvm-full-overlay {
  position:fixed !important;
  top:calc(var(--hvm-top) + 6px) !important; left:8px !important; right:8px !important; bottom:calc(var(--hvm-bottom) + 8px) !important;
  width:auto !important; height:auto !important; max-width:none !important; max-height:none !important;
  margin:0 !important; z-index:2800 !important; zoom:1 !important;
  overflow:auto !important; box-sizing:border-box !important;
  background:var(--hvm-bg,#E3E0D1) !important; color:inherit !important;
}
html.hvm body > .hvm-full-overlay .hvut-ml-up-table { min-width:1180px !important; max-width:none !important; }
html.hvm body > .hvm-full-overlay .hvut-ml-up-list { height:auto !important; max-height:55vh !important; overflow:auto !important; }
/* mail inbox/read/sent: native CSS width (compose page untouched) */
html.hvm.hvm-mmail-native #mmail_outer { width:1220px !important; min-width:1220px !important; max-width:none !important; height:auto !important; min-height:660px !important; display:block !important; margin-left:0 !important; overflow:visible !important; }
html.hvm.hvm-mmail-native #mmail_outerlist { width:1200px !important; max-width:none !important; overflow:visible !important; }
html.hvm.hvm-mmail-native .hvut-mm-list { width:1180px !important; min-width:1180px !important; max-width:none !important; }
/* monster card: restore JPX attack info on the name line */
html.hvm:not(.hvm-paperdoll) #pane_monster .btm3 { overflow:visible !important; padding-right:72px !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm3 > div { overflow:hidden !important; text-overflow:ellipsis !important; white-space:nowrap !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm3 span[data-field="monTrAtkPl"] {
  position:absolute !important; right:2px !important; top:0 !important;
  display:inline !important; float:none !important; text-align:right !important;
  font-size:9px !important; line-height:14px !important; white-space:nowrap !important; z-index:3 !important;
}
/* debuff box back to its native absolute position */
html.hvm:not(.hvm-paperdoll) #pane_monster .btm6 {
  position:absolute !important; top:16px !important; left:164px !important;
  width:190px !important; min-width:0 !important; max-width:190px !important;
  height:32px !important; min-height:32px !important; max-height:32px !important;
  display:flex !important; flex-wrap:wrap !important; align-items:flex-start !important;
  float:left !important; padding:2px 0 0 1px !important; box-sizing:border-box !important; z-index:2 !important;
}
/* debuff box 1.4x at native position */
html.hvm:not(.hvm-paperdoll) #pane_monster .btm6 { transform:scale(1.4) !important; transform-origin:top left !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm6 { left:170px !important; transform:scale(2) !important; transform-origin:top left !important; }
html.hvm:not(.hvm-paperdoll) #pane_monster .btm6 { left:100% !important; transform:scale(1.6) !important; transform-origin:top left !important; }
/* player buffs: 1.6x like monster debuffs, and let taps through overlays */
html.hvm #pane_effects img { width:45px !important; height:45px !important; }
html.hvm #pane_effects .effect-duration { width:48px !important; margin-right:-48px !important; font-size:14px !important; line-height:16px !important; pointer-events:none !important; }
html.hvm #pane_effects .effect-duration > div { pointer-events:none !important; }
html.hvm #quickbar .btqs .cooldown { pointer-events:none !important; }
/* HVUT experience panel clone inside our modal */
#hvm-modal .hvm-hvut-exp .hvut-top-sub { position:static !important; display:block !important; visibility:visible !important; width:100% !important; max-width:100% !important; min-width:0 !important; height:auto !important; padding:0 !important; border:0 !important; background:transparent !important; white-space:normal !important; z-index:auto !important; }
#hvm-modal .hvm-hvut-exp .hvut-top-sub p { margin:2px 0 !important; font-size:13px !important; line-height:1.45 !important; }
#hvm-modal .hvm-hvut-exp .hvut-top-exp { width:100% !important; max-width:100% !important; box-sizing:border-box !important; }
/* battle log: let the log itself scroll; match table text to native log font */
html.hvm #pane_log #jpx-final-combat { max-height:none !important; overflow:visible !important; }
html.hvm #pane_log .jpx-record-detail-scroll { max-height:none !important; overflow:visible !important; }
html.hvm #pane_log #combat-records-table { font-size:12px !important; }
html.hvm #pane_log #combat-records-table td, html.hvm #pane_log #combat-records-table th { font-size:12px !important; }
/* ability progress bars: fill the available card width instead of fixed 120px */
html.hvm #ability_treepane div[class^="aw"],
html.hvm #ability_treepane div[class*=" aw"],
html.hvm #ability_treepane .aw5,
html.hvm #ability_treepane .aw10 {
  width:100% !important; max-width:100% !important; min-width:0 !important;
  flex:1 1 100% !important; display:flex !important; overflow:hidden !important;
}
html.hvm #ability_treepane > div > div:nth-child(3) { width:100% !important; max-width:100% !important; min-width:0 !important; }
/* drawer: prevent subtle horizontal panning inside the side panel */
#hvm-drawer .hvm-panel { box-sizing:border-box !important; overflow:hidden !important; }
#hvm-drawer .hvm-dbody { overflow-x:hidden !important; overflow-y:auto !important; overscroll-behavior-x:contain !important; touch-action:pan-y !important; }
#hvm-drawer .hvm-dbody input[type=range] { touch-action:auto !important; }
/* PLC calculator: fixed button frame, scrolling card list */
body > .hvm-full-overlay.hvut-ml-plc { display:flex !important; flex-direction:column !important; align-items:stretch !important; justify-content:flex-start !important; white-space:normal !important; text-align:left !important; padding:0 !important; overflow:hidden !important; }
body > .hvm-full-overlay.hvut-ml-plc .hvut-ml-plc-right { order:-1 !important; flex:0 0 auto !important; width:100% !important; height:auto !important; max-height:34vh !important; margin:0 !important; padding:6px !important; box-sizing:border-box !important; overflow:auto !important; border-bottom:1px solid #5C0D11 !important; background:#EDEBDF !important; }
body > .hvm-full-overlay.hvut-ml-plc .hvut-ml-plc-left { order:1 !important; flex:1 1 auto !important; min-height:0 !important; width:100% !important; height:auto !important; margin:0 !important; padding:6px !important; box-sizing:border-box !important; overflow:auto !important; }
body > .hvm-full-overlay.hvut-ml-plc .hvut-ml-plc-buttons { position:sticky !important; top:0 !important; z-index:3 !important; display:flex !important; flex-wrap:wrap !important; gap:4px !important; width:100% !important; background:#EDEBDF !important; padding-bottom:4px !important; }
body > .hvm-full-overlay.hvut-ml-plc .hvut-ml-plc-buttons input { min-height:36px !important; }
body > .hvm-full-overlay.hvut-ml-plc .hvut-ml-plc-buttons input:nth-child(-n+3) { width:32% !important; }
body > .hvm-full-overlay.hvut-ml-plc .hvut-ml-plc-buttons input:nth-child(4) { width:100% !important; margin-top:6px !important; }
body > .hvm-full-overlay.hvut-ml-plc .hvut-ml-plc-buttons input:nth-child(n+5) { width:23% !important; }
body > .hvm-full-overlay.hvut-ml-plc .hvut-ml-plc-table { width:100% !important; min-width:480px !important; }
body > .hvm-full-overlay.hvut-ml-plc .hvut-ml-plc-left > div { width:100% !important; margin:4px 0 !important; flex-wrap:wrap !important; box-sizing:border-box !important; }
body > .hvm-full-overlay.hvut-ml-plc .hvut-ml-plc-left > div > div { flex:1 1 100% !important; width:auto !important; border-left:0 !important; box-sizing:border-box !important; }
body > .hvm-full-overlay.hvut-ml-plc .hvut-ml-plc-left > div:first-child { position:static !important; margin-top:0 !important; outline:0 !important; }
/* IW equipment selection: show full item details like armory */

/* confirmation dialog: let the inner box take its natural content width */
html.hvm #confirm_inner { width:fit-content !important; max-width:none !important; max-height:82vh !important; overflow:auto !important; box-sizing:border-box !important; }
html.hvm #confirm_body { width:auto !important; max-width:none !important; box-sizing:border-box !important; }
html.hvm #confirm_body .showequip { width:auto !important; max-width:none !important; }
/* IW: reserve detail height and keep the intro blurb behind the item detail */
/* show the native IW intro blurb while no equipment detail is selected */
/* IW: keep the native top, push HVUT repair strip below the selector */
/* IW: keep selector table above the HVUT repair strip and clickable */
/* fixed reserved height prevents list/checkbox from jumping */

/* native IW blurb: use the real #equipblurb node, no clone */
/* IW: show full equipment detail, no internal scroll frame */
html.hvm.hvm-itemworld #equipselect_outer { height:auto !important; max-height:none !important; overflow:visible !important; }
html.hvm.hvm-itemworld #equipselect_right { display:flex !important; flex-direction:column !important; flex:0 0 78dvh !important; height:78dvh !important; max-height:78dvh !important; overflow:hidden !important; }
html.hvm.hvm-itemworld #equipinfo { flex:1 1 auto !important; min-height:0 !important; height:auto !important; max-height:none !important; overflow-y:auto !important; overflow-x:hidden !important; }
html.hvm.hvm-itemworld #equipinfo .showequip, html.hvm.hvm-itemworld #equipblurb { height:auto !important; max-height:none !important; overflow:visible !important; }
html.hvm.hvm-itemworld #equipaction { flex:0 0 auto !important; height:auto !important; max-height:none !important; overflow:visible !important; }
html.hvm.hvm-itemworld #equipselect_left { min-height:0 !important; height:auto !important; flex:0 0 auto !important; }
html.hvm.hvm-itemworld #equiplist { flex:0 0 auto !important; height:60dvh !important; max-height:60dvh !important; overflow:auto !important; -webkit-overflow-scrolling:touch; }
/* portrait: keep the equipment selector above any detail/repair overlap */
html.hvm.hvm-itemworld #equipselect_left { position:relative !important; z-index:3 !important; }
html.hvm.hvm-itemworld #equipselect_right { position:relative !important; z-index:2 !important; }
/* battle: no top bar, more vertical room */
html.hvm.hvm-fighting #hvm-top { display:none !important; }
html.hvm.hvm-fighting { --hvm-top:0px !important; }
html.hvm.hvm-fighting body { padding-top:0px !important; }
/* skillbook / spellbook: three-column card entries like item popup */
html.hvm #table_skills, html.hvm #table_magic { display:block !important; width:100% !important; }
html.hvm #table_skills tbody, html.hvm #table_magic tbody { display:flex !important; flex-wrap:wrap !important; gap:4px !important; width:100% !important; }
html.hvm #table_skills tr, html.hvm #table_magic tr { display:block !important; flex:0 0 calc(33.333% - 4px) !important; width:calc(33.333% - 4px) !important; box-sizing:border-box !important; }
html.hvm #table_skills tr:has(td[colspan]), html.hvm #table_magic tr:has(td[colspan]) { flex:0 0 100% !important; width:100% !important; }
html.hvm #table_skills td.bts, html.hvm #table_skills td.btsp, html.hvm #table_magic td.bts, html.hvm #table_magic td.btsp { display:block !important; width:100% !important; height:auto !important; min-height:36px !important; padding:5px 4px !important; border:1px solid rgba(92,13,17,.18) !important; border-radius:6px !important; background:#FBF8EC !important; box-sizing:border-box !important; font-size:11px !important; line-height:1.25 !important; white-space:normal !important; }
html.hvm #table_skills div.btsd, html.hvm #table_magic div.btsd { float:none !important; padding-left:0 !important; width:100% !important; text-align:left !important; }
/* HV Stamina Range toast: follow the bottom bar instead of fixed top:720px */
body > div:has(> #toastPane) { position:fixed !important; left:0 !important; right:0 !important; top:auto !important; bottom:calc(var(--hvm-bottom) + env(safe-area-inset-bottom,0px) + var(--hvm-hvut-bottom,0px)) !important; z-index:2300 !important; display:flex !important; align-items:flex-end !important; pointer-events:none !important; }
body > div:has(> #toastPane) > * { pointer-events:auto !important; }
#toastPane { max-height:calc(100dvh - var(--hvm-top) - var(--hvm-bottom) - var(--hvm-hvut-bottom,0px) - 16px) !important; overflow-y:auto !important; box-sizing:border-box !important; }
/* bottom tabs: match the 46px top bar */
#hvm-tabs a, #hvm-tabs button { gap:1px !important; font-size:9px !important; }
#hvm-tabs a b, #hvm-tabs button b { font-size:16px !important; line-height:17px !important; }
#hvm-encounter { max-width:58px !important; }
@media (max-width:380px) { #hvm-encounter { max-width:52px !important; font-size:9.5px !important; } }
/* encounter countdown: keep native text */
#hvm-encounter { max-width:110px !important; font-size:10.5px !important; }
@media (max-width:380px) { #hvm-encounter { max-width:96px !important; font-size:10px !important; } }
/* armory: stable detail pane, list rows never shift */
html.hvm.hvm-armory #equipselect_right {
  display:flex !important; flex-direction:column !important;
  flex:0 0 75dvh !important; height:75dvh !important; max-height:75dvh !important;
  overflow:hidden !important;
}
html.hvm.hvm-armory #equipinfo {
  flex:1 1 auto !important; min-height:0 !important;
  height:auto !important; max-height:none !important;
  overflow-y:auto !important; overflow-x:hidden !important;
  -webkit-overflow-scrolling:touch;
}
html.hvm.hvm-armory #equipinfo .showequip,
html.hvm.hvm-armory #equipblurb {
  height:auto !important; max-height:none !important; overflow:visible !important;
}
html.hvm.hvm-armory #itemlist {
  flex:0 1 auto !important; max-height:12dvh !important; overflow:auto !important;
}
html.hvm.hvm-armory #equipaction {
  flex:0 0 auto !important; height:auto !important; max-height:none !important;
  overflow:visible !important;
}
html.hvm.hvm-armory #equipselect_left {
  min-height:0 !important; height:auto !important; flex:0 0 auto !important;
}
html.hvm.hvm-armory #equiplist {
  flex:0 0 auto !important; height:60dvh !important; max-height:60dvh !important;
  overflow:auto !important; -webkit-overflow-scrolling:touch;
}
/* eq equipment selection: same stable layout */
html.hvm.hvm-eqselect #equipselect_right { display:flex !important; flex-direction:column !important; flex:0 0 75dvh !important; height:75dvh !important; max-height:75dvh !important; overflow:hidden !important; }
html.hvm.hvm-eqselect #equipinfo { flex:1 1 auto !important; min-height:0 !important; height:auto !important; max-height:none !important; overflow-y:auto !important; overflow-x:hidden !important; -webkit-overflow-scrolling:touch; }
html.hvm.hvm-eqselect #equipinfo .showequip, html.hvm.hvm-eqselect #equipblurb { height:auto !important; max-height:none !important; overflow:visible !important; }
html.hvm.hvm-eqselect #itemlist { flex:0 1 auto !important; max-height:12dvh !important; overflow:auto !important; }
html.hvm.hvm-eqselect #equipaction { flex:0 0 auto !important; height:auto !important; max-height:none !important; overflow:visible !important; }
html.hvm.hvm-eqselect #equipselect_left { min-height:0 !important; height:auto !important; flex:0 0 auto !important; }
html.hvm.hvm-eqselect #equiplist { flex:0 0 auto !important; height:60dvh !important; max-height:60dvh !important; overflow:auto !important; -webkit-overflow-scrolling:touch; }

/* native exp bar fill is 0..1234px; scale it to the container width */
html.hvm #expbar { max-width:100% !important; }



/* reserve HVUT bottom bar height so page buttons are not covered */
html.hvm:not(.hvm-fighting) #csp {
  padding-bottom: calc(var(--hvm-bottom) + env(safe-area-inset-bottom,0px) + var(--hvm-hvut-bottom,0px) + 12px) !important;
}
html.hvm #popup_box {
  bottom: calc(var(--hvm-bottom) + env(safe-area-inset-bottom,0px) + var(--hvm-hvut-bottom,0px) + 6px) !important;
}
html.hvm #hvm-modal > div {
  bottom: calc(var(--hvm-bottom) + env(safe-area-inset-bottom,0px) + var(--hvm-hvut-bottom,0px) + 8px) !important;
}


/* riddle: keep options above the image, anchored to the bottom */
html.hvm #riddlemid {
  position: fixed !important;
  left: 0 !important;
  right: 0 !important;
  bottom: calc(var(--hvm-bottom) + env(safe-area-inset-bottom)) !important;
  z-index: 2600 !important;
  max-height: 48dvh !important;
  overflow-y: auto !important;
  background: var(--hvm-panel) !important;
  border-top: 1px solid #5C0D11 !important;
  padding: 8px !important;
  box-sizing: border-box !important;
}
html.hvm #riddlemid #riddleform { width: 100% !important; }
/* Rainbow Pony marks option labels with data-mlp and appends reference PNGs there.
   Keep those pictures, but render them as compact inline thumbs instead of tall blocks.
   This only touches the plugin's own label images; the main riddle image remains untouched. */
html.hvm #riddler1 label[data-mlp] > div {
  display: inline !important;
  margin-left: 3px !important;
  vertical-align: middle !important;
}
html.hvm #riddler1 label[data-mlp] > div img {
  width: 48px !important;
  height: 48px !important;
  max-width: 48px !important;
  max-height: 48px !important;
  object-fit: contain !important;
  vertical-align: middle !important;
}

/* battle completion: absolute below battle log, sibling of battle_main so JPX AJAX does not delete it */
html.hvm #mainpane { position: relative !important; }
html.hvm #mainpane > #pane_completion.hvm-show {
  position: absolute !important;
  left: 0 !important;
  right: 0 !important;
  top: 0;
  width: 100% !important;
  max-width: 100% !important;
  height: auto !important;
  max-height: none !important;
  overflow: visible !important;
  margin: 0 !important;
  padding: 0 !important;
  z-index: 2500 !important;
  box-sizing: border-box !important;
}
html.hvm #mainpane > #pane_completion.hvm-show #btcp {
  position: static !important;
  width: 100% !important;
  max-width: 100% !important;
  height: auto !important;
  max-height: none !important;
  overflow: visible !important;
  margin: 0 !important;
  box-sizing: border-box !important;
}

/* completion stats: keep native proportions and scale with available width */
html.hvm #pane_completion #btcp {
  zoom: var(--hvm-stat-scale, 1);
  box-sizing: border-box !important;
}
html.hvm #pane_completion #revenue-records-table,
html.hvm #pane_completion #combat-records-table,
html.hvm #pane_completion #combat-records-use-table {
  width: 100% !important;
  min-width: 0 !important;
  max-width: 100% !important;
  table-layout: fixed !important;
  font-size: 12px !important;
}
html.hvm #pane_completion #revenue-records-table th,
html.hvm #pane_completion #revenue-records-table td,
html.hvm #pane_completion #combat-records-table th,
html.hvm #pane_completion #combat-records-table td,
html.hvm #pane_completion #combat-records-use-table th,
html.hvm #pane_completion #combat-records-use-table td {
  font-size: 12px !important;
  line-height: 1.3 !important;
  padding: 3px 4px !important;
  white-space: normal !important;
  word-break: break-word !important;
}
html.hvm #pane_completion #combat-records-table { zoom: 1 !important; }

/* only the stats box should be opaque; side gaps show the battle area underneath */
html.hvm #mainpane > #pane_completion.hvm-show {
  background: transparent !important;
  border: 0 !important;
  border-radius: 0 !important;
  box-shadow: none !important;
}

/* market HVUT side controls: keep buttons in flow above fixed bottom UI */
html.hvm .hvut-mk-side {
  position: static !important;
  width: 100% !important;
  display: flex !important;
  flex-direction: row !important;
  flex-wrap: wrap !important;
  align-items: stretch !important;
  gap: 4px !important;
  margin: 4px 0 !important;
  padding: 0 !important;
  box-sizing: border-box !important;
}
html.hvm .hvut-mk-side input {
  position: static !important;
  width: auto !important;
  min-width: 0 !important;
  min-height: 34px !important;
  flex: 1 1 30% !important;
  margin: 0 !important;
  padding: 2px 6px !important;
  box-sizing: border-box !important;
}

/* HVUT settings footer: keep sticky save buttons above fixed bottom bars */
html.hvm .hvut-cfg-div footer {
  bottom: var(--hvm-cfg-footer-bottom, 0px) !important;
  z-index: 20 !important;
}

/* battle sidebar entry: only during actual combat */
#hvm-battle-menu {
  display: none;
  position: fixed;
  left: 8px;
  top: calc(env(safe-area-inset-top, 0px) + 8px);
  z-index: 3000;
  width: 36px;
  height: 36px;
  align-items: center;
  justify-content: center;
  border: 1px solid #B9A98F;
  border-radius: 8px;
  background: #FBF8EC;
  color: #5C0D11;
  font: 700 17px/1 Verdana, "Microsoft YaHei", sans-serif;
  box-shadow: 0 2px 6px rgba(0,0,0,.18);
}
html.hvm.hvm-fighting #hvm-battle-menu { display: flex; }
html.hvm.hvm-fighting #hvm-drawer .hvm-panel { width: min(78vw, 320px); }


/* ===== battle compact top bar: menu + stamina plugin + encounter ===== */
html.hvm.hvm-fighting #hvm-top {
  display: block !important;
  height: 36px !important;
}
html.hvm.hvm-fighting {
  --hvm-top: 36px !important;
}
html.hvm.hvm-fighting body {
  padding-top: 36px !important;
}
html.hvm.hvm-fighting #hvm-top .hvm-in {
  height: 36px !important;
  justify-content: flex-start !important;
}
html.hvm.hvm-fighting #hvm-top .hvm-title,
html.hvm.hvm-fighting #hvm-top .hvm-chip[data-act="level"],
html.hvm.hvm-fighting #hvm-top .hvm-stamina-main {
  display: none !important;
}
html.hvm.hvm-fighting #hvm-top .hvm-chip[data-act="stamina"] {
  display: inline-flex !important;
  flex-direction: row !important;
  height: 28px !important;
  padding: 0 7px !important;
  gap: 4px !important;
}
html.hvm.hvm-fighting #hvm-top .hvm-chip[data-act="stamina"]:not(:has(.hvm-range)) {
  display: none !important;
}
html.hvm.hvm-fighting #hvm-top .hvm-range {
  font: 700 10px/1 Verdana, "Microsoft YaHei", sans-serif !important;
  white-space: nowrap !important;
}
html.hvm.hvm-fighting #hvm-native {
  margin-left: auto !important;
}
html.hvm.hvm-fighting #hvm-native > :not(#hvm-encounter):not(#hvm-re-mirror) {
  display: none !important;
}
html.hvm.hvm-fighting #hvm-battle-menu {
  display: none !important;
}

/* HVUT battle RE countdown moved into topbar: cancel its absolute coords */
html.hvm #hvm-top #hvm-encounter,
html.hvm #hvm-top #hvm-re-mirror {
  position: static !important;
  top: auto !important;
  left: auto !important;
  flex: 0 0 auto;
}
#hvm-re-mirror {
  display: none;
  align-items: center;
  max-width: 110px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  box-sizing: border-box;
  height: 34px;
  padding: 0 6px;
  border: 1px solid #B9A98F;
  border-radius: 8px;
  background: #FBF8EC;
  color: #5C0D11;
  font: 700 10.5px/1 Verdana, "Microsoft YaHei", sans-serif;
  cursor: default;
}
#hvm-re-mirror.show { display: inline-flex; }
#hvm-re-mirror.hot { color: #C00; }
@media (max-width:380px) {
  #hvm-re-mirror { max-width: 96px; font-size: 10px; }
}
/* battle-only local zoom: CSS zoom keeps width:100% inside the existing column */
html.hvm.hvm-fighting #battle_left { zoom: var(--hvm-player-zoom, 1) !important; }
/* the player buff bar sits in #battle_top, outside #battle_left */
html.hvm.hvm-fighting #battle_top > #pane_effects { zoom: var(--hvm-player-zoom, 1) !important; }
html.hvm.hvm-fighting #battle_right { zoom: var(--hvm-monster-zoom, 1) !important; }
html.hvm.hvm-fighting #battle_left > #pane_log { zoom: var(--hvm-log-zoom, 1) !important; }
/* JPX+ floating widget lives outside #csp. Use scale (not zoom) so fixed left/top
   coordinates are not multiplied by the zoom factor or trapped in the top-left quadrant. */
html.hvm #ctrl-widget {
  scale: var(--hvm-page-zoom, 1) !important;
  transform-origin: top left !important;
}
`;
(function () {
  'use strict';

  var STORE = 'hv-portrait';
  var html = document.documentElement;
  var prefs = {};
  try {
    if ((location.search || '').indexOf('hvm=1') >= 0) localStorage.removeItem(STORE + '-off');
    prefs = JSON.parse(localStorage.getItem(STORE + '-prefs') || '{}') || {};
    if (localStorage.getItem(STORE + '-off') === '1') {
      addPortraitToggle();
      return;
    }
  } catch (e) { prefs = {}; }

  var api = window.HVPortrait = window.HVPortrait || {};
  api.version = '0.2.0';
  api._queue = api._queue || [];
  if (!api.registerSetting) api.registerSetting = function (def) { if (api._add) return api._add(def); api._queue.push(def); return true; };

  function uaMobile() { return /Android|iPhone|iPad|iPod|Mobile|Firefox/i.test(navigator.userAgent) && /Mobile|Android|iPhone|iPad/i.test(navigator.userAgent); }
  function smallScreen() { try { return Math.min(screen.width || 9999, screen.height || 9999) <= 900; } catch (e) { return false; } }
  function narrow() { return window.matchMedia ? window.matchMedia('(max-width: 900px)').matches : window.innerWidth <= 900; }
  if (!(uaMobile() || smallScreen() || narrow())) return;

  // viewport
  function riddleZoomOn() { return !!(document.getElementById('riddleform') || document.getElementById('riddlemaster')); }
  function viewportContent() {
    return 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';
  }
  function applyViewport() {
    var head = document.head;
    if (!head) return false;
    var vp = head.querySelector('meta[name="viewport"]');
    if (!vp) { vp = document.createElement('meta'); vp.name = 'viewport'; head.appendChild(vp); }
    vp.setAttribute('content', viewportContent());
    return true;
  }
  var hvmBaseReady = false;
  var hvmSkipViewport = (function () {
    var q = new URLSearchParams(location.search);
    var s = q.get('s') || '';
    var ss = q.get('ss') || '';
    return (s === 'Bazaar' && ss === 'am') || (s === 'Character' && ss === 'eq');
  })();
  function activateBase() {
    if (hvmBaseReady) return;
    hvmBaseReady = true;
    if (!hvmSkipViewport && !applyViewport() && document.documentElement) {
      var vpObs = new MutationObserver(function () { if (applyViewport()) vpObs.disconnect(); });
      vpObs.observe(document.documentElement, { childList: true, subtree: true });
    }
    html.classList.add('hvm');
    var style = document.createElement('style');
    style.id = 'hvm-style';
    style.textContent = CSS_TEXT;
    (document.head || document.documentElement).appendChild(style);
  }
  activateBase();

  var page = { s: '', ss: '', screen: '', kind: 'other', title: 'HentaiVerse' };
  function detect() {
    var q = new URLSearchParams(location.search);
    page.s = q.get('s') || ''; page.ss = q.get('ss') || ''; page.screen = q.get('screen') || '';
    // saved pages / rewritten URLs: infer from #csp data-ss
    var csp = document.getElementById('csp');
    if (!page.s && csp && csp.dataset && csp.dataset.ss) {
      page.ss = csp.dataset.ss;
      if (/^(ch|eq|ab|tr|it|se)$/.test(page.ss)) page.s = 'Character';
      else if (/^(is|ss|mk|am|ml|mm|lt|la)$/.test(page.ss)) page.s = 'Bazaar';
      else if (/^(ar|rb|gr|iw|tw)$/.test(page.ss)) page.s = 'Battle';
    }
    if (!page.s && document.querySelector('.armory_tab.armory_cur')) { page.s = 'Bazaar'; page.ss = 'am'; }
    if (!page.s && document.querySelector('#itshop_outer')) { page.s = 'Bazaar'; page.ss = 'is'; }
    if (page.s === 'Bazaar' && page.ss === 'am' && !page.screen) {
      var cur = document.querySelector('.armory_tab.armory_cur');
      page.screen = cur ? ({'管理':'organize','改装':'modify','强化':'modify','修理':'repair','绑定':'soulbind','魂绑':'soulbind','购买':'purchase','出售':'sell','分解':'salvage','Organize':'organize','Modify':'modify','Repair':'repair','Soulbind':'soulbind','Purchase':'purchase','Sell':'sell','Salvage':'salvage'}[cur.textContent.trim()] || 'organize') : 'organize';
    }
    if (document.getElementById('battle_main')) { page.kind = 'battle'; page.title = '战斗'; }
    else if (page.s === 'Character' && page.ss === 'eq') { page.kind = 'equip'; page.title = '配装'; }
    else if (page.s === 'Character' && page.ss === 'ch') { page.kind = 'char'; page.title = '角色'; }
    else if (page.s === 'Character' && page.ss === 'ab') { page.kind = 'ability'; page.title = '能力加点'; }
    else if (page.s === 'Character' && page.ss === 'it') { page.kind = 'items'; page.title = '道具仓库'; }
    else if (page.s === 'Character' && page.ss === 'tr') { page.kind = 'train'; page.title = '解锁加成'; }
    else if (page.s === 'Character' && page.ss === 'se') { page.kind = 'settings'; page.title = '设置'; }
    else if (page.s === 'Bazaar' && page.ss === 'am') { page.kind = 'armory'; page.title = '军械库 - ' + ({organize:'管理',modify:'强化',repair:'修理',soulbind:'魂绑',purchase:'购买',sell:'出售',salvage:'分解'}[page.screen] || '管理'); }
    else if (page.s === 'Bazaar' && page.ss === 'is') { page.kind = 'shop'; page.title = '道具商店'; }
    else if (page.s === 'Bazaar' && page.ss === 'mk') { page.kind = 'market'; page.title = '交易市场'; }
    else if (page.s === 'Bazaar' && page.ss === 'ml') { page.kind = 'lab'; page.title = '怪物实验室'; }
    else if (page.s === 'Bazaar' && page.ss === 'mm') { page.kind = 'mail'; page.title = '莫古力邮局'; }
    else if (page.s === 'Battle' && page.ss === 'iw') { page.kind = 'itemworld'; page.title = '道具界'; }
    else if (page.s === 'Battle') { page.kind = 'arena'; page.title = '战斗'; }
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]; }); }
  function isFightingInBattle() {
    return !!(document.getElementById('battle_main') &&
      (document.querySelector('#pane_monster .btm1') || document.getElementById('quickbar')));
  }
  function zoomProfile() { return isFightingInBattle() ? 'battle' : 'normal'; }
  function getZoomStore(profile) {
    var key = STORE + '-zoom-rel:' + profile;
    var v = null;
    try { v = localStorage.getItem(key); } catch (e) {}
    if (v === null && profile === 'battle') {
      try { v = localStorage.getItem(STORE + '-zoom-rel:normal'); } catch (e) {}
    }
    if (v === null) {
      try { v = localStorage.getItem(STORE + '-zoom-rel'); } catch (e) {}
    }
    return v;
  }
  function basePrefix() { return location.pathname.indexOf('/isekai/') === 0 ? '/isekai' : ''; }
  function link(q) { return basePrefix() + '/?' + q; }
  function textOf(el) { return el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : ''; }

  var LINKS = [
    ['角色', [['角色面板','s=Character&ss=ch'],['配装','s=Character&ss=eq'],['能力加点','s=Character&ss=ab'],['解锁加成','s=Character&ss=tr'],['道具仓库','s=Character&ss=it'],['设置','s=Character&ss=se']]],
    ['商店', [['道具店','s=Bazaar&ss=is'],['雪花祭坛','s=Bazaar&ss=ss'],['交易市场','s=Bazaar&ss=mk'],['怪物实验室','s=Bazaar&ss=ml'],['莫古力邮局','s=Bazaar&ss=mm']]],
    ['军械库', [['管理装备','s=Bazaar&ss=am&screen=organize'],['强化装备','s=Bazaar&ss=am&screen=modify'],['修理装备','s=Bazaar&ss=am&screen=repair'],['魂绑装备','s=Bazaar&ss=am&screen=soulbind'],['购买装备','s=Bazaar&ss=am&screen=purchase'],['出售装备','s=Bazaar&ss=am&screen=sell'],['分解装备','s=Bazaar&ss=am&screen=salvage']]],
    ['战斗', [['竞技场','s=Battle&ss=ar'],['浴血擂台','s=Battle&ss=rb'],['压榨世界','s=Battle&ss=gr'],['道具世界','s=Battle&ss=iw'],['高塔挑战','s=Battle&ss=tw']]]
  ];

  var staminaText = '', levelText = '', levelDetail = '', staminaDetail = '';
  function readStatus() {
    var st = document.getElementById('stamina_readout');
    var lv = document.getElementById('level_readout');
    staminaText = textOf(st);
    levelText = textOf(lv);
    var ld = document.getElementById('level_details');
    levelDetail = ld ? ld.innerText : '';
    var sd = document.getElementById('stamina_restore');
    staminaDetail = sd ? sd.innerText : '';
  }

  var topBar, tabs, drawer, drawerBody, modal;
  function getMailCount() {
    var m = document.getElementById('nav_mail');
    var t = m ? (m.textContent || '').trim() : '';
    var n = /\d+/.exec(t);
    return n ? n[0] : '';
  }
  function updateMailBadge() {
    if (!topBar) return;
    var btn = topBar.querySelector('.hvm-menu');
    if (!btn) return;
    var n = getMailCount();
    btn.classList.toggle('hvm-has-mail', !!n);
    btn.setAttribute('data-mail', n || '');
  }
  var stIconObs = null, stIconWrap = null;
  function setupStaminaIcon() {
    var icon = document.querySelector('#hvm-top .hvm-stamina-icon');
    var wrap = document.getElementById('stamina_readout');
    if (!icon || !wrap) return;
    function sync() {
      var src = wrap.querySelector('img');
      if (!src) {
        icon.style.display = 'none';
        icon.removeAttribute('src');
        icon.removeAttribute('title');
        return;
      }
      icon.src = src.src;
      icon.title = src.title || '';
      icon.style.display = 'block';
    }
    sync();
    if (wrap !== stIconWrap) {
      if (stIconObs) stIconObs.disconnect();
      stIconWrap = wrap;
      stIconObs = new MutationObserver(sync);
      stIconObs.observe(wrap, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'title'] });
    }
  }
  function buildShell() {
    if (document.getElementById('hvm-top')) return;
    topBar = document.createElement('div');
    topBar.id = 'hvm-top';
    topBar.innerHTML = '<div class="hvm-in">' +
      '<button class="hvm-menu" type="button" aria-label="菜单">☰</button>' +
      '<div class="hvm-title">' + esc(page.title.split(' - ')[0]) + '</div>' +
      '<button class="hvm-chip" type="button" data-act="stamina">' +
        '<span class="hvm-stamina-main">' +
          '<img class="hvm-stamina-icon" alt="" style="display:none">' +
          '<span class="hvm-stamina-value"></span>' +
        '</span>' +
      '</button>' +
      '<button class="hvm-chip" type="button" data-act="level">Lv</button>' +
      '<div id="hvm-native"></div>' +
      '</div>';
    document.body.appendChild(topBar);

    var lvMatch = /Lv\.?\s*[\d,]+/i.exec(levelText);
    var stChip = topBar.querySelector('[data-act="stamina"]');
    var lvChip = topBar.querySelector('[data-act="level"]');
    var stNum = /\d+/.exec(staminaText);
    if (stNum) stChip.querySelector('.hvm-stamina-value').textContent = stNum[0]; else stChip.style.display = 'none';
    if (lvMatch) lvChip.textContent = lvMatch[0].replace(/\s+/g, ''); else lvChip.style.display = 'none';
    topBar.querySelector('[data-act="stamina"]').addEventListener('click', function () { if (!openHvutSub('stamina')) openStatus('stamina'); }, true);
    topBar.querySelector('[data-act="level"]').addEventListener('click', function () { if (!openHvutSub('level')) openStatus('level'); });
    topBar.querySelector('.hvm-menu').addEventListener('click', openDrawer);

    tabs = document.createElement('nav');
    tabs.id = 'hvm-tabs';
    var tabDefs = [['char','角色','👤','s=Character&ss=ch'],['equip','装备','🛡','s=Character&ss=eq'],['armory','军械库','⚜','s=Bazaar&ss=am&screen=organize'],['battle','战斗','⚔','s=Battle&ss=ar'],['more','更多','☰','']];
    var active = page.kind === 'char' ? 'char' : page.kind === 'equip' ? 'equip' : page.kind === 'armory' ? 'armory' : (page.kind === 'battle' || page.kind === 'arena') ? 'battle' : 'more';
    tabDefs.forEach(function (t) {
      var a = document.createElement(t[3] ? 'a' : 'button');
      if (t[3]) a.href = link(t[3]); else a.type = 'button';
      a.innerHTML = '<b>' + t[2] + '</b><span>' + t[1] + '</span>';
      if (t[0] === active) a.className = 'on';
      if (!t[3]) a.addEventListener('click', openDrawer);
      tabs.appendChild(a);
    });
    document.body.appendChild(tabs);

    var battleMenu = document.createElement('button');
    battleMenu.id = 'hvm-battle-menu';
    battleMenu.type = 'button';
    battleMenu.setAttribute('aria-label', '战斗菜单');
    battleMenu.textContent = '☰';
    battleMenu.addEventListener('click', openDrawer);
    document.body.appendChild(battleMenu);

    drawer = document.createElement('div');
    drawer.id = 'hvm-drawer';
    var worldName = /^\/isekai(\/|$)/.test(location.pathname) ? '异世界' : '主世界';
    drawer.innerHTML = '<div class="hvm-mask"></div><div class="hvm-panel"><div class="hvm-dhead"><strong>' + worldName + '</strong><button type="button" aria-label="关闭">✕</button></div><div class="hvm-dbody"></div></div>';
    drawer.querySelector('.hvm-mask').addEventListener('click', closeDrawer);
    drawer.querySelector('.hvm-dhead button').addEventListener('click', closeDrawer);
    drawerBody = drawer.querySelector('.hvm-dbody');
    document.body.appendChild(drawer);

    modal = document.createElement('div');
    modal.id = 'hvm-modal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:4100;display:none;background:rgba(30,15,5,.5)';
    modal.innerHTML = '<div style="position:absolute;left:8px;right:8px;bottom:calc(var(--hvm-bottom) + env(safe-area-inset-bottom) + 8px);max-height:70vh;overflow:auto;background:#F2EFE2;border:2px solid #5C0D11;border-radius:12px;padding:10px 12px;box-sizing:border-box"></div>';
    modal.addEventListener('click', function (e) { if (e.target === modal) modal.style.display = 'none'; });
    document.body.appendChild(modal);
  }

  function openDrawer() {
    var htmlParts = '';
    var isIsekai = location.pathname.indexOf('/isekai/') === 0;
    var battleMode = isFightingInBattle();
    if (!battleMode) LINKS.forEach(function (g) {
      htmlParts += '<h4>' + esc(g[0]) + '</h4>';
      g[1].forEach(function (l) {
        if (isIsekai && (l[1] === 's=Character&ss=tr' || l[1] === 's=Bazaar&ss=ml')) return;
        if (!isIsekai && l[1] === 's=Battle&ss=tw') return;
        var href = link(l[1]);
        var on = location.search.indexOf(l[1].replace(/&/g, '&')) >= 0;
        htmlParts += '<a class="hvm-link" href="' + esc(href) + '">' + esc(l[0]) + '</a>';
      });
    });
    if (!battleMode) {
      var mc = getMailCount();
      if (mc) htmlParts += '<a class="hvm-link hvm-mail-alert" href="' + esc(link('s=Bazaar&ss=mm')) + '">📭 莫古力邮局 <b>[' + esc(mc) + ']</b></a>';
    }
    htmlParts += '<h4>工具</h4>';
    htmlParts += '<a class="hvm-link" href="' + (location.pathname.indexOf('/isekai/') === 0 ? '/' : '/isekai/') + '">' + (location.pathname.indexOf('/isekai/') === 0 ? '切换到永久区' : '切换到异世界') + '</a>';
    htmlParts += '<button class="hvm-link" type="button" data-act="reload">刷新页面</button>';
    htmlParts += '<button class="hvm-link" type="button" data-act="off">切换到横屏模式（原版）</button>';
    var z0 = getZoomPct();
    var zoomLabel = isFightingInBattle() ? '页面缩放（战斗页独立）' : '页面缩放（普通页共用）';
    htmlParts += '<h4>显示</h4><div class="hvm-zoom-control"><label>' + zoomLabel + ' <output id="hvm-zoom-out">' + z0 + '%</output></label><input id="hvm-zoom-range" type="range" min="50" max="250" step="5" value="' + z0 + '"><button id="hvm-zoom-reset" type="button">重置 100（基准）</button><div class="hvm-zoom-note">100 = 基准 50% 视觉大小；范围 50–250</div></div>';
    var m0 = getMarginPx();
    htmlParts += '<div class="hvm-zoom-control"><label>左右边距 <output id="hvm-margin-out">' + m0 + 'px</output></label><input id="hvm-margin-range" type="range" min="0" max="50" step="2" value="' + m0 + '"><div class="hvm-zoom-note">单侧边距，0–50px</div></div>';
    htmlParts += '<div class="hvm-zoom-control"><label>布局宽度 <output id="hvm-layoutw-out">' + (getLayoutWidth() ? getLayoutWidth() + 'px' : '自动') + '</output></label><input id="hvm-layoutw-range" type="range" min="0" max="5" step="1" value="' + (function(){ var v = getLayoutWidth(); var i = [0,360,390,430,560,720].indexOf(v); return i < 0 ? 0 : i; })() + '"><div class="hvm-zoom-note">自动 / 360 / 390 / 430 / 560 / 720 CSS px</div></div>';
    if (battleMode) {
      htmlParts += '<h4>战斗区域缩放</h4>';
      [['player', '玩家侧'], ['log', '战斗记录'], ['monster', '怪物侧']].forEach(function (d) {
        var locked = d[0] === 'monster' && hvmPaperDollLocksMonsterScale();
        var sv = locked ? 100 : getBattleScale(d[0]);
        var note = locked ? '纸娃娃已开启：为避免怪物、信息牌和 debuff 错位，怪物侧暂锁 100%' : '40–200，在当前页面缩放上叠加';
        htmlParts += '<div class="hvm-zoom-control"><label>' + d[1] + '缩放 <output id="hvm-battle-' + d[0] + '-out">' + sv + '%</output></label><input id="hvm-battle-' + d[0] + '-range" type="range" min="40" max="200" step="5" value="' + sv + '"' + (locked ? ' disabled' : '') + '><div class="hvm-zoom-note" id="hvm-battle-' + d[0] + '-note">' + note + '</div></div>';
      });
    }
    htmlParts += '<div class="hvm-note">竖屏模式只重排布局，不改游戏逻辑；插件自己的设置都在右上角齿轮里。关闭后可随时在地址后加 ?hvm=1 重新启用。</div>';
    drawerBody.innerHTML = htmlParts;
    var cwr = drawerBody.querySelector('#hvm-layoutw-range');
    var cwo = drawerBody.querySelector('#hvm-layoutw-out');
    if (cwr) {
      cwr.oninput = function () {
        var cwv = [0, 360, 390, 430, 560, 720][parseInt(cwr.value, 10) || 0] || 0;
        if (cwo) cwo.textContent = cwv ? cwv + 'px' : '自动';
        try { localStorage.setItem(STORE + '-layoutw', String(cwv)); } catch (e) {}
        applyGlobalZoom();
        function resetLeft() {
          try {
            document.documentElement.scrollLeft = 0;
            document.body.scrollLeft = 0;
            window.scrollTo(0, window.scrollY);
          } catch (e) {}
        }
        resetLeft();
        setTimeout(resetLeft, 60);
      };
    }
    var zr = drawerBody.querySelector('#hvm-zoom-range');
    var zo = drawerBody.querySelector('#hvm-zoom-out');
    if (zr) {
      zr.oninput = function () {
        var v = parseInt(zr.value, 10) || 100;
        if (zo) zo.textContent = v + '%';
        applyGlobalZoom(v, true);
      };
    }
    var zreset = drawerBody.querySelector('#hvm-zoom-reset');
    if (zreset) zreset.onclick = function () {
      applyGlobalZoom(100, true);
      if (zr) zr.value = '100';
      if (zo) zo.textContent = '100%';
    };
    var mr = drawerBody.querySelector('#hvm-margin-range');
    var mo = drawerBody.querySelector('#hvm-margin-out');
    if (mr) {
      mr.oninput = function () {
        var v = parseInt(mr.value, 10) || 0;
        if (mo) mo.textContent = v + 'px';
        try { localStorage.setItem(STORE + '-margin', String(v)); } catch (e) {}
        applyGlobalZoom();
      };
    }
    ['player', 'log', 'monster'].forEach(function (kind) {
      var r = drawerBody.querySelector('#hvm-battle-' + kind + '-range');
      var o = drawerBody.querySelector('#hvm-battle-' + kind + '-out');
      if (!r) return;
      r.oninput = function () {
        var v = parseInt(r.value, 10) || 100;
        v = Math.max(40, Math.min(200, v));
        if (o) o.textContent = v + '%';
        try { localStorage.setItem(STORE + '-battle-scale:' + kind, String(v)); } catch (e) {}
        hvmApplyBattleScales();
        fitVitals();
        hvmQueueSync(true);
      };
    });
    drawerBody.querySelector('[data-act="reload"]').onclick = function () { location.reload(); };
    drawerBody.querySelector('[data-act="off"]').onclick = function () {
      try { localStorage.setItem(STORE + '-off', '1'); } catch (e) {}
      location.reload();
    };
    drawer.classList.add('open');
  }
  function closeDrawer() { drawer.classList.remove('open'); }
  function savePrefs() { try { localStorage.setItem(STORE + '-prefs', JSON.stringify(prefs)); } catch (e) {} }

  function findHvutExpPanel() {
    var subs = document.querySelectorAll('.hvut-top-sub');
    for (var i = 0; i < subs.length; i++) {
      if (subs[i].querySelector('.hvut-top-exp')) return subs[i];
    }
    return null;
  }
  function ensureHvutExpPanel() {
    var e = findHvutExpPanel();
    if (e) return e;
    var top = document.getElementById('hvut-top');
    if (!top) return null;
    try { top.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false })); } catch (err) {}
    try { top.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false, pointerType: 'mouse' })); } catch (err) {}
    try { top.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); } catch (err) {}
    return findHvutExpPanel();
  }
  function isMaxLevel() {
    var ld = document.getElementById('level_details');
    var t = ld ? (ld.textContent || '') : '';
    if (/[\d,]+\s*\/\s*[\d,]+/.test(t)) return false;
    var top = document.getElementById('hvut-top');
    return /Lv\.?\s*500\b/i.test((top ? top.textContent : '') + ' ' + (document.title || ''));
  }
  function openStatus(which) {
    var body = modal.firstElementChild;
    if (which === 'stamina') {
      body.innerHTML = '<h3 style="margin:4px 0 8px;font:700 16px Verdana">体力</h3><p style="font-size:14px;line-height:1.5">' + esc(staminaText) + '</p>' +
        '<p style="font-size:12px;line-height:1.5;color:#7a6a58">' + esc(staminaDetail) + '</p>' +
        '<button type="button" id="hvm-recover" style="width:100%;min-height:42px;margin-top:8px;border:1px solid #5C0D11;border-radius:8px;background:#FBF8EC;font:700 14px Verdana">使用恢复剂</button>';
      body.querySelector('#hvm-recover').onclick = function () {
        var f = document.getElementById('recoverform');
        if (f) f.submit(); else alert('当前页面没有恢复剂按钮');
      };
    } else {
      var hvutExp = ensureHvutExpPanel();
      if (hvutExp) {
        body.innerHTML = '<h3 style="margin:4px 0 8px;font:700 16px Verdana">等级</h3>';
        var wrap = document.createElement('div');
        wrap.className = 'hvm-hvut-exp';
        var clone = hvutExp.cloneNode(true);
        clone.removeAttribute('style');
        clone.classList.remove('hvm-persona-open');
        wrap.appendChild(clone);
        body.appendChild(wrap);
        modal.style.display = 'block';
        return;
      }
      if (isMaxLevel()) return;
      var ld = document.getElementById('level_details');
      var ldText = ld ? (ld.innerText || '') : levelDetail;
      var mm = /([\d,]+)\s*\/\s*([\d,]+)/.exec(ldText);
      var cur = mm ? parseInt(mm[1].replace(/,/g, ''), 10) : 0;
      var max = mm ? parseInt(mm[2].replace(/,/g, ''), 10) : 0;
      var pct = max > 0 ? Math.max(0, Math.min(100, cur / max * 100)) : 0;
      var bar = '<div style="height:16px;border:1px solid #5C0D11;border-radius:8px;background:#E7E3D4;overflow:hidden;margin:8px 0 4px"><div style="height:100%;width:' + pct.toFixed(2) + '%;background:linear-gradient(90deg,#8B2E00,#D35400)"></div></div>';
      body.innerHTML = '<h3 style="margin:4px 0 8px;font:700 16px Verdana">等级</h3><p style="font-size:14px;line-height:1.5;margin:0">' + esc(levelText) + '</p>' + bar + '<p style="font-size:11px;color:#7a6a58;margin:0 0 8px">' + (mm ? esc(mm[1] + ' / ' + mm[2]) : '') + '（' + pct.toFixed(1) + '%）</p><pre style="white-space:pre-wrap;font:12px/1.5 Verdana;margin:0">' + esc(ldText) + '</pre>';
    }
    modal.style.display = 'block';
  }

  function fitVitals() {
    var v = document.getElementById('pane_vitals');
    if (!v) return;
    var p = v.parentElement;
    var s = Math.min(1, (p.clientWidth - 4) / 500);
    if (s < 0.5) s = 0.5;
    v.style.margin = '0';
    if (window.CSS && CSS.supports('zoom', '0.8')) {
      v.style.width = '500px';
      v.style.height = '64px';
      v.style.transform = 'none';
      v.style.zoom = s;
    } else {
      v.style.width = '500px';
      v.style.transform = 'scale(' + s + ')';
      v.style.transformOrigin = 'top left';
      v.style.height = (64 * s) + 'px';
    }
  }

  function fixFloats() {
    return;
    function pin(el, props) {
      if (!el) return;
      Object.keys(props).forEach(function (k) { el.style.setProperty(k, props[k], 'important'); });
    }
    pin(document.getElementById('ctrl-widget'), { position: 'fixed', left: 'auto', top: 'auto', right: '8px', bottom: 'calc(56px + env(safe-area-inset-bottom) + 6px)', 'max-width': 'calc(100vw - 16px)', 'max-height': '44vh', 'overflow-y': 'auto' });
    pin(document.getElementById('__hv_ctrl_panel'), { position: 'fixed', left: '8px', top: 'auto', right: 'auto', bottom: 'calc(56px + env(safe-area-inset-bottom) + 6px)', 'max-width': 'calc(100vw - 16px)', 'max-height': '30vh', 'overflow-y': 'auto' });
  }


  function findEncounter() {
    var existing = document.getElementById('hvm-encounter');
    var found = null;
    var top = document.getElementById('hvut-top');
    if (top) {
      var kids = top.children;
      for (var i = 0; i < kids.length; i++) {
        var d = kids[i];
        if (d.children.length === 0) {
          var t = (d.textContent || '').trim();
          if (/遭遇战|Expired|Ready|^\d{1,2}:\d{2}/.test(t)) { found = d; break; }
        }
      }
    }
    // HVUT's battle RE countdown is an absolute-positioned div inside #csp.
    var csp = document.getElementById('csp');
    if (!found && csp) {
      var cs = csp.children;
      for (var j = 0; j < cs.length; j++) {
        var c = cs[j];
        if (!c || c.children.length !== 0 || c.id === 'hvm-encounter' || c.id === 'hvm-re-mirror') continue;
        if (c.closest && c.closest('#hvm-top')) continue;
        var ct = (c.textContent || '').replace(/\s+/g, ' ').trim();
        if (/^(?:\d{1,2}:\d{2}|Expired|Ready|Loading\.\.\.)(?:\s*\[\d+\])?$/.test(ct)) { found = c; break; }
        if (ct === 'RE' && c.style && /^\s*600px/.test(c.style.left || '')) { found = c; break; }
      }
    }
    if (found && existing && found !== existing) {
      // HVUT may create a fresh countdown node on an AJAX round. Drop the stale adopted node
      // instead of returning it forever and showing a frozen time.
      if (existing.parentElement === document.getElementById('hvm-native')) existing.remove();
      else {
        existing.id = '';
        existing.classList.remove('show', 'hot');
        existing.style.setProperty('display', 'none', 'important');
      }
      return found;
    }
    return existing || found;
  }

  function updateEncounter() {
    var enc = document.getElementById('hvm-encounter');
    if (!enc) return;
    var t = (enc.textContent || '').trim();
    enc.classList.toggle('show', !!t);
    enc.classList.toggle('hot', /就绪|Expired|⚔/.test(t));
  }

  function ensureReMirror() {
    var native = document.getElementById('hvm-native');
    if (!native) return null;
    var el = document.getElementById('hvm-re-mirror');
    if (!el) {
      el = document.createElement('div');
      el.id = 'hvm-re-mirror';
      el.title = 'RE 倒计时（提醒脚本）';
      native.appendChild(el);
    }
    return el;
  }

  function syncReMirror() {
    var native = document.getElementById('hvm-native');
    if (!native) return;
    var real = document.getElementById('hvm-encounter');
    var mirror = document.getElementById('hvm-re-mirror');
    if (real) {
      if (mirror) mirror.classList.remove('show', 'hot');
      return;
    }
    var txt = '', hot = false;
    var panel = document.getElementById('__hv_ctrl_panel');
    if (panel) {
      var label = panel.firstElementChild;
      var pt = label ? (label.textContent || '') : '';
      var m = pt.match(/(\d{1,2}):(\d{2})\s*\[\s*(\d+)\s*\]/);
      if (m) {
        txt = m[1] + ':' + m[2] + ' [' + m[3] + ']';
        hot = /已结束|过期/.test(pt);
      }
    }
    if (!txt) {
      try {
        var st = JSON.parse(localStorage.getItem('hv-re-broadcast') || 'null');
        if (st && st.endTs) {
          var remain = st.endTs - Date.now();
          if (remain > 0) {
            var sec = Math.floor(remain / 1000);
            txt = String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0') + ' [' + (st.count || '') + ']';
          }
        }
      } catch (e) {}
    }
    if (!txt) {
      if (mirror) mirror.classList.remove('show', 'hot');
      return;
    }
    if (!mirror) mirror = ensureReMirror();
    if (!mirror) return;
    if (mirror.textContent !== txt) mirror.textContent = txt;
    mirror.classList.add('show');
    mirror.classList.toggle('hot', hot);
  }


  function ensureGearProxy(gear, native) {
    if (!native || document.getElementById('hvm-gear-proxy')) return;
    var b = document.createElement('button');
    b.id = 'hvm-gear-proxy';
    b.type = 'button';
    b.className = 'hvm-native-gear';
    b.title = '设置';
    var icon = gear.querySelector('#hvut-top-config-icon');
    if (icon) b.innerHTML = icon.innerHTML;
    b.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      try {
        gear.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false, pointerType: 'mouse' }));
        gear.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
        gear.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      } catch (err) {}
      setTimeout(function () {
        if (!icon) return;
        try { icon.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' })); } catch (err) {}
        try { icon.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); } catch (err) {}
        try { icon.focus(); } catch (err) {}
      }, 80);
      setTimeout(function () {
        var m = document.querySelector('.hvut-top-config');
        if (m) {
          if (m.parentElement !== document.body) document.body.appendChild(m);
          m.classList.add('hvm-open');
        } else if (icon) {
          try { icon.click(); } catch (err) {}
        }
      }, 300);
    }, true);
    native.appendChild(b);
    if (!document.documentElement.dataset.hvmGearOutside) {
      document.documentElement.dataset.hvmGearOutside = '1';
      document.addEventListener('click', function (e) {
        var m = document.querySelector('.hvut-top-config.hvm-open');
        if (!m) return;
        if (m.contains(e.target) || (e.target.closest && e.target.closest('#hvm-gear-proxy'))) return;
        m.classList.remove('hvm-open');
      }, true);
    }
  }
  var hvmOpenSub = null;
  function hvutTopNode() { return document.getElementById('hvut-top'); }
  function ensureHvutMenus() {
    var top = hvutTopNode();
    if (!top) return null;
    if (!top.querySelector('.hvut-top-sub')) {
      try { top.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false })); } catch (e) {}
      try { top.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false, pointerType: 'mouse' })); } catch (e) {}
      try { top.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); } catch (e) {}
    }
    return top;
  }
  function findPersonaNode() {
    var top = hvutTopNode();
    if (!top) return null;
    for (var i = 0; i < top.children.length; i++) {
      var el = top.children[i];
      if (el.tagName === 'DIV' && /width:\s*110px/i.test(el.getAttribute('style') || '')) return el;
    }
    return null;
  }
  function findHvutSub(kind) {
    var top = ensureHvutMenus();
    if (!top) return null;
    if (kind === 'stamina') {
      var staminaSub = top.querySelector('.hvut-top-sub.hvut-top-stamina');
      var staminaNode = staminaSub && staminaSub.parentElement;
      if (staminaNode) {
        // HVUT 的精力恢复物品是懒加载的：mouseenter 时才请求并写入 Caffeinated Candy / Energy Drink
        try { staminaNode.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false })); } catch (e) {}
        try { staminaNode.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false, pointerType: 'mouse' })); } catch (e) {}
      }
      return staminaSub;
    }
    if (kind === 'server') return top.querySelector('.hvut-top-sub.hvut-top-server');
    if (kind === 'level') {
      var subs = top.querySelectorAll('.hvut-top-sub');
      for (var i = 0; i < subs.length; i++) if (subs[i].querySelector('.hvut-top-exp')) return subs[i];
      return null;
    }
    if (kind === 'persona') {
      var p = findPersonaNode();
      if (!p) return null;
      if (!p.querySelector('.hvut-top-sub')) {
        try { p.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false })); } catch (e) {}
        try { p.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false, pointerType: 'mouse' })); } catch (e) {}
        try { p.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); } catch (e) {}
      }
      return p.querySelector('.hvut-top-sub');
    }
    return null;
  }
  function closeHvutSub() {
    if (!hvmOpenSub) return;
    var rec = hvmOpenSub;
    hvmOpenSub = null;
    rec.el.classList.remove('hvm-open-hvut');
    if (rec.style === null) rec.el.removeAttribute('style'); else rec.el.setAttribute('style', rec.style);
    if (rec.parent && rec.parent.isConnected) {
      try { rec.parent.insertBefore(rec.el, rec.next && rec.next.parentNode === rec.parent ? rec.next : null); } catch (e) { rec.parent.appendChild(rec.el); }
    }
  }
  function openHvutSub(kind) {
    closeHvutSub();
    var sub = findHvutSub(kind);
    if (!sub) return false;
    var rec = { el: sub, parent: sub.parentElement, next: sub.nextSibling, style: sub.getAttribute('style') };
    document.body.appendChild(sub);
    sub.classList.add('hvm-open-hvut');
    sub.style.setProperty('position', 'fixed', 'important');
    sub.style.setProperty('top', 'calc(var(--hvm-top) + 2px)', 'important');
    sub.style.setProperty('right', '8px', 'important');
    sub.style.setProperty('left', 'auto', 'important');
    sub.style.setProperty('width', 'min(92vw, 320px)', 'important');
    sub.style.setProperty('max-height', '60vh', 'important');
    sub.style.setProperty('overflow', 'auto', 'important');
    sub.style.setProperty('z-index', '4000', 'important');
    sub.style.setProperty('display', 'block', 'important');
    sub.style.setProperty('visibility', 'visible', 'important');
    sub.style.setProperty('background', '#FBF8EC', 'important');
    sub.style.setProperty('border', '1px solid #5C0D11', 'important');
    sub.style.setProperty('border-radius', '8px', 'important');
    sub.style.setProperty('padding', '6px', 'important');
    hvmOpenSub = rec;
    return true;
  }
  document.addEventListener('click', function (e) {
    if (!hvmOpenSub) return;
    if (hvmOpenSub.el.contains(e.target)) return;
    if (e.target.closest && e.target.closest('#hvm-persona-proxy, [data-act="stamina"], [data-act="level"]')) return;
    closeHvutSub();
  }, true);
  var hvmPersonaPicker = null;
  function hvmPersonaStoreKey() {
    return /^\/isekai(\/|$)/.test(location.pathname) ? 'hvuti_persona' : 'hvut_persona';
  }
  function hvmPersonaData() {
    try { return JSON.parse(localStorage.getItem(hvmPersonaStoreKey()) || '{}') || {}; } catch (e) { return {}; }
  }
  function updatePersonaProxyLabel() {
    var b = document.getElementById('hvm-persona-proxy');
    if (!b) return;
    var data = hvmPersonaData();
    var p = Number(data.pset || 0), e = Number(data.eset || 0);
    var name = data[p] && data[p][e] && data[p][e].name;
    var label = name || (e ? ('Set ' + e) : '套装');
    if (label && b.textContent !== label) b.textContent = label;
  }
  function closePersonaSetPicker() {
    if (hvmPersonaPicker && hvmPersonaPicker.parentNode) hvmPersonaPicker.parentNode.removeChild(hvmPersonaPicker);
    hvmPersonaPicker = null;
  }
  function personaSubSelects() {
    var sub = findHvutSub('persona');
    if (!sub) return null;
    var sels = sub.querySelectorAll('select');
    return sels.length >= 2 ? sels : null;
  }
  function choosePersonaSet(p, s) {
    var sel = personaSubSelects();
    if (!sel) { closePersonaSetPicker(); openHvutSub('persona'); return; }
    function applySet() {
      var cur = personaSubSelects();
      if (!cur) { closePersonaSetPicker(); return; }
      var es = cur[1];
      if (es.options.length >= s) {
        es.value = String(s);
        es.dispatchEvent(new Event('change', { bubbles: true }));
      }
      closePersonaSetPicker();
    }
    var ps = sel[0];
    if (Number(ps.value) !== p) {
      ps.value = String(p);
      ps.dispatchEvent(new Event('change', { bubbles: true }));
      var started = Date.now();
      var timer = setInterval(function () {
        var cur = personaSubSelects();
        if (cur && !cur[0].disabled && cur[1].options.length >= s) {
          clearInterval(timer);
          applySet();
        } else if (Date.now() - started > 15000) {
          clearInterval(timer);
          closePersonaSetPicker();
        }
      }, 150);
    } else {
      applySet();
    }
  }
  function openPersonaSetPicker() {
    if (hvmPersonaPicker && hvmPersonaPicker.parentNode) { closePersonaSetPicker(); return; }
    closeHvutSub();
    var data = hvmPersonaData();
    var plen = Number(data.plen || 0);
    var elen = Number(data.elen || 0);
    if (!plen) { openHvutSub('persona'); return; }
    if (!personaSubSelects()) { openHvutSub('persona'); return; }
    var panel = document.createElement('div');
    panel.id = 'hvm-persona-picker';
    panel.style.cssText = 'position:fixed;top:calc(var(--hvm-top,46px) + 2px);right:8px;left:auto;width:min(92vw,340px);max-height:70vh;overflow:auto;z-index:4200;background:#FBF8EC;border:1px solid #5C0D11;border-radius:10px;padding:8px;box-shadow:0 8px 26px rgba(0,0,0,.28);font:12px/1.3 Verdana,"Microsoft YaHei",sans-serif;';
    var head = document.createElement('div');
    head.style.cssText = 'display:flex;align-items:center;gap:8px;font-weight:700;font-size:13px;padding:2px 2px 7px;';
    head.textContent = '切换人格 / 套装';
    var close = document.createElement('button');
    close.type = 'button';
    close.textContent = '✕';
    close.style.cssText = 'margin-left:auto;border:1px solid #B9A98F;background:#F2EFE2;color:#5C0D11;border-radius:6px;min-width:30px;height:28px;';
    close.onclick = function (e) { e.stopPropagation(); closePersonaSetPicker(); };
    head.appendChild(close);
    panel.appendChild(head);
    for (var p = 1; p <= plen; p++) {
      var row = document.createElement('div');
      row.style.cssText = 'border-top:1px solid rgba(92,13,17,.18);padding:6px 2px;';
      var name = document.createElement('div');
      name.style.cssText = 'font-weight:700;margin-bottom:5px;';
      name.textContent = (data[p] && data[p].name) || ('人格 ' + p);
      row.appendChild(name);
      var grid = document.createElement('div');
      grid.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;';
      for (var i = 1; i <= elen; i++) {
        (function (pp, ss) {
          var set = document.createElement('button');
          set.type = 'button';
          var setname = data[pp] && data[pp][ss] && data[pp][ss].name;
          set.textContent = setname || ('Set ' + ss);
          var cur = Number(data.pset) === pp && Number(data.eset) === ss;
          set.style.cssText = 'flex:1 1 28%;min-height:34px;border:1px solid ' + (cur ? '#9B4E03' : '#B9A98F') + ';border-radius:7px;background:' + (cur ? 'rgba(155,78,3,.14)' : '#F2EFE2') + ';color:#5C0D11;font:700 12px/1.2 Verdana,"Microsoft YaHei",sans-serif;padding:4px;';
          set.onclick = function (e) { e.stopPropagation(); choosePersonaSet(pp, ss); };
          grid.appendChild(set);
        })(p, i);
      }
      row.appendChild(grid);
      panel.appendChild(row);
    }
    document.body.appendChild(panel);
    hvmPersonaPicker = panel;
    setTimeout(function () {
      document.addEventListener('click', function hvmPickerOutside(e) {
        if (!hvmPersonaPicker) { document.removeEventListener('click', hvmPickerOutside, true); return; }
        if (hvmPersonaPicker.contains(e.target) || (e.target.closest && e.target.closest('#hvm-persona-proxy'))) return;
        closePersonaSetPicker();
        document.removeEventListener('click', hvmPickerOutside, true);
      }, true);
    }, 0);
  }
  function ensurePersonaProxy(native) {
    if (!native) return;
    var top = document.getElementById('hvut-top') || document.querySelector('.hvut-top');
    if (!top) return;
    var persona = null;
    [].forEach.call(top.children, function (el) {
      if (!persona && el.tagName === 'DIV' && /width:\s*110px/i.test(el.getAttribute('style') || '')) persona = el;
    });
    if (!persona) {
      [].forEach.call(top.querySelectorAll('div, span'), function (el) {
        if (!persona && el.children.length <= 1 && /切换人格|Persona/i.test(el.textContent || '')) persona = el;
      });
    }
    if (!persona) return;
    function personaLabel() {
      var clone = persona.cloneNode(true);
      [].forEach.call(clone.querySelectorAll('.hvut-top-sub'), function (n) { n.remove(); });
      return (clone.textContent || '').replace(/\s+/g, ' ').trim();
    }
    function personaSetLabel() {
      var data = hvmPersonaData();
      var p = Number(data.pset || 0), e = Number(data.eset || 0);
      var name = data[p] && data[p][e] && data[p][e].name;
      return name || (e ? ('Set ' + e) : '套装');
    }
    var existing = document.getElementById('hvm-persona-proxy');
    if (existing) {
      var now = personaLabel();
      var nowSet = personaSetLabel();
      if (nowSet) existing.textContent = nowSet;
      return;
    }
    var b = document.createElement('button');
    b.id = 'hvm-persona-proxy';
    b.type = 'button';
    b.className = 'hvm-native-gear hvm-persona-btn';
    b.title = '切换人格/套装';
    b.textContent = personaSetLabel() || '套装';
    b.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (document.getElementById('hvut-top')) { openPersonaSetPicker(); return; }
      var sub = persona.querySelector('.hvut-top-sub') || document.querySelector('.hvut-top-sub.hvm-persona-open');
      if (!sub) {
        try {
          persona.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false, pointerType: 'mouse' }));
          persona.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
          persona.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        } catch (err) {}
      }
      var tries = 0;
      var timer = setInterval(function () {
        tries++;
        var m = persona.querySelector('.hvut-top-sub') || document.querySelector('.hvut-top-sub');
        if (!m && tries < 12) return;
        clearInterval(timer);
        if (!m) return;
        if (m.parentElement !== document.body) document.body.appendChild(m);
        m.classList.add('hvm-persona-open');
        m.style.setProperty('position', 'fixed', 'important');
        m.style.setProperty('top', 'calc(var(--hvm-top) + 2px)', 'important');
        m.style.setProperty('right', '8px', 'important');
        m.style.setProperty('left', 'auto', 'important');
        m.style.setProperty('width', 'min(92vw, 240px)', 'important');
        m.style.setProperty('max-height', '60vh', 'important');
        m.style.setProperty('overflow', 'auto', 'important');
        m.style.setProperty('z-index', '4000', 'important');
        m.style.setProperty('display', 'block', 'important');
        m.style.setProperty('visibility', 'visible', 'important');
        m.style.setProperty('background', '#FBF8EC', 'important');
        m.style.setProperty('border', '1px solid #5C0D11', 'important');
        m.style.setProperty('border-radius', '8px', 'important');
        m.style.setProperty('padding', '6px', 'important');
        var sels = m.querySelectorAll('select');
        [].forEach.call(sels, function (s) { s.style.height = '40px'; s.style.margin = '4px 0'; });
      }, 100);
    }, true);
    native.appendChild(b);
    document.addEventListener('click', function (e) {
      var m = document.querySelector('.hvut-top-sub.hvm-persona-open');
      if (!m) return;
      if (m.contains(e.target) || (e.target.closest && e.target.closest('#hvm-persona-proxy'))) return;
      m.classList.remove('hvm-persona-open');
      m.style.setProperty('display', 'none', 'important');
    }, true);
  }
  function setupGear(gear) {
    if (!gear || gear.dataset.hvmGear === '1') return;
    gear.dataset.hvmGear = '1';
    gear.classList.add('hvm-native-gear');
    if (!document.documentElement.dataset.hvmGearTap) {
      document.documentElement.dataset.hvmGearTap = '1';
      document.addEventListener('click', function (e) {
        var icon = e.target && e.target.closest && e.target.closest('#hvut-top-config-icon');
        if (!icon) return;
        var host = icon.parentElement;
        if (window.__hvmGearPass) { window.__hvmGearPass = false; return; }
        e.preventDefault(); e.stopImmediatePropagation();
        try {
          host.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false, pointerType: 'mouse' }));
          host.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
          host.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        } catch (_) {}
        host.dataset.jpxOpen = 'true';
        var tries = 0;
        var timer = setInterval(function () {
          tries++;
          var menu = host.querySelector('.hvut-top-config');
          if (menu) {
            clearInterval(timer);
            host.dataset.jpxOpen = 'true';
            menu.classList.add('hvm-open');
          } else if (tries >= 6) {
            clearInterval(timer);
            window.__hvmGearPass = true;
            icon.click();
          }
        }, 120);
      }, true);
    }

    var nativeMenu = gear.querySelector('.hvut-top-config');
    var sub = nativeMenu || gear.querySelector('.hvut-top-sub');
    if (!sub) return;
    if (!nativeMenu) {
      gear.addEventListener('click', function (e) {
        if (e.target.closest('.hvut-top-sub')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        gear.classList.toggle('hvm-open');
      }, true);
      document.addEventListener('click', function (e) {
        if (!gear.contains(e.target)) gear.classList.remove('hvm-open');
      }, true);
    } else {
      gear.addEventListener('click', function (e) {
        if (nativeMenu.contains(e.target)) return;
        e.preventDefault(); e.stopImmediatePropagation();
        nativeMenu.classList.toggle('hvm-open');
      }, true);
      document.addEventListener('click', function (e) {
        if (nativeMenu.contains(e.target)) return;
        if (!gear.contains(e.target)) nativeMenu.classList.remove('hvm-open');
      }, true);
    }
    api._add = function (def) {
      if (!sub) return false;
      var row = document.createElement('div');
      row.dataset.hvmSetting = def.id || '';
      var isToggle = def.type === 'toggle' || typeof def.get === 'function';
      function render() {
        if (isToggle) {
          var v = def.get ? !!def.get() : row.dataset.on === '1';
          row.textContent = (v ? '☑ ' : '☐ ') + def.label;
        } else {
          row.textContent = def.label;
        }
      }
      row.addEventListener('click', function (e) {
        e.stopPropagation();
        if (def.onClick) { def.onClick(row); return; }
        if (isToggle && def.set) {
          var cur = def.get ? !!def.get() : row.dataset.on === '1';
          def.set(!cur);
          row.dataset.on = !cur ? '1' : '0';
          render();
        }
      });
      render();
      sub.appendChild(row);
      return true;
    };
    (api._queue || []).forEach(function (d) { api._add(d); });
    api._queue = [];
    api.settingsButton = gear;
    api.openSettings = function () { gear.classList.add('hvm-open'); };
    if (!api._ready) {
      api._ready = true;
      try { document.dispatchEvent(new CustomEvent('hv-portrait-ready', { detail: api })); } catch (e) {}
      try { window.dispatchEvent(new CustomEvent('hv-portrait-ready', { detail: api })); } catch (e) {}
    }
  }

  function raiseStyle() {
    var s = document.getElementById('hvm-style');
    if (s && s.parentElement) s.parentElement.appendChild(s);
  }

  function moveNativeTop() {
    var bar = document.getElementById('hvm-top');
    var native = document.getElementById('hvm-native');
    if (!bar || !native) return;
    var gear = document.querySelector('.jpx-hvut-config');
    if (gear) {
      setupGear(gear);
      ensureGearProxy(gear, native);
    }
    ensurePersonaProxy(native);
    var range = document.getElementById('stamina_range');
    var stChip = document.querySelector('#hvm-top .hvm-chip[data-act="stamina"]');
    if (range && stChip && !stChip.contains(range)) {
      range.className = 'hvm-range';
      stChip.appendChild(range);
      range.addEventListener('click', function (ev) { ev.stopPropagation(); });
      var lpTimer = null;
      var lpStart = function () {
        lpTimer = setTimeout(function () {
          range.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
          setTimeout(function () { var d = document.getElementById('deleteButton'); if (d) d.click(); }, 60);
        }, 650);
      };
      var lpStop = function () { if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; } };
      range.addEventListener('touchstart', lpStart, { passive: true });
      range.addEventListener('touchend', lpStop);
      range.addEventListener('touchmove', lpStop);
      range.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    }
    var stats = document.getElementById('eqch_stats');
    if (stats) {
      ['hv-mage-panel', 'hv-damage-panel'].forEach(function (id) {
        var p = document.getElementById(id);
        if (p && p.parentElement === stats && stats.firstElementChild !== p) stats.insertBefore(p, stats.firstElementChild);
      });
    }
    var side = document.querySelector('.hvut-side');
    if (side && side.closest('#armory_left') && side.parentElement && side.parentElement.id !== 'armory_left') side.parentElement.classList.add('hvm-side-wrap');
    var enc = findEncounter();
    if (enc) {
      if (enc.id !== 'hvm-encounter') enc.id = 'hvm-encounter';
      if (enc.parentElement !== native) native.insertBefore(enc, gear && gear.parentElement === native ? gear : null);
      if (!enc._hvmObs) {
        enc._hvmObs = new MutationObserver(updateEncounter);
        enc._hvmObs.observe(enc, { childList: true, subtree: true, characterData: true });
      }
    }
    updateEncounter();
    syncReMirror();
  }

  var attrStep = 1;
  try { var savedStep = parseInt(localStorage.getItem(STORE + '-step') || '1', 10); if ([1, 10, 100].indexOf(savedStep) >= 0) attrStep = savedStep; } catch (e) {}

  function setupAttrStep() {
    var outer = document.getElementById('attr_outer');
    if (!outer) return;
    var table = outer.querySelector('#attr_table');
    if (!table || document.getElementById('hvm-attr-step')) return;
    var bar = document.createElement('div');
    bar.id = 'hvm-attr-step';
    bar.innerHTML = '<span>加点步长</span>' + [1, 10, 100].map(function (n) {
      return '<button type="button" data-step="' + n + '" title="每点一次加 ' + n + ' 点">+' + n + '</button>';
    }).join('');
    outer.insertBefore(bar, table);
    function sync() {
      bar.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', parseInt(b.dataset.step, 10) === attrStep); });
    }
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      attrStep = parseInt(b.dataset.step, 10);
      try { localStorage.setItem(STORE + '-step', String(attrStep)); } catch (e2) {}
      sync();
    });
    sync();
    outer.querySelectorAll('img[id$="_inc"], img[id$="_dec"]').forEach(function (img) {
      img.addEventListener('click', function (ev) {
        if (attrStep === 1) return;
        ev.preventDefault();
        ev.stopImmediatePropagation();
        var stat = img.id.split('_')[0];
        var fn = img.id.indexOf('_inc') > 0 ? window.increase_pa : window.decrease_pa;
        if (typeof fn === 'function') fn(stat, { shiftKey: attrStep === 10, ctrlKey: attrStep === 100 });
      }, true);
    });
  }


  function fixAbilitySpecialSlots() {
    return;
    var top = document.getElementById('ability_top');
    if (!top) return;
    var wraps = [].filter.call(top.querySelectorAll('div[title*="精通点"], div[title*="解锁费用"]'), function (w) {
      return w.parentElement && w.parentElement.classList && w.parentElement.classList.contains('ability_slotbar');
    });
    if (!wraps.length) return;
    var box = document.getElementById('hvm-ability-special');
    if (!box) {
      box = document.createElement('div');
      box.id = 'hvm-ability-special';
      if (top.nextSibling) top.parentElement.insertBefore(box, top.nextSibling);
      else top.parentElement.appendChild(box);
    }
    wraps.slice(0, 2).forEach(function (wrap) {
      if (wrap.parentElement !== box) box.appendChild(wrap);
    });
  }


  function decorateLockedSlots() {
    var top = document.getElementById('ability_top');
    if (!top) return;
    [].forEach.call(top.querySelectorAll('.ability_slotbar > div[title*="精通点"], .ability_slotbar > div[title*="Unlock Cost"]'), function (w) {
      if (w.querySelector('.hvm-slot-cost')) return;
      var m = (w.getAttribute('title') || '').match(/Unlock Cost:\s*(\d+)|解锁费用[：:]\s*(\d+)/);
      if (!m) return;
      w.style.position = 'relative';
      var b = document.createElement('span');
      b.className = 'hvm-slot-cost';
      var cost = m[1] || m[2];
      b.textContent = cost;
      b.title = '解锁需要 ' + cost + ' 精通点';
      w.appendChild(b);
    });
  }

  function fitPaperDoll() {
    var wrap = document.getElementById('hvpd');
    var bp = document.getElementById('hvpd-bp');
    if (!wrap || !bp) return;
    var max = wrap.clientWidth || 360;
    var w = bp.offsetWidth || 0;
    if (w > max) {
      var s = max / w;
      bp.style.setProperty('transform-origin', 'top left', 'important');
      bp.style.setProperty('transform', 'scale(' + s + ')', 'important');
      bp.style.setProperty('left', '0', 'important');
    }
  }

  function setupActionLabels() {
    return;
    var pane = document.getElementById('pane_action');
    if (!pane) return;
    var map = { ckey_attack: '攻击', ckey_skill: '技能书', ckey_items: '道具', ckey_spirit: '灵动架势', ckey_defend: '防御', ckey_focus: '专注' };
    [].forEach.call(pane.querySelectorAll('img[id^="ckey_"]'), function (img) {
      var div = img.parentElement;
      if (!div || div.querySelector('.hvm-act-label')) return;
      var s = document.createElement('span');
      s.className = 'hvm-act-label';
      s.textContent = map[img.id] || '';
      div.appendChild(s);
      img.classList.add('hvm-act-img');
    });
  }
  function setupCompletion() {
    var el = document.getElementById('pane_completion');
    if (!el) return;
    function sync() {
      var btcp = el.querySelector('#btcp');
      var hidden = (el.style.display === 'none') || (btcp && (btcp.style.display === 'none' || btcp.style.visibility === 'hidden'));
      var has = !hidden && ((el.textContent || '').trim().length > 0 || !!el.querySelector('img, table, button, a, div'));
      el.classList.toggle('hvm-show', has);
      if (has) placeBattleCompletion();
      if (btcp && !btcp._hvmCompObs) {
        btcp._hvmCompObs = new MutationObserver(sync);
        btcp._hvmCompObs.observe(btcp, { attributes: true, attributeFilter: ['style', 'class'] });
      }
    }
    sync();
    if (!el._hvmObs) {
      el._hvmObs = new MutationObserver(sync);
      el._hvmObs.observe(el, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style'] });
    }
  }

  function buildBattleNav() {
    if (!(page.s === 'Battle' || document.getElementById('battle_main'))) return;
    var mp = document.getElementById('mainpane');
    if (!mp || document.getElementById('hvm-battle-nav')) return;
    var defs = [['竞技场', 'ar'], ['浴血擂台', 'rb'], ['压榨世界', 'gr'], ['道具世界', 'iw']];
    if (location.pathname.indexOf('/isekai/') === 0) defs.push(['高塔挑战', 'tw']);
    var nav = document.createElement('div');
    nav.id = 'hvm-battle-nav';
    defs.forEach(function (d) {
      var a = document.createElement('a');
      a.href = link('s=Battle&ss=' + d[1]);
      a.textContent = d[0];
      if (page.ss === d[1]) a.className = 'on';
      nav.appendChild(a);
    });
    mp.insertBefore(nav, mp.firstChild);
  }

  function forceFit() {
    try {
      var head = document.head;
      if (!head) return;
      var vp = head.querySelector('meta[name="viewport"]');
      if (!vp) { vp = document.createElement('meta'); vp.name = 'viewport'; head.appendChild(vp); }
      vp.setAttribute('content', viewportContent());
    } catch (e) {}
  }

  function hideOriginals() {
    ['stamina_readout', 'level_readout', 'world_readout'].forEach(function (id) {
      var el = document.getElementById(id);
      var box = el && el.closest('#csp > div');
      if (box) box.classList.add('hvm-orig');
    });
    var hs = document.createElement('style');
    hs.textContent = 'html.hvm #csp > .hvm-orig{display:none!important}';
    document.head.appendChild(hs);
  }


  function updateFighting() {
    document.documentElement.classList.toggle('hvm-fighting', isFightingInBattle());
    hvmApplyBattleScales();
  }

  function guardDebuffs() {
    [].forEach.call(document.querySelectorAll('#pane_monster .btm6'), function (d) {
      if (d.dataset.hvmGuard === '1') return;
      d.dataset.hvmGuard = '1';
      d.addEventListener('click', function (e) { e.stopPropagation(); });
      d.addEventListener('touchstart', function (e) { e.stopPropagation(); }, { passive: true });
    });
  }


  function groupEffectDurations() {
    [].forEach.call(document.querySelectorAll('#pane_monster .btm6 > .hvm-effect-cell, #pane_effects .hvm-effect-cell'), function (cell) {
      while (cell.firstChild) cell.parentNode.insertBefore(cell.firstChild, cell);
      cell.remove();
    });
  }

  function setupBattleObserver() {
    updateFighting();
    if (!hvmAutoSlim) { guardDebuffs(); groupEffectDurations(); }
    var pane = document.getElementById('pane_monster');
    if (!pane || pane.dataset.hvmObs === '1') return;
    pane.dataset.hvmObs = '1';
    new MutationObserver(function () {
      if (hvmAutoSlim) return;
      updateFighting(); guardDebuffs(); groupEffectDurations();
    }).observe(pane, { childList: true, subtree: true });
  }

  function addPortraitToggle() {
    if (!document.body) { setTimeout(addPortraitToggle, 60); return; }
    if (document.getElementById('hvm-portrait-toggle')) return;
    var b = document.createElement('button');
    b.id = 'hvm-portrait-toggle';
    b.type = 'button';
    b.textContent = '竖';
    b.setAttribute('aria-label', '切换竖屏模式');
    b.style.cssText = 'position:fixed;right:8px;top:8px;bottom:auto;z-index:2147483000;width:48px;height:48px;border-radius:50%;border:2px solid #5C0D11;background:#FBF8EC;color:#5C0D11;font:700 20px/1 Verdana,"Microsoft YaHei",sans-serif;box-shadow:0 4px 12px rgba(0,0,0,.28);';
    b.addEventListener('click', function () {
      try { localStorage.removeItem(STORE + '-off'); } catch (e) {}
      location.reload();
    });
    document.body.appendChild(b);
  }

  function fixMessageBoxes() {
    var outer = document.getElementById('messagebox_outer');
    if (!outer) return;
    var inner = document.getElementById('messagebox_inner');
    if (!inner) return;
    var dismissed = 0;
    try { dismissed = parseInt(sessionStorage.getItem('hvm-msg-dismissed') || '0', 10) || 0; } catch (e) {}
    if (dismissed && Date.now() - dismissed < 15000) { outer.remove(); return; }
    function imp(el, obj) { for (var k in obj) { try { el.style.setProperty(k, obj[k], 'important'); } catch (e) {} } }
    var csp = document.getElementById('csp');
    var box = csp && csp.getBoundingClientRect();
    var left = box && box.width > 200 ? box.left : 0;
    var top = box && box.width > 200 ? box.top : 0;
    var width = box && box.width > 200 ? box.width : window.innerWidth;
    var height = box && box.height > 100 ? box.height : window.innerHeight;
    imp(outer, {
      position: 'fixed', left: Math.round(left) + 'px', top: Math.round(top) + 'px',
      right: 'auto', bottom: 'auto', width: Math.round(width) + 'px', height: Math.round(height) + 'px',
      display: 'flex', 'align-items': 'center', 'justify-content': 'center',
      'z-index': '2800', padding: '12px', 'box-sizing': 'border-box',
      background: 'rgba(35,18,8,.45)'
    });
    var iw = Math.max(220, Math.min(460, Math.round(width - 24)));
    imp(inner, {
      position: 'relative', left: '0px', top: 'auto', right: 'auto', bottom: 'auto',
      transform: 'none', margin: '0 auto', width: iw + 'px', 'max-width': iw + 'px',
      'flex': '0 0 auto', 'min-width': '0', height: 'auto', 'max-height': '72%', overflow: 'auto',
      'box-sizing': 'border-box', 'z-index': '2801'
    });
    var c = outer.querySelector('.hvm-msg-close');
    if (!c) {
      c = document.createElement('button');
      c.type = 'button';
      c.className = 'hvm-msg-close';
      c.textContent = '✕';
      c.setAttribute('aria-label', '关闭提示');
      c.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        try { sessionStorage.setItem('hvm-msg-dismissed', String(Date.now())); } catch (e) {}
        outer.style.setProperty('display', 'none', 'important');
        outer.remove();
      });
      outer.appendChild(c);
    }
    imp(c, {
      position: 'fixed', left: Math.round(left + width - 54) + 'px', top: Math.round(top + 6) + 'px',
      right: 'auto', bottom: 'auto', 'z-index': '2810', width: '44px', height: '44px',
      'border-radius': '50%', border: '2px solid #5C0D11', background: '#FBF8EC',
      color: '#5C0D11', font: '700 20px/1 Verdana,sans-serif'
    });
    if (!outer.dataset.hvmBackdrop) {
      outer.dataset.hvmBackdrop = '1';
      outer.addEventListener('click', function (e) { if (e.target === outer) { try { sessionStorage.setItem('hvm-msg-dismissed', String(Date.now())); } catch (e2) {} outer.style.setProperty('display', 'none', 'important'); outer.remove(); } });
    }
  }

  function ensureMonsterSlots() {
    var pane = document.getElementById('pane_monster');
    if (!pane) return;
    var real = [].filter.call(pane.querySelectorAll('.btm1'), function (c) { return !c.classList.contains('hvm-mon-slot'); });
    var slots = pane.querySelectorAll('.hvm-mon-slot');
    var need = Math.max(0, 10 - real.length);
    if (slots.length === need) return;
    [].forEach.call(slots, function (s) { s.remove(); });
    for (var i = 0; i < need; i++) {
      var d = document.createElement('div');
      d.className = 'hvm-mon-slot';
      pane.appendChild(d);
    }
  }
  function fixSkillPanes() {
    var left = document.getElementById('battle_left');
    var log = document.getElementById('pane_log');
    if (!left || !log) return;
    var lr = left.getBoundingClientRect();
    var gr = log.getBoundingClientRect();
    var z = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hvm-zoom')) || 1;
    var pscale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hvm-player-zoom')) || 1;
    var top = Math.max(0, (gr.top - lr.top) / (z * pscale));
    var h = Math.max(80, gr.height / (z * pscale));
    document.documentElement.style.setProperty('--hvm-log-top', top + 'px');
    ['pane_skill', 'pane_magic', 'pane_item'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      if (el.parentElement !== left) left.appendChild(el);
      el.style.setProperty('position', 'absolute', 'important');
      el.style.setProperty('left', '0px', 'important');
      el.style.setProperty('right', '0px', 'important');
      el.style.setProperty('top', top + 'px', 'important');
      el.style.setProperty('bottom', 'auto', 'important');
      el.style.setProperty('height', h + 'px', 'important');
      el.style.setProperty('max-height', h + 'px', 'important');
      el.style.setProperty('overflow', 'auto', 'important');
      el.style.setProperty('z-index', '2000', 'important');
      el.style.setProperty('box-sizing', 'border-box', 'important');
    });
  }
  function getZoomPct() {
    var v = 100;
    var raw = getZoomStore(zoomProfile());
    try { v = parseFloat(raw == null ? '100' : raw); } catch (e) {}
    if (!isFinite(v)) v = 100;
    return Math.max(50, Math.min(250, v));
  }
  function getMarginPx() {
    var v = 12;
    try { v = parseFloat(localStorage.getItem(STORE + '-margin') || '12'); } catch (e) {}
    if (!isFinite(v)) v = 12;
    return Math.max(0, Math.min(50, v));
  }
  function getBattleScale(kind) {
    var fallback = kind === 'monster' ? 200 : 100;
    var v = fallback;
    try { v = parseFloat(localStorage.getItem(STORE + '-battle-scale:' + kind) || String(fallback)); } catch (e) {}
    if (!isFinite(v)) v = fallback;
    return Math.max(40, Math.min(200, v));
  }
  function hvmPaperDollActive() {
    var pane = document.getElementById('pane_monster');
    return !!(pane && pane.classList && pane.classList.contains('hvpd-mm'));
  }
  function hvmRefreshBattleScaleControls() {
    ['player', 'log', 'monster'].forEach(function (kind) {
      var r = document.getElementById('hvm-battle-' + kind + '-range');
      if (!r) return;
      var locked = kind === 'monster' && hvmPaperDollLocksMonsterScale();
      var v = locked ? 100 : getBattleScale(kind);
      r.value = String(v);
      r.disabled = locked;
      var o = document.getElementById('hvm-battle-' + kind + '-out');
      if (o) o.textContent = v + '%';
      var note = document.getElementById('hvm-battle-' + kind + '-note');
      if (note) note.textContent = locked ? '纸娃娃已开启：为避免怪物、信息牌和 debuff 错位，怪物侧暂锁 100%' : '40–200，在当前页面缩放上叠加';
    });
  }
  var hvmAppliedBattleScales = '';
  function hvmApplyBattleScales() {
    var p = getBattleScale('player');
    var l = getBattleScale('log');
    var m = hvmPaperDollLocksMonsterScale() ? 100 : getBattleScale('monster');
    var sig = p + '|' + l + '|' + m;
    if (sig === hvmAppliedBattleScales) return;
    hvmAppliedBattleScales = sig;
    var st = document.documentElement.style;
    st.setProperty('--hvm-player-zoom', String(p / 100));
    st.setProperty('--hvm-log-zoom', (l / p).toFixed(6));
    st.setProperty('--hvm-monster-zoom', String(m / 100));
    hvmRefreshPaperDollLayout();
  }
  function getMarginY() {
    var v = 0;
    try { v = parseFloat(localStorage.getItem(STORE + '-margin-y') || '0'); } catch (e) {}
    if (!isFinite(v)) v = 0;
    return Math.max(0, Math.min(200, v));
  }
  function getLayoutWidth() {
    var v = 0;
    try { v = parseFloat(localStorage.getItem(STORE + '-layoutw') || '0'); } catch (e) {}
    if (!isFinite(v) || v === 0) return 0;
    var allowed = [360, 390, 430, 560, 720];
    return allowed.indexOf(v) >= 0 ? v : 0;
  }
  var hvmJpxScaleWidget = null;
  var hvmJpxRefreshTimer = 0;
  function hvmPageZoomValue() {
    var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hvm-page-zoom'));
    return isFinite(v) && v > 0 ? v : 1;
  }
  function hvmQueueJpxPositionRefresh() {
    if (hvmJpxRefreshTimer) return;
    hvmJpxRefreshTimer = setTimeout(function () {
      hvmJpxRefreshTimer = 0;
      try { window.dispatchEvent(new Event('resize')); } catch (e) {}
    }, 0);
  }
  function hvmAdaptJpxScale() {
    var w = document.getElementById('ctrl-widget');
    if (!w) return;
    if (w !== hvmJpxScaleWidget) {
      var dw = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
      var dh = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
      if (dw && dw.get && dh && dh.get && !w.__hvmScaledOffsetSize) {
        try {
          Object.defineProperty(w, 'offsetWidth', { configurable: true, get: function () { return Math.round(dw.get.call(this) * hvmPageZoomValue()); } });
          Object.defineProperty(w, 'offsetHeight', { configurable: true, get: function () { return Math.round(dh.get.call(this) * hvmPageZoomValue()); } });
          w.__hvmScaledOffsetSize = true;
        } catch (e) {}
      }
      hvmJpxScaleWidget = w;
      hvmQueueJpxPositionRefresh();
    }
  }
  function applyGlobalZoom(pct, persist) {
    if (pct == null) pct = getZoomPct();
    pct = Math.max(50, Math.min(250, Number(pct) || 100));
    var m = getMarginPx();
    var my = getMarginY();
    var content = window.innerWidth - m * 2;
    if (content < 80) { content = 80; m = Math.max(0, (window.innerWidth - content) / 2); }
    var cw = getLayoutWidth();
    var z = cw ? (content / cw) * (pct / 100) : (0.50 * pct / 100);
    var prevPageZoom = document.documentElement.style.getPropertyValue('--hvm-page-zoom');
    document.documentElement.style.setProperty('--hvm-zoom', z);
    document.documentElement.style.setProperty('--hvm-page-zoom', z);
    hvmAdaptJpxScale();
    if (prevPageZoom !== String(z)) hvmQueueJpxPositionRefresh();
    hvmApplyBattleScales();
    var csp = document.getElementById('csp');
    if (csp) {
      csp.style.setProperty('zoom', z, 'important');
      csp.style.setProperty('width', ((content / z) + 'px'), 'important');
      csp.style.setProperty('margin-left', (m / z) + 'px', 'important');
      csp.style.setProperty('margin-top', (my / z) + 'px', 'important');
      csp.style.setProperty('margin-bottom', (my / z) + 'px', 'important');
      csp.style.setProperty('max-width', 'none', 'important');
      csp.style.setProperty('transform-origin', 'top left', 'important');
    }
    hvmRefreshPaperDollLayout();
    if (persist) {
      try { localStorage.setItem(STORE + '-zoom-rel:' + zoomProfile(), String(pct)); } catch (e) {}
    }
  }
  function fixMonsterBars() {
    var bars = document.querySelectorAll('#pane_monster .btm5 .chbd');
    [].forEach.call(bars, function (b) {
      var imgs = b.querySelectorAll('img');
      if (imgs.length < 2) return;
      var color = imgs[0], frame = imgs[1];
      var style = color.getAttribute('style') || '';
      var m = /width\s*:\s*([\d.]+)px/i.exec(style);
      var w = m ? parseFloat(m[1]) : 120;
      if (!isFinite(w) || w < 0) w = 0;
      color.style.setProperty('width', w + 'px', 'important');
      color.style.setProperty('height', '12px', 'important');
      frame.style.setProperty('width', '120px', 'important');
      frame.style.setProperty('height', '12px', 'important');
      b.style.setProperty('width', '120px', 'important');
    });
  }
  function clampHvTips() {
    var list = document.querySelectorAll('.hv-tip');
    [].forEach.call(list, function (el) {
      var cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      var r = el.getBoundingClientRect();
      if (r.height <= 0) return;
      if (r.top < 8 || r.bottom > innerHeight - 8) {
        var top = Math.max(8, Math.min(r.top, innerHeight - r.height - 8));
        el.style.setProperty('top', top + 'px', 'important');
      }
    });
  }
  var hvmShrinkTicks = 0;
  function syncOffscreenScroll() {
    var vw = window.visualViewport ? window.visualViewport.width : window.innerWidth;
    var maxRight = vw;
    var all = document.querySelectorAll('#csp *');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      var cs = getComputedStyle(el);
      if (cs.position !== 'absolute' && cs.position !== 'relative') continue;
      if (el.tagName === 'CANVAS' || cs.pointerEvents === 'none') continue;
      var r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (el.closest('#hvm-top,#hvm-drawer,#hvm-tabs,#hvpd-bpo,#hvpd-exo')) continue;
      if (r.right > maxRight) maxRight = r.right;
    }
    var sp = document.getElementById('hvm-hscroll-spacer');
    if (maxRight > vw + 4) {
      hvmShrinkTicks = 0;
      if (!sp) { sp = document.createElement('div'); sp.id = 'hvm-hscroll-spacer'; document.body.appendChild(sp); }
      sp.style.setProperty('width', Math.ceil(maxRight + 8) + 'px', 'important');
      sp.style.setProperty('height', '1px', 'important');
      document.body.style.removeProperty('min-width');
    } else {
      hvmShrinkTicks++;
      if (hvmShrinkTicks >= 3) {
        if (sp) sp.remove();
        document.body.style.removeProperty('min-width');
        hvmShrinkTicks = 0;
      }
    }
  }
  function setupRiddleZoom() {
    var imgs = document.querySelectorAll('#riddleimage img');
    [].forEach.call(imgs, function (img) {
      if (img.dataset.hvmRiddleZoom === '1') return;
      img.dataset.hvmRiddleZoom = '1';
      img.dataset.hvmRiddleSrc = img.getAttribute('src') || '';
      img.style.touchAction = 'none';
      img.style.transformOrigin = '50% 50%';
      var scale = 1, tx = 0, ty = 0;
      var pinch = false, pan = false, startDist = 0, startScale = 1, startTx = 0, startTy = 0, startMid = null, startPt = null;
      function dist(t) { return (t && t.length >= 2) ? Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) : 0; }
      function mid(t) { return { x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 }; }
      function clamp() {
        var w = img.offsetWidth || 0, h = img.offsetHeight || 0;
        var mx = Math.max(0, w * (scale - 1) / 2), my = Math.max(0, h * (scale - 1) / 2);
        if (tx > mx) tx = mx; if (tx < -mx) tx = -mx;
        if (ty > my) ty = my; if (ty < -my) ty = -my;
      }
      function render() {
        if (scale <= 1.02) { scale = 1; tx = 0; ty = 0; }
        clamp();
        img.style.transform = (scale === 1 && tx === 0 && ty === 0) ? '' : 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
        img.style.touchAction = scale > 1.02 ? 'none' : 'pan-y';
      }
      img.addEventListener('touchstart', function (e) {
        if (e.touches.length === 2) {
          pinch = true; pan = false; startDist = dist(e.touches); startScale = scale; startTx = tx; startTy = ty; startMid = mid(e.touches);
          e.preventDefault(); e.stopPropagation();
        } else if (e.touches.length === 1 && scale > 1.02) {
          pan = true; pinch = false; startPt = { x: e.touches[0].clientX, y: e.touches[0].clientY }; startTx = tx; startTy = ty;
          e.preventDefault(); e.stopPropagation();
        }
      }, { passive: false });
      img.addEventListener('touchmove', function (e) {
        if (pinch && e.touches.length === 2) {
          e.preventDefault(); e.stopPropagation();
          var d = dist(e.touches), m = mid(e.touches);
          if (!d || !startDist) return;
          scale = Math.max(1, Math.min(6, startScale * d / startDist));
          tx = startTx + (m.x - startMid.x);
          ty = startTy + (m.y - startMid.y);
          render();
        } else if (pan && e.touches.length === 1) {
          e.preventDefault(); e.stopPropagation();
          tx = startTx + (e.touches[0].clientX - startPt.x);
          ty = startTy + (e.touches[0].clientY - startPt.y);
          render();
        }
      }, { passive: false });
      function end() {
        if (pinch) { pinch = false; startDist = 0; }
        pan = false;
        render();
      }
      img.addEventListener('touchend', function (e) { if (!e.touches.length) end(); else if (e.touches.length === 1 && pinch) { pinch = false; pan = true; startPt = { x: e.touches[0].clientX, y: e.touches[0].clientY }; startTx = tx; startTy = ty; } }, { passive: true });
      img.addEventListener('touchcancel', end, { passive: true });
      setTimeout(function () {
        var pane = document.getElementById('mlp_pane');
        if (!pane) return;
        var pb = pane.getBoundingClientRect().bottom + 8;
        var cr = img.getBoundingClientRect();
        if (pb > cr.top + 2) {
          var curTop = parseFloat(img.style.top);
          if (!isFinite(curTop)) curTop = cr.top;
          img.dataset.mlpDragged = '1';
          img.style.top = (curTop + (pb - cr.top)) + 'px';
        }
      }, 300);
    });
  }
  function setupPaperDollPinch() {
    var list = document.querySelectorAll('#hvpd-bpo, .hvpd-exo');
    [].forEach.call(list, function (el) {
      if (!el || el.dataset.hvmPinch) return;
      el.dataset.hvmPinch = '1';
      el.style.touchAction = 'none';
      var pinching = false, lastD = 0;
      function dist(t) {
        if (!t || t.length < 2) return 0;
        return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
      }
      function mid(t) {
        return { x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 };
      }
      el.addEventListener('touchstart', function (e) {
        if (e.touches.length === 2) {
          pinching = true; lastD = dist(e.touches);
          e.preventDefault(); e.stopPropagation();
        }
      }, { passive: false });
      el.addEventListener('touchmove', function (e) {
        if (!pinching || e.touches.length !== 2) return;
        e.preventDefault(); e.stopPropagation();
        var d = dist(e.touches);
        if (!d || !lastD) return;
        var ratio = d / lastD;
        if (ratio > 1.08 || ratio < 0.926) {
          var m = mid(e.touches);
          try {
            el.dispatchEvent(new WheelEvent('wheel', { deltaY: ratio > 1 ? -120 : 120, clientX: m.x, clientY: m.y, bubbles: true, cancelable: true }));
          } catch (err) {}
          lastD = d;
        }
      }, { passive: false });
      el.addEventListener('touchend', function (e) {
        if (e.touches.length < 2) { pinching = false; lastD = 0; }
      }, { passive: true });
      el.addEventListener('touchcancel', function () { pinching = false; lastD = 0; }, { passive: true });
    });
  }
  var hvmPromotedOverlays = [];
  function restorePromoted(rec) {
    var el = rec.el;
    el.classList.remove('hvm-full-overlay');
    delete el.dataset.hvmPromoted;
    if (rec.style === null) el.removeAttribute('style'); else el.setAttribute('style', rec.style);
    if (rec.parent && rec.parent.isConnected) {
      try { rec.parent.insertBefore(el, rec.next && rec.next.parentNode === rec.parent ? rec.next : null); } catch (e) { rec.parent.appendChild(el); }
    }
  }
  function promoteOverlays() {
    for (var i = hvmPromotedOverlays.length - 1; i >= 0; i--) {
      var rec = hvmPromotedOverlays[i];
      var el = rec.el;
      var hidden = !el.isConnected || el.classList.contains('hvut-none') || getComputedStyle(el).display === 'none' || el.getBoundingClientRect().height < 2;
      if (hidden) { restorePromoted(rec); hvmPromotedOverlays.splice(i, 1); }
    }
    var pool = document.querySelectorAll('#mainpane > div, #monster_outer > div');
    for (var j = 0; j < pool.length; j++) {
      var node = pool[j];
      if (node.dataset.hvmPromoted) continue;
      if (node.id && /^(pane_|hvm_|hvm-|ctrl-|hvpd)/.test(node.id)) continue;
      if (node.classList.contains('hvm-full-overlay') || node.classList.contains('hvut-side')) continue;
      var cs = getComputedStyle(node);
      if (cs.position !== 'absolute' || cs.display === 'none' || cs.visibility === 'hidden') continue;
      var r = node.getBoundingClientRect();
      if (r.width < innerWidth * 0.5 || r.height < innerHeight * 0.3) continue;
      var rec = { el: node, parent: node.parentElement, next: node.nextSibling, style: node.getAttribute('style') };
      node.dataset.hvmPromoted = '1';
      node.classList.add('hvm-full-overlay');
      document.body.appendChild(node);
      hvmPromotedOverlays.push(rec);
    }
  }
  function placeBattleCompletion() {
    var comp = document.getElementById('pane_completion');
    var main = document.getElementById('mainpane');
    var log = document.getElementById('pane_log');
    if (!comp || !main || !log) return;
    if (!comp.classList.contains('hvm-show')) return;
    if (comp.parentElement !== main) main.appendChild(comp);
    var mr = main.getBoundingClientRect();
    var lr = log.getBoundingClientRect();
    var z = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hvm-zoom')) || 1;
    var top = Math.max(0, (lr.bottom - mr.top) / z);
    var avail = main.clientWidth || 360;
    var statScale = Math.max(0.85, Math.min(1.4, avail / 530));
    comp.style.setProperty('--hvm-stat-scale', String(statScale));
    var btcp = comp.querySelector('#btcp');
    if (btcp) {
      btcp.style.setProperty('zoom', String(statScale), 'important');
      btcp.style.setProperty('width', (100 / statScale).toFixed(4) + '%', 'important');
      btcp.style.setProperty('max-width', 'none', 'important');
      btcp.style.setProperty('min-width', '0', 'important');
      btcp.style.setProperty('margin', '0 auto', 'important');
    }
    comp.style.setProperty('position', 'absolute', 'important');
    comp.style.setProperty('top', top + 'px', 'important');
    comp.style.setProperty('left', '0px', 'important');
    comp.style.setProperty('right', '0px', 'important');
    comp.style.setProperty('width', '100%', 'important');
  }

  function markMailNative() {
    var mail = document.getElementById('mmail_outer');
    if (!mail) return;
    var on = !!(mail.querySelector('.hvut-mm-list, .hvut-mm-view')) && !mail.querySelector('.hvut-mm-field');
    document.documentElement.classList.toggle('hvm-mmail-native', on);
  }
  function setupMonsterClickGuard() {
    if (window.__hvmMonsterClickGuard) return;
    window.__hvmMonsterClickGuard = true;
    function isBlocked(card, x, y) {
      if (!card || !isFinite(x) || !isFinite(y)) return true;
      var cardRect = card.getBoundingClientRect();
      if (y < cardRect.top || y > cardRect.bottom) return true;
      var bar = card.querySelector('.btm4 .btm5');
      if (!bar) return true;
      if (x < cardRect.left || x > cardRect.left + 80) return true;
      return false;
    }
    function guard(e) {
      var card = e.target && e.target.closest && e.target.closest('#pane_monster .btm1');
      if (!card) return;
      if (e.target.closest && e.target.closest('.btm6')) return;
      var x = e.clientX, y = e.clientY;
      if ((!isFinite(x) || !isFinite(y)) && e.touches && e.touches[0]) {
        x = e.touches[0].clientX; y = e.touches[0].clientY;
      }
      /* JPX+ calls monster_btm1.click() with no coordinates; allow only that synthetic click */
      if (e.isTrusted === false && ((!isFinite(x) || !isFinite(y)) || (x === 0 && y === 0))) return;
      if (isBlocked(card, x, y)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }
    document.addEventListener('pointerdown', guard, true);
    document.addEventListener('touchstart', guard, { capture: true, passive: false });
    document.addEventListener('mousedown', guard, true);
    document.addEventListener('click', guard, true);
    function patchCards() {
      [].forEach.call(document.querySelectorAll('#pane_monster .btm1'), function (card) {
        if (card.dataset.hvmClickGuard === '1') return;
        var old = card.onclick;
        if (typeof old !== 'function') return;
        card.dataset.hvmClickGuard = '1';
        card.onclick = function (e) {
          var x = e && e.clientX, y = e && e.clientY;
          var synthetic = e && e.isTrusted === false && ((!isFinite(x) || !isFinite(y)) || (x === 0 && y === 0));
          if (!synthetic) {
            if (e && e.target && e.target.closest && e.target.closest('.btm6')) return;
            if (isBlocked(card, x, y)) return;
          }
          return old.call(card, e);
        };
      });
    }
    hvmPatchCards = patchCards;
    patchCards();
    var pane = document.getElementById('pane_monster');
    if (pane) new MutationObserver(function () { if (hvmAutoSlim) return; patchCards(); }).observe(pane, { childList: true, subtree: true, attributes: true, attributeFilter: ['onclick'] });
  }
  function setupExpBarFix() {
    var bar = document.getElementById('expbar');
    if (!bar || bar._hvmExpObs) return;
    function syncExpBar() {
      var w = (bar.style.width || '').trim();
      if (!/px$/i.test(w)) {
        if (!w) bar.style.setProperty('width', '0%', 'important');
        return;
      }
      var px = parseFloat(w);
      if (!isFinite(px)) return;
      var pct = Math.max(0, Math.min(100, px / 1234 * 100));
      bar.style.setProperty('width', pct + '%', 'important');
    }
    var expTimer = 0;
    function scheduleExpBar() {
      if (expTimer) return;
      expTimer = setTimeout(function () { expTimer = 0; syncExpBar(); }, 0);
    }
    hvmSyncExpBar = syncExpBar;
    bar._hvmExpObs = new MutationObserver(scheduleExpBar);
    bar._hvmExpObs.observe(bar, { attributes: true, attributeFilter: ['style'] });
    syncExpBar();
  }
  function fixHvutConfigFooter() {
    var footer = document.querySelector('.hvut-cfg-div footer');
    if (!footer) return;
    var cfg = footer.closest('.hvut-cfg-div');
    if (!cfg) return;
    var zoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hvm-zoom')) || 1;
    var bars = [];
    ['hvm-tabs', 'hvut-bottom'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      var cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      bars.push(el.getBoundingClientRect());
    });
    var bottom = 0;
    if (bars.length) {
      var barTop = Math.min.apply(Math, bars.map(function (r) { return r.top; }));
      var overlap = Math.max(0, cfg.getBoundingClientRect().bottom - barTop);
      if (overlap > 0) bottom = (overlap + 8) / zoom;
    }
    document.documentElement.style.setProperty('--hvm-cfg-footer-bottom', bottom.toFixed(2) + 'px');
  }
  var hvmHvutBottomH = -1;
  function ensureHvutBottom() {
    var b = document.getElementById('hvut-bottom');
    if (!b) return;
    if (b.parentElement !== document.body) document.body.appendChild(b);
    var h = b.offsetHeight || 0;
    if (h !== hvmHvutBottomH) {
      hvmHvutBottomH = h;
      document.documentElement.style.setProperty('--hvm-hvut-bottom', h + 'px');
    }
  }
  var hvmSyncQueued = false;
  var hvmDocObs = null;
  var hvmSizeObs = null;
  var hvmSizeSeen = typeof WeakSet === 'function' ? new WeakSet() : null;
  function hvmObserveSizes() {
    if (!hvmSizeObs || !hvmSizeSeen) return;
    ['csp', 'mainpane', 'battle_main', 'battle_left', 'battle_right', 'pane_log', 'pane_monster', 'expbar', 'hvut-bottom', 'hvm-tabs', 'pane_completion'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && !hvmSizeSeen.has(el)) { hvmSizeSeen.add(el); hvmSizeObs.observe(el); }
    });
    var cfgFooter = document.querySelector('.hvut-cfg-div footer');
    if (cfgFooter && !hvmSizeSeen.has(cfgFooter)) { hvmSizeSeen.add(cfgFooter); hvmSizeObs.observe(cfgFooter); }
  }
  var hvmAutoSlim = false;
  var hvmJpxWidget = null;
  var hvmJpxStateObs = null;
  var hvmAutoSyncTimer = null;
  var hvmLastSyncAt = 0;
  var hvmPatchCards = null;
  var hvmSyncExpBar = null;
  var hvmPaperDollPane = null;
  var hvmPaperDollObs = null;
  var hvmPaperDollDebuffPane = null;
  var hvmPaperDollDebuffObs = null;

  // 0.9.116 trial: also allow the stock paperdoll. The fallback observer below places debuffs
  // after its pass. If the stock card layout regresses, restore the old condition:
  // return hvmPaperDollActive() && typeof window.__hvpdRefreshMonsterLayout !== 'function';
  function hvmPaperDollLocksMonsterScale() {
    return false;
  }
  function hvmRefreshPaperDollLayout() {
    try { if (typeof window.__hvpdRefreshMonsterLayout === 'function') window.__hvpdRefreshMonsterLayout(); } catch (e) {}
  }
  function hvmVisualZoom(el) {
    var z = 1;
    while (el && el.nodeType === 1) {
      var v = 1;
      try { v = parseFloat(getComputedStyle(el).zoom); } catch (e) {}
      if (isFinite(v) && v > 0) z *= v;
      el = el.parentElement;
    }
    return z || 1;
  }
  // Callback when available, but the MutationObserver below is the fallback that also
  // works with the earlier paperdoll compatibility patch and the original script.
  // Measurement and assignment are now in the same coordinate space.
  function hvmPlacePaperDollDebuffs(pane) {
    if (!pane || !pane.classList || !pane.classList.contains('hvpd-mm') || !pane.querySelectorAll) return;
    var cards = pane.querySelectorAll(':scope > [id^="mkey_"]');
    for (var i = 0; i < cards.length; i++) {
      var b = cards[i];
      var info = b.querySelector(':scope > .hvpd-mif');
      var db = b.querySelector(':scope > .btm6');
      if (!info || !db || !db.firstElementChild) continue;
      var ir = info.getBoundingClientRect();
      var dr = db.getBoundingClientRect();
      if (ir.width < 1 || ir.height < 1 || dr.width < 1 || dr.height < 1) continue;
      var z = hvmVisualZoom(b);
      if (!isFinite(z) || z <= 0) z = 1;
      var dx = (ir.left - dr.left) / z;
      var dy = (ir.bottom + 2 * z - dr.top) / z;
      if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) continue;
      var left = parseFloat(db.style.left), top = parseFloat(db.style.top);
      if (!isFinite(left)) left = 0;
      if (!isFinite(top)) top = 0;
      db.style.setProperty('left', (Math.round((left + dx) * 10) / 10) + 'px', 'important');
      db.style.setProperty('top', (Math.round((top + dy) * 10) / 10) + 'px', 'important');
    }
  }
  function hvmSyncPaperDollDebuffObserver(pane) {
    if (hvmPaperDollDebuffPane === pane && (hvmPaperDollDebuffObs || !pane || !window.MutationObserver)) return;
    if (hvmPaperDollDebuffObs) { try { hvmPaperDollDebuffObs.disconnect(); } catch (e) {} }
    hvmPaperDollDebuffObs = null;
    hvmPaperDollDebuffPane = pane;
    if (!pane || !window.MutationObserver) return;
    hvmPaperDollDebuffObs = new MutationObserver(function (muts) {
      if (!pane.classList || !pane.classList.contains('hvpd-mm')) return;
      for (var i = 0; i < muts.length; i++) {
        var t = muts[i].target;
        if (!t || t.nodeType !== 1 || !t.classList || !t.classList.contains('btm6')) continue;
        if (t.parentElement && t.parentElement.parentElement === pane) {
          hvmPlacePaperDollDebuffs(pane);
          return;
        }
      }
    });
    hvmPaperDollDebuffObs.observe(pane, { attributes: true, attributeFilter: ['style'], subtree: true });
  }
  function hvmInstallPaperDollDebuffPlacement() {
    if (window.__hvpdAfterMonsterLayout !== hvmPlacePaperDollDebuffs) window.__hvpdAfterMonsterLayout = hvmPlacePaperDollDebuffs;
    hvmSyncPaperDollDebuffObserver(document.getElementById('pane_monster'));
    hvmRefreshPaperDollLayout();
    try { requestAnimationFrame(function () { hvmPlacePaperDollDebuffs(document.getElementById('pane_monster')); }); } catch (e) {}
  }

  // 纸娃娃接管 #pane_monster 时暂停本脚本所有怪物卡片布局，避免压扁拟人图。
  function hvmSyncPaperDollMode() {
    var pane = document.getElementById('pane_monster');
    var on = !!(pane && pane.classList && pane.classList.contains('hvpd-mm'));
    if (document.documentElement.classList.contains('hvm-paperdoll') !== on) {
      document.documentElement.classList.toggle('hvm-paperdoll', on);
      hvmApplyBattleScales();
      hvmRefreshBattleScaleControls();
    }
    if (pane !== hvmPaperDollPane) {
      hvmPaperDollPane = pane;
      if (hvmPaperDollObs) { try { hvmPaperDollObs.disconnect(); } catch (e) {} }
      hvmPaperDollObs = null;
      if (pane && window.MutationObserver) {
        hvmPaperDollObs = new MutationObserver(hvmSyncPaperDollMode);
        hvmPaperDollObs.observe(pane, { attributes: true, attributeFilter: ['class'] });
      }
    }
    hvmSyncPaperDollDebuffObserver(pane);
  }

  function hvmReadJpxState() {
    if (document.getElementById('riddlemaster')) return 'manual';
    if (document.querySelector('#btcp img[src$="finishbattle.png"], img[src$="finishbattle.png"]')) return 'manual';
    var w = document.getElementById('ctrl-widget');
    if (!w) return 'manual';
    var st = w.dataset && w.dataset.battleState;
    if (!st) {
      var card = w.querySelector && w.querySelector('.jpx-widget-card[data-battle-state]');
      if (card && card.dataset) st = card.dataset.battleState;
    }
    if (st) return st;
    try {
      var bg = getComputedStyle(w).backgroundColor || '';
      if (bg.indexOf('255, 255, 85') >= 0) return 'waiting';
      if (bg.indexOf('68, 255, 68') >= 0) return 'auto';
    } catch (e) {}
    return 'manual';
  }
  function hvmIsJpxAuto() {
    var st = hvmReadJpxState();
    return st === 'auto' || st === 'waiting';
  }
  function hvmRefreshManualParts() {
    try { updateFighting(); } catch (e) {}
    try { guardDebuffs(); } catch (e) {}
    try { groupEffectDurations(); } catch (e) {}
    try { if (hvmPatchCards) hvmPatchCards(); } catch (e) {}
    try { if (hvmSyncExpBar) hvmSyncExpBar(); } catch (e) {}
  }
  function hvmSetAutoSlim(on) {
    on = !!on;
    if (on === hvmAutoSlim) return;
    hvmAutoSlim = on;
    window.__hvmAutoSlim = on;
    document.documentElement.classList.toggle('hvm-auto-slim', on);
    if (!on) {
      if (hvmAutoSyncTimer) { clearTimeout(hvmAutoSyncTimer); hvmAutoSyncTimer = null; }
      // 离开 auto（包括 AJAX 换页瞬间的 manual）立即刷新被暂停部分，不做迟滞
      hvmRefreshManualParts();
      hvmQueueSync(true);
    }
  }
  function hvmBindJpxState() {
    var w = document.getElementById('ctrl-widget');
    hvmAdaptJpxScale();
    if (w && w !== hvmJpxWidget) {
      hvmJpxWidget = w;
      if (hvmJpxStateObs) { try { hvmJpxStateObs.disconnect(); } catch (e) {} }
      hvmJpxStateObs = new MutationObserver(function () { hvmSetAutoSlim(hvmIsJpxAuto()); });
      try { hvmJpxStateObs.observe(w, { attributes: true, subtree: true, attributeFilter: ['data-battle-state', 'style', 'class'] }); } catch (e) {}
    }
    hvmSetAutoSlim(hvmIsJpxAuto());
  }
  function hvmMutationsAreLogOnly(muts) {
    if (!muts || !muts.length) return false;
    for (var i = 0; i < muts.length; i++) {
      var t = muts[i].target;
      if (t && t.nodeType !== 1) t = t.parentElement;
      if (!t || !t.closest || !t.closest('#textlog')) return false;
    }
    return true;
  }
  function hvmMutationsAreCountdownOnly(muts) {
    if (!muts || !muts.length) return false;
    for (var i = 0; i < muts.length; i++) {
      var t = muts[i].target;
      if (t && t.nodeType !== 1) t = t.parentElement;
      if (!t || !t.closest || !t.closest('#hvm-encounter, #hvm-re-mirror')) return false;
    }
    return true;
  }

  function hvmSyncNow() {
    hvmLastSyncAt = Date.now();
    hvmSyncPaperDollMode();
    hvmBindJpxState();
    hvmObserveSizes();
    if (document.getElementById('pane_completion')) setupCompletion();
    placeBattleCompletion();
    setupExpBarFix();
    fitPaperDoll();
    setupPaperDollPinch();
    setupRiddleZoom();
    ensureHvutBottom();
    fixHvutConfigFooter();
    setupStaminaIcon();
    updateMailBadge();
    markMailNative();
    promoteOverlays();
    syncOffscreenScroll();
    ensureMonsterSlots();
    fixSkillPanes();
    fixMessageBoxes();
    updateFighting();
    if (!hvmAutoSlim) guardDebuffs();
    groupEffectDurations();
    setupBattleObserver();
    buildBattleNav();
    updateEncounter();
    syncReMirror();
    updatePersonaProxyLabel();
    if (!document.getElementById('hvm-gear-proxy') || !document.getElementById('hvm-persona-proxy')) moveNativeTop();
    if (document.querySelector('.hv-tip')) clampHvTips();
    if (document.getElementById('riddleform') || document.getElementById('riddlemaster')) forceFit();
  }
  function hvmQueueSync(force) {
    if (hvmSyncQueued) return;
    if (hvmAutoSlim && force !== true) {
      var wait = 500 - (Date.now() - hvmLastSyncAt);
      if (wait > 0) {
        if (!hvmAutoSyncTimer) {
          hvmAutoSyncTimer = setTimeout(function () { hvmAutoSyncTimer = null; hvmQueueSync(); }, wait);
        }
        return;
      }
    }
    hvmSyncQueued = true;
    requestAnimationFrame(function () {
      hvmSyncQueued = false;
      hvmSyncNow();
    });
  }
  function hvmStartObservers() {
    hvmDocObs = new MutationObserver(function (muts) {
      if (hvmMutationsAreCountdownOnly(muts)) return;
      if (hvmAutoSlim && hvmMutationsAreLogOnly(muts)) return;
      hvmQueueSync();
    });
    hvmDocObs.observe(document.documentElement, { childList: true, subtree: true });
    if (window.ResizeObserver) {
      hvmSizeObs = new ResizeObserver(hvmQueueSync);
    }
    window.addEventListener('resize', hvmQueueSync, { passive: true });
    window.addEventListener('orientationchange', hvmQueueSync, { passive: true });
  }
  function setupHvutScrollJumpFix() {
    if (window.__hvmHvutScrollJumpFix) return;
    window.__hvmHvutScrollJumpFix = true;
    document.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest && e.target.closest('.hvut-eqp-scroll [data-action="scroll"][data-scroll]');
      if (!btn) return;
      requestAnimationFrame(function () {
        var parent = document.getElementById('equiplist');
        if (!parent) return;
        var value = btn.getAttribute('data-scroll') || '';
        var escaped = value.replace(/["\\]/g, '\\$&');
        var target = parent.querySelector('[data-scroll="' + escaped + '"]');
        if (!target) return;
        var zoom = parent.offsetWidth ? (parent.getBoundingClientRect().width / parent.offsetWidth) : 1;
        if (!isFinite(zoom) || zoom <= 0) zoom = 1;
        var delta = target.getBoundingClientRect().top - parent.getBoundingClientRect().top;
        parent.scrollTop += delta / zoom;
      });
    }, false);
  }
  var hvmInitialized = false;
  function onReady() {
    if (hvmInitialized) return;
    if (!hvmBaseReady) { setTimeout(onReady, 150); return; }
    if (!document.body) return;
    detect();
    readStatus();
    buildShell();
    hvmInitialized = true;
    updateMailBadge();
    hideOriginals();
    ensureHvutBottom();
    placeBattleCompletion();
    setupExpBarFix();
    setupMonsterClickGuard();
    setupPaperDollPinch();
    setupRiddleZoom();
    setupAttrStep();
    applyGlobalZoom(getZoomPct());
    hvmInstallPaperDollDebuffPlacement();
    window.addEventListener('resize', function () { applyGlobalZoom(); });
    moveNativeTop();
    setupStaminaIcon();
    fixAbilitySpecialSlots();
    buildBattleNav();
    setupCompletion();
    setupActionLabels();
    fixSkillPanes();
    ensureMonsterSlots();
    if (page.s === 'Bazaar' && page.ss === 'am') document.documentElement.classList.add('hvm-armory');
    if (page.s === 'Character' && page.ss === 'eq' && /[?&]equip_slot=/.test(location.search)) document.documentElement.classList.add('hvm-eqselect');
    if (page.s === 'Battle' && page.ss === 'iw') document.documentElement.classList.add('hvm-itemworld');
    if (page.s === 'Bazaar' && page.ss === 'ml' && /[?&]slot=\d+/.test(location.search)) document.documentElement.classList.add('hvm-ml-detail');
    setupBattleObserver();
    fixMessageBoxes();
    groupEffectDurations();
    fitPaperDoll();
    forceFit();
    raiseStyle();
    fitVitals();
    fixFloats();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitVitals);
    window.addEventListener('resize', function () { fitVitals(); fixFloats(); });
    window.addEventListener('orientationchange', function () { setTimeout(fitVitals, 300); });
    setTimeout(fitVitals, 500); setTimeout(fitVitals, 1500);
    setTimeout(function () { moveNativeTop(); fixAbilitySpecialSlots(); decorateLockedSlots(); updateFighting(); guardDebuffs(); fitPaperDoll(); raiseStyle(); fixFloats(); forceFit(); }, 800);
    setTimeout(decorateLockedSlots, 2000);
    setTimeout(decorateLockedSlots, 4000);
    setTimeout(function () { moveNativeTop(); fixAbilitySpecialSlots(); updateFighting(); guardDebuffs(); raiseStyle(); fixFloats(); forceFit(); }, 2000);
    setTimeout(function () { moveNativeTop(); fixAbilitySpecialSlots(); raiseStyle(); fixFloats(); forceFit(); }, 4000);
    window.addEventListener('pageshow', function () { forceFit(); setTimeout(forceFit, 150); });
    window.addEventListener('load', function () { forceFit(); setTimeout(forceFit, 150); });
    setupHvutScrollJumpFix();
    if (!window.__hvmReMirrorTimer) window.__hvmReMirrorTimer = setInterval(syncReMirror, 1000);
    hvmStartObservers();
    hvmQueueSync();
    setTimeout(hvmQueueSync, 300);
    setTimeout(hvmQueueSync, 1000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onReady);
  else onReady();
})();

































})();
