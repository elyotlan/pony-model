// ==UserScript==
// @name         HV Stamina Range
// @namespace    hentaiverse
// @version      0.2.10
// @description  估算当前精力的数值范围；重置时可手动填写小数上下限，留空使用默认范围
// @author       szu
// @match        *://*.hentaiverse.org/*
// @exclude      *://hentaiverse.org/*equip/*
// @exclude      *://alt.hentaiverse.org/*equip/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @downloadURL  https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/HV-Stamina-Range.user.js
// @updateURL    https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/HV-Stamina-Range.user.js
// ==/UserScript==

/*一些说明：
1.脚本会自动根据当前主页的精力数值和通关的关卡来进行数值估算，基本上安装之后就不用管。
2.因小马题错太多导致精力消耗速度加倍的话，这脚本无法进行有效的估算，这脚本只适用正常消耗倍率。
3.在关卡中使用能量饮料或咖啡糖，导致每层消耗精力改变的话，会导致估算发生严重的错算，请清除数据，重新计算。
  (尽管从可行性而言，可以实时监控关卡中每个操作来避免上述情况，但实在是浪费性能。)
4.因数据是保存在浏览器中，所以任何跨设备的消耗精力的行为，都会导致估算出错。
5.如果觉得范围有问题，可以点击删除按钮，会清除数据，重新计算。
6.这脚本能做到的只是估算，尽管已经尽可能的降低误差，但与实际情况可能仍存在出入，请谅解。

更新说明：
0.2.2: 范围只有0.02时，只显示最大值。最大值大于等于60时，显示为蓝色粗体
0.2.3~5: 修bug
0.2.6: 当页面上的精力不在推算的范围中时，不再直接重置，而是显示为红色
       重置数据的点击次数从原来的"点击控件7次"改为"删除按钮"
       优化代码结构
0.2.7: 点击精力控件，可以播报一些可能有用的信息。
0.2.8: 修BUG
 0.2.9: 重置改为弹窗填写上下限（留空默认 stamina~stamina+0.99）；基数变化时按取消处理，只刷新不改旧数据
 0.2.10: 恢复 DOMContentLoaded 监听，修复 JPX AJAX 战斗后续回合不触发 main 的回归
*/
(function () {
    'use strict';
    // 可设置战斗中精力范围控件的坐标
    const battleX = 676, battleY = 2;
    // 可设置控件的字体大小
    const fontSize = 10;

    const debug = 0;

    const href = window.location.href;
    const isISK = href.includes('isekai');
    let time_now = new Date().getTime();
    const theDate = Math.floor(time_now / 86400000);
    let dataObj = GM_getValue(isISK ? 'stamina_ISK' : 'stamina');
    // 检查记录数据
    if (!dataObj || (dataObj.ver || 0) < 26) dataObj = { lastUpdateTime: time_now, roundsPassMin: 0, roundsPassMax: 0, ver: '28' };
    else if (debug) toast(JSON.stringify(dataObj));
    // 从上次更新数据到现在经过的小时数，即自然恢复的精力数量
    // 战斗过程中精力不恢复，所以 hours 只需在页面加载时计算一次
    // 回到主页后页面会重新加载，hours 会重新计算
    let hours = (time_now - dataObj.lastUpdateTime) / 3600000;
    // 不同世界的每Round基础消耗精力
    const spr = (isISK ? 0.04 : 0.02);
    const RESET_OVERRIDE_KEY = isISK ? 'stamina_ISK_reset_override' : 'stamina_reset_override';

    init();

    function init() {
        // 必须始终监听：JPX 的 AJAX 换页/重建会派发合成 DOMContentLoaded，
        // 原版靠它继续累加战斗回合；Tampermonkey document-idle 下也不能省略。
        document.addEventListener('DOMContentLoaded', main);
        if (document.readyState !== 'loading') main();
    }

    function main() {
        const textlog = document.getElementById('textlog')
        let result;
        if (textlog) result = calculateInBattle(textlog);
        else result = calculateInHome();
        if (result) {
            saveData();
            if (!textlog) showRange(round(dataObj.min, 2), round(dataObj.max, 2));
            else showRange(round(dataObj.min - (dataObj.roundsPassMin - dataObj.lastRoundMin) * spr, 2), round(dataObj.max - (dataObj.roundsPassMax - dataObj.lastRoundMax) * spr, 2));
        }
    }

    function calculateInBattle(textlog) {
        try {
            if (dataObj.min === undefined) return false;
            textlog = textlog.firstChild.innerText;
            if (!textlog) {
                toast('错误: 未能获取textlog文本', '#f00');
                return false;
            } //从textlog中提取战斗中的关卡进度
            const mark = textlog.slice(-23);
            //将怪物A的信息作为IW的标记，避免因为返回操作导致的重复计算
            const IWMark = textlog.slice(textlog.indexOf('Spawned Monster A'));
            //刚进入战斗的瞬间，记录其时间点的精力上下限
            if (!dataObj.roundsPassMin) {
                //在GF中，会先扣除1精力作为门票
                if (textlog.includes(' 1 / 1000')) {
                    dataObj.min--;
                    dataObj.max--;
                }
                dataObj.min += hours;
                dataObj.max += hours;
                dataObj.lastUpdateTime = time_now;
            }
            if (textlog.includes('Initializing Item World')) {
                //在IW中，精力的计算比较特殊
                if (!dataObj.roundsPassMin && dataObj.IWMark != IWMark) {
                    const match = textlog.match(/Initializing Item World \(Round 1 \/ (\d+)\) .../);
                    if (match) {
                        const lastRound = Number(match[1]);
                        const cost = round(lastRound * spr * (dataObj.min >= 60 ? 1.5 : 1), 1);
                        dataObj.roundsPassMax = (dataObj.roundsPassMin = cost / spr);
                        dataObj.IWMark = IWMark;
                    } else {
                        toast('错误: 未能获取Last Round', '#f00');
                        return false;
                    }
                }
            } else if (mark != dataObj.mark && textlog.includes('Spawned Monster A: MID')) {
                //当前精力 - 当前消耗 >= 60 时，每Round按1.5算；否则按1算
                //同时会重新记录最后Round的消耗量
                if (dataObj.min - dataObj.roundsPassMin * spr >= 60) dataObj.roundsPassMin += (dataObj.lastRoundMin = 1.5);
                else dataObj.roundsPassMin += (dataObj.lastRoundMin = 1);
                if (dataObj.max - dataObj.roundsPassMax * spr >= 60) dataObj.roundsPassMax += (dataObj.lastRoundMax = 1.5);
                else dataObj.roundsPassMax += (dataObj.lastRoundMax = 1);
                dataObj.mark = mark;
                if (debug) toast(mark);
            }
            return true;
        } catch (e) {
            toast(e, '#f00');
        }
    }

    function calculateInHome() {
        let staminaElem = document.getElementById('stamina_readout');
        let [, stamina] = staminaElem.innerText.match(/\S+ (\d+)/) || [];
        if (stamina === undefined) return false;
        stamina = Number(stamina);
        if (consumePendingReset(stamina)) {
            dataObj.lastUpdateTime = time_now;
            return true;
        }
        if (dataObj.min === undefined || dataObj.min === null || stamina === 99) resetData(stamina);
        else {
            if (debug) toast(['calculateInHome前: ', dataObj.min, dataObj.max]);
            if (dataObj.roundsPassMin > 0) {
                //因最后一层不消耗精力，所以计算时需要用总层数减去最后一层，才是正确的精力消耗
                dataObj.max -= ((dataObj.roundsPassMax - dataObj.lastRoundMax) * spr);
                const cost = (dataObj.roundsPassMin - dataObj.lastRoundMin) * spr;
                dataObj.min -= cost;
                if (!dataObj.date || dataObj.date != theDate) {
                    dataObj.cost = cost;
                    dataObj.date = theDate;
                } else dataObj.cost = round(dataObj.cost + cost, 2);
            } //非战斗界面下，使用的咖啡糖或能量饮料时，对记录进行修正
            for (let i = 0, arr = [dataObj.min, dataObj.max]; i < 2; i++) {
                const restore = stamina - Math.floor(arr[i] + hours);
                if (restore % 5 == 0 && restore > 0) {
                    dataObj.min += restore;
                    dataObj.max += restore;
                    break;
                }
            } //重置消耗记录
            dataObj.roundsPassMin = (dataObj.roundsPassMax = 0);
            dataObj.lastRoundMin = (dataObj.lastRoundMax = 0);
            //确保小的就是小的，大的就是大的
            const min = Math.min(dataObj.min, dataObj.max) + hours, max = Math.max(dataObj.min, dataObj.max) + hours;
            //精力的范围必定是stamina~stamina+0.99，当计算的精力不在此范围时，则表示精力消耗异常，允许误差为+-0.02
            if (round(min, 2) > stamina + 0.99 + 0.02 || round(max, 2) < stamina - 0.02) {
                dataObj.min = round(min, 5);
                dataObj.max = round(max, 5);
                dataObj.outOfRange = true;
            } else {
                dataObj.max = round(Math.max(Math.min(stamina + 0.99, max), stamina), 5);
                dataObj.min = round(Math.max(stamina, min), 5);
                dataObj.outOfRange = false;
            }
            if (debug) toast(['calculateInHome后: ', dataObj.min, dataObj.max]);
        }
        
        dataObj.lastUpdateTime = time_now;
        return true;
    }

    function resetData(stamina) {
        time_now -= (time_now % 60000);
        hours = 0;
        dataObj.min = stamina;
        dataObj.max = stamina + 0.99;
        toast('记录刷新的时间点：' + time_now);
    }

    function saveData() {
        GM_setValue((isISK ? 'stamina_ISK' : 'stamina'), dataObj);
    }

    function fmt2(n) {
        return Number(n).toFixed(2);
    }

    function getStaminaBase() {
        let el = document.getElementById('stamina_readout');
        let m = el && el.innerText ? el.innerText.match(/\S+ (\d+)/) : null;
        if (m) return Number(m[1]);
        if (dataObj && isFinite(dataObj.max)) return Math.floor(Number(dataObj.max));
        if (dataObj && isFinite(dataObj.min)) return Math.floor(Number(dataObj.min));
        return null;
    }

    function consumePendingReset(stamina) {
        let pending = GM_getValue(RESET_OVERRIDE_KEY);
        if (!pending) return false;
        GM_deleteValue(RESET_OVERRIDE_KEY);
        if (Number(pending.base) !== Number(stamina)) return false;
        let base = Number(stamina);
        let lo = Number(pending.min), hi = Number(pending.max);
        if (!isFinite(lo) || !isFinite(hi) || lo > hi || lo < base - 1e-9 || hi > base + 0.99 + 1e-9) return false;
        time_now -= (time_now % 60000);
        hours = 0;
        dataObj = {
            lastUpdateTime: time_now,
            roundsPassMin: 0,
            roundsPassMax: 0,
            ver: '28',
            min: round(lo, 5),
            max: round(hi, 5),
            outOfRange: false
        };
        toast('记录刷新的时间点：' + time_now);
        return true;
    }

    function closeResetDialog() {
        let el = document.getElementById('stamina-reset-dialog');
        if (el) el.remove();
    }

    function openResetDialog() {
        closeResetDialog();
        let base = getStaminaBase();
        if (base === null || !isFinite(base)) {
            toast('无法读取当前精力，请回到主页再重置', '#f00');
            return;
        }
        let defLo = fmt2(base), defHi = fmt2(base + 0.99);
        let mask = document.createElement('div');
        mask.id = 'stamina-reset-dialog';
        mask.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483000;background:rgba(0,0,0,.42);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;';
        mask.innerHTML = '<div style="width:min(94vw,360px);background:#FBF8EC;color:#5C0D11;border:2px solid #5C0D11;border-radius:10px;box-shadow:0 8px 28px rgba(0,0,0,.45);padding:14px;font:13px/1.5 Verdana,\'Microsoft YaHei\',sans-serif;box-sizing:border-box;">' +
            '<div style="font-weight:700;font-size:16px;margin-bottom:6px;">重置精力范围</div>' +
            '<div style="margin-bottom:8px;">当前整数基数：<b>' + base + '</b></div>' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
            '<label style="flex:1 1 120px;">下限<input id="stamina-reset-min" type="text" inputmode="decimal" autocomplete="off" placeholder="' + defLo + '" style="width:100%;box-sizing:border-box;margin-top:3px;padding:6px 8px;font:15px Verdana,sans-serif;border:1px solid #B9A98F;border-radius:6px;background:#fff;color:#333;"></label>' +
            '<span style="padding-top:16px;">~</span>' +
            '<label style="flex:1 1 120px;">上限<input id="stamina-reset-max" type="text" inputmode="decimal" autocomplete="off" placeholder="' + defHi + '" style="width:100%;box-sizing:border-box;margin-top:3px;padding:6px 8px;font:15px Verdana,sans-serif;border:1px solid #B9A98F;border-radius:6px;background:#fff;color:#333;"></label>' +
            '</div>' +
            '<div style="color:#7a6a58;margin:8px 0 4px;font-size:12px;">留空使用默认 ' + defLo + '~' + defHi + '；可填如 ' + fmt2(base + 0.80) + '~' + fmt2(base + 0.90) + ' 的两位小数</div>' +
            '<div id="stamina-reset-err" style="color:#c00;min-height:18px;font-size:12px;"></div>' +
            '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px;">' +
            '<button id="stamina-reset-cancel" type="button" style="padding:6px 14px;border:1px solid #8a7a66;border-radius:6px;background:#eee;color:#333;">取消</button>' +
            '<button id="stamina-reset-ok" type="button" style="padding:6px 14px;border:1px solid #5C0D11;border-radius:6px;background:#5C0D11;color:#fff;">确定并重置</button>' +
            '</div></div>';
        document.body.appendChild(mask);
        let loInput = mask.querySelector('#stamina-reset-min');
        let hiInput = mask.querySelector('#stamina-reset-max');
        let err = mask.querySelector('#stamina-reset-err');
        let okBtn = mask.querySelector('#stamina-reset-ok');
        let cancelBtn = mask.querySelector('#stamina-reset-cancel');
        function fail(msg) { err.textContent = msg; return false; }
        function submit() {
            let loRaw = (loInput.value || '').trim();
            let hiRaw = (hiInput.value || '').trim();
            let re = /^\d+(\.\d{1,2})?$/;
            if (loRaw && !re.test(loRaw)) return fail('下限格式不正确（最多两位小数）');
            if (hiRaw && !re.test(hiRaw)) return fail('上限格式不正确（最多两位小数）');
            let lo = loRaw ? Number(loRaw) : base;
            let hi = hiRaw ? Number(hiRaw) : round(base + 0.99, 2);
            if (lo < base - 1e-9 || hi > base + 0.99 + 1e-9) return fail('范围必须在 ' + fmt2(base) + '~' + fmt2(base + 0.99) + ' 内');
            if (lo > hi + 1e-9) return fail('下限不能大于上限');
            lo = round(lo, 2); hi = round(hi, 2);
            GM_setValue(RESET_OVERRIDE_KEY, { base: base, min: lo, max: hi, at: Date.now() });
            closeResetDialog();
            // 不提前删除旧数据；刷新后由 consumePendingReset 校验基数
            setTimeout(function () { window.location.href = window.location.href; }, 100);
        }
        okBtn.addEventListener('click', submit);
        cancelBtn.addEventListener('click', function (e) { e.stopPropagation(); closeResetDialog(); });
        mask.addEventListener('click', function (e) { if (e.target === mask) closeResetDialog(); });
        mask.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') { e.preventDefault(); closeResetDialog(); }
            else if (e.key === 'Enter') { e.preventDefault(); submit(); }
        });
        loInput.focus();
    }

    function showRange(min, max) {
        let staminaRange = document.getElementById('stamina_range');
        if (staminaRange) staminaRange.remove();
        staminaRange = document.createElement('div');
        staminaRange.id = 'stamina_range';
        //当精力范围大于0.02时，显示上下限，取0.021是因为小数有精度问题
        if (max - min > 0.021) staminaRange.innerHTML = '<span>&nbsp;' + fmt2(min) + '~' + fmt2(max) + '&nbsp;</span>';
        else staminaRange.innerHTML = '<span>&nbsp;' + fmt2(max) + '&nbsp;</span>';
        staminaRange.style.cssText = `border: 1px outset #B3B0A1; border-radius: 8px; display: flex; align-items: center; font-size: ${fontSize}px; z-index: 999; width: auto;`
        if (dataObj.outOfRange) staminaRange.style.cssText += `font-weight: bold; color: red;`
        else if (max >= 60) staminaRange.style.cssText += `font-weight: bold; color: blue;`
        staminaRange.addEventListener('click', () => {
            const time = new Date().getTime();
            const hoursLeftUntilUTC = round((86400000 - time % 86400000) / 3600000, 2);
            toast('今天已消耗精力: ' + (dataObj.cost || 0));
            toast('下个黎明事件时，精力将恢复到: ' + round(min + hoursLeftUntilUTC, 2));
        })
        staminaRange.addEventListener('mouseenter', () => {
            staminaRange.style.background = '#D3D0C1';
            let button = document.createElement('button');
            button.id = 'deleteButton';
            button.innerText = '🗑';
            button.addEventListener('click', function (e) { e.stopPropagation(); openResetDialog(); });
            staminaRange.appendChild(button);
        })
        staminaRange.addEventListener('mouseleave', () => {
            staminaRange.style.background = '';
            let button = document.getElementById('deleteButton');
            if (button) button.remove();
        })
        let navbar = document.getElementById('hvut-top') || document.getElementById('navbar');
        if (navbar) {
            for (let child of navbar.children) {
                if (child.innerHTML === '') child.remove();
                if (child.innerText.includes('Lv') || child.innerText.includes('等级')) { navbar.insertBefore(staminaRange, child); break; }
            }
        } else {
            staminaRange.style.cssText += `position: absolute; left: ${battleX}px; top: ${battleY}px;`
            document.body.appendChild(staminaRange);
        }
    }

    function round(num, digits) {
        const dig = Math.pow(10, digits);
        return Math.round(num * dig) / dig;
    }

    function toast(text, color) {
        let toastElem = document.getElementById('toastPane');
        if (!toastElem) {
            toastElem = document.createElement('div');
            toastElem.id = 'toastPane';
            toastElem.style.cssText = 'border:1px solid #5C0D11; background: #E3E0D1; max-height:360px; overflow-y:auto';
            let cleanButton = document.createElement('button');
            cleanButton.innerText = '🗑';
            cleanButton.addEventListener('click', function () {
                toastElem.innerHTML = '';
                cleanButton.style.opacity = "0.5";
            });
            let parent = document.createElement('div');
            parent.style.cssText = 'display:flex; flex-wrap:nowrap; position:absolute; left:0px; top:720px';
            parent.appendChild(toastElem);
            parent.appendChild(cleanButton);
            document.body.appendChild(parent);
            cleanButton.style.height = parent.offsetHeight + 'px';
        }
        let elem = document.createElement('div');
        elem.innerHTML = text;
        elem.style.cssText = `color:${(color || '#000')};border-bottom:1px dashed #888;text-align:right;`;
        toastElem.appendChild(elem);
    }
})();