/**
 * home-tools.js —— 主页上的几个「小工具」
 *
 *  1. 每日步数（每个梦角一份，按会话 + 日期伪随机，稳定不跳）
 *  2. 喝水 / 吃饭提醒（本机保存，不联网）
 *  3. 记账（按会话存，各自的账本）
 *  4. 经期记录（本机保存，跟着你走，不跟梦角）
 *
 * 只做数据和弹窗，主页上的小组件外壳在 home.js 里。
 */
(function () {
    'use strict';

    const PFX = () => window.APP_PREFIX || 'CHAT_APP_V3_';

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[c]);
    }

    function pad(n) { return String(n).padStart(2, '0'); }

    function todayStr(d) {
        const t = d ? new Date(d) : new Date();
        return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
    }

    function keyOf(base) {
        try { return getStorageKey(base); } catch (e) { return PFX() + base; }
    }

    function globalKey(base) { return PFX() + base; }

    /* ============================================================
       一、每日步数
       ============================================================ */
    function hashStr(s) {
        let h = 2166136261 >>> 0;
        for (let i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 16777619) >>> 0;
        }
        return h >>> 0;
    }

    // 一天之内固定，第二天换一个
    function stepsOf(seed) {
        const h = hashStr(seed);
        const base = 1800 + (h % 11000);          // 1800 ~ 12800
        const wobble = Math.floor((h >>> 8) % 12) * 137;
        return base + wobble;
    }

    /* 会走动的步数：按一天里的时间往上长，刷新还会小幅加几步，不会倒退 */
    function dayBase(seed, day) {
        const h = hashStr(seed + '|' + day);
        return 4200 + (h % 9200);                 // 一天总共 4200 ~ 13400 步
    }

    function dayProgress() {
        const now = new Date();
        const h = now.getHours() + now.getMinutes() / 60;
        if (h < 6.5) return 0.03;
        const t = Math.min(1, (h - 6.5) / 16.5);  // 6:30 ~ 23:00
        return 0.05 + 0.95 * Math.pow(t, 0.8);
    }

    const FLOOR_KEY = () => globalKey('stepsFloor');
    const MANUAL_KEY = () => globalKey('stepsManual');

    function manualMap() {
        try {
            const v = JSON.parse(localStorage.getItem(MANUAL_KEY()) || '{}');
            return v && typeof v === 'object' ? v : {};
        } catch (e) { return {}; }
    }

    function setManualSteps(seed, n) {
        const key = seed + '|' + todayStr();
        const map = manualMap();
        const v = Math.max(0, Math.min(999999, Math.floor(Number(n) || 0)));
        map[key] = v;
        try { localStorage.setItem(MANUAL_KEY(), JSON.stringify(map)); } catch (e) { }
        return v;
    }

    function clearManualSteps(seed) {
        const key = seed + '|' + todayStr();
        const map = manualMap();
        delete map[key];
        try { localStorage.setItem(MANUAL_KEY(), JSON.stringify(map)); } catch (e) { }
    }

    function floorMap() {
        try {
            const v = JSON.parse(localStorage.getItem(FLOOR_KEY()) || '{}');
            return v && typeof v === 'object' ? v : {};
        } catch (e) { return {}; }
    }

    function liveSteps(seed) {
        const day = todayStr();
        const key = seed + '|' + day;

        // 手动改过的步数：当天就按改的那个数显示，不再自动往上爬
        const man = manualMap();
        if (Object.prototype.hasOwnProperty.call(man, key)) {
            const fixed = Math.max(0, Number(man[key]) || 0);
            const m2 = floorMap();
            m2[key] = fixed;
            try { localStorage.setItem(FLOOR_KEY(), JSON.stringify(m2)); } catch (e) { }
            return fixed;
        }

        const base = dayBase(seed, day);
        const raw = Math.round(base * dayProgress());
        const map = floorMap();
        const prev = Number(map[key]) || 0;
        let next = Math.max(raw, prev + Math.floor(Math.random() * 7));
        if (Math.random() < 0.03) next += 80 + Math.floor(Math.random() * 320);   // 偶尔出去走了走
        next = Math.min(next, base + 1500);
        map[key] = next;

        const keys = Object.keys(map);
        if (keys.length > 60) keys.slice(0, keys.length - 40).forEach(k => delete map[k]);
        try { localStorage.setItem(FLOOR_KEY(), JSON.stringify(map)); } catch (e) { }
        return next;
    }

    function mySteps() {
        return liveSteps('me');
    }

    function taSteps(sid) {
        const id = sid || (typeof SESSION_ID !== 'undefined' ? SESSION_ID : 'x');
        return liveSteps('ta|' + id);
    }

    async function allSessionsSteps() {
        let list = [];
        try { list = (await localforage.getItem(PFX() + 'sessionList')) || []; } catch (e) { }
        const out = [];
        for (const s of list) {
            /* 群聊不是人：作息、步数这些不列群名 */
            if (s.type === 'group') continue;
            let name = s.name || '未命名';
            try {
                const st = await localforage.getItem(PFX() + s.id + '_chatSettings');
                if (st && st.partnerName) name = st.partnerName;
            } catch (e) { }
            out.push({ id: s.id, name, steps: taSteps(s.id), mine: s.id === SESSION_ID });
        }
        out.sort((a, b) => b.steps - a.steps);
        return out;
    }

    /* ============================================================
       二、喝水 / 吃饭提醒
       ============================================================ */
    const CARE_KEY = () => globalKey('careConfig');

    function defaultCare() {
        return {
            waterOn: true,
            waterEvery: 60,          // 分钟
            mealOn: true,
            meals: ['08:30', '12:00', '18:30'],
            lastDrink: 0,
            cups: {},                // { '2026-11-30': 3 }
            notified: {}             // { 'w:1723...': true, 'm:2026-11-30 12:00': true }
        };
    }

    function loadCare() {
        try {
            const raw = localStorage.getItem(CARE_KEY());
            const cfg = raw ? JSON.parse(raw) : null;
            if (!cfg || typeof cfg !== 'object') return defaultCare();
            const d = defaultCare();
            return Object.assign(d, cfg, {
                meals: Array.isArray(cfg.meals) && cfg.meals.length === 3 ? cfg.meals : d.meals,
                cups: cfg.cups && typeof cfg.cups === 'object' ? cfg.cups : {},
                notified: cfg.notified && typeof cfg.notified === 'object' ? cfg.notified : {}
            });
        } catch (e) { return defaultCare(); }
    }

    function saveCare(cfg) {
        try { localStorage.setItem(CARE_KEY(), JSON.stringify(cfg)); } catch (e) { }
    }

    function cupsToday(cfg) { return (cfg.cups && cfg.cups[todayStr()]) || 0; }

    function minutesToClock(ms) {
        if (ms <= 0) return '现在';
        const m = Math.round(ms / 60000);
        if (m < 60) return `${m} 分钟后`;
        const h = Math.floor(m / 60);
        return `${h} 小时 ${m % 60} 分后`;
    }

    function nextMeal(cfg) {
        const now = new Date();
        const list = (cfg.meals || []).slice().sort();
        for (const t of list) {
            const [hh, mm] = t.split(':').map(Number);
            const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh || 0, mm || 0, 0, 0);
            if (d.getTime() > now.getTime()) return { time: t, at: d.getTime() };
        }
        const t = list[0] || '08:30';
        const [hh, mm] = t.split(':').map(Number);
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, hh || 0, mm || 0, 0, 0);
        return { time: t, at: d.getTime() };
    }

    function careStatus() {
        const cfg = loadCare();
        const now = Date.now();
        const every = Math.max(10, Number(cfg.waterEvery) || 60) * 60000;
        const last = Number(cfg.lastDrink) || 0;
        const nextWater = (last ? last : now) + every;
        return {
            cfg,
            cups: cupsToday(cfg),
            waterLeft: Math.max(0, nextWater - now),
            nextWaterAt: nextWater,
            nextMeal: nextMeal(cfg)
        };
    }

    let careTimer = null;

    function tickCare() {
        const st = careStatus();
        const cfg = st.cfg;
        const now = Date.now();

        // 喝水提醒
        if (cfg.waterOn && st.waterLeft <= 0) {
            const slot = String(Math.floor(st.nextWaterAt / 60000));
            const k = 'w:' + slot;
            if (!cfg.notified[k]) {
                cfg.notified[k] = true;
                cfg.lastDrink = now;
                saveCare(cfg);
                try { showNotification('该喝口水了，一杯就好 ☕', 'info', 5000); } catch (e) { }
                try { if (typeof playSound === 'function') playSound('message'); } catch (e) { }
                setTimeout(() => { try { partnerSay('water'); } catch (e) { } }, 1500);
            }
        }

        // 吃饭提醒
        if (cfg.mealOn) {
            const m = st.nextMeal;
            const leave = m.at - now;
            if (leave <= 0 || leave < 60000) { /* 下一餐很近，不提醒 */ }
            (cfg.meals || []).forEach(t => {
                const [hh, mm] = t.split(':').map(Number);
                const d = new Date();
                const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hh || 0, mm || 0, 0, 0).getTime();
                const key = 'm:' + todayStr() + ' ' + t;
                if (now >= at && now - at < 5 * 60000 && !cfg.notified[key]) {
                    cfg.notified[key] = true;
                    saveCare(cfg);
                    try { showNotification(`到点吃饭了（${t}）🍚`, 'info', 5000); } catch (e) { }
                    setTimeout(() => { try { partnerSay('meal'); } catch (e) { } }, 1500);
                }
            });
        }

        // 清理旧记录，避免越攒越多
        try {
            const keys = Object.keys(cfg.notified || {});
            if (keys.length > 60) {
                const keep = {};
                keys.slice(-30).forEach(k => { keep[k] = true; });
                cfg.notified = keep;
                saveCare(cfg);
            }
        } catch (e) { }

        if (window.HomeTools && typeof window.HomeTools.refresh === 'function') window.HomeTools.refresh();
    }

    function startCareTimer() {
        if (careTimer) return;
        careTimer = setInterval(tickCare, 30000);
        setTimeout(tickCare, 1200);
    }

    /* ============================================================
       梦角留言：喝水 / 吃饭 / 步数 / 记账 这些小事上，TA 有概率搭一句
       ============================================================ */
    const SAY_CD = 7 * 60 * 1000;
    const SAY_CHANCE = { water: 0.45, meal: 0.4, steps: 0.35, ledger: 0.4 };

    function sayMap() {
        try { return JSON.parse(localStorage.getItem(keyOf('homeToolSay')) || '{}'); }
        catch (e) { return {}; }
    }

    function setSayMap(m) {
        try { localStorage.setItem(keyOf('homeToolSay'), JSON.stringify(m)); } catch (e) { }
    }

    function taName() {
        if (window.cxPartnerName) return window.cxPartnerName('对方');
        try { if (typeof settings !== 'undefined' && settings.partnerName) return settings.partnerName; } catch (e) { }
        return '对方';
    }

    async function partnerSay(kind) {
        const now = Date.now();
        const map = sayMap();
        if (now - (Number(map[kind]) || 0) < SAY_CD) return false;
        if (Math.random() > (SAY_CHANCE[kind] == null ? 0.35 : SAY_CHANCE[kind])) return false;

        /* 谁说这句话：群里就随机一个成员，单人就是他本人 */
        let speakerName = taName();
        let speakerSid = '';
        try { if (typeof SESSION_ID !== 'undefined' && SESSION_ID) speakerSid = SESSION_ID; } catch (e) { }
        try {
            if (window.GroupRoles && typeof window.GroupRoles.on === 'function' && window.GroupRoles.on()) {
                const sp = window.GroupRoles.pickSpeaker();
                if (sp && sp.name) { speakerName = sp.name; speakerSid = sp.sid || ''; }
            }
        } catch (e) { }

        /* 只从他自己的字卡库里取；没有卡就不说，不用系统自带的句子 */
        let text = '';
        try {
            if (window.CardPool && typeof window.CardPool.pickFor === 'function' && speakerSid) {
                text = (await window.CardPool.pickFor(speakerSid, 46, null)) || '';
            } else if (typeof window.pickCardLine === 'function') {
                text = window.pickCardLine(46, null) || '';
            }
        } catch (e) { text = ''; }
        if (!text) return false;

        map[kind] = now;
        setSayMap(map);

        const msg = {
            id: Date.now() + Math.floor(Math.random() * 1000),
            sender: speakerName,
            text: text,
            timestamp: new Date(),
            status: 'received',
            favorited: false,
            note: null,
            type: 'normal'
        };
        if (speakerSid && speakerSid !== (typeof SESSION_ID !== 'undefined' ? SESSION_ID : '')) {
            msg.groupSid = speakerSid;
            msg.groupName = speakerName;
        }
        try {
            if (typeof window.addMessage === 'function') window.addMessage(msg);
            else if (typeof addMessage === 'function') addMessage(msg);
            else return false;
        } catch (e) { return false; }
        try { if (typeof window.playSound === 'function') window.playSound('message'); } catch (e) { }
        return true;
    }

    /* ============================================================
       通用弹窗外壳
       ============================================================ */
    function ensureModal(id, title, bodyHTML, opts) {
        let m = document.getElementById(id);
        if (m) return m;
        m = document.createElement('div');
        m.id = id;
        m.className = 'hs-modal hs-hidden ht-modal';
        m.innerHTML = `
            <div class="hs-modal-card ht-card">
                <div class="ht-head">
                    <div class="ht-title">${esc(title)}</div>
                    <button class="ht-close" title="关闭"><i class="fas fa-times"></i></button>
                </div>
                <div class="ht-body" id="${id}-body">${bodyHTML || ''}</div>
            </div>`;
        document.body.appendChild(m);
        m.querySelector('.ht-close').addEventListener('click', () => m.classList.add('hs-hidden'));
        m.addEventListener('click', (e) => { if (e.target === m) m.classList.add('hs-hidden'); });
        return m;
    }

    function showModalEl(m) { m.classList.remove('hs-hidden'); }

    /* ============================================================
       三、步数弹窗
       ============================================================ */
    async function openSteps() {
        const m = ensureModal('ht-steps-modal', '今日步数', '<div class="ht-loading">正在数步数…</div>');
        showModalEl(m);
        const list = await allSessionsSteps();
        const mine = mySteps();
        const taNow = taSteps();
        const taName = partnerLabel();
        const body = m.querySelector('.ht-body');
        body.innerHTML = `
            <div class="ht-steps-mine">
                <span class="ht-steps-num">${mine.toLocaleString()}</span>
                <span class="ht-steps-unit">步 · 我今天</span>
            </div>
            <div class="ht-steps-edit">
                <label class="ht-se-row">
                    <span>我的步数</span>
                    <input id="ht-steps-me" type="number" inputmode="numeric" min="0" max="999999" value="${mine}">
                    <button class="ht-se-btn" data-steps-save="me">改</button>
                </label>
                <label class="ht-se-row">
                    <span>${esc(taName)} 的步数</span>
                    <input id="ht-steps-ta" type="number" inputmode="numeric" min="0" max="999999" value="${taNow}">
                    <button class="ht-se-btn" data-steps-save="ta">改</button>
                </label>
                <button class="ht-se-restore" id="ht-steps-restore">恢复自动计步</button>
            </div>
            <div class="ht-list">
                ${list.map(x => `
                    <div class="ht-row${x.mine ? ' active' : ''}">
                        <div class="ht-row-ava"><i class="fas fa-user"></i></div>
                        <div class="ht-row-main">
                            <b>${esc(x.name)}${x.mine ? '（当前）' : ''}</b>
                            <em>${x.steps.toLocaleString()} 步</em>
                        </div>
                        <div class="ht-bar"><i style="width:${Math.min(100, Math.round(x.steps / 150))}%"></i></div>
                    </div>`).join('') || '<div class="ht-empty">还没有别的梦角</div>'}
            </div>
            <div class="ht-hint">步数可以自己改，改完当天就按这个数显示</div>`;

        body.querySelectorAll('[data-steps-save]').forEach(btn => {
            btn.addEventListener('click', () => {
                const isMe = btn.dataset.stepsSave === 'me';
                const inp = document.getElementById(isMe ? 'ht-steps-me' : 'ht-steps-ta');
                if (!inp) return;
                const v = Number(inp.value);
                if (!Number.isFinite(v) || v < 0) {
                    try { showNotification('填个 0 以上的数字吧', 'info', 1600); } catch (e) { }
                    return;
                }
                if (isMe) setManualSteps('me', v);
                else setManualSteps('ta|' + (typeof SESSION_ID !== 'undefined' ? SESSION_ID : 'x'), v);
                try { showNotification(isMe ? `我的步数改成 ${Math.floor(v)}` : `${taName}的步数改成 ${Math.floor(v)}`, 'success', 1800); } catch (e) { }
                if (window.HomeTools) window.HomeTools.refresh();
                openSteps();
            });
        });

        const restore = body.querySelector('#ht-steps-restore');
        if (restore) restore.addEventListener('click', () => {
            clearManualSteps('me');
            clearManualSteps('ta|' + (typeof SESSION_ID !== 'undefined' ? SESSION_ID : 'x'));
            try { showNotification('已恢复自动计步', 'success', 1600); } catch (e) { }
            if (window.HomeTools) window.HomeTools.refresh();
            openSteps();
        });

        setTimeout(() => { try { partnerSay('steps'); } catch (e) { } }, 1200);
    }

    function partnerLabel() {
        if (window.cxPartnerName) return window.cxPartnerName('梦角');
        try { if (typeof settings !== 'undefined' && settings.partnerName) return settings.partnerName; } catch (e) { }
        return '梦角';
    }

    /* ============================================================
       四、喝水吃饭弹窗
       ============================================================ */
    function openCare() {
        const m = ensureModal('ht-care-modal', '喝水 · 吃饭', '<div id="ht-care-body"></div>');
        showModalEl(m);
        renderCare();
    }

    function renderCare() {
        const body = document.getElementById('ht-care-body');
        if (!body) return;
        const cfg = loadCare();
        const st = careStatus();
        body.innerHTML = `
            <div class="ht-block">
                <div class="ht-block-head">
                    <i class="fas fa-mug-hot"></i>
                    <b>喝水提醒</b>
                    <button class="ht-switch${cfg.waterOn ? ' on' : ''}" data-care="water"><i></i></button>
                </div>
                <div class="ht-sub">今天第 <b>${st.cups}</b> 杯 · 下次提醒 ${config_mins(cfg)} 分钟一轮 · 还有 ${minutesToClock(st.waterLeft)}</div>
                <div class="ht-chips">
                    ${[30, 45, 60, 90].map(n => `<button class="ht-chip${Number(cfg.waterEvery) === n ? ' active' : ''}" data-every="${n}">${n} 分钟</button>`).join('')}
                </div>
                <button class="ht-primary" id="ht-drink">我喝了一杯</button>
            </div>

            <div class="ht-block">
                <div class="ht-block-head">
                    <i class="fas fa-utensils"></i>
                    <b>吃饭提醒</b>
                    <button class="ht-switch${cfg.mealOn ? ' on' : ''}" data-care="meal"><i></i></button>
                </div>
                <div class="ht-sub">下一餐 ${st.nextMeal.time} · 还有 ${minutesToClock(st.nextMeal.at - Date.now())}</div>
                <div class="ht-times">
                    ${cfg.meals.map((t, i) => `<input type="time" class="ht-time" data-meal="${i}" value="${esc(t)}">`).join('')}
                </div>
            </div>

            <div class="ht-hint">提醒只在这台设备的浏览器里生效，关掉页面就不会响</div>`;

        body.querySelectorAll('[data-care]').forEach(btn => {
            btn.addEventListener('click', () => {
                const c = loadCare();
                if (btn.dataset.care === 'water') c.waterOn = !c.waterOn;
                else c.mealOn = !c.mealOn;
                saveCare(c);
                renderCare();
                if (window.HomeTools) window.HomeTools.refresh();
            });
        });

        body.querySelectorAll('[data-every]').forEach(btn => {
            btn.addEventListener('click', () => {
                const c = loadCare();
                c.waterEvery = Number(btn.dataset.every) || 60;
                c.lastDrink = Date.now();
                saveCare(c);
                renderCare();
                if (window.HomeTools) window.HomeTools.refresh();
            });
        });

        const drink = document.getElementById('ht-drink');
        if (drink) drink.addEventListener('click', () => {
            const c = loadCare();
            const d = todayStr();
            c.cups[d] = (c.cups[d] || 0) + 1;
            c.lastDrink = Date.now();
            saveCare(c);
            try { showNotification('记下了，第 ' + c.cups[d] + ' 杯 🥛', 'success', 1800); } catch (e) { }
            renderCare();
            if (window.HomeTools) window.HomeTools.refresh();
            setTimeout(() => { try { partnerSay('water'); } catch (e) { } }, 900);
        });

        body.querySelectorAll('[data-meal]').forEach(inp => {
            inp.addEventListener('change', () => {
                const c = loadCare();
                const i = Number(inp.dataset.meal);
                if (inp.value) c.meals[i] = inp.value;
                saveCare(c);
                renderCare();
                if (window.HomeTools) window.HomeTools.refresh();
            });
        });
    }

    function config_mins(cfg) { return Math.max(10, Number(cfg.waterEvery) || 60); }

    /* ============================================================
       五、记账
       ============================================================ */
    let ledgerKind = 'out';

    async function loadLedger() {
        try {
            const v = await localforage.getItem(keyOf('ledger'));
            return Array.isArray(v) ? v : [];
        } catch (e) { return []; }
    }

    async function saveLedger(list) {
        try { await localforage.setItem(keyOf('ledger'), list); } catch (e) { }
    }

    const LEDGER_QUICK = {
        out: ['早饭', '午饭', '晚饭', '奶茶', '打车', '买菜', '话费', '零食'],
        in: ['工资', '红包', '兼职', '报销', '退款']
    };

    function noteIcon(note, kind) {
        const n = String(note || '');
        if (/早|早餐|包子|豆浆/.test(n)) return 'fa-mug-saucer';
        if (/午|晚|饭|餐|外卖/.test(n)) return 'fa-bowl-food';
        if (/奶茶|咖啡|饮|茶/.test(n)) return 'fa-mug-hot';
        if (/打车|公交|地铁|车|油/.test(n)) return 'fa-car-side';
        if (/买|超市|菜|水果/.test(n)) return 'fa-basket-shopping';
        if (/话费|流量|充值/.test(n)) return 'fa-mobile-screen';
        if (/工资|薪/.test(n)) return 'fa-briefcase';
        if (/红包|礼/.test(n)) return 'fa-gift';
        return kind === 'in' ? 'fa-arrow-down' : 'fa-arrow-up';
    }

    function niceDay(day) {
        const d = new Date(day + 'T00:00:00');
        const t = todayStr();
        const y = new Date(Date.now() - 86400000);
        if (day === t) return '今天';
        if (day === todayStr(y)) return '昨天';
        return `${d.getMonth() + 1}月${d.getDate()}日`;
    }

    function fmtMoney(n, sign) {
        const v = Math.abs(Number(n) || 0).toFixed(2);
        return (sign || '') + v;
    }

    async function openLedger() {
        const m = ensureModal('ht-ledger-modal', '记账', '<div id="ht-ledger-body"></div>');
        showModalEl(m);
        ledgerKind = 'out';
        await renderLedger();
    }

    async function renderLedger() {
        const body = document.getElementById('ht-ledger-body');
        if (!body) return;
        const list = await loadLedger();
        const month = todayStr().slice(0, 7);
        let out = 0, inc = 0;
        const dayMap = {};
        list.forEach(it => {
            if (String(it.day || '').slice(0, 7) !== month) return;
            const amt = Number(it.amount) || 0;
            if (it.kind === 'in') inc += amt; else out += amt;
            const d = it.day || '';
            if (!dayMap[d]) dayMap[d] = { out: 0, inc: 0, items: [] };
            if (it.kind === 'in') dayMap[d].inc += amt; else dayMap[d].out += amt;
            dayMap[d].items.push(it);
        });

        const days = Object.keys(dayMap).sort().reverse();
        const groupsHTML = days.map(d => {
            const g = dayMap[d];
            g.items.sort((a, b) => String(b.time || '').localeCompare(String(a.time || '')));
            return `
            <div class="ht-day">
                <div class="ht-day-head">
                    <b>${esc(niceDay(d))}</b>
                    <em>${esc(d.slice(5).replace('-', '/'))}</em>
                    <span>${g.out ? '支出 ¥' + fmtMoney(g.out) : ''}${g.out && g.inc ? ' · ' : ''}${g.inc ? '收入 ¥' + fmtMoney(g.inc) : ''}</span>
                </div>
                ${g.items.map(it => `
                    <div class="ht-item">
                        <span class="ht-item-ic ${it.kind === 'in' ? 'in' : 'out'}"><i class="fas ${noteIcon(it.note, it.kind)}"></i></span>
                        <span class="ht-item-main">
                            <b>${esc(it.note || (it.kind === 'in' ? '收入' : '支出'))}</b>
                            <em>${esc(it.time || '')}</em>
                        </span>
                        <span class="ht-item-amt ${it.kind === 'in' ? 'in' : 'out'}">${it.kind === 'in' ? '+' : '-'}${fmtMoney(it.amount)}</span>
                        <button class="ht-del" data-del="${esc(it.id)}" title="删除"><i class="fas fa-xmark"></i></button>
                    </div>`).join('')}
            </div>`;
        }).join('') || '<div class="ht-empty">这个月还没有账，从上面记第一笔吧</div>';

        body.innerHTML = `
            <div class="ht-money">
                <div class="ht-money-hero">
                    <em>${Number(month.slice(5))} 月结余</em>
                    <b class="${inc - out >= 0 ? 'in' : 'out'}">¥${fmtMoney(inc - out)}</b>
                </div>
                <div class="ht-money-sides">
                    <div><em>支出</em><b class="out">¥${fmtMoney(out)}</b></div>
                    <div><em>收入</em><b class="in">¥${fmtMoney(inc)}</b></div>
                </div>
            </div>

            <div class="ht-form">
                <div class="ht-kind" id="ht-kind">
                    <button class="${ledgerKind === 'out' ? 'active' : ''}" data-kind="out">支出</button>
                    <button class="${ledgerKind === 'in' ? 'active' : ''}" data-kind="in">收入</button>
                </div>
                <div class="ht-amount-row">
                    <span>¥</span>
                    <input id="ht-amount" type="number" inputmode="decimal" step="0.01" placeholder="0.00">
                </div>
                <div class="ht-chips ht-quick">
                    ${(LEDGER_QUICK[ledgerKind] || []).map(n => `<button class="ht-chip" data-quick="${n}">${n}</button>`).join('')}
                </div>
                <input class="ht-input" id="ht-note" type="text" maxlength="20" placeholder="备注（可以点上面的快捷项）">
                <button class="ht-primary" id="ht-add"><i class="fas fa-plus"></i> 记一笔</button>
            </div>

            <div class="ht-ledger">${groupsHTML}</div>`;

        body.querySelectorAll('[data-kind]').forEach(b => b.addEventListener('click', () => {
            ledgerKind = b.dataset.kind;
            renderLedger();
        }));

        body.querySelectorAll('[data-quick]').forEach(b => b.addEventListener('click', () => {
            const note = document.getElementById('ht-note');
            if (note) note.value = b.dataset.quick;
            const amt = document.getElementById('ht-amount');
            if (amt) amt.focus();
        }));

        const add = document.getElementById('ht-add');
        if (add) add.addEventListener('click', async () => {
            const amtRaw = document.getElementById('ht-amount').value;
            const amt = Math.round(parseFloat(amtRaw) * 100) / 100;
            if (!(amt > 0)) { try { showNotification('先填个金额', 'warning', 1600); } catch (e) { } return; }
            const note = (document.getElementById('ht-note').value || '').trim();
            const now = new Date();
            const arr = await loadLedger();
            arr.push({
                id: Date.now() + '' + Math.floor(Math.random() * 999),
                kind: ledgerKind,
                amount: amt,
                note,
                day: todayStr(now),
                time: `${pad(now.getHours())}:${pad(now.getMinutes())}`
            });
            await saveLedger(arr);
            await renderLedger();
            try { showNotification('记下了', 'success', 1400); } catch (e) { }
            setTimeout(() => { try { partnerSay('ledger'); } catch (e) { } }, 1200);
        });

        body.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
            const arr = (await loadLedger()).filter(x => String(x.id) !== String(b.dataset.del));
            await saveLedger(arr);
            await renderLedger();
        }));
    }

    /* ============================================================
       六、经期记录
       ============================================================ */
    function loadPeriod() {
        try {
            const raw = localStorage.getItem(globalKey('periodLog'));
            const v = raw ? JSON.parse(raw) : null;
            return {
                starts: Array.isArray(v && v.starts) ? v.starts : [],
                cycle: Number(v && v.cycle) || 28,
                days: Number(v && v.days) || 5
            };
        } catch (e) { return { starts: [], cycle: 28, days: 5 }; }
    }

    function savePeriod(p) {
        try { localStorage.setItem(globalKey('periodLog'), JSON.stringify(p)); } catch (e) { }
    }

    function daysBetween(a, b) {
        const d1 = new Date(a + 'T00:00:00');
        const d2 = new Date(b + 'T00:00:00');
        return Math.round((d2 - d1) / 86400000);
    }

    let periodMonth = null;   // 'YYYY-MM'

    function openPeriod() {
        const m = ensureModal('ht-period-modal', '经期记录', '<div id="ht-period-body"></div>');
        showModalEl(m);
        if (!periodMonth) periodMonth = todayStr().slice(0, 7);
        renderPeriod();
    }

    function shiftPeriodMonth(n) {
        const [y, mo] = (periodMonth || todayStr().slice(0, 7)).split('-').map(Number);
        const d = new Date(y, mo - 1 + n, 1);
        periodMonth = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
        renderPeriod();
    }

    // 记录期 + 预计期，都算成「日历上的颜色」
    function periodMarks(p) {
        const marks = {};
        const starts = (p.starts || []).slice().sort();
        starts.forEach(s => {
            for (let k = 0; k < p.days; k++) {
                const d = new Date(s + 'T00:00:00');
                d.setDate(d.getDate() + k);
                marks[todayStr(d)] = 'period';
            }
        });
        if (starts.length) {
            const last = starts[starts.length - 1];
            let nd = new Date(last + 'T00:00:00');
            nd.setDate(nd.getDate() + p.cycle);
            const now = new Date();
            let guard = 0;
            while (nd.getTime() + p.cycle * 86400000 < now.getTime() && guard++ < 40) {
                nd.setDate(nd.getDate() + p.cycle);
            }
            for (let k = 0; k < p.days; k++) {
                const d = new Date(nd);
                d.setDate(d.getDate() + k);
                const key = todayStr(d);
                if (!marks[key]) marks[key] = 'predicted';
            }
        }
        return marks;
    }

    function renderPeriod() {
        const body = document.getElementById('ht-period-body');
        if (!body) return;
        const p = loadPeriod();
        const starts = p.starts.slice().sort();
        const last = starts[starts.length - 1];
        const today = todayStr();
        const marks = periodMarks(p);

        let sumHTML = `<div class="ht-period-empty">先点日历上任意一天，记下开始的日子</div>`;
        if (last) {
            const nextDate = new Date(last + 'T00:00:00');
            nextDate.setDate(nextDate.getDate() + p.cycle);
            const nextStr = todayStr(nextDate);
            const left = daysBetween(today, nextStr);
            sumHTML = `
                <div class="ht-period-sum">
                    <div><em>最近一次</em><b>${esc(last.slice(5).replace('-', '/'))}</b></div>
                    <div><em>已经</em><b>${daysBetween(last, today)} 天</b></div>
                    <div><em>下次预计</em><b>${esc(nextStr.slice(5).replace('-', '/'))}</b></div>
                    <div><em>还有</em><b class="${left <= 3 ? 'soon' : ''}">${left >= 0 ? left + ' 天' : '晚了 ' + Math.abs(left) + ' 天'}</b></div>
                </div>`;
        }

        // 当月日历
        const [y, mo] = periodMonth.split('-').map(Number);
        const first = new Date(y, mo - 1, 1);
        const startWeek = first.getDay();
        const daysInMonth = new Date(y, mo, 0).getDate();
        const prevDays = new Date(y, mo - 1, 0).getDate();

        const cells = [];
        for (let i = 0; i < startWeek; i++) {
            const dayNum = prevDays - startWeek + i + 1;
            const d = new Date(y, mo - 2, dayNum);
            cells.push({ day: dayNum, key: todayStr(d), out: true });
        }
        for (let d = 1; d <= daysInMonth; d++) {
            cells.push({ day: d, key: `${y}-${pad(mo)}-${pad(d)}`, out: false });
        }
        while (cells.length % 7 !== 0) {
            const dayNum = cells.length - startWeek - daysInMonth + 1;
            const d = new Date(y, mo, dayNum);
            cells.push({ day: dayNum, key: todayStr(d), out: true });
        }

        const calHTML = `
            <div class="ht-cal-head">
                <button class="ht-cal-nav" data-pm="-1" title="上个月"><i class="fas fa-chevron-left"></i></button>
                <div class="ht-cal-title">${y} 年 ${mo} 月</div>
                <button class="ht-cal-nav" data-pm="1" title="下个月"><i class="fas fa-chevron-right"></i></button>
            </div>
            <div class="ht-week">
                <i>日</i><i>一</i><i>二</i><i>三</i><i>四</i><i>五</i><i>六</i>
            </div>
            <div class="ht-cal">
                ${cells.map(c => {
                    const mk = marks[c.key];
                    const cls = ['ht-cday'];
                    if (c.out) cls.push('out');
                    if (c.key === today) cls.push('today');
                    if (mk === 'period') cls.push('period');
                    if (mk === 'predicted') cls.push('predicted');
                    if (p.starts.indexOf(c.key) > -1) cls.push('start');
                    return `<button class="${cls.join(' ')}" data-day="${c.key}"><span>${c.day}</span></button>`;
                }).join('')}
            </div>
            <div class="ht-legend">
                <span><i class="dot period"></i>经期</span>
                <span><i class="dot predicted"></i>预计</span>
                <span><i class="dot today"></i>今天</span>
                <em>点日期可以记 / 取消「开始的那天」</em>
            </div>`;

        body.innerHTML = `
            ${sumHTML}
            ${calHTML}
            <div class="ht-block">
                <div class="ht-block-head"><i class="fas fa-arrows-rotate"></i><b>周期长度</b></div>
                <div class="ht-chips">
                    ${[26, 28, 30, 32].map(n => `<button class="ht-chip${p.cycle === n ? ' active' : ''}" data-cycle="${n}">${n} 天</button>`).join('')}
                </div>
                <div class="ht-block-head" style="margin-top:10px;"><i class="fas fa-droplet"></i><b>经期天数</b></div>
                <div class="ht-chips">
                    ${[3, 4, 5, 6, 7].map(n => `<button class="ht-chip${p.days === n ? ' active' : ''}" data-pdays="${n}">${n} 天</button>`).join('')}
                </div>
            </div>
            <button class="ht-primary" id="ht-period-add">${p.starts.indexOf(today) > -1 ? '今天已在记录里' : '记录今天开始'}</button>
            <div class="ht-hint">只存在这台设备上，不会上传</div>`;

        body.querySelectorAll('[data-pm]').forEach(b => b.addEventListener('click', () => shiftPeriodMonth(Number(b.dataset.pm))));

        body.querySelectorAll('[data-day]').forEach(b => b.addEventListener('click', () => {
            const key = b.dataset.day;
            const p2 = loadPeriod();
            if (p2.starts.indexOf(key) > -1) {
                p2.starts = p2.starts.filter(x => x !== key);
                savePeriod(p2);
                renderPeriod();
                try { showNotification('已取消 ' + key.slice(5).replace('-', '/'), 'info', 1500); } catch (e) { }
            } else {
                p2.starts.push(key);
                p2.starts.sort();
                savePeriod(p2);
                periodMonth = key.slice(0, 7);
                renderPeriod();
                try { showNotification('已记在 ' + key.slice(5).replace('-', '/'), 'success', 1600); } catch (e) { }
            }
        }));

        const add = document.getElementById('ht-period-add');
        if (add) add.addEventListener('click', () => {
            const p2 = loadPeriod();
            if (p2.starts.indexOf(today) < 0) {
                p2.starts.push(today);
                savePeriod(p2);
                renderPeriod();
                try { showNotification('已记录，好好照顾自己', 'success', 1800); } catch (e) { }
            }
        });

        body.querySelectorAll('[data-cycle]').forEach(b => b.addEventListener('click', () => {
            const p2 = loadPeriod();
            p2.cycle = Number(b.dataset.cycle) || 28;
            savePeriod(p2);
            renderPeriod();
        }));

        body.querySelectorAll('[data-pdays]').forEach(b => b.addEventListener('click', () => {
            const p2 = loadPeriod();
            p2.days = Number(b.dataset.pdays) || 5;
            savePeriod(p2);
            renderPeriod();
        }));
    }

    /* ============================================================
       主页小组件刷新
       ============================================================ */
    function refresh() {
        const st = careStatus();
        const taNum = document.querySelector('[data-ht="steps-ta"]');
        const meNum = document.querySelector('[data-ht="steps-me"]');
        if (taNum) taNum.textContent = taSteps().toLocaleString();
        if (meNum) meNum.textContent = '我 ' + mySteps().toLocaleString();

        const water = document.querySelector('[data-ht="water"]');
        if (water) {
            water.textContent = st.cfg.waterOn
                ? `第 ${st.cups} 杯 · 还有 ${shortSpan(st.waterLeft)}`
                : '喝水提醒已关';
        }
        const meal = document.querySelector('[data-ht="meal"]');
        if (meal) {
            meal.textContent = st.cfg.mealOn
                ? `${st.nextMeal.time} · 还有 ${shortSpan(st.nextMeal.at - Date.now())}`
                : '吃饭提醒已关';
        }
    }

    // 小方块里放不下「12 小时 42 分后」，压成 12h42m
    function shortSpan(ms) {
        const m = Math.max(0, Math.round(ms / 60000));
        const h = Math.floor(m / 60);
        return h > 0 ? `${h}h${m % 60}m` : `${m}m`;
    }

    function boot() {
        startCareTimer();
        setTimeout(refresh, 600);
    }

    window.HomeTools = {
        refresh,
        openSteps,
        openCare,
        openLedger,
        openPeriod,
        mySteps,
        taSteps,
        loadCare,
        saveCare,
        careStatus
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
