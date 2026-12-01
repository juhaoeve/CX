/**
 * farm.js —— 菜地（QQ 农场式）
 *
 * 6 块地，10 种种子（5 种菜 + 5 种花）。
 * 种下后要浇水、施肥、捉虫；成熟了收进仓库，卖钱再买种子。
 * 双方都能照料：你在线时可以自己弄，TA 也会时不时帮你浇一下、捉个虫；
 * 你下线之后，回来时会结算「TA 帮你照料过」的记录。
 */
(function () {
    'use strict';

    const PLOT_N = 6;
    const MAX_PLOTS = 9;
    const EXPAND_STEP = 3;
    const EXPAND_PRICES = { 6: 420 };
    const KEY_NAME = 'farm';
    const START_COINS = 120;

    const CROPS = {
        potato: { name: '土豆', emoji: '🥔', kind: 'veg', price: 12, sell: 28, min: 12 },
        tomato: { name: '西红柿', emoji: '🍅', kind: 'veg', price: 15, sell: 34, min: 14 },
        wheat: { name: '小麦', emoji: '🌾', kind: 'veg', price: 10, sell: 22, min: 10 },
        cabbage: { name: '白菜', emoji: '🥬', kind: 'veg', price: 11, sell: 24, min: 11 },
        carrot: { name: '胡萝卜', emoji: '🥕', kind: 'veg', price: 13, sell: 30, min: 13 },
        sunflower: { name: '向日葵', emoji: '🌻', kind: 'flower', price: 18, sell: 42, min: 16 },
        rose: { name: '玫瑰', emoji: '🌹', kind: 'flower', price: 22, sell: 52, min: 18 },
        tulip: { name: '郁金香', emoji: '🌷', kind: 'flower', price: 20, sell: 46, min: 17 },
        daisy: { name: '雏菊', emoji: '🌼', kind: 'flower', price: 16, sell: 38, min: 15 },
        lavender: { name: '薰衣草', emoji: '🪻', kind: 'flower', price: 19, sell: 44, min: 16 }
    };

    const CFG = {
        bugGapMin: 4,          // 种下多久后可能生虫（分钟）
        bugPenaltyMin: 6,      // 生虫会拖慢多久
        waterMax: 3,
        fertMax: 2,
        waterBoost: 0.16,      // 每次浇水缩短剩余时间的比例
        fertBoost: 0.28,
        taOnlineChance: 0.28,  // 在线时 TA 每轮帮忙的概率
        taOnlineTickMs: 100 * 1000,
        taHarvestChance: 0.45, // 地里有熟的时候，TA 顺手收掉的概率
        offlineStepMs: 15 * 60 * 1000,  // 离线多久算一轮
        offlineChance: 0.55,
        offlineMax: 5
    };

    let S = null;
    let screen = null;
    let timer = null;

    let storeKeyCache = null;

    function storeKey() {
        if (storeKeyCache) return storeKeyCache;
        try {
            if (typeof getStorageKey === 'function') storeKeyCache = getStorageKey(KEY_NAME);
        } catch (e) { }
        return storeKeyCache || 'farm';
    }

    function partnerName() {
        try { return (typeof settings !== 'undefined' && settings.partnerName) || '对方'; }
        catch (e) { return '对方'; }
    }

    function notify(text) {
        if (typeof window.showNotification === 'function') window.showNotification(text, 'info', 2400);
    }

    function sysText(text) {
        try {
            addMessage({
                id: Date.now() + Math.random(),
                sender: null,
                type: 'system',
                text: text,
                timestamp: new Date(),
                status: 'received',
                favorited: false,
                note: null
            });
        } catch (e) { }
    }

    function emptyPlot() {
        return {
            crop: null,
            plantedAt: 0,
            readyAt: 0,
            water: 0,
            fert: 0,
            bugAt: 0,
            bugDone: false,
            bugPenalized: false,
            gathered: 0
        };
    }

    function freshState() {
        return {
            coins: START_COINS,
            plots: Array.from({ length: PLOT_N }, emptyPlot),
            bag: {},
            harvested: {},
            lastSeen: Date.now(),
            log: []
        };
    }

    function load() {
        if (S) return S;
        try {
            const raw = localStorage.getItem(storeKey());
            const parsed = raw ? JSON.parse(raw) : null;
            if (parsed && Array.isArray(parsed.plots) && parsed.plots.length >= PLOT_N && parsed.plots.length <= MAX_PLOTS) {
                S = Object.assign(freshState(), parsed);
                S.plots = S.plots.map(p => Object.assign(emptyPlot(), p));
                S.bag = S.bag || {};
                S.harvested = S.harvested || {};
                S.log = Array.isArray(S.log) ? S.log : [];
                return S;
            }
        } catch (e) { }
        S = freshState();
        return S;
    }

    function save() {
        try { localStorage.setItem(storeKey(), JSON.stringify(S)); } catch (e) { }
    }

    /* ---------- 生长 ---------- */
    function progress(plot, t) {
        if (!plot.crop) return 0;
        const total = plot.readyAt - plot.plantedAt;
        if (total <= 0) return 1;
        return Math.max(0, Math.min(1, (t - plot.plantedAt) / total));
    }

    function isReady(plot, t) {
        return !!plot.crop && t >= plot.readyAt;
    }

    function hasBug(plot, t) {
        return !!plot.crop && !plot.bugDone && !plot.bugPenalized && plot.bugAt > 0 && t >= plot.bugAt && t < plot.readyAt;
    }

    /* 虫一直没抓着，到成熟时间点拖慢一次 */
    function settleBugs() {
        const t = Date.now();
        const hit = [];
        S.plots.forEach((p) => {
            if (!p.crop || p.bugPenalized) return;
            if (p.bugAt > 0 && !p.bugDone && t >= p.readyAt) {
                p.bugPenalized = true;
                p.readyAt = t + CFG.bugPenaltyMin * 60 * 1000;
                hit.push(CROPS[p.crop].name);
            }
        });
        if (hit.length) save();
        return hit;
    }

    function plant(plot, key, t) {
        const c = CROPS[key];
        const grow = c.min * 60 * 1000;
        const bugAt = t + grow * (0.25 + Math.random() * 0.35);
        Object.assign(plot, {
            crop: key,
            plantedAt: t,
            readyAt: t + grow,
            water: 0,
            fert: 0,
            bugAt: bugAt,
            bugDone: false,
            bugPenalized: false,
            gathered: 0
        });
    }

    function shrink(plot, ratio) {
        const t = Date.now();
        const left = Math.max(0, plot.readyAt - t);
        plot.readyAt = t + left * (1 - ratio);
    }

    /* ---------- 操作 ---------- */
    function water(plot, byTa) {
        if (!plot.crop || isReady(plot, Date.now())) return false;
        if (plot.water >= CFG.waterMax) return false;
        plot.water += 1;
        shrink(plot, CFG.waterBoost);
        save();
        return true;
    }

    function fertilize(plot, byTa) {
        if (!plot.crop || isReady(plot, Date.now())) return false;
        if (plot.fert >= CFG.fertMax) return false;
        plot.fert += 1;
        shrink(plot, CFG.fertBoost);
        save();
        return true;
    }

    function killBug(plot) {
        if (!hasBug(plot, Date.now())) return false;
        plot.bugDone = true;
        plot.bugAt = 0;
        save();
        return true;
    }

    function harvest(plot) {
        const t = Date.now();
        if (!isReady(plot, t)) return null;
        const c = CROPS[plot.crop];
        const qty = 1 + (plot.fert > 0 ? 1 : 0) + (plot.water >= 2 ? 1 : 0);
        S.harvested[c.name] = Number(S.harvested[c.name] || 0) + qty;
        Object.assign(plot, emptyPlot());
        save();
        return { crop: c, qty };
    }

    /* ---------- TA 照料 ---------- */
    function needyPlots() {
        const t = Date.now();
        const list = [];
        S.plots.forEach((p, i) => {
            if (!p.crop || isReady(p, t)) return;
            if (hasBug(p, t) && !p.bugDone) list.push({ i, kind: 'bug', pri: 3 });
            else if (p.water < CFG.waterMax) list.push({ i, kind: 'water', pri: p.water === 0 ? 2 : 1 });
            else if (p.fert < CFG.fertMax && Math.random() < 0.4) list.push({ i, kind: 'fert', pri: 0 });
        });
        list.sort((a, b) => b.pri - a.pri);
        return list;
    }

    function taCareOne(silent) {
        const list = needyPlots();
        if (!list.length) return false;
        const target = list[0];
        const p = S.plots[target.i];
        const c = CROPS[p.crop];
        let act = '';
        if (target.kind === 'bug') { killBug(p); act = '捉掉了' + c.name + '上的虫'; }
        else if (target.kind === 'water') { water(p); act = '给' + c.name + '浇了水'; }
        else { fertilize(p); act = '给' + c.name + '施了肥'; }

        const line = `「${partnerName()}」${act}`;
        S.log.unshift({ t: Date.now(), text: line });
        S.log = S.log.slice(0, 20);
        save();
        if (!silent) sysText(line);
        return true;
    }

    function taTick() {
        load();
        // 地里有熟的，他先顺手收一轮；没熟的才去浇水捉虫
        if (readyPlots().length && Math.random() < CFG.taHarvestChance) {
            taHarvestOne(false);
        } else if (Math.random() <= CFG.taOnlineChance) {
            taCareOne(false);
        } else {
            return;
        }
        if (screen && !screen.classList.contains('fm-hidden')) render(true);
    }

    /* 已经能收的地 */
    function readyPlots() {
        const t = Date.now();
        const list = [];
        S.plots.forEach((p, i) => { if (isReady(p, t)) list.push(i); });
        return list;
    }

    /* 他顺手帮你收了，收成照样进你的仓库 */
    function taHarvestOne(silent) {
        const list = readyPlots();
        if (!list.length) return false;
        const i = list[Math.floor(Math.random() * list.length)];
        const r = harvest(S.plots[i]);
        if (!r) return false;
        const line = `「${partnerName()}」帮你收了 ${r.qty} 个${r.crop.name}`;
        S.log.unshift({ t: Date.now(), text: line });
        S.log = S.log.slice(0, 20);
        save();
        if (!silent) {
            sysText(line);
            notify(line);
        }
        return true;
    }

    /* 离线期间 TA 帮忙照料 */
    function settleOffline() {
        const t = Date.now();
        const gap = t - Number(S.lastSeen || t);
        S.lastSeen = t;
        if (gap < CFG.offlineStepMs) { save(); return []; }
        const rounds = Math.min(CFG.offlineMax, Math.floor(gap / CFG.offlineStepMs));
        const done = [];
        for (let i = 0; i < rounds; i++) {
            if (Math.random() > CFG.offlineChance) continue;
            let ok = false;
            if (readyPlots().length && Math.random() < CFG.taHarvestChance) ok = taHarvestOne(true);
            else ok = taCareOne(true);
            if (ok) done.push(S.log[0].text);
        }
        save();
        return done;
    }

    /* ---------- 渲染 ---------- */
    function fmtLeft(ms) {
        if (ms <= 0) return '可收';
        const m = Math.ceil(ms / 60000);
        if (m < 60) return m + ' 分钟';
        return Math.floor(m / 60) + ' 小时 ' + (m % 60) + ' 分';
    }

    function buildShell() {
        if (screen) return screen;
        screen = document.createElement('div');
        screen.id = 'farm-screen';
        screen.className = 'fm-hidden';
        screen.innerHTML = `
            <div class="fm-head">
                <button class="fm-back" id="fm-back"><i class="fas fa-chevron-left"></i></button>
                <div class="fm-title">菜地</div>
                <div class="fm-coins"><i class="fas fa-coins"></i><span id="fm-coins">0</span></div>
            </div>
            <div class="fm-body" id="fm-body">
                <div class="fm-plots" id="fm-plots"></div>
                <div class="fm-tips" id="fm-tips"></div>
            </div>
            <div class="fm-foot">
                <button class="fm-btn" id="fm-shop"><i class="fas fa-seedling"></i> 种子</button>
                <button class="fm-btn" id="fm-expand"><i class="fas fa-vector-square"></i> <span id="fm-expand-txt">扩建</span></button>
                <button class="fm-btn" id="fm-bag"><i class="fas fa-basket-shopping"></i> 仓库</button>
            </div>
            <div class="fm-sheet-mask" id="fm-sheet-mask" style="display:none;">
                <div class="fm-sheet" id="fm-sheet"></div>
            </div>`;
        document.body.appendChild(screen);

        screen.querySelector('#fm-back').addEventListener('click', close);
        screen.querySelector('#fm-shop').addEventListener('click', openShop);
        screen.querySelector('#fm-bag').addEventListener('click', openBag);
        screen.querySelector('#fm-expand').addEventListener('click', expandFarm);
        screen.querySelector('#fm-sheet-mask').addEventListener('click', (e) => {
            if (e.target.id === 'fm-sheet-mask') closeSheet();
        });
        screen.querySelector('#fm-plots').addEventListener('click', (e) => {
            const cell = e.target.closest('[data-plot]');
            if (!cell) return;
            openPlot(Number(cell.dataset.plot));
        });
        return screen;
    }

    function render(quiet) {
        load();
        const docked = settleBugs();
        if (docked.length && !quiet) {
            sysText(`虫没抓着，${docked.join('、')}被啃了一遍，又得等 ${CFG.bugPenaltyMin} 分钟`);
        }
        const t = Date.now();
        if (!screen) return;
        const coinsEl = screen.querySelector('#fm-coins');
        if (coinsEl) coinsEl.textContent = String(Math.floor(S.coins));

        const plotsEl = screen.querySelector('#fm-plots');
        if (plotsEl) {
            const n = S.plots.length;
            const cols = 3;
            const rows = Math.ceil(n / cols);
            const tile = 86, gap = 20;
            const bw = cols * tile + (cols - 1) * gap;
            const bh = rows * tile + (rows - 1) * gap;
            const natural = (bw + bh) * 0.7071;
            const scale = Math.min(1, 290 / natural);
            const fsc = (1 / scale).toFixed(3);
            const cells = S.plots.map((p, i) => {
                if (!p.crop) {
                    return `<button class="fm-plot empty" data-plot="${i}">
                        <span class="fm-soil"></span>
                        <span class="fm-stand">
                            <span class="fm-plot-plus">+</span>
                            <span class="fm-plot-label">空地</span>
                        </span>
                    </button>`;
                }
                const c = CROPS[p.crop];
                const ready = isReady(p, t);
                const bug = hasBug(p, t);
                const pg = Math.round(progress(p, t) * 100);
                const face = ready ? c.emoji : (pg > 45 ? '🌿' : '🌱');
                const flags = [];
                if (bug) flags.push('<i class="fas fa-bug fm-bug"></i>');
                else if (!ready && p.water === 0) flags.push('<i class="fas fa-droplet fm-thirsty"></i>');
                return `<button class="fm-plot${ready ? ' ready' : ''}" data-plot="${i}">
                    <span class="fm-soil"></span>
                    <span class="fm-stand">
                        <span class="fm-plot-face">${face}</span>
                        <span class="fm-bar"><i style="width:${ready ? 100 : pg}%"></i></span>
                        <span class="fm-plot-left">${ready ? '可收' : fmtLeft(p.readyAt - t)}</span>
                    </span>
                    <span class="fm-plot-flags">${flags.join('')}</span>
                </button>`;
            }).join('');
            plotsEl.innerHTML = `<div class="fm-board" style="--cols:${cols};--fs:${scale.toFixed(3)};--fsc:${fsc}">${cells}</div>`;
        }

        const ex = screen.querySelector('#fm-expand-txt');
        if (ex) {
            if (S.plots.length >= MAX_PLOTS) {
                ex.textContent = '已扩到最大';
                screen.querySelector('#fm-expand').classList.add('off');
            } else {
                const price = EXPAND_PRICES[S.plots.length] || 780;
                ex.textContent = `${S.plots.length} → ${S.plots.length + EXPAND_STEP} 块 · ${price}`;
                screen.querySelector('#fm-expand').classList.toggle('off', S.coins < price);
            }
        }

        const tips = screen.querySelector('#fm-tips');
        if (tips) {
            const log = S.log.slice(0, 3);
            tips.innerHTML = log.length
                ? log.map(l => `<div class="fm-tip">${l.text}</div>`).join('')
                : '<div class="fm-tip muted">种下去之后记得浇水、施肥、捉虫。对方也会来帮忙。</div>';
        }
    }

    /* ---------- 弹层 ---------- */
    function sheet(html) {
        const mask = screen.querySelector('#fm-sheet-mask');
        const box = screen.querySelector('#fm-sheet');
        if (!mask || !box) return;
        box.innerHTML = html;
        mask.style.display = 'flex';
    }

    function closeSheet() {
        const mask = screen && screen.querySelector('#fm-sheet-mask');
        if (mask) mask.style.display = 'none';
    }

    /* ---------- 扩建 ---------- */
    function expandFarm() {
        load();
        if (S.plots.length >= MAX_PLOTS) { notify('已经扩到最大了'); return; }
        const price = EXPAND_PRICES[S.plots.length] || 780;
        if (S.coins < price) { notify('金币不够，扩建要 ' + price + ' 币'); return; }
        S.coins -= price;
        for (let i = 0; i < EXPAND_STEP; i++) S.plots.push(emptyPlot());
        S.log.unshift({ t: Date.now(), text: `你花 ${price} 币把菜地扩到了 ${S.plots.length} 块` });
        S.log = S.log.slice(0, 20);
        save();
        notify(`菜地扩到 ${S.plots.length} 块了`);
        sysText(`你把菜地扩到了 ${S.plots.length} 块`);
        render();
    }

    function openShop() {
        load();
        const items = Object.keys(CROPS).map(k => {
            const c = CROPS[k];
            const own = Number(S.bag[k] || 0);
            return `<button class="fm-seed" data-seed="${k}">
                <span class="fm-seed-emoji">${c.emoji}</span>
                <span class="fm-seed-main">
                    <b>${c.name}</b>
                    <em>${c.min} 分钟 · 卖 ${c.sell} 币${own ? ' · 有 ' + own + ' 包' : ''}</em>
                </span>
                <span class="fm-seed-price">${c.price}</span>
            </button>`;
        }).join('');
        sheet(`
            <div class="fm-sheet-head">
                <b>种子铺</b>
                <span>金币 ${Math.floor(S.coins)}</span>
            </div>
            <div class="fm-sheet-list">${items}</div>
            <button class="fm-sheet-close" data-close="1">关闭</button>
        `);
        const box = screen.querySelector('#fm-sheet');
        box.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeSheet));
        box.querySelectorAll('[data-seed]').forEach(b => {
            b.addEventListener('click', () => {
                const k = b.dataset.seed;
                const c = CROPS[k];
                if (S.coins < c.price) { notify('金币不够了，先卖点东西'); return; }
                S.coins -= c.price;
                S.bag[k] = Number(S.bag[k] || 0) + 1;
                save();
                notify('买到 1 包' + c.name);
                openShop();
                render();
            });
        });
    }

    function openBag() {
        load();
        const keys = Object.keys(S.harvested).filter(k => Number(S.harvested[k]) > 0);
        let total = 0;
        keys.forEach(k => { total += Number(S.harvested[k]) * sellOf(k); });
        const rows = keys.length ? keys.map(k => {
            const c = cropByName(k);
            return `<div class="fm-bag-row">
                <span>${c ? c.emoji : '🌱'} ${k}</span>
                <span>×${S.harvested[k]}</span>
            </div>`;
        }).join('') : '<div class="fm-tip muted">仓库还是空的，先去收点东西。</div>';
        sheet(`
            <div class="fm-sheet-head">
                <b>仓库</b>
                <span>金币 ${Math.floor(S.coins)}</span>
            </div>
            <div class="fm-bag-list">${rows}</div>
            <button class="fm-sheet-main" id="fm-sell" ${total > 0 ? '' : 'disabled'}>全部卖出 · ${total} 币</button>
            <button class="fm-sheet-close" data-close="1">关闭</button>
        `);
        const box = screen.querySelector('#fm-sheet');
        box.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeSheet));
        const sell = box.querySelector('#fm-sell');
        if (sell) {
            sell.addEventListener('click', () => {
                if (total <= 0) return;
                S.coins += total;
                S.harvested = {};
                save();
                notify('卖出去了，赚了 ' + total + ' 币');
                closeSheet();
                render();
            });
        }
    }

    function cropByName(name) {
        return Object.keys(CROPS).map(k => CROPS[k]).find(c => c.name === name) || null;
    }

    function sellOf(name) {
        const c = cropByName(name);
        return c ? c.sell : 10;
    }

    function openPlot(i) {
        load();
        const p = S.plots[i];
        if (!p) return;
        const t = Date.now();

        if (!p.crop) {
            const seeds = Object.keys(S.bag).filter(k => Number(S.bag[k]) > 0);
            const list = seeds.length ? seeds.map(k => {
                const c = CROPS[k];
                return `<button class="fm-seed" data-plant="${k}">
                    <span class="fm-seed-emoji">${c.emoji}</span>
                    <span class="fm-seed-main"><b>${c.name}</b><em>${c.min} 分钟 · 剩 ${S.bag[k]} 包</em></span>
                </button>`;
            }).join('') : '<div class="fm-tip muted">还没有种子，先去「种子」买几包。</div>';
            sheet(`
                <div class="fm-sheet-head"><b>这块地种点什么</b></div>
                <div class="fm-sheet-list">${list}</div>
                <button class="fm-sheet-close" data-close="1">关闭</button>
            `);
            bindSheetBtns();
            const box = screen.querySelector('#fm-sheet');
            box.querySelectorAll('[data-plant]').forEach(b => {
                b.addEventListener('click', () => {
                    const k = b.dataset.plant;
                    if (!Number(S.bag[k])) return;
                    S.bag[k] = Number(S.bag[k]) - 1;
                    if (S.bag[k] <= 0) delete S.bag[k];
                    plant(p, k, Date.now());
                    save();
                    closeSheet();
                    render();
                    notify('种下了' + CROPS[k].name);
                });
            });
            return;
        }

        const c = CROPS[p.crop];
        const ready = isReady(p, t);
        const bug = hasBug(p, t);
        const canWater = !ready && p.water < CFG.waterMax;
        const canFert = !ready && p.fert < CFG.fertMax;

        sheet(`
            <div class="fm-sheet-head"><b>${c.emoji} ${c.name}</b><span>${ready ? '成熟了' : '还有 ' + fmtLeft(p.readyAt - t)}</span></div>
            <div class="fm-detail">
                <div class="fm-detail-row"><span>浇水</span><b>${p.water} / ${CFG.waterMax}</b></div>
                <div class="fm-detail-row"><span>施肥</span><b>${p.fert} / ${CFG.fertMax}</b></div>
                <div class="fm-detail-row"><span>虫子</span><b>${bug ? '有虫，快捉' : '没有'}</b></div>
            </div>
            <div class="fm-actions">
                ${ready
                ? '<button class="fm-sheet-main" data-act="harvest">收获</button>'
                : `<button class="fm-act${canWater ? '' : ' off'}" data-act="water">浇水${canWater ? '' : '（够了）'}</button>
                       <button class="fm-act${canFert ? '' : ' off'}" data-act="fert">施肥${canFert ? '' : '（够了）'}</button>
                       <button class="fm-act${bug ? '' : ' off'}" data-act="bug">捉虫${bug ? '' : '（没虫）'}</button>`}
            </div>
            <button class="fm-sheet-warn" data-act="dig">铲掉重种</button>
            <button class="fm-sheet-close" data-close="1">关闭</button>
        `);
        bindSheetBtns();

        const box = screen.querySelector('#fm-sheet');
        box.querySelectorAll('[data-act]').forEach(b => {
            b.addEventListener('click', () => {
                const act = b.dataset.act;
                if (act === 'water') {
                    if (!water(p)) { notify('这块地不用再浇了'); return; }
                } else if (act === 'fert') {
                    if (!fertilize(p)) { notify('肥上够了'); return; }
                } else if (act === 'bug') {
                    if (!killBug(p)) { notify('这块地没虫'); return; }
                    sysText('你捉掉了' + c.name + '上的虫');
                } else if (act === 'harvest') {
                    const r = harvest(p);
                    if (r) {
                        notify('收了 ' + r.qty + ' 个' + r.crop.name);
                        sysText(`你收了 ${r.qty} 个${r.crop.name}`);
                    }
                    closeSheet();
                    render();
                    return;
                } else if (act === 'dig') {
                    Object.assign(p, emptyPlot());
                    save();
                    closeSheet();
                    render();
                    return;
                }
                save();
                closeSheet();
                render();
                if (S.plots[i] && S.plots[i].crop) openPlot(i);
            });
        });
    }

    function bindSheetBtns() {
        const box = screen.querySelector('#fm-sheet');
        box.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeSheet));
    }

    /* ---------- 开关 ---------- */
    function open() {
        load();
        buildShell();
        const done = settleOffline();
        render();
        screen.classList.remove('fm-hidden');
        if (done.length) {
            setTimeout(() => {
                sysText('你不在的时候，「' + partnerName() + '」帮你' + done.slice(0, 2).map(t => t.replace(/「[^」]*」/, '')).join('，'));
                notify('「' + partnerName() + '」帮你照料了菜地');
                render();
            }, 600);
        }
        return true;
    }

    function close() {
        if (!screen) return;
        closeSheet();
        screen.classList.add('fm-hidden');
        load().lastSeen = Date.now();
        save();
    }

    function boot() {
        setTimeout(() => {
            try { load(); } catch (e) { }
        }, 1500);
        setInterval(taTick, CFG.taOnlineTickMs);
        // 每秒刷新一次画面（只在菜地开着时）
        timer = setInterval(() => {
            if (screen && !screen.classList.contains('fm-hidden')) render(true);
        }, 1000);
        window.addEventListener('beforeunload', () => {
            try { if (S) { S.lastSeen = Date.now(); save(); } } catch (e) { }
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    window.Farm = {
        open,
        close,
        taHarvest: () => taHarvestOne(false),
        get state() { return load(); }
    };
})();
