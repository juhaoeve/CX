/**
 * farm.js —— 农场（菜地 / 鱼塘 / 牧场）
 *
 * 菜地：4 大块，每块 5×5 = 25 个格子，从第一块开始开垦。
 * 鱼塘：4 个塘，每塘 5 条鱼。
 * 牧场：两个谷仓 —— 禽舍（鸡 / 鸭 / 鹅，6 位）、畜舍（牛 / 羊 / 猪，6 位），要喂饲料。
 * 全部等距 3D 视角，可缩放、可拖动。
 */
(function () {
    'use strict';

    const KEY_NAME = 'farm';
    const START_COINS = 120;
    const START_FEED = 4;

    const BLOCK_N = 4;
    const CELLS = 25;
    const POND_N = 4;
    const FISH_PER = 5;
    const SLOTS_PER_BARN = 6;

    const BLOCK_PRICE = [0, 800, 2200, 4800];
    const POND_PRICE = [0, 1000, 2600, 5600];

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

    const FISH = {
        crucian: { name: '鲫鱼', price: 60, sell: 150, min: 8, c1: '#b9d6e2', c2: '#6f97ab', fin: '#8fb5c6' },
        carp: { name: '鲤鱼', price: 90, sell: 210, min: 10, c1: '#e8b489', c2: '#c07a4c', fin: '#d99a67' },
        grass: { name: '草鱼', price: 120, sell: 280, min: 12, c1: '#cfd4b0', c2: '#8f9868', fin: '#aab183' },
        koi: { name: '锦鲤', price: 200, sell: 520, min: 16, c1: '#f4d0b6', c2: '#e0745a', fin: '#efa88d' },
        bass: { name: '鲈鱼', price: 160, sell: 380, min: 14, c1: '#cdd8dd', c2: '#7c8f99', fin: '#a6b6bf' }
    };

    const ANIMALS = {
        chicken: { name: '鸡', barn: 'poultry', price: 120, min: 10, need: 3, product: '鸡蛋', psell: 70, c1: '#fffdf6', c2: '#e2d3b8', acc: '#d9584f' },
        duck: { name: '鸭', barn: 'poultry', price: 140, min: 11, need: 3, product: '鸭蛋', psell: 80, c1: '#fbf5e4', c2: '#ddcfa6', acc: '#e0a13c' },
        goose: { name: '鹅', barn: 'poultry', price: 200, min: 13, need: 3, product: '鹅蛋', psell: 110, c1: '#ffffff', c2: '#e6e2d6', acc: '#e08b34' },
        cow: { name: '牛', barn: 'livestock', price: 420, min: 20, need: 4, product: '牛奶', psell: 260, c1: '#fbf7f0', c2: '#d9cdbd', acc: '#4a4038' },
        sheep: { name: '羊', barn: 'livestock', price: 380, min: 18, need: 3, product: '羊毛', psell: 220, c1: '#fdfaf3', c2: '#ded4c3', acc: '#6b5a4a' },
        pig: { name: '猪', barn: 'livestock', price: 460, min: 22, need: 4, product: '猪肉', psell: 300, c1: '#f6cfc6', c2: '#d99a8e', acc: '#c9786a' }
    };

    const CFG = {
        bugGapMin: 4,
        bugPenaltyMin: 6,
        waterMax: 3,
        fertMax: 2,
        waterBoost: 0.16,
        fertBoost: 0.28,
        feedBoost: 0.15,
        feedPrice: 8,
        /* 鱼和牲口的照料：撒饵 / 换水 / 添水 / 刷毛 */
        fishBaitMax: 3,
        fishBaitBoost: 0.14,
        fishWaterMax: 2,
        fishWaterBoost: 0.18,
        petWaterMax: 3,
        petWaterBoost: 0.10,
        petBrushMax: 2,
        petBrushBoost: 0.14,
        taOnlineChance: 0.28,
        taOnlineTickMs: 100 * 1000,
        taHarvestChance: 0.45,
        taCatchChance: 0.35,
        taCollectChance: 0.35,
        taBuyChance: 0.22,
        taAskChance: 0.30,
        askCooldown: 7 * 60 * 1000,
        hisPlantChance: 0.7,
        hisHarvestChance: 0.5,
        offlineStepMs: 15 * 60 * 1000,
        offlineChance: 0.55,
        offlineMax: 5
    };
    if (window.BindProb) window.BindProb(CFG, {
        taOnlineChance: 'farmOnline',
        taHarvestChance: 'farmHarvest',
        taCatchChance: 'farmCatchFish',
        taCollectChance: 'farmCollectPet',
        taBuyChance: 'farmBuy',
        taAskChance: 'farmAsk',
        hisPlantChance: 'farmPlant',
        offlineChance: 'farmOffline'
    });

    let S = null;
    let screen = null;
    let _saveWarned = false;
    let _idbPending = false;
    let _hydrating = false;
    let _pendingSave = false;

    function storeKey() {
        try {
            /* 农场是所有梦角共用的，不再按会话隔离 */
            if (window.CxShared) return CxShared.adopt(KEY_NAME);
        } catch (e) { }
        try {
            if (typeof getStorageKey === 'function') return getStorageKey(KEY_NAME);
        } catch (e) { }
        return null;
    }

    function partnerName() {
        try { return (typeof settings !== 'undefined' && settings.partnerName) || '对方'; }
        catch (e) { return '对方'; }
    }

    /* 农场共用：这次动手的是聊天列表里的谁 */
    let actingName = '';
    function who() { return actingName || partnerName(); }
    function pickHelper() {
        actingName = '';
        try {
            if (window.CxShared) {
                const list = CxShared.snapshot();
                const pool = list.length ? list : [];
                if (pool.length) actingName = (pool[Math.floor(Math.random() * pool.length)] || {}).name || '';
            }
        } catch (e) { }
        return who();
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

    /* ---------- 数据 ---------- */
    function emptyCell() {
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

    function emptyFish() { return { kind: null, at: 0, readyAt: 0, bait: 0, water: 0 }; }
    function emptySlot() { return { kind: null, at: 0, readyAt: 0, fed: 0, rounds: 0, water: 0, brush: 0 }; }

    function freshState() {
        return {
            coins: START_COINS,
            feed: START_FEED,
            blocks: Array.from({ length: BLOCK_N }, (_, i) => ({
                unlocked: i === 0,
                cells: Array.from({ length: CELLS }, emptyCell)
            })),
            ponds: Array.from({ length: POND_N }, (_, i) => ({
                unlocked: i === 0,
                fish: Array.from({ length: FISH_PER }, emptyFish)
            })),
            barns: [
                { key: 'poultry', slots: Array.from({ length: SLOTS_PER_BARN }, emptySlot) },
                { key: 'livestock', slots: Array.from({ length: SLOTS_PER_BARN }, emptySlot) }
            ],
            bag: {},
            harvested: {},
            stock: {},
            hisPlots: Array.from({ length: 4 }, emptyCell),
            ask: null,
            askAt: 0,
            refused: 0,
            lastSeen: Date.now(),
            log: []
        };
    }

    function migrate(old) {
        const base = freshState();
        if (!old || typeof old !== 'object') return base;
        base.coins = Number.isFinite(Number(old.coins)) ? Number(old.coins) : START_COINS;
        base.bag = old.bag || {};
        base.harvested = old.harvested || {};
        base.stock = old.stock || {};
        base.log = Array.isArray(old.log) ? old.log : [];
        base.lastSeen = Number(old.lastSeen) || Date.now();
        base.feed = Number.isFinite(Number(old.feed)) ? Number(old.feed) : START_FEED;

        if (Array.isArray(old.blocks)) {
            base.blocks = base.blocks.map((b, i) => {
                const src = old.blocks[i];
                if (!src || !Array.isArray(src.cells)) return b;
                return {
                    unlocked: !!src.unlocked,
                    cells: Array.from({ length: CELLS }, (_, j) => Object.assign(emptyCell(), src.cells[j] || {}))
                };
            });
        } else if (Array.isArray(old.plots) && old.plots.length) {
            // 老版本的散工菜地：按照顺序铺进 1 号菜地，超出的平移到后面的块
            old.plots.forEach((p, i) => {
                const bi = Math.floor(i / CELLS);
                if (bi >= BLOCK_N) return;
                if (bi > 0) base.blocks[bi].unlocked = true;
                base.blocks[bi].cells[i % CELLS] = Object.assign(emptyCell(), p);
            });
        }

        if (Array.isArray(old.ponds)) {
            base.ponds = base.ponds.map((p, i) => {
                const src = old.ponds[i];
                if (!src || !Array.isArray(src.fish)) return p;
                return {
                    unlocked: !!src.unlocked,
                    fish: Array.from({ length: FISH_PER }, (_, j) => Object.assign(emptyFish(), src.fish[j] || {}))
                };
            });
        }

        if (Array.isArray(old.barns)) {
            base.barns = base.barns.map((b, i) => {
                const src = old.barns[i];
                if (!src || !Array.isArray(src.slots)) return b;
                return {
                    key: b.key,
                    slots: Array.from({ length: SLOTS_PER_BARN }, (_, j) => Object.assign(emptySlot(), src.slots[j] || {}))
                };
            });
        }

        if (Array.isArray(old.hisPlots)) {
            base.hisPlots = Array.from({ length: 4 }, (_, i) => Object.assign(emptyCell(), old.hisPlots[i] || {}));
        }
        base.ask = (old.ask && typeof old.ask === 'object' && old.ask.type) ? old.ask : null;
        base.askAt = Number(old.askAt) || 0;
        base.refused = Number(old.refused) || 0;
        base.moneyAskAt = Number(old.moneyAskAt) || 0;
        base.syncAt = Number(old.syncAt) || 0;
        return base;
    }

    function load(force) {
        if (S && !force) return S;
        const key = storeKey();
        S = freshState();
        /* 会话还没就绪时先给个空的，但那种状态绝不回写（见 save） */
        if (!key) return S;
        try {
            const raw = localStorage.getItem(key);
            if (raw) S = migrate(JSON.parse(raw));
        } catch (e) {
            S = freshState();
        }
        S.syncAt = Number(S.syncAt) || 0;
        beginHydrate();
        return S;
    }

    /* 读盘之后再去 IndexedDB 核对一遍（localStorage 满时农场只存在那边）。
       核完之前先别写盘，否则会用这份旧快照把大仓库里新的那份盖掉 */
    function beginHydrate() {
        if (_hydrating) return;
        _hydrating = true;
        _pendingSave = false;
        idbPull().then(function (adopted) {
            _hydrating = false;
            var need = _pendingSave;
            _pendingSave = false;
            /* 大仓库里那份更新（localStorage 写失败过 / 被清过）：
               换成它，并且顺手补写回 localStorage，下回打开就快 */
            if (need || adopted) save();
        });
    }

    function save() {
        const key = storeKey();
        if (!key) return false;
        if (_hydrating) { _pendingSave = true; return true; }
        /* 写之前先看盘上有没有更新的版本：别的窗口开着农场时，
           别拿自己这份旧快照把对方刚种下去的东西盖掉 */
        try {
            const raw = localStorage.getItem(key);
            if (raw) {
                const diskAt = Number((JSON.parse(raw) || {}).syncAt) || 0;
                const mineAt = Number(S && S.syncAt) || 0;
                if (diskAt > mineAt) { pullRemote(); return false; }
            }
        } catch (e) { }
        S.syncAt = Date.now();
        const raw = JSON.stringify(S);
        /* 每次都往 IndexedDB 也存一份：手机浏览器存储满了的时候，
           localStorage 会静默写失败，靠这份把种下去的东西留住 */
        _idbPending = true;
        idbSet(JSON.parse(raw));
        try {
            localStorage.setItem(key, raw);
            return true;
        } catch (e) {
            if (!_saveWarned) {
                _saveWarned = true;
                notify('浏览器存储满了，农场先存到大仓库里');
            }
            return true;
        }
    }

    /* ---------- localStorage 满时的兜底：IndexedDB ---------- */
    function idbKeyOf() {
        const k = storeKey();
        return k ? k + '_idb' : '';
    }

    function idbSet(data) {
        const k = idbKeyOf();
        if (!k || typeof localforage === 'undefined') return;
        try { localforage.setItem(k, data); } catch (e) { }
    }

    async function idbPull() {
        const k = idbKeyOf();
        if (!k || typeof localforage === 'undefined') return false;
        let data = null;
        try { data = await localforage.getItem(k); } catch (e) { return false; }
        if (!data || !data.syncAt) return false;
        const idbAt = Number(data.syncAt) || 0;
        const mineAt = Number(S && S.syncAt) || 0;
        if (idbAt > mineAt) {
            S = migrate(data);
            S.syncAt = idbAt;
            if (screen && !screen.classList.contains('fm-hidden')) render(true);
            return true;
        }
        return false;
    }

    /* 盘上那份比自己新，就换成盘上那份（多窗口同步） */
    function pullRemote() {
        const key = storeKey();
        if (!key) return false;
        try {
            const raw = localStorage.getItem(key);
            if (raw) {
                const data = JSON.parse(raw);
                const diskAt = Number(data && data.syncAt) || 0;
                const mineAt = Number(S && S.syncAt) || 0;
                if (diskAt > mineAt) { S = migrate(data); S.syncAt = diskAt; return true; }
            }
        } catch (e) { }
        if (_idbPending) idbPull();
        return false;
    }

    function addLog(text) {
        S.log.unshift({ t: Date.now(), text: text });
        S.log = S.log.slice(0, 20);
    }

    /* ---------- 生长 ---------- */
    function progressOf(it, t) {
        if (!it.kind && !it.crop) return 0;
        const total = it.readyAt - it.at;
        if (total <= 0) return 1;
        return Math.max(0, Math.min(1, (t - it.at) / total));
    }

    function cropProgress(p, t) {
        if (!p.crop) return 0;
        const total = p.readyAt - p.plantedAt;
        if (total <= 0) return 1;
        return Math.max(0, Math.min(1, (t - p.plantedAt) / total));
    }

    function isReady(p, t) { return !!p.crop && t >= p.readyAt; }
    function hasBug(p, t) {
        return !!p.crop && !p.bugDone && !p.bugPenalized && p.bugAt > 0 && t >= p.bugAt && t < p.readyAt;
    }
    function fishReady(f, t) { return !!f.kind && t >= f.readyAt; }
    function animalReady(a, t) { return !!a.kind && a.fed >= ANIMALS[a.kind].need && t >= a.readyAt; }

    function settleBugs() {
        const t = Date.now();
        const hit = [];
        allCells().forEach((p) => {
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

    function plant(p, key, t) {
        const c = CROPS[key];
        const grow = c.min * 60 * 1000;
        Object.assign(p, {
            crop: key,
            plantedAt: t,
            readyAt: t + grow,
            water: 0,
            fert: 0,
            bugAt: t + grow * (0.25 + Math.random() * 0.35),
            bugDone: false,
            bugPenalized: false,
            gathered: 0
        });
    }

    function shrink(p, ratio) {
        const t = Date.now();
        const left = Math.max(0, p.readyAt - t);
        p.readyAt = t + left * (1 - ratio);
    }

    function water(p) {
        if (!p.crop || isReady(p, Date.now())) return false;
        if (p.water >= CFG.waterMax) return false;
        p.water += 1;
        shrink(p, CFG.waterBoost);
        save();
        return true;
    }

    function fertilize(p) {
        if (!p.crop || isReady(p, Date.now())) return false;
        if (p.fert >= CFG.fertMax) return false;
        p.fert += 1;
        shrink(p, CFG.fertBoost);
        save();
        return true;
    }

    /* ---------- 照料：鱼塘 / 牧场 ---------- */
    function careFish(f, kind) {
        if (!f.kind || fishReady(f, Date.now())) return false;
        if (kind === 'bait') {
            if (Number(f.bait || 0) >= CFG.fishBaitMax) return false;
            f.bait = Number(f.bait || 0) + 1;
            shrink(f, CFG.fishBaitBoost);
        } else {
            if (Number(f.water || 0) >= CFG.fishWaterMax) return false;
            f.water = Number(f.water || 0) + 1;
            shrink(f, CFG.fishWaterBoost);
        }
        save();
        return true;
    }

    function careAnimal(a, kind) {
        if (!a.kind || animalReady(a, Date.now())) return false;
        if (kind === 'water') {
            if (Number(a.water || 0) >= CFG.petWaterMax) return false;
            a.water = Number(a.water || 0) + 1;
            shrink(a, CFG.petWaterBoost);
        } else {
            if (Number(a.brush || 0) >= CFG.petBrushMax) return false;
            a.brush = Number(a.brush || 0) + 1;
            shrink(a, CFG.petBrushBoost);
        }
        save();
        return true;
    }

    function killBug(p) {        if (!hasBug(p, Date.now())) return false;
        p.bugDone = true;
        p.bugAt = 0;
        save();
        return true;
    }

    function harvest(p) {
        const t = Date.now();
        if (!isReady(p, t)) return null;
        const c = CROPS[p.crop];
        const qty = 1 + (p.fert > 0 ? 1 : 0) + (p.water >= 2 ? 1 : 0);
        S.harvested[c.name] = Number(S.harvested[c.name] || 0) + qty;
        Object.assign(p, emptyCell());
        save();
        return { crop: c, qty: qty };
    }

    function allCells() {
        const list = [];
        S.blocks.forEach(b => b.cells.forEach(c => list.push(c)));
        return list;
    }

    /* ---------- 菜地：TA 照料 ---------- */
    function needyCells() {
        const t = Date.now();
        const list = [];
        S.blocks.forEach((b, bi) => {
            if (!b.unlocked) return;
            b.cells.forEach((p, ci) => {
                if (!p.crop || isReady(p, t)) return;
                if (hasBug(p, t) && !p.bugDone) list.push({ bi, ci, p, kind: 'bug', pri: 3 });
                else if (p.water < CFG.waterMax) list.push({ bi, ci, p, kind: 'water', pri: p.water === 0 ? 2 : 1 });
                else if (p.fert < CFG.fertMax && Math.random() < 0.4) list.push({ bi, ci, p, kind: 'fert', pri: 0 });
            });
        });
        list.sort((a, b) => b.pri - a.pri);
        return list;
    }

    function readyCells() {
        const t = Date.now();
        const list = [];
        S.blocks.forEach((b, bi) => {
            if (!b.unlocked) return;
            b.cells.forEach((p, ci) => { if (isReady(p, t)) list.push({ bi, ci, p }); });
        });
        return list;
    }

    /* 鱼塘 / 牧场：他也能撒饵换水、添水刷毛 */
    function needyFish() {
        const t = Date.now();
        const list = [];
        S.ponds.forEach((p, pi) => {
            if (!p.unlocked) return;
            p.fish.forEach((f, fi) => {
                if (!f.kind || fishReady(f, t)) return;
                if (Number(f.bait || 0) < CFG.fishBaitMax) list.push({ pi, fi, f, kind: 'bait', pri: Number(f.bait || 0) === 0 ? 2 : 1 });
                else if (Number(f.water || 0) < CFG.fishWaterMax) list.push({ pi, fi, f, kind: 'water', pri: 0 });
            });
        });
        list.sort((a, b) => b.pri - a.pri);
        return list;
    }

    function needyPets() {
        const t = Date.now();
        const list = [];
        S.barns.forEach((b, bi) => {
            b.slots.forEach((a, si) => {
                if (!a.kind || animalReady(a, t)) return;
                if (Number(a.water || 0) < CFG.petWaterMax) list.push({ bi, si, a, kind: 'water', pri: 2 });
                else if (Number(a.brush || 0) < CFG.petBrushMax) list.push({ bi, si, a, kind: 'brush', pri: 1 });
            });
        });
        list.sort((a, b) => b.pri - a.pri);
        return list;
    }

    function taCareOne(silent) {
        pickHelper();
        const list = needyCells();
        if (list.length) {
            const target = list[0];
            const p = target.p;
            const c = CROPS[p.crop];
            let act = '';
            if (target.kind === 'bug') { killBug(p); act = '捉掉了' + c.name + '上的虫'; }
            else if (target.kind === 'water') { water(p); act = '给' + c.name + '浇了水'; }
            else { fertilize(p); act = '给' + c.name + '施了肥'; }
            const line = `「${who()}」${act}`;
            addLog(line); save();
            if (!silent) sysText(line);
            return true;
        }

        /* 鱼塘：撒饵 / 换水 */
        const fishes = needyFish();
        if (fishes.length) {
            const it = fishes[0];
            careFish(it.f, it.kind);
            const meta = FISH[it.f.kind];
            const act = it.kind === 'bait' ? `去 ${it.pi + 1} 号塘撒了一勺饵，${meta.name}游过来了` : `给 ${it.pi + 1} 号塘换了水`;
            const line = `「${who()}」${act}`;
            addLog(line); save();
            if (!silent) sysText(line);
            return true;
        }

        /* 牧场：添水 / 刷毛 */
        const pets = needyPets();
        if (pets.length) {
            const it = pets[0];
            careAnimal(it.a, it.kind);
            const meta = ANIMALS[it.a.kind];
            const act = it.kind === 'water' ? `给${meta.name}添了水` : `给${meta.name}刷了刷毛`;
            const line = `「${who()}」${act}`;
            addLog(line); save();
            if (!silent) sysText(line);
            return true;
        }

        /* 都没有，就去添两把饲料 */
        const hungry = hungryAnimals();
        if (hungry.length && S.feed > 0 && Math.random() < 0.5) {
            feedAnimal(hungry[0]);
            const line = `「${who()}」去牧场添了一槽饲料`;
            addLog(line); save();
            if (!silent) sysText(line);
            return true;
        }
        return false;
    }

    /* 鱼塘里能捞的、畜舍里能收的 */
    function readyFishList() {
        const t = Date.now();
        const list = [];
        S.ponds.forEach((p, pi) => { if (p.unlocked) p.fish.forEach((f, fi) => { if (fishReady(f, t)) list.push({ pi, fi, f }); }); });
        return list;
    }

    function readyPetList() {
        const t = Date.now();
        const list = [];
        S.barns.forEach((b, bi) => b.slots.forEach((a, si) => { if (animalReady(a, t)) list.push({ bi, si, a }); }));
        return list;
    }

    function taCatchFish(silent) {
        pickHelper();
        const list = readyFishList();
        if (!list.length) return false;
        const it = list[Math.floor(Math.random() * list.length)];
        const meta = catchFish(it.f);
        if (!meta) return false;
        const line = `「${who()}」把 ${it.pi + 1} 号塘的${meta.name}捞上来了（+1 ${meta.name}）`;
        addLog(line); save();
        if (!silent) { sysText(line); notify(line); }
        return true;
    }

    function taCollectPet(silent) {
        pickHelper();
        const list = readyPetList();
        if (!list.length) return false;
        const it = list[Math.floor(Math.random() * list.length)];
        const r = collectAnimal(it);
        if (!r) return false;
        const line = `「${who()}」收了${r.meta.name}的${r.meta.product}（+${r.qty} ${r.meta.product}）`;
        addLog(line); save();
        if (!silent) { sysText(line); notify(line); }
        return true;
    }

    function taHarvestOne(silent) {
        pickHelper();
        const list = readyCells();
        if (!list.length) return false;
        const pick = list[Math.floor(Math.random() * list.length)];
        const r = harvest(pick.p);
        if (!r) return false;
        const line = `「${who()}」帮你收了 ${r.qty} 个${r.crop.name}`;
        addLog(line); save();
        if (!silent) { sysText(line); notify(line); }
        return true;
    }

    function taTick() {
        load();
        /* 先对齐别的窗口，再动手，免得两边各拿一份旧快照互相覆盖 */
        if (pullRemote()) render(true);
        let acted = false;
        if (Math.random() < 0.5 && heHarvestCorner()) acted = true;
        if (readyCells().length && Math.random() < CFG.taHarvestChance) acted = taHarvestOne(false) || acted;
        else if (readyFishList().length && Math.random() < CFG.taCatchChance) acted = taCatchFish(false) || acted;
        else if (readyPetList().length && Math.random() < CFG.taCollectChance) acted = taCollectPet(false) || acted;
        else if (Math.random() <= CFG.taOnlineChance) acted = taCareOne(false) || acted;
        if (maybeAsk()) acted = true;
        if (Math.random() <= CFG.taBuyChance && heBuySomething()) acted = true;
        if (acted) {
            save();
            if (screen && !screen.classList.contains('fm-hidden')) render(true);
        }
    }

    /* ---------- TA 想帮忙：先问一句 ---------- */
    function emptyCellSpots() {
        const list = [];
        S.blocks.forEach((b, bi) => {
            if (!b.unlocked) return;
            b.cells.forEach((p, ci) => { if (!p.crop) list.push({ bi, ci, p }); });
        });
        return list;
    }

    function emptyFishSpots() {
        const list = [];
        S.ponds.forEach((p, pi) => {
            if (!p.unlocked) return;
            p.fish.forEach((f, fi) => { if (!f.kind) list.push({ pi, fi, f }); });
        });
        return list;
    }

    function cheapestFish() {
        return Object.keys(FISH)
            .filter(k => S.coins >= FISH[k].price)
            .sort((a, b) => FISH[a].price - FISH[b].price)[0] || null;
    }

    function mySeeds() {
        return Object.keys(S.bag).filter(k => CROPS[k] && Number(S.bag[k]) > 0);
    }

    function maybeAsk() {
        if (S.ask) return false;
        if (Date.now() - Number(S.askAt || 0) < CFG.askCooldown) return false;
        if (!screen || screen.classList.contains('fm-hidden')) return false;
        if (Math.random() > CFG.taAskChance) return false;
        pickHelper();

        const opts = [];
        if (emptyCellSpots().length) opts.push('plant');
        const fishKind = cheapestFish();
        if (emptyFishSpots().length && fishKind) opts.push('fish');
        if (!opts.length) return false;

        const type = opts[Math.floor(Math.random() * opts.length)];
        if (type === 'plant') {
            const seeds = mySeeds();
            const seed = seeds.length ? seeds[Math.floor(Math.random() * seeds.length)] : 'potato';
            S.ask = { type: 'plant', seed: seed, buy: !seeds.length, at: Date.now(), who: who() };
        } else {
            S.ask = { type: 'fish', fish: fishKind, at: Date.now(), who: who() };
        }
        S.askAt = Date.now();
        save();
        return true;
    }

    function askWho() {
        const a = S.ask;
        return (a && a.who) || partnerName();
    }

    function askText() {
        const a = S.ask;
        if (!a) return '';
        if (a.type === 'plant') {
            const c = CROPS[a.seed] || CROPS.potato;
            const n = emptyCellSpots().length;
            return a.buy
                ? `还有 ${n} 块空地，我去买包${c.name}种，帮你种上？`
                : `还有 ${n} 块空地，我拿你的${c.name}种子，帮你种上？`;
        }
        const f = FISH[a.fish] || FISH.crucian;
        return `塘里还有空位，我帮你放一条${f.name}苗？`;
    }

    function acceptAsk() {
        load();
        const a = S.ask;
        if (!a) return;
        actingName = a.who || '';
        S.ask = null;
        S.askAt = Date.now();

        if (a.type === 'plant') {
            const spots = emptyCellSpots();
            if (!spots.length) { notify('地都种满了'); save(); render(); return; }
            const c = CROPS[a.seed] || CROPS.potato;
            if (a.buy) {
                if (S.coins < c.price) { notify('金币不够买种子'); save(); render(); return; }
                S.coins -= c.price;
            } else {
                if (!Number(S.bag[a.seed])) { notify('种子不够了'); save(); render(); return; }
                S.bag[a.seed] = Number(S.bag[a.seed]) - 1;
                if (S.bag[a.seed] <= 0) delete S.bag[a.seed];
            }
            const cur = spots.filter(s => s.bi === blockIdx)[0] || spots[0];
            plant(cur.p, a.seed, Date.now());
            const line = `「${who()}」帮你种下了${c.name}`;
            addLog(line); save(); sysText(line); notify(line);
        } else {
            const meta = FISH[a.fish] || FISH.crucian;
            const spots = emptyFishSpots();
            if (!spots.length || S.coins < meta.price) { notify('这会儿放不了鱼苗'); save(); render(); return; }
            const cur = spots.filter(s => s.pi === pondIdx)[0] || spots[0];
            S.coins -= meta.price;
            Object.assign(cur.f, { kind: a.fish, at: Date.now(), readyAt: Date.now() + meta.min * 60 * 1000 });
            const line = `「${who()}」帮你在 ${cur.pi + 1} 号塘放了一条${meta.name}苗`;
            addLog(line); save(); sysText(line); notify(line);
        }
        render();
    }

    function declineAsk() {
        load();
        if (!S.ask) return;
        actingName = S.ask.who || '';
        S.ask = null;
        S.askAt = Date.now();
        S.refused = Number(S.refused || 0) + 1;
        addLog(`你让「${who()}」先别忙`);
        save();
        render();
        if (Math.random() < CFG.hisPlantChance) {
            setTimeout(() => { if (hePlantCorner()) render(true); }, 1400 + Math.random() * 1800);
        }
    }

    /* ---------- TA 自己的四块地（农场一角） ---------- */
    function hisFreeIndex() {
        for (let i = 0; i < S.hisPlots.length; i++) if (!S.hisPlots[i].crop) return i;
        return -1;
    }

    function hePlantCorner() {
        pickHelper();
        load();
        const idx = hisFreeIndex();
        if (idx < 0) return false;
        const keys = Object.keys(CROPS);
        const key = keys[Math.floor(Math.random() * keys.length)];
        plant(S.hisPlots[idx], key, Date.now());
        const c = CROPS[key];
        const line = `「${who()}」在自己那角种下了${c.name}`;
        addLog(line);
        save();
        if (screen && !screen.classList.contains('fm-hidden')) sysText(line);
        return true;
    }

    function heHarvestCorner() {
        pickHelper();
        const t = Date.now();
        const i = S.hisPlots.findIndex(p => p.crop && isReady(p, t));
        if (i < 0) return false;
        const c = CROPS[S.hisPlots[i].crop];
        const fresh = emptyCell();
        Object.keys(fresh).forEach(k => { S.hisPlots[i][k] = fresh[k]; });
        addLog(`「${who()}」把角落里的${c.name}收了`);
        save();
        return true;
    }

    function settleOffline() {
        const t = Date.now();
        const gap = t - Number(S.lastSeen || t);
        S.lastSeen = t;
        if (gap < CFG.offlineStepMs) { save(); return []; }
        const rounds = Math.min(CFG.offlineMax, Math.floor(gap / CFG.offlineStepMs));
        const done = [];
        /* 离线只照料、只忙他自己那角，绝不收你地里的东西：
           不然挂机回来会看到菜地一片空，像被刷新过 */
        for (let i = 0; i < rounds; i++) {
            if (Math.random() > CFG.offlineChance) continue;
            let ok = false;
            if (Math.random() < 0.5) ok = heHarvestCorner();
            if (!ok) ok = taCareOne(true);
            if (ok && S.log[0]) done.push(S.log[0].text);
        }
        save();
        return done;
    }

    /* ---------- 鱼塘 ---------- */
    function buyFish(pondIdx, kind) {
        const f = FISH[kind];
        const p = S.ponds[pondIdx];
        if (!p || !p.unlocked) return false;
        if (S.coins < f.price) { notify('金币不够，' + f.name + '苗要 ' + f.price + ' 币'); return false; }
        const slot = p.fish.find(x => !x.kind);
        if (!slot) { notify('这个塘满了'); return false; }
        S.coins -= f.price;
        Object.assign(slot, { kind: kind, at: Date.now(), readyAt: Date.now() + f.min * 60 * 1000, bait: 0, water: 0 });
        save();
        return true;
    }

    function catchFish(f) {
        if (!fishReady(f, Date.now())) return null;
        const kind = f.kind;
        const meta = FISH[kind];
        S.stock[meta.name] = Number(S.stock[meta.name] || 0) + 1;
        Object.assign(f, emptyFish());
        save();
        return meta;
    }

    /* ---------- 牧场 ---------- */
    function hungryAnimals() {
        const t = Date.now();
        const list = [];
        S.barns.forEach((b, bi) => {
            b.slots.forEach((a, si) => {
                if (!a.kind) return;
                if (a.fed < ANIMALS[a.kind].need || animalReady(a, t)) list.push({ bi, si, a });
            });
        });
        return list;
    }

    function buyAnimal(bi, si, kind) {
        const a = ANIMALS[kind];
        const barn = S.barns[bi];
        if (!barn || !barn.slots[si]) return false;
        if (barn.slots[si].kind) return false;
        if (S.coins < a.price) { notify('金币不够，' + a.name + '要 ' + a.price + ' 币'); return false; }
        S.coins -= a.price;
        Object.assign(barn.slots[si], {
            kind: kind,
            at: Date.now(),
            readyAt: Date.now() + a.min * 60 * 1000,
            fed: 0,
            rounds: 0,
            water: 0,
            brush: 0
        });
        save();
        return true;
    }

    function feedAnimal(item) {
        const a = item.a;
        const meta = ANIMALS[a.kind];
        if (!meta) return false;
        if (S.feed <= 0) return false;
        if (a.fed >= meta.need) return false;
        S.feed -= 1;
        a.fed += 1;
        const t = Date.now();
        const left = Math.max(0, a.readyAt - t);
        a.readyAt = t + left * (1 - CFG.feedBoost);
        save();
        return true;
    }

    function feedAll() {
        let n = 0;
        const t = Date.now();
        S.barns.forEach((b) => {
            b.slots.forEach((a) => {
                if (!a.kind) return;
                const meta = ANIMALS[a.kind];
                while (a.fed < meta.need && S.feed > 0) {
                    S.feed -= 1;
                    a.fed += 1;
                    const left = Math.max(0, a.readyAt - t);
                    a.readyAt = t + left * (1 - CFG.feedBoost);
                    n += 1;
                }
            });
        });
        if (n) save();
        return n;
    }

    function collectAnimal(item) {
        const a = item.a;
        if (!animalReady(a, Date.now())) return null;
        const meta = ANIMALS[a.kind];
        const qty = 2 + (Math.random() < 0.4 ? 1 : 0);
        S.stock[meta.product] = Number(S.stock[meta.product] || 0) + qty;
        Object.assign(a, {
            kind: meta.name === null ? null : a.kind,
            at: Date.now(),
            readyAt: Date.now() + meta.min * 60 * 1000,
            fed: 0,
            rounds: Number(a.rounds || 0) + 1,
            water: 0,
            brush: 0
        });
        save();
        return { meta, qty };
    }

    /* 卖掉一只牲口：退回一半买价，空出槽位 */
    function animalSellPrice(meta) {
        return Math.max(10, Math.round(meta.price * 0.5));
    }

    function sellAnimal(item) {
        const a = item.a;
        if (!a || !a.kind) return null;
        const meta = ANIMALS[a.kind];
        const back = animalSellPrice(meta);
        S.coins = Number(S.coins || 0) + back;
        Object.assign(a, emptySlot());
        save();
        return { meta, back };
    }

    /* ---------- 价格 / 卖出 ---------- */
    const PRODUCT_PRICE = (() => {
        const map = {};
        Object.keys(ANIMALS).forEach(k => { map[ANIMALS[k].product] = ANIMALS[k].psell; });
        Object.keys(FISH).forEach(k => { map[FISH[k].name] = FISH[k].sell; });
        Object.keys(CROPS).forEach(k => { map[CROPS[k].name] = CROPS[k].sell; });
        return map;
    })();

    function sellOf(name) {
        return Number(PRODUCT_PRICE[name] || 10);
    }

    function stockList() {
        const keys = Object.keys(S.stock).filter(k => Number(S.stock[k]) > 0);
        return keys.map(k => ({ name: k, count: Number(S.stock[k]), price: sellOf(k) }));
    }

    /* 真动手的那一下：只改内存，返回要说的一句 */
    function _heBuyOnce() {
        const t = Date.now();
        const opts = [];
        if (S.feed < 4) opts.push('feed');
        if (emptyFishSpots().length) opts.push('fish');
        if (emptyCellSpots().length) opts.push('seed');
        const freeBarn = S.barns.findIndex((b) => b.slots.some((a) => !a.kind));
        if (freeBarn >= 0) opts.push('animal');
        if (!opts.length) return '';

        const pick = opts[Math.floor(Math.random() * opts.length)];
        let line = '';

        if (pick === 'feed') {
            S.feed += 5;
            line = `「${who()}」自己买了捆饲料放进仓里（5 份）`;
        } else if (pick === 'fish') {
            const spots = emptyFishSpots();
            const cur = spots[Math.floor(Math.random() * spots.length)];
            const kinds = Object.keys(FISH).sort((a, b) => FISH[a].price - FISH[b].price);
            const kind = kinds[0];
            Object.assign(cur.f, { kind: kind, at: t, readyAt: t + FISH[kind].min * 60 * 1000, bait: 0, water: 0 });
            line = `「${who()}」自己掏钱买了一条${FISH[kind].name}苗，放进 ${cur.pi + 1} 号塘`;
        } else if (pick === 'seed') {
            const spots = emptyCellSpots();
            const cur = spots[Math.floor(Math.random() * spots.length)];
            const keys = Object.keys(CROPS);
            const key = keys[Math.floor(Math.random() * keys.length)];
            plant(cur.p, key, t);
            line = `「${who()}」自己买了包${CROPS[key].name}种子，在空地上种下了`;
        } else {
            const barn = S.barns[freeBarn];
            const si = barn.slots.findIndex((a) => !a.kind);
            const kinds = Object.keys(ANIMALS)
                .filter((k) => ANIMALS[k].barn === (freeBarn === 0 ? 'poultry' : 'livestock'))
                .sort((a, b) => ANIMALS[a].price - ANIMALS[b].price);
            const kind = kinds[0];
            const meta = ANIMALS[kind];
            Object.assign(barn.slots[si], {
                kind: kind,
                at: t,
                readyAt: t + meta.min * 60 * 1000,
                fed: 0,
                rounds: 0,
                water: 0,
                brush: 0
            });
            line = `「${who()}」往${freeBarn === 0 ? '禽舍' : '畜舍'}里牵进来一只${meta.name}`;
        }

        addLog(line);
        return line;
    }

    function heBuySomething() {
        pickHelper();
        /* 存进去了才算真发生：写盘失败就对齐盘上那份重来一次，
           绝不出现“提示说种下了、地里却没有” */
        for (let attempt = 0; attempt < 2; attempt++) {
            load();
            pullRemote();
            const line = _heBuyOnce();
            if (!line) return false;
            if (save()) { notify(line); return true; }
        }
        return false;
    }

    /* ---------- 金币：自己投 / 让他给 ---------- */
    const INVEST_STEPS = [100, 500, 2000];
    const MONEY_COOLDOWN = 30 * 1000;

    function openCoinSheet() {
        load();
        const left = Math.max(0, MONEY_COOLDOWN - (Date.now() - Number(S.moneyAskAt || 0)));
        const steps = INVEST_STEPS.map((n) => `<button class="fm-coin-step" data-invest="${n}">+${n}</button>`).join('');
        sheet(`
            <div class="fm-sheet-head"><b>金币</b><span>${Math.floor(S.coins)} 币</span></div>
            <div class="fm-coin-note">手头紧就从这两边走：自己先垫，或者问他要。</div>
            <div class="fm-coin-block">
                <div class="fm-coin-label">自己投资</div>
                <div class="fm-coin-steps">${steps}</div>
            </div>
            <button class="fm-sheet-main" id="fm-coin-ask"${left > 0 ? ' disabled' : ''}>${left > 0 ? '刚问过他 · ' + Math.ceil(left / 1000) + ' 秒后再问' : '让他给点钱'}</button>
            <button class="fm-sheet-close" data-close="1">关闭</button>
        `);
        const box = screen.querySelector('#fm-sheet');
        box.querySelectorAll('[data-invest]').forEach((b) => {
            b.addEventListener('click', () => {
                const n = Number(b.dataset.invest);
                S.coins = Number(S.coins || 0) + n;
                addLog(`你自己往农场账户里投了 ${n} 币`);
                save();
                notify(`投入 ${n} 币`);
                openCoinSheet();
                render();
            });
        });
        const ask = box.querySelector('#fm-coin-ask');
        if (ask) ask.addEventListener('click', askMoney);
        /* 冷却走完自动把按钮亮回来 */
        if (left > 0) {
            setTimeout(() => {
                const b = screen && screen.querySelector('#fm-coin-ask');
                if (b && b.disabled) openCoinSheet();
            }, left + 120);
        }
    }

    function askMoney() {
        pickHelper();
        load();
        const now = Date.now();
        if (now - Number(S.moneyAskAt || 0) < MONEY_COOLDOWN) { notify('刚问过他，缓一会儿再问'); return; }
        S.moneyAskAt = now;
        const broke = S.coins < 200;
        const give = (typeof window.prob === 'function' ? window.prob(broke ? 'farmGivePoor' : 'farmGive', broke ? 0.22 : 0.5) : (broke ? 0.22 : 0.5));
        if (Math.random() > give) {
            addLog(`「${who()}」说自己也快见底了，没给`);
            save();
            notify('他说手头也紧');
            openCoinSheet();
            render();
            return;
        }
        const amount = 80 + Math.round(Math.random() * 220) + (broke ? 120 : 0);
        S.coins = Number(S.coins || 0) + amount;
        addLog(`「${who()}」往农场账户里转了 ${amount} 币`);
        save();
        notify(`他给了 ${amount} 币`);
        sysText(`「${who()}」往农场账户里转了 ${amount} 币`);
        openCoinSheet();
        render();
    }

    /* ---------- 3D 小图 ---------- */
    function fishSVG(kind) {
        const f = FISH[kind] || FISH.crucian;
        const id = 'fg-' + kind;
        return `<svg viewBox="0 0 100 62" class="fm-fish-svg" aria-hidden="true">
<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="${f.c1}"/><stop offset="1" stop-color="${f.c2}"/></linearGradient></defs>
<path d="M22 31 C22 16 46 9 64 16 C74 20 80 25 84 31 C80 37 74 42 64 46 C46 53 22 46 22 31 Z" fill="url(#${id})"/>
<path d="M22 31 L6 18 L10 31 L6 44 Z" fill="${f.fin}"/>
<path d="M56 14 C62 6 70 6 72 12 Z" fill="${f.fin}" opacity=".9"/>
<path d="M52 44 C58 52 66 52 68 46 Z" fill="${f.fin}" opacity=".75"/>
<circle cx="72" cy="27" r="2.6" fill="#2f2a26"/>
<path d="M78 32 C82 32 84 34 84 35" stroke="rgba(255,255,255,.45)" stroke-width="2" fill="none" stroke-linecap="round"/>
</svg>`;
    }

    function animalSVG(kind) {
        const a = ANIMALS[kind] || ANIMALS.chicken;
        const id = 'ag-' + kind;
        const body = `url(#${id})`;
        const shapes = {
            chicken: `
                <path d="M40 78 L42 90 M60 78 L58 90" stroke="${a.acc}" stroke-width="3.4" stroke-linecap="round"/>
                <path d="M36 82 L31 90 M62 82 L67 90" stroke="${a.acc}" stroke-width="2.6" stroke-linecap="round" opacity=".7"/>
                <ellipse cx="50" cy="62" rx="25" ry="21" fill="${body}"/>
                <path d="M28 56 C20 48 22 40 30 42 Z" fill="${a.c2}"/>
                <circle cx="70" cy="38" r="13" fill="${body}"/>
                <path d="M64 27 q3-7 6-1 q4-7 7 0 q3-5 5 2" fill="${a.acc}"/>
                <path d="M82 38 l10 3.5 -10 3.5z" fill="#e8a13c"/>
                <circle cx="74" cy="35" r="2.2" fill="#3a2a1c"/>`,
            duck: `
                <path d="M42 80 L43 90 M58 80 L57 90" stroke="${a.acc}" stroke-width="3.2" stroke-linecap="round"/>
                <ellipse cx="49" cy="62" rx="26" ry="19" fill="${body}"/>
                <path d="M26 58 C16 52 18 44 27 46 Z" fill="${a.c2}"/>
                <circle cx="71" cy="40" r="12" fill="${body}"/>
                <path d="M82 40 q12 2 12 5 q-2 4 -12 2 z" fill="${a.acc}"/>
                <circle cx="75" cy="37" r="2.2" fill="#3a2a1c"/>`,
            goose: `
                <path d="M44 80 L45 90 M58 80 L57 90" stroke="${a.acc}" stroke-width="3.2" stroke-linecap="round"/>
                <ellipse cx="48" cy="66" rx="24" ry="17" fill="${body}"/>
                <path d="M28 62 C18 58 20 48 29 50 Z" fill="${a.c2}"/>
                <path d="M60 62 C60 44 62 30 72 30 C80 30 82 40 76 44 C72 47 68 52 68 62 Z" fill="${body}"/>
                <circle cx="76" cy="30" r="9" fill="${body}"/>
                <path d="M84 30 q11 1 11 4 q-3 4 -11 2 z" fill="${a.acc}"/>
                <circle cx="79" cy="27" r="2" fill="#3a2a1c"/>`,
            cow: `
                <rect x="35" y="70" width="5" height="20" rx="2.5" fill="${a.acc}"/>
                <rect x="55" y="70" width="5" height="20" rx="2.5" fill="${a.acc}"/>
                <rect x="66" y="70" width="5" height="20" rx="2.5" fill="${a.acc}" opacity=".8"/>
                <ellipse cx="50" cy="58" rx="28" ry="19" fill="${body}"/>
                <path d="M34 46 q8 6 4 18 q-10 2 -12 -8 q-1 -8 8 -10" fill="${a.acc}" opacity=".55"/>
                <ellipse cx="76" cy="44" rx="13" ry="11" fill="${body}"/>
                <path d="M66 36 q-4 -6 2 -7 q3 4 3 6" fill="${a.acc}"/>
                <path d="M86 36 q4 -6 -2 -7 q-3 4 -3 6" fill="${a.acc}"/>
                <ellipse cx="80" cy="50" rx="8" ry="6" fill="${a.c2}"/>
                <circle cx="78" cy="50" r="1.4" fill="${a.acc}"/><circle cx="83" cy="50" r="1.4" fill="${a.acc}"/>
                <circle cx="80" cy="40" r="2" fill="#332b24"/>`,
            sheep: `
                <rect x="38" y="72" width="4.5" height="18" rx="2" fill="${a.acc}"/>
                <rect x="58" y="72" width="4.5" height="18" rx="2" fill="${a.acc}"/>
                <g fill="${body}">
                    <circle cx="38" cy="58" r="12"/><circle cx="50" cy="50" r="14"/><circle cx="63" cy="56" r="12"/>
                    <circle cx="46" cy="64" r="12"/><circle cx="58" cy="65" r="11"/>
                </g>
                <ellipse cx="76" cy="46" rx="10" ry="9" fill="${a.c2}"/>
                <path d="M68 40 q-6 -4 -2 -8 q6 1 6 5" fill="${a.c2}"/>
                <path d="M84 40 q6 -4 2 -8 q-6 1 -6 5" fill="${a.c2}"/>
                <circle cx="73" cy="45" r="1.8" fill="#3a3229"/><circle cx="80" cy="45" r="1.8" fill="#3a3229"/>
                <ellipse cx="76" cy="51" rx="3" ry="2" fill="${a.acc}" opacity=".7"/>`,
            pig: `
                <rect x="38" y="72" width="6" height="18" rx="3" fill="${a.c2}"/>
                <rect x="58" y="72" width="6" height="18" rx="3" fill="${a.c2}"/>
                <ellipse cx="50" cy="58" rx="29" ry="20" fill="${body}"/>
                <path d="M24 54 q-6 -6 0 -9 q5 3 4 8" fill="${a.c2}"/>
                <ellipse cx="76" cy="50" rx="14" ry="12" fill="${body}"/>
                <path d="M68 40 q-3 -7 3 -8 q3 4 2 8" fill="${a.c2}"/>
                <ellipse cx="84" cy="54" rx="7" ry="5.5" fill="${a.acc}"/>
                <circle cx="82" cy="54" r="1.3" fill="#8a5248"/><circle cx="87" cy="54" r="1.3" fill="#8a5248"/>
                <circle cx="78" cy="45" r="2" fill="#3a2a24"/>`
        };
        return `<svg viewBox="0 0 100 100" class="fm-animal-svg" aria-hidden="true">
<defs><linearGradient id="${id}" x1="0" y1="0" x2="0.2" y2="1">
<stop offset="0" stop-color="${a.c1}"/><stop offset="1" stop-color="${a.c2}"/></linearGradient></defs>
${shapes[kind] || ''}
</svg>`;
    }

    function barnSVG() {
        return `<svg viewBox="0 0 220 170" class="fm-barn-svg" aria-hidden="true">
<defs>
  <linearGradient id="br-roof" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="#b8695a"/><stop offset="1" stop-color="#8d4438"/></linearGradient>
  <linearGradient id="br-roof2" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="#9c5347"/><stop offset="1" stop-color="#73362c"/></linearGradient>
  <linearGradient id="br-wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9a184"/><stop offset="1" stop-color="#b97a5e"/></linearGradient>
  <linearGradient id="br-side" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b8825f"/><stop offset="1" stop-color="#8f5d43"/></linearGradient>
</defs>
<ellipse cx="112" cy="152" rx="82" ry="12" fill="rgba(70,48,28,.16)"/>
<polygon points="42,76 60,66 116,36 98,46" fill="url(#br-roof)"/>
<polygon points="98,46 116,36 168,66 150,76" fill="url(#br-roof2)"/>
<rect x="42" y="76" width="108" height="68" fill="url(#br-wall)"/>
<polygon points="150,76 168,66 168,134 150,144" fill="url(#br-side)"/>
<rect x="42" y="76" width="108" height="5" fill="rgba(255,255,255,.18)"/>
<polygon points="42,76 96,46 150,76" fill="url(#br-wall)" opacity=".95"/>
<rect x="82" y="104" width="30" height="40" fill="#7d4a34"/>
<rect x="90" y="104" width="3" height="40" fill="#96e0e0" opacity="0"/>
<rect x="86" y="112" width="22" height="4" fill="#6b3d2a"/>
<rect x="86" y="124" width="22" height="4" fill="#6b3d2a"/>
<rect x="54" y="92" width="18" height="16" fill="#f6e9c9"/>
<path d="M63 92 v16 M54 100 h18" stroke="#b9895f" stroke-width="2"/>
<rect x="124" y="92" width="18" height="16" fill="#f6e9c9"/>
<path d="M133 92 v16 M124 100 h18" stroke="#b9895f" stroke-width="2"/>
<rect x="42" y="144" width="108" height="6" fill="#8a5a3f"/>
<rect x="96" y="18" width="3" height="22" fill="#6f5644"/>
<path d="M99 20 l14 5 -14 5z" fill="#d9a24a"/>
</svg>`;
    }

    /* ---------- 渲染 ---------- */
    function fmtLeft(ms) {
        if (ms <= 0) return '可收';
        const m = Math.ceil(ms / 60000);
        if (m < 60) return m + ' 分钟';
        return Math.floor(m / 60) + ' 小时 ' + (m % 60) + ' 分';
    }

    let tab = 'land';
    let blockIdx = 0;
    let pondIdx = 0;
    let barnIdx = 0;

    function buildShell() {
        if (screen) return screen;
        screen = document.createElement('div');
        screen.id = 'farm-screen';
        screen.className = 'fm-hidden';
        screen.innerHTML = `
            <div class="fm-head">
                <button class="fm-back" id="fm-back"><i class="fas fa-chevron-left"></i></button>
                <div class="fm-title">农场</div>
                <button class="fm-coins" id="fm-coins-btn" title="金币"><i class="fas fa-coins"></i><span id="fm-coins">0</span><i class="fas fa-plus fm-coins-plus"></i></button>
            </div>
            <div class="fm-tabs" id="fm-tabs">
                <button class="fm-tab is-on" data-tab="land"><i class="fas fa-seedling"></i>菜地</button>
                <button class="fm-tab" data-tab="pond"><i class="fas fa-fish"></i>鱼塘</button>
                <button class="fm-tab" data-tab="ranch"><i class="fas fa-horse"></i>牧场</button>
            </div>
            <div class="fm-sub" id="fm-sub"></div>
            <div class="fm-body" id="fm-body">
                <div class="fm-plots" id="fm-plots">
                    <div class="fm-zoom">
                        <button id="fm-z-out" title="缩小"><i class="fas fa-minus"></i></button>
                        <span id="fm-z-val">100%</span>
                        <button id="fm-z-in" title="放大"><i class="fas fa-plus"></i></button>
                    </div>
                    <div class="fm-pan" id="fm-pan"></div>
                    <div class="fm-his" id="fm-his"></div>
                </div>
                <div class="fm-ask" id="fm-ask"></div>
                <div class="fm-tips" id="fm-tips"></div>
            </div>
            <div class="fm-foot">
                <button class="fm-btn" id="fm-shop"><i class="fas fa-seedling"></i> <span id="fm-shop-txt">种子</span></button>
                <button class="fm-btn" id="fm-expand"><i class="fas fa-vector-square"></i> <span id="fm-expand-txt">开垦</span></button>
                <button class="fm-btn" id="fm-bag"><i class="fas fa-basket-shopping"></i> 仓库</button>
            </div>
            <div class="fm-sheet-mask" id="fm-sheet-mask" style="display:none;">
                <div class="fm-sheet" id="fm-sheet"></div>
            </div>`;
        document.body.appendChild(screen);

        screen.querySelector('#fm-back').addEventListener('click', close);
        screen.querySelector('#fm-coins-btn').addEventListener('click', openCoinSheet);
        screen.querySelector('#fm-shop').addEventListener('click', openShop);
        screen.querySelector('#fm-bag').addEventListener('click', openBag);
        screen.querySelector('#fm-expand').addEventListener('click', expandCurrent);
        screen.querySelector('#fm-sheet-mask').addEventListener('click', (e) => {
            if (e.target.id === 'fm-sheet-mask') closeSheet();
        });
        screen.querySelector('#fm-tabs').addEventListener('click', (e) => {
            const b = e.target.closest('[data-tab]');
            if (!b) return;
            tab = b.dataset.tab;
            if (tab === 'land') blockIdx = Math.min(blockIdx, BLOCK_N - 1);
            if (tab === 'pond') pondIdx = Math.min(pondIdx, POND_N - 1);
            if (tab === 'ranch') barnIdx = Math.min(barnIdx, 1);
            panX = 0; panY = 0; zoom = 1;
            render();
        });
        screen.querySelector('#fm-sub').addEventListener('click', (e) => {
            const b = e.target.closest('[data-sub]');
            if (!b) return;
            const i = Number(b.dataset.sub);
            if (tab === 'land') blockIdx = i;
            else if (tab === 'pond') pondIdx = i;
            else barnIdx = i;
            panX = 0; panY = 0; zoom = 1;
            render();
        });
        screen.querySelector('#fm-pan').addEventListener('click', onStageTap);
        screen.querySelector('#fm-ask').addEventListener('click', (e) => {
            if (e.target.closest('#fm-ask-yes')) acceptAsk();
            else if (e.target.closest('#fm-ask-no')) declineAsk();
        });
        screen.querySelector('#fm-his').addEventListener('click', (e) => {
            if (e.target.closest('.fm-his')) openHisCorner();
        });
        screen.querySelector('#fm-z-in').addEventListener('click', (e) => { e.stopPropagation(); setZoom(zoom + 0.2); });
        screen.querySelector('#fm-z-out').addEventListener('click', (e) => { e.stopPropagation(); setZoom(zoom - 0.2); });
        screen.querySelector('#fm-z-val').addEventListener('click', (e) => {
            e.stopPropagation();
            panX = 0; panY = 0; setZoom(1); applyView();
        });
        bindGestures();
        return screen;
    }

    function onStageTap(e) {
        if (suppressTap) { suppressTap = false; return; }
        const cell = e.target.closest('[data-plot]');
        if (cell) { openPlot(Number(cell.dataset.plot)); return; }
        const fish = e.target.closest('[data-fish]');
        if (fish) { openFish(Number(fish.dataset.fish)); return; }
        const ani = e.target.closest('[data-animal]');
        if (ani) { openAnimal(Number(ani.dataset.animal)); return; }
    }

    /* ---------- 缩放 / 拖动 ---------- */
    let zoom = 1;
    let baseScale = 1;
    let panX = 0, panY = 0;
    let suppressTap = false;

    function clampZoom(v) { return Math.max(0.6, Math.min(2.4, Math.round(v * 10) / 10)); }
    function setZoom(v) { zoom = clampZoom(v); applyView(); }

    function applyView() {
        if (!screen) return;
        screen.querySelectorAll('.fm-scene').forEach((el) => {
            el.style.setProperty('--fs', (baseScale * zoom).toFixed(3));
        });
        const pan = screen.querySelector('#fm-pan');
        if (pan) {
            pan.style.setProperty('--px', panX.toFixed(1) + 'px');
            pan.style.setProperty('--py', panY.toFixed(1) + 'px');
        }
        const val = screen.querySelector('#fm-z-val');
        if (val) val.textContent = Math.round(zoom * 100) + '%';
    }

    function bindGestures() {
        const stage = screen.querySelector('#fm-plots');
        if (!stage) return;
        let mode = 0;
        let sx = 0, sy = 0, ox = 0, oy = 0;
        let pinch0 = 0, zoom0 = 1, moved = false;
        const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

        stage.addEventListener('touchstart', (e) => {
            if (e.touches.length === 2) {
                mode = 2; pinch0 = dist(e.touches); zoom0 = zoom; moved = true;
                return;
            }
            if (e.touches.length !== 1) return;
            if (e.target.closest('.fm-zoom')) return;
            mode = 1; moved = false;
            sx = e.touches[0].clientX; sy = e.touches[0].clientY;
            ox = panX; oy = panY;
        }, { passive: true });

        stage.addEventListener('touchmove', (e) => {
            if (mode === 2 && e.touches.length === 2) {
                const d = dist(e.touches);
                if (pinch0 > 0) setZoom(zoom0 * (d / pinch0));
                return;
            }
            if (mode !== 1 || e.touches.length !== 1) return;
            const dx = e.touches[0].clientX - sx;
            const dy = e.touches[0].clientY - sy;
            if (!moved && Math.hypot(dx, dy) < 7) return;
            moved = true;
            panX = Math.max(-180, Math.min(180, ox + dx));
            panY = Math.max(-200, Math.min(200, oy + dy));
            suppressTap = true;
            applyView();
        }, { passive: true });

        stage.addEventListener('touchend', () => {
            if (mode === 1 && moved) suppressTap = true;
            mode = 0;
            setTimeout(() => { suppressTap = false; }, 60);
        }, { passive: true });

        let down = false;
        stage.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'touch') return;
            if (e.target.closest('.fm-zoom')) return;
            down = true; moved = false;
            sx = e.clientX; sy = e.clientY; ox = panX; oy = panY;
        });
        stage.addEventListener('pointermove', (e) => {
            if (!down || e.pointerType === 'touch') return;
            const dx = e.clientX - sx, dy = e.clientY - sy;
            if (!moved && Math.hypot(dx, dy) < 7) return;
            moved = true;
            panX = Math.max(-180, Math.min(180, ox + dx));
            panY = Math.max(-200, Math.min(200, oy + dy));
            applyView();
        });
        stage.addEventListener('pointerup', () => {
            if (down && moved) suppressTap = true;
            down = false;
            setTimeout(() => { suppressTap = false; }, 60);
        });
        stage.addEventListener('wheel', (e) => {
            if (!e.ctrlKey) return;
            e.preventDefault();
            setZoom(zoom - e.deltaY * 0.002);
        }, { passive: false });
    }

    /* ---------- 渲染：外壳 ---------- */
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

        screen.querySelectorAll('.fm-tab').forEach((b) => {
            b.classList.toggle('is-on', b.dataset.tab === tab);
        });

        renderSub();
        renderStage(t);
        renderFoot(t);
        renderAsk();
        renderHisCorner(t);

        const tips = screen.querySelector('#fm-tips');
        if (tips) {
            const log = S.log.slice(0, 3);
            const hint = tab === 'land'
                ? '种下去之后记得浇水、施肥、捉虫。对方也会来帮忙。'
                : tab === 'pond'
                    ? '放鱼苗进去，到点捞上来就能卖钱。'
                    : '牲口要吃够饲料才长成，饲料在左边买。';
            const last = log[0] && (Date.now() - log[0].t < 6 * 60 * 1000) ? log[0] : null;
            setHTML(tips, `<div class="fm-tip">${hint}</div>` +
                (last ? `<div class="fm-tip fm-tip-log">${last.text}</div>` : ''));
        }
    }

    /* 内容没变就不重写 innerHTML，避免整块界面闪动 */
    function setHTML(el, html) {
        if (!el) return;
        if (el.__fmHtml === html) return;
        el.__fmHtml = html;
        el.innerHTML = html;
    }

    function renderSub() {
        const sub = screen.querySelector('#fm-sub');
        if (!sub) return;
        let html = '';
        if (tab === 'land') {
            html = S.blocks.map((b, i) => {
                const used = b.cells.filter(c => c.crop).length;
                const on = i === blockIdx ? ' is-on' : '';
                const lock = b.unlocked ? '' : '<i class="fas fa-lock fm-sub-lock"></i>';
                const label = b.unlocked ? `${i + 1} 号 · ${used}/${CELLS}` : `${i + 1} 号`;
                return `<button class="fm-sub-chip${on}${b.unlocked ? '' : ' is-lock'}" data-sub="${i}">${label}${lock}</button>`;
            }).join('');
        } else if (tab === 'pond') {
            html = S.ponds.map((p, i) => {
                const used = p.fish.filter(f => f.kind).length;
                const on = i === pondIdx ? ' is-on' : '';
                const lock = p.unlocked ? '' : '<i class="fas fa-lock fm-sub-lock"></i>';
                const label = p.unlocked ? `${i + 1} 号塘 · ${used}/${FISH_PER}` : `${i + 1} 号塘`;
                return `<button class="fm-sub-chip${on}${p.unlocked ? '' : ' is-lock'}" data-sub="${i}">${label}${lock}</button>`;
            }).join('');
        } else {
            html = S.barns.map((b, i) => {
                const meta = i === 0 ? '鸡鸭鹅' : '牛羊猪';
                const used = b.slots.filter(a => a.kind).length;
                const on = i === barnIdx ? ' is-on' : '';
                return `<button class="fm-sub-chip${on}" data-sub="${i}">${i === 0 ? '禽舍' : '畜舍'} · ${meta} ${used}/${SLOTS_PER_BARN}</button>`;
            }).join('');
        }
        setHTML(sub, html);
    }

    function renderFoot(t) {
        const shopTxt = screen.querySelector('#fm-shop-txt');
        const expTxt = screen.querySelector('#fm-expand-txt');
        const shopBtn = screen.querySelector('#fm-shop');
        const expBtn = screen.querySelector('#fm-expand');

        if (tab === 'land') {
            const b = S.blocks[blockIdx];
            shopTxt.textContent = '种子';
            if (b.unlocked) {
                expTxt.textContent = '开垦菜地';
                expBtn.classList.add('off');
            } else {
                const price = BLOCK_PRICE[blockIdx] || 0;
                expTxt.textContent = `开垦 · ${price}`;
                expBtn.classList.toggle('off', S.coins < price);
            }
            shopBtn.classList.remove('off');
        } else if (tab === 'pond') {
            const p = S.ponds[pondIdx];
            shopTxt.textContent = '鱼苗';
            if (p.unlocked) {
                expTxt.textContent = '开新塘';
                expBtn.classList.add('off');
            } else {
                const price = POND_PRICE[pondIdx] || 0;
                expTxt.textContent = `开塘 · ${price}`;
                expBtn.classList.toggle('off', S.coins < price);
            }
            shopBtn.classList.remove('off');
        } else {
            shopTxt.textContent = '饲料';
            expTxt.textContent = `一键喂 · ${S.feed} 份`;
            expBtn.classList.toggle('off', S.feed <= 0);
            shopBtn.classList.remove('off');
        }
    }

    /* ---------- 渲染：求助条 / 他的角落 ---------- */
    function renderAsk() {
        const box = screen && screen.querySelector('#fm-ask');
        if (!box) return;
        if (!S.ask) {
            box.style.display = 'none';
            if (box.innerHTML) box.innerHTML = '';
            box.__fmHtml = '';
            return;
        }
        box.style.display = 'flex';
        setHTML(box, `
            <div class="fm-ask-face"><i class="fas fa-hand-holding-droplet"></i></div>
            <div class="fm-ask-body"><b>${askWho()}</b><span>${askText()}</span></div>
            <div class="fm-ask-btns">
                <button id="fm-ask-no">不用</button>
                <button id="fm-ask-yes">让他来</button>
            </div>`);
    }

    function renderHisCorner(t) {
        const box = screen && screen.querySelector('#fm-his');
        if (!box) return;
        if (tab !== 'land') { box.style.display = 'none'; return; }
        box.style.display = 'block';
        const used = S.hisPlots.filter(p => p.crop).length;
        const cells = S.hisPlots.map((p) => {
            if (!p.crop) return '<span class="fm-his-cell is-empty"><i class="fas fa-plus"></i></span>';
            const c = CROPS[p.crop];
            const ready = isReady(p, t);
            const pg = Math.round(cropProgress(p, t) * 100);
            return `<span class="fm-his-cell${ready ? ' is-ready' : ''}">
                <span class="fm-his-face">${ready ? c.emoji : '🌱'}</span>
                <i class="fm-his-bar"><b style="width:${ready ? 100 : pg}%"></b></i>
            </span>`;
        }).join('');
        setHTML(box, `<div class="fm-his-head">他的角落 ${used}/4</div>
            <div class="fm-his-row">${cells}</div>`);
    }
    function openHisCorner() {
        load();
        const t = Date.now();
        const cards = S.hisPlots.map((p) => {
            if (!p.crop) return '<div class="fm-his-card is-empty"><span>空着</span></div>';
            const c = CROPS[p.crop];
            const ready = isReady(p, t);
            return `<div class="fm-his-card">
                <span class="fm-his-emoji">${ready ? c.emoji : '🌱'}</span>
                <b>${c.name}</b>
                <em>${ready ? '该收了' : fmtLeft(p.readyAt - t)}</em>
            </div>`;
        }).join('');
        sheet(`
            <div class="fm-sheet-head"><b>他的角落</b><span>4 块小地</span></div>
            <div class="fm-tier-note">你说「不用」的时候，他就自己在这儿种点东西。</div>
            <div class="fm-his-grid">${cards}</div>
            <button class="fm-sheet-close" data-close="1">关闭</button>
        `);
    }

    /* ---------- 渲染：舞台 ---------- */
    let stageHtml = '';
    function renderStage(t) {
        const panEl = screen.querySelector('#fm-pan');
        const stage = screen.querySelector('#fm-plots');
        if (!panEl || !stage) return;
        /* 只写回有变化的 HTML：没变就不重建 DOM，避免整块场景闪一下 */
        const paint = (html) => {
            if (html === stageHtml) return;
            panEl.innerHTML = html;
            stageHtml = html;
        };

        const stageW = stage.clientWidth || 340;
        const stageH = stage.clientHeight || 320;

        if (tab === 'land') {
            const b = S.blocks[blockIdx];
            if (!b.unlocked) {
                paint(lockedScene('菜地', BLOCK_PRICE[blockIdx]));
                baseScale = 1;
                applyView();
                return;
            }
            const natural = 470;
            baseScale = Math.min(1, (stageW - 24) / natural, (stageH - 20) / 300);
            const cells = b.cells.map((p, i) => {
                if (!p.crop) {
                    return `<button class="fm-plot empty" data-plot="${i}">
                        <span class="fm-soil"></span>
                        <span class="fm-stand">
                            <span class="fm-plot-plus">+</span>
                        </span>
                    </button>`;
                }
                const c = CROPS[p.crop];
                const ready = isReady(p, t);
                const bug = hasBug(p, t);
                const pg = Math.round(cropProgress(p, t) * 100);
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
            paint(`<div class="fm-scene fm-land" style="--fs:${baseScale.toFixed(3)}">
                <span class="fm-ground"></span>
                <div class="fm-board fm-b5" style="--cols:5;--fsc:${(1 / baseScale).toFixed(3)}">${cells}</div>
            </div>`);
            applyView();
            return;
        }

        if (tab === 'pond') {
            const p = S.ponds[pondIdx];
            if (!p.unlocked) {
                paint(lockedScene('鱼塘', POND_PRICE[pondIdx]));
                baseScale = 1;
                applyView();
                return;
            }
            baseScale = Math.min(1, (stageW - 30) / 420, (stageH - 20) / 330);
            const spots = [[30, 30], [62, 24], [46, 50], [24, 66], [68, 64]];
            const fishHtml = p.fish.map((f, i) => {
                const [x, y] = spots[i] || [50, 50];
                if (!f.kind) {
                    return `<button class="fm-fish-slot is-empty" data-fish="${i}" style="left:${x}%;top:${y}%">
                        <span class="fm-fish-plus">+</span>
                    </button>`;
                }
                const ready = fishReady(f, t);
                return `<button class="fm-fish-slot${ready ? ' is-ready' : ''}" data-fish="${i}" style="left:${x}%;top:${y}%">
                    <span class="fm-fish-wrap">${fishSVG(f.kind)}</span>
                    <span class="fm-fish-tag">${ready ? '可捞' : fmtLeft(f.readyAt - t)}</span>
                </button>`;
            }).join('');
            paint(`<div class="fm-scene fm-pond-scene" style="--fs:${baseScale.toFixed(3)}">
                <div class="fm-pond">
                    <span class="fm-pond-bank"></span>
                    <span class="fm-pond-edge"></span>
                    <span class="fm-lily l1"></span>
                    <span class="fm-lily l2"></span>
                    <span class="fm-pond-rock r1"></span>
                    <span class="fm-pond-rock r2"></span>
                    <span class="fm-pond-rock r3"></span>
                    ${fishHtml}
                    <span class="fm-water"><i class="fm-water-glow"></i><i class="fm-water-rip rp1"></i><i class="fm-water-rip rp2"></i></span>
                    <span class="fm-pond-sign">${pondIdx + 1} 号塘</span>
                </div>
            </div>`);
            applyView();
            return;
        }

        // 牧场
        baseScale = Math.min(1, (stageW - 24) / 400, (stageH - 16) / 360);
        const barn = S.barns[barnIdx];
        const spots2 = [[19, 58], [50, 45], [81, 58], [26, 81], [51, 74], [80, 81]];
        const animals = barn.slots.map((a, i) => {
            const [x, y] = spots2[i] || [50, 60];
            if (!a.kind) {
                return `<button class="fm-animal-slot is-empty" data-animal="${i}" style="left:${x}%;top:${y}%">
                    <span class="fm-animal-plus">+</span>
                </button>`;
            }
            const meta = ANIMALS[a.kind];
            const ready = animalReady(a, t);
            const need = meta.need - a.fed;
            const tag = ready ? '可收' : (a.fed < meta.need ? `缺 ${need} 饲料` : fmtLeft(a.readyAt - t));
            return `<button class="fm-animal-slot${ready ? ' is-ready' : ''}" data-animal="${i}" style="left:${x}%;top:${y}%">
                <span class="fm-animal-shadow"></span>
                <span class="fm-animal-wrap">${animalSVG(a.kind)}</span>
                <span class="fm-animal-tag${a.fed < meta.need && !ready ? ' is-hungry' : ''}">${tag}</span>
            </button>`;
        }).join('');
        paint(`<div class="fm-scene fm-ranch" style="--fs:${baseScale.toFixed(3)}">
            <div class="fm-barn-back">${barnSVG()}</div>
            <div class="fm-yard">
                <span class="fm-yard-fence"></span>
                <span class="fm-hay h1"></span>
                <span class="fm-hay h2"></span>
                <span class="fm-trough"></span>
                ${animals}
            </div>
        </div>`);
        applyView();
    }

    function lockedScene(title, price) {
        return `<div class="fm-locked">
            <div class="fm-locked-card">
                <i class="fas fa-lock"></i>
                <b>这块${title}还没开</b>
                <span>开垦要 ${price} 币</span>
                <button class="fm-locked-btn" id="fm-locked-open">去开垦</button>
            </div>
        </div>`;
    }

    /* ---------- 弹层 ---------- */
    function sheet(html) {
        const mask = screen.querySelector('#fm-sheet-mask');
        const box = screen.querySelector('#fm-sheet');
        if (!mask || !box) return;
        box.innerHTML = html;
        mask.style.display = 'flex';
        box.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeSheet));
        const unlock = box.querySelector('#fm-locked-open');
        if (unlock) unlock.addEventListener('click', () => { closeSheet(); expandCurrent(); });
    }

    function closeSheet() {
        const mask = screen && screen.querySelector('#fm-sheet-mask');
        if (mask) mask.style.display = 'none';
    }

    /* ---------- 开垦 / 开塘 ---------- */
    function expandCurrent() {
        load();
        if (tab === 'land') {
            const b = S.blocks[blockIdx];
            if (b.unlocked) {
                const next = S.blocks.findIndex((x, i) => i > blockIdx && !x.unlocked);
                if (next < 0) { notify('四块菜地都开完了'); return; }
                blockIdx = next;
                render();
                return;
            }
            const price = BLOCK_PRICE[blockIdx] || 0;
            if (S.coins < price) { notify('金币不够，开垦要 ' + price + ' 币'); return; }
            S.coins -= price;
            b.unlocked = true;
            addLog(`你花 ${price} 币开出了 ${blockIdx + 1} 号菜地`);
            save();
            notify(`开出 ${blockIdx + 1} 号菜地了`);
            sysText(`你把 ${blockIdx + 1} 号菜地开出来了`);
            render();
            return;
        }
        if (tab === 'pond') {
            const p = S.ponds[pondIdx];
            if (p.unlocked) {
                const next = S.ponds.findIndex((x, i) => i > pondIdx && !x.unlocked);
                if (next < 0) { notify('四个塘都开完了'); return; }
                pondIdx = next;
                render();
                return;
            }
            const price = POND_PRICE[pondIdx] || 0;
            if (S.coins < price) { notify('金币不够，开塘要 ' + price + ' 币'); return; }
            S.coins -= price;
            p.unlocked = true;
            addLog(`你花 ${price} 币挖出了 ${pondIdx + 1} 号鱼塘`);
            save();
            notify(`挖出 ${pondIdx + 1} 号鱼塘了`);
            sysText(`你把 ${pondIdx + 1} 号鱼塘挖出来了`);
            render();
            return;
        }
        // 牧场：一键喂
        const n = feedAll();
        if (!n) { notify(S.feed <= 0 ? '没有饲料了，去买点' : '牲口都吃饱了'); return; }
        notify(`喂出去 ${n} 份饲料`);
        render();
    }

    /* ---------- 种子铺 / 鱼苗 / 饲料 ---------- */
    function openShop() {
        load();
        if (tab === 'land') return openSeedShop();
        if (tab === 'pond') return openFishShop();
        return openFeedShop();
    }

    function openSeedShop() {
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
            <div class="fm-sheet-head"><b>种子铺</b><span>金币 ${Math.floor(S.coins)}</span></div>
            <div class="fm-sheet-list">${items}</div>
            <button class="fm-sheet-close" data-close="1">关闭</button>
        `);
        const box = screen.querySelector('#fm-sheet');
        box.querySelectorAll('[data-seed]').forEach(b => {
            b.addEventListener('click', () => {
                const k = b.dataset.seed;
                const c = CROPS[k];
                if (S.coins < c.price) { notify('金币不够了，先卖点东西'); return; }
                S.coins -= c.price;
                S.bag[k] = Number(S.bag[k] || 0) + 1;
                save();
                notify('买到 1 包' + c.name);
                openSeedShop();
                render();
            });
        });
    }

    function openFishShop() {
        const p = S.ponds[pondIdx];
        if (!p.unlocked) { sheet(`<div class="fm-sheet-head"><b>先把塘开了</b></div><button class="fm-sheet-close" data-close="1">关闭</button>`); return; }
        const free = p.fish.filter(f => !f.kind).length;
        const items = Object.keys(FISH).map(k => {
            const f = FISH[k];
            return `<button class="fm-fish-row" data-buy-fish="${k}">
                <span class="fm-fish-thumb">${fishSVG(k)}</span>
                <span class="fm-row-main"><b>${f.name}苗</b><em>${f.min} 分钟 · 卖 ${f.sell} 币</em></span>
                <span class="fm-seed-price">${f.price}</span>
            </button>`;
        }).join('');
        sheet(`
            <div class="fm-sheet-head"><b>鱼苗</b><span>还有 ${free} 个空位</span></div>
            <div class="fm-sheet-list">${items}</div>
            <button class="fm-sheet-close" data-close="1">关闭</button>
        `);
        const box = screen.querySelector('#fm-sheet');
        box.querySelectorAll('[data-buy-fish]').forEach(b => {
            b.addEventListener('click', () => {
                if (free <= 0) { notify('这个塘满了'); return; }
                if (buyFish(pondIdx, b.dataset.buyFish)) {
                    notify('放进去 1 条' + FISH[b.dataset.buyFish].name + '苗');
                    openFishShop();
                    render();
                }
            });
        });
    }

    function openFeedShop() {
        const pack = 5, price = CFG.feedPrice * pack;
        sheet(`
            <div class="fm-sheet-head"><b>饲料</b><span>还有 ${S.feed} 份</span></div>
            <div class="fm-feed-card">
                <div class="fm-feed-icon">🌾</div>
                <div class="fm-feed-main">
                    <b>一捆饲料 · ${pack} 份</b>
                    <em>牲口每长一档要吃 3-4 份</em>
                </div>
                <button class="fm-sheet-main" id="fm-buy-feed" ${S.coins < price ? 'disabled' : ''}>${price} 币</button>
            </div>
            <button class="fm-sheet-close" data-close="1">关闭</button>
        `);
        const btn = screen.querySelector('#fm-buy-feed');
        if (btn) btn.addEventListener('click', () => {
            if (S.coins < price) { notify('金币不够'); return; }
            S.coins -= price;
            S.feed += pack;
            save();
            notify(`买了 ${pack} 份饲料`);
            openFeedShop();
            render();
        });
    }

    /* ---------- 仓库 ---------- */
    function openBag() {
        load();
        const list = stockList();
        let total = 0;
        list.forEach(x => { total += x.count * x.price; });
        const cropRows = Object.keys(S.harvested).filter(k => Number(S.harvested[k]) > 0).map(k => ({ name: k, count: Number(S.harvested[k]), price: sellOf(k) }));
        const rows = cropRows.concat(list);
        const grand = rows.reduce((s, r) => s + r.count * r.price, 0);
        const html = rows.length ? rows.map(r => {
            const c = Object.keys(CROPS).map(k => CROPS[k]).find(x => x.name === r.name);
            return `<div class="fm-bag-row">
                <span>${c ? c.emoji + ' ' : '🧺 '}${r.name}</span>
                <span>×${r.count} · ${r.count * r.price} 币</span>
            </div>`;
        }).join('') : '<div class="fm-tip muted">仓库还是空的，先去收点东西。</div>';
        sheet(`
            <div class="fm-sheet-head"><b>仓库</b><span>金币 ${Math.floor(S.coins)}</span></div>
            <div class="fm-bag-list">${html}</div>
            <button class="fm-sheet-main" id="fm-sell" ${grand > 0 ? '' : 'disabled'}>全部卖出 · ${grand} 币</button>
            <button class="fm-sheet-close" data-close="1">关闭</button>
        `);
        const sell = screen.querySelector('#fm-sell');
        if (sell) sell.addEventListener('click', () => {
            if (grand <= 0) return;
            S.coins += grand;
            S.harvested = {};
            S.stock = {};
            save();
            notify('卖出去了，赚了 ' + grand + ' 币');
            closeSheet();
            render();
        });
    }

    /* ---------- 地块 ---------- */
    function openPlot(i) {
        load();
        const b = S.blocks[blockIdx];
        if (!b || !b.unlocked) return;
        const p = b.cells[i];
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
            const box = screen.querySelector('#fm-sheet');
            box.querySelectorAll('[data-plant]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const k = btn.dataset.plant;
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
        const box = screen.querySelector('#fm-sheet');
        box.querySelectorAll('[data-act]').forEach(btn => {
            btn.addEventListener('click', () => {
                const act = btn.dataset.act;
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
                    Object.assign(p, emptyCell());
                    save();
                    closeSheet();
                    render();
                    return;
                }
                save();
                closeSheet();
                render();
                if (b.cells[i] && b.cells[i].crop) openPlot(i);
            });
        });
    }

    /* ---------- 鱼 ---------- */
    function openFish(i) {
        load();
        const p = S.ponds[pondIdx];
        if (!p || !p.unlocked) return;
        const f = p.fish[i];
        if (!f) return;
        const t = Date.now();
        if (!f.kind) {
            openFishShop();
            return;
        }
        const meta = FISH[f.kind];
        const ready = fishReady(f, t);
        const bait = Number(f.bait || 0);
        const waterN = Number(f.water || 0);
        const canBait = !ready && bait < CFG.fishBaitMax;
        const canWater = !ready && waterN < CFG.fishWaterMax;
        sheet(`
            <div class="fm-sheet-head"><b>${meta.name}</b><span>${ready ? '能捞了' : '还有 ' + fmtLeft(f.readyAt - t)}</span></div>
            <div class="fm-fish-hero">${fishSVG(f.kind)}</div>
            <div class="fm-detail">
                <div class="fm-detail-row"><span>放苗</span><b>${meta.min} 分钟</b></div>
                <div class="fm-detail-row"><span>市场价</span><b>${meta.sell} 币</b></div>
                <div class="fm-detail-row"><span>撒饵</span><b>${bait} / ${CFG.fishBaitMax}</b></div>
                <div class="fm-detail-row"><span>换水</span><b>${waterN} / ${CFG.fishWaterMax}</b></div>
            </div>
            <div class="fm-actions">
                ${ready
                ? '<button class="fm-sheet-main" data-act="catch">捞上来</button>'
                : `<button class="fm-act${canBait ? '' : ' off'}" data-act="bait">${canBait ? '撒饵' : '喂过了'}</button>
                       <button class="fm-act${canWater ? '' : ' off'}" data-act="water">${canWater ? '换水' : '水还清'}</button>`}
            </div>
            <button class="fm-sheet-warn" data-act="free">倒回河里</button>
            <button class="fm-sheet-close" data-close="1">关闭</button>
        `);
        const box = screen.querySelector('#fm-sheet');
        box.querySelectorAll('[data-act]').forEach(btn => {
            btn.addEventListener('click', () => {
                const act = btn.dataset.act;
                if (act === 'catch') {
                    const r = catchFish(f);
                    if (r) {
                        notify('捞上来 1 条' + r.name);
                        sysText(`你从 ${pondIdx + 1} 号塘捞了 1 条${r.name}`);
                    }
                } else if (act === 'bait' || act === 'water') {
                    if (!careFish(f, act)) { notify(act === 'bait' ? '这条喂够了' : '水换过了'); return; }
                    notify(act === 'bait' ? '撒了一把饵' : '换了半塘水');
                    closeSheet();
                    render();
                    openFish(i);
                    return;
                } else {
                    Object.assign(f, emptyFish());
                    save();
                }
                closeSheet();
                render();
            });
        });
    }

    /* ---------- 牲口 ---------- */
    function openAnimal(i) {
        load();
        const barn = S.barns[barnIdx];
        if (!barn) return;
        const a = barn.slots[i];
        if (!a) return;
        const t = Date.now();

        if (!a.kind) {
            const kinds = Object.keys(ANIMALS).filter(k => (barnIdx === 0 ? ANIMALS[k].barn === 'poultry' : ANIMALS[k].barn === 'livestock'));
            const items = kinds.map(k => {
                const m = ANIMALS[k];
                return `<button class="fm-animal-row" data-buy-animal="${k}">
                    <span class="fm-animal-thumb">${animalSVG(k)}</span>
                    <span class="fm-row-main"><b>${m.name}</b><em>${m.min} 分钟 · 产${m.product} · 卖 ${m.psell} 币</em></span>
                    <span class="fm-seed-price">${m.price}</span>
                </button>`;
            }).join('');
            sheet(`
                <div class="fm-sheet-head"><b>${barnIdx === 0 ? '禽舍' : '畜舍'}空位</b><span>饲料 ${S.feed}</span></div>
                <div class="fm-sheet-list">${items}</div>
                <button class="fm-sheet-close" data-close="1">关闭</button>
            `);
            const box = screen.querySelector('#fm-sheet');
            box.querySelectorAll('[data-buy-animal]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const k = btn.dataset.buyAnimal;
                    if (buyAnimal(barnIdx, i, k)) {
                        notify('牵进来一只' + ANIMALS[k].name);
                        sysText(`你在${barnIdx === 0 ? '禽舍' : '畜舍'}养了一只${ANIMALS[k].name}`);
                        closeSheet();
                        render();
                    }
                });
            });
            return;
        }

        const meta = ANIMALS[a.kind];
        const ready = animalReady(a, t);
        const need = Math.max(0, meta.need - a.fed);
        const waterN = Number(a.water || 0);
        const brush = Number(a.brush || 0);
        const canWater = !ready && waterN < CFG.petWaterMax;
        const canBrush = !ready && brush < CFG.petBrushMax;
        const canFeed = !ready && need > 0 && S.feed > 0;
        const left = fmtLeft(Math.max(0, a.readyAt - t));
        const state = ready ? '能收了' : (need ? '还缺 ' + need + ' 份饲料' : '已喂饱 · 还有 ' + left);
        const back = animalSellPrice(meta);
        sheet(`
            <div class="fm-sheet-head"><b>${meta.name}</b><span>${state}</span></div>
            <div class="fm-animal-hero">${animalSVG(a.kind)}</div>
            <div class="fm-detail">
                <div class="fm-detail-row"><span>饲料</span><b>${a.fed} / ${meta.need}</b></div>
                <div class="fm-detail-row"><span>添水</span><b>${waterN} / ${CFG.petWaterMax}</b></div>
                <div class="fm-detail-row"><span>刷毛</span><b>${brush} / ${CFG.petBrushMax}</b></div>
                <div class="fm-detail-row"><span>产出</span><b>${meta.product} · 卖 ${meta.psell} 币</b></div>
                <div class="fm-detail-row"><span>已经收过</span><b>${a.rounds || 0} 轮</b></div>
            </div>
            <button class="fm-sheet-main" data-act="collect"${ready ? '' : ' disabled'}>${ready ? '收获 ' + meta.product : '收获 · ' + (need ? '还缺 ' + need + ' 份饲料' : '还有 ' + left)}</button>
            <div class="fm-actions">
                <button class="fm-act${canFeed ? '' : ' off'}" data-act="feed">${need > 0 ? '喂饲料（还缺 ' + need + '）' : '已喂饱'}</button>
                <button class="fm-act${canWater ? '' : ' off'}" data-act="water">${canWater ? '添水' : '水还满'}</button>
                <button class="fm-act${canBrush ? '' : ' off'}" data-act="brush">${canBrush ? '刷毛' : '毛顺了'}</button>
            </div>
            <button class="fm-sheet-warn" data-act="sell">卖出 · 退回 ${back} 币</button>
            <button class="fm-sheet-close" data-close="1">关闭</button>
        `);
        const box = screen.querySelector('#fm-sheet');
        box.querySelectorAll('[data-act]').forEach(btn => {
            btn.addEventListener('click', () => {
                const act = btn.dataset.act;
                if (act === 'feed') {
                    if (S.feed <= 0) { notify('没有饲料了'); return; }
                    if (!feedAnimal({ a })) { notify('它已经吃够了'); return; }
                    closeSheet(); render(); openAnimal(i);
                    return;
                }
                if (act === 'water' || act === 'brush') {
                    if (!careAnimal(a, act)) { notify(act === 'water' ? '水槽还是满的' : '已经刷过了'); return; }
                    notify(act === 'water' ? '给水槽添了水' : '给它刷了刷毛');
                    closeSheet(); render(); openAnimal(i);
                    return;
                }
                if (act === 'collect') {
                    const r = collectAnimal({ a });
                    if (!r) { notify('还没到收的时候'); return; }
                    notify(`收了 ${r.qty} 份${r.meta.product}`);
                    sysText(`你收了 ${r.qty} 份${r.meta.product}`);
                    closeSheet(); render(); openAnimal(i);
                    return;
                }
                if (act === 'sell') {
                    const r = sellAnimal({ a });
                    if (!r) return;
                    notify(`把${r.meta.name}卖出去了，退回 ${r.back} 币`);
                    sysText(`你把${r.meta.name}卖了，退回 ${r.back} 币`);
                    closeSheet(); render();
                }
            });
        });
    }

    /* ---------- 开关 ---------- */
    function open() {
        /* 每次进来都重新读盘：启动期 SESSION_ID 还没就绪，早读会读到空档 */
        S = null;
        load();
        idbPull();
        buildShell();
        const done = settleOffline();
        if (done.length) notify(done[0]);
        screen.classList.remove('fm-hidden');
        if (screen.parentNode !== document.body) document.body.appendChild(screen);
        render();
    }

    function close() {
        if (!screen) return;
        screen.classList.add('fm-hidden');
        save();
    }

    function boot() {
        /* 不在启动时读盘：那时 SESSION_ID 还没就绪，读到空档随后会把真存档覆盖掉 */
        /* 先把聊天列表里的角色名录取回来，帮忙的人就从里面挑 */
        try { if (window.CxShared) window.CxShared.peers(); } catch (e) { }
        /* 只留一个心跳：他那边真动了才重绘，没动就不碰 DOM，不然整块场景老是闪 */
        setInterval(() => {
            if (document.visibilityState === 'hidden') return;
            if (!screen || screen.classList.contains('fm-hidden')) return;
            taTick();
        }, CFG.taOnlineTickMs);

        /* 切回来的时候跟盘上对一次，免得看到的是别的窗口留下的旧画面 */
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState !== 'visible') return;
            if (!screen || screen.classList.contains('fm-hidden')) return;
            load();
            if (pullRemote()) render(true);
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    window.Farm = {
        open: open,
        close: close,
        taHarvest: () => taHarvestOne(false),
        get state() { return load(); }
    };
})();
