/**
 * shop.js —— 商城
 *
 * 一间小商店：日常生活和礼物都在这儿买。
 * 付款三条路：自己付、让他付、刷亲密付（他要知道，也会收到账单）。
 */
(function () {
    'use strict';

    const GOODS = [
        { id: 'milktea', name: '奶茶', emoji: '🧋', price: 18, cat: '日常' },
        { id: 'cake', name: '小蛋糕', emoji: '🍰', price: 88, cat: '日常' },
        { id: 'flower', name: '花束', emoji: '💐', price: 128, cat: '礼物' },
        { id: 'scarf', name: '围巾', emoji: '🧣', price: 169, cat: '礼物' },
        { id: 'lipstick', name: '口红', emoji: '💄', price: 219, cat: '礼物' },
        { id: 'coat', name: '外套', emoji: '🧥', price: 399, cat: '日常' },
        { id: 'perfume', name: '香水', emoji: '🌸', price: 780, cat: '礼物' },
        { id: 'earphone', name: '耳机', emoji: '🎧', price: 899, cat: '日常' },
        { id: 'necklace', name: '项链', emoji: '📿', price: 1599, cat: '礼物' },
        { id: 'phone', name: '手机', emoji: '📱', price: 5999, cat: '日常' }
    ];

    const PAY_ASKS = ['这个能不能你付呀', '帮我买这个好不好', '我钱不够了……先借我点'];
    const PAY_REFUSE = ['自己买。', '下次请你。', '这个太贵了。', '你先攒攒。'];

    const GIFT_NOTE_CHANCE = 0.7;   // 收到礼物后，他留言的概率
    const GIFT_KEEP_CHANCE = 0.3;   // 他把你送的礼物收进「宝贝」的概率

    /* 他自己买东西送你 */
    const TA_BUY = {
        bootDelayMin: 90000,
        bootDelayMax: 200000,
        bootChance: 0.4,
        tickMs: 6 * 60 * 1000,
        tickChance: 0.15,
        cooldown: 40 * 60 * 1000,
        noteChance: 0.85
    };

    let S = null;
    let screen = null;
    let sheet = null;
    let cur = null;

    function storeKey() {
        try { return getStorageKey('shopOrders'); } catch (e) { return 'shopOrders'; }
    }

    function partnerName() {
        try { return (typeof settings !== 'undefined' && settings.partnerName) || '对方'; } catch (e) { return '对方'; }
    }

    function money(n) {
        const v = Number(n) || 0;
        return '¥' + v.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }

    function load() {
        if (S) return S;
        try {
            const raw = localStorage.getItem(storeKey());
            const o = raw ? JSON.parse(raw) : null;
            if (Array.isArray(o)) { S = { orders: o }; return S; }
            if (o && Array.isArray(o.orders)) { S = o; return S; }
        } catch (e) { }
        S = { orders: [] };
        return S;
    }

    function save() {
        try { localStorage.setItem(storeKey(), JSON.stringify(S)); } catch (e) { }
    }

    function bal() {
        const w = window.WalletFeature;
        return w && w.balance ? w.balance : { me: 0, ta: 0 };
    }

    function cardLine(max) {
        try {
            if (typeof window.pickCardLine === 'function') return window.pickCardLine(max || 40, null) || '';
        } catch (e) { }
        return '';
    }

    function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

    function toast(text, type) {
        if (typeof window.showNotification === 'function') window.showNotification(text, type || 'success', 2400);
    }

    function sysMsg(text) {
        try {
            addMessage({
                id: Date.now() + Math.random(),
                sender: null,
                text: text,
                type: 'system',
                timestamp: new Date(),
                status: 'received'
            });
            if (typeof renderMessages === 'function') renderMessages(true);
        } catch (e) { }
    }

    function taSays(text) {
        if (!text) return;
        try {
            addMessage({
                id: Date.now() + Math.random(),
                sender: partnerName(),
                text: text,
                timestamp: new Date(),
                status: 'received',
                favorited: false,
                note: null,
                type: 'normal'
            });
            if (typeof renderMessages === 'function') renderMessages(true);
        } catch (e) { }
    }

    /* 他给你买东西：在聊天里落一张礼物卡，备注写他留的那句话 */
    function taGift(g, note) {
        try {
            addMessage({
                id: Date.now() + Math.random(),
                sender: partnerName(),
                text: '',
                type: 'normal',
                special: {
                    kind: 'gift',
                    gift: {
                        emoji: g.emoji || '🎁',
                        name: g.name,
                        price: g.price,
                        note: note || '',
                        from: partnerName()
                    }
                },
                timestamp: new Date(),
                status: 'received',
                favorited: false,
                note: null
            });
            if (typeof renderMessages === 'function') renderMessages(true);
            if (typeof saveData === 'function') saveData();
        } catch (e) { }
    }

    /* ---------- 界面 ---------- */
    function build() {
        if (screen) return screen;
        screen = document.createElement('div');
        screen.id = 'shop-screen';
        screen.className = 'sh-hidden';
        screen.innerHTML = `
            <div class="sh-head">
                <button class="sh-back" id="sh-back"><i class="fas fa-chevron-left"></i></button>
                <div class="sh-title">商城</div>
                <div class="sh-coins" id="sh-bal">¥0.00</div>
            </div>
            <div class="sh-body">
                <div class="sh-tip">挑一样东西，付款方式来选</div>
                <div class="sh-grid" id="sh-grid"></div>
                <div class="sh-orders" id="sh-orders"></div>
            </div>
            <div class="sh-mask sh-hidden" id="sh-mask">
                <div class="sh-sheet" id="sh-sheet"></div>
            </div>`;
        document.body.appendChild(screen);
        screen.querySelector('#sh-back').addEventListener('click', close);
        screen.querySelector('#sh-mask').addEventListener('click', (e) => {
            if (e.target.id === 'sh-mask') closeSheet();
        });
        screen.querySelector('#sh-grid').addEventListener('click', (e) => {
            const b = e.target.closest('[data-goods]');
            if (!b) return;
            openItem(b.dataset.goods);
        });
        bindOrderHold(screen.querySelector('#sh-orders'));
        return screen;
    }

    /* 最近买的：长按删除 */
    let orderHoldTimer = null;
    let orderHoldFired = false;

    function bindOrderHold(host) {
        if (!host || host.dataset.holdBound === '1') return;
        host.dataset.holdBound = '1';

        const clearHold = () => {
            if (orderHoldTimer) { clearTimeout(orderHoldTimer); orderHoldTimer = null; }
            const on = host.querySelector('.sh-order-row.holding');
            if (on) on.classList.remove('holding');
        };

        host.addEventListener('pointerdown', (e) => {
            const row = e.target.closest('.sh-order-row');
            if (!row) return;
            orderHoldFired = false;
            clearHold();
            row.classList.add('holding');
            orderHoldTimer = setTimeout(() => {
                orderHoldTimer = null;
                orderHoldFired = true;
                row.classList.remove('holding');
                delOrder(Number(row.dataset.idx));
            }, 620);
        });
        ['pointerup', 'pointerleave', 'pointercancel', 'pointermove'].forEach((ev) => {
            host.addEventListener(ev, clearHold);
        });
        host.addEventListener('click', (e) => {
            if (!orderHoldFired) return;
            orderHoldFired = false;
            e.preventDefault();
            e.stopPropagation();
        }, true);
    }

    function delOrder(idx) {
        load();
        if (!S.orders || !S.orders[idx]) return;
        const name = S.orders[idx].name;
        S.orders.splice(idx, 1);
        save();
        render();
        toast('删掉了 · ' + name);
    }

    function render() {
        if (!screen) return;
        load();
        const b = bal();
        const balEl = screen.querySelector('#sh-bal');
        if (balEl) balEl.textContent = money(b.me);

        const grid = screen.querySelector('#sh-grid');
        if (grid) {
            grid.innerHTML = GOODS.map(g => `
                <button class="sh-item" data-goods="${g.id}">
                    <span class="sh-emoji">${g.emoji}</span>
                    <span class="sh-name">${g.name}</span>
                    <span class="sh-price">${money(g.price)}</span>
                </button>`).join('');
        }

        const orders = screen.querySelector('#sh-orders');
        if (orders) {
            const list = (S.orders || []).slice(0, 3);
            orders.innerHTML = list.length ? `
                <div class="sh-orders-head">最近买的<em>长按可以删</em></div>
                ${list.map((o, i) => `<div class="sh-order-row" data-idx="${i}">
                    <b>${o.name}</b>
                    <span class="sh-order-pay ${o.pay}">${o.pay === 'self' ? '自己付' : o.pay === 'him' ? '他付的' : o.pay === 'gift' ? '送他的' : o.pay === 'fromTa' ? '他送的' : '亲密付'}</span>
                    <em>${money(o.price)}</em>
                </div>`).join('')}` : '';
        }
    }

    function closeSheet() {
        if (!screen) return;
        const m = screen.querySelector('#sh-mask');
        if (m) m.classList.add('sh-hidden');
    }

    function openItem(id) {
        load();
        cur = GOODS.find(g => g.id === id);
        if (!cur) return;
        const b = bal();
        const im = window.Intimate ? window.Intimate.state : { on: false, limit: 0, used: 0 };
        const left = im.on ? Math.max(0, im.limit - im.used) : 0;
        const sheetEl = screen.querySelector('#sh-sheet');
        sheetEl.innerHTML = `
            <div class="sh-sheet-head">
                <span class="sh-sheet-emoji">${cur.emoji}</span>
                <div>
                    <b>${cur.name}</b>
                    <em>${money(cur.price)}</em>
                </div>
            </div>
            <div class="sh-pay-list">
                <button class="sh-pay" data-pay="self">
                    <i class="fas fa-wallet"></i>
                    <span><b>自己支付</b><em>我的余额 ${money(b.me)}</em></span>
                </button>
                <button class="sh-pay gift" data-pay="gift">
                    <i class="fas fa-gift"></i>
                    <span><b>给他买</b><em>你自己付钱，直接寄给他</em></span>
                </button>
                <button class="sh-pay" data-pay="him">
                    <i class="fas fa-heart"></i>
                    <span><b>让他支付</b></span>
                </button>
                <button class="sh-pay ${im.on ? '' : 'off'}" data-pay="intimate">
                    <i class="fas fa-hand-holding-heart"></i>
                    <span><b>亲密付</b><em>${im.on ? '还能刷 ' + money(left) : '还没开通，去钱包里求他'}</em></span>
                </button>
            </div>
            <button class="sh-cancel" id="sh-cancel">再想想</button>`;
        screen.querySelector('#sh-mask').classList.remove('sh-hidden');
        sheetEl.querySelector('#sh-cancel').addEventListener('click', closeSheet);
        sheetEl.querySelectorAll('[data-pay]').forEach(btn => {
            btn.addEventListener('click', () => payWith(btn.dataset.pay));
        });
    }

    function record(pay) {
        load();
        S.orders.unshift({
            id: 'o' + Date.now().toString(36),
            name: cur.name,
            price: cur.price,
            pay: pay,
            time: Date.now()
        });
        S.orders = S.orders.slice(0, 20);
        save();
    }

    function payWith(pay) {
        if (!cur) return;
        const b = bal();
        const price = cur.price;

        if (pay === 'self') {
            if (b.me < price) { toast('余额不够，先去钱包补点', 'warning'); return; }
            if (window.WalletFeature && window.WalletFeature.adjust) window.WalletFeature.adjust('me', -price);
            record('self');
            sysMsg(`你自己付钱买了「${cur.name}」，${money(price)}`);
            toast('买到了 ' + cur.name);
            closeSheet();
            render();
            return;
        }

        if (pay === 'gift') {
            if (b.me < price) { toast('余额不够，先去钱包补点', 'warning'); return; }
            if (window.WalletFeature && window.WalletFeature.adjust) window.WalletFeature.adjust('me', -price);
            record('gift');
            closeSheet();
            sysMsg(`你给「${partnerName()}」买了「${cur.name}」，${money(price)}，寄到他那儿了`);
            toast('礼物寄出去了');
            render();
            const g = { name: cur.name, emoji: cur.emoji, price: cur.price, id: cur.id };
            setTimeout(() => {
                let note = '';
                if (Math.random() < GIFT_NOTE_CHANCE) {
                    note = cardLine(60) || '';
                    if (note) taSays(note);
                }
                if (Math.random() < GIFT_KEEP_CHANCE) {
                    try {
                        if (window.Treasure) {
                            window.Treasure.offer({
                                kind: 'gift',
                                title: g.name,
                                emoji: g.emoji,
                                price: g.price,
                                note: note,
                                text: '他收下了你寄的' + g.name
                            });
                        }
                    } catch (e) { }
                }
            }, 2500 + Math.random() * 4000);
            return;
        }

        if (pay === 'him') {
            closeSheet();
            sysMsg(`你跟「${partnerName()}」说：${pick(PAY_ASKS)}（${cur.name} ${money(price)}）`);
            render();
            const ok = Math.random() < 0.6 && b.ta >= price;
            if (ok) {
                setTimeout(() => {
                    if (window.WalletFeature && window.WalletFeature.adjust) window.WalletFeature.adjust('ta', -price);
                    record('him');
                    sysMsg(`「${partnerName()}」替你付了「${cur.name}」的 ${money(price)}`);
                    taSays(cardLine() || '买吧。');
                    toast('他付了');
                    render();
                }, 1600 + Math.random() * 1400);
            } else {
                setTimeout(() => {
                    sysMsg(`「${partnerName()}」没替你付`);
                    taSays(cardLine() || pick(PAY_REFUSE));
                    render();
                }, 1600 + Math.random() * 1400);
            }
            return;
        }

        if (pay === 'intimate') {
            const IM = window.Intimate;
            if (!IM) { toast('亲密付还没加载好', 'warning'); return; }
            if (!IM.on) { toast('先去钱包里求他开通亲密付', 'warning'); return; }
            const chk = IM.canUse(price);
            if (!chk.ok) {
                toast(chk.why === 'limit' ? '这个月额度不够了' : '亲密付没开通', 'warning');
                return;
            }
            const r = IM.spend(price, cur.name, '');
            if (!r.ok) { toast('这一笔刷不了', 'warning'); return; }
            record('intimate');
            toast('刷了他的亲密付');
            closeSheet();
            render();
        }
    }

    function open() {
        load();
        build();
        render();
        screen.classList.remove('sh-hidden');
    }

    function close() {
        if (!screen) return;
        closeSheet();
        screen.classList.add('sh-hidden');
    }

    /* ---------- 他自己买了送你 ---------- */
    function taBuyMetaKey() {
        try { return getStorageKey('taGiftMeta'); } catch (e) { return 'taGiftMeta'; }
    }

    function taBuyMeta() {
        try { return JSON.parse(localStorage.getItem(taBuyMetaKey()) || '{}') || {}; } catch (e) { return {}; }
    }

    function saveTaBuyMeta(m) {
        try { localStorage.setItem(taBuyMetaKey(), JSON.stringify(m)); } catch (e) { }
    }

    /* 挑一件他买得起的东西，偏向他常买的价位 */
    function pickAffordable() {
        const b = bal();
        const pool = GOODS.filter(g => g.price <= b.ta);
        if (!pool.length) return null;
        const cheap = pool.filter(g => g.price <= 300);
        const from = (cheap.length && Math.random() < 0.72) ? cheap : pool;
        return pick(from);
    }

    function taBuy(force) {
        load();
        const m = taBuyMeta();
        if (!force) {
            if (Date.now() - Number(m.last || 0) < TA_BUY.cooldown) return null;
        }
        const g = pickAffordable();
        if (!g) return null;
        const b = bal();
        if (b.ta < g.price) return null;

        if (window.WalletFeature && window.WalletFeature.adjust) window.WalletFeature.adjust('ta', -g.price);
        load();
        S.orders.unshift({
            id: 'o' + Date.now().toString(36),
            name: g.name,
            price: g.price,
            pay: 'fromTa',
            time: Date.now()
        });
        S.orders = S.orders.slice(0, 20);
        save();
        m.last = Date.now();
        m.count = Number(m.count || 0) + 1;
        saveTaBuyMeta(m);

        const note = (Math.random() < TA_BUY.noteChance) ? cardLine(60) : '';
        taGift(g, note || '看到就给你买了，别嫌贵。');
        toast('他给你买了 ' + g.name);
        if (screen && !screen.classList.contains('sh-hidden')) render();
        return g;
    }

    function bootTaBuy() {
        setTimeout(() => {
            if (Math.random() < TA_BUY.bootChance) taBuy(false);
        }, TA_BUY.bootDelayMin + Math.random() * (TA_BUY.bootDelayMax - TA_BUY.bootDelayMin));
        setInterval(() => {
            if (Math.random() > TA_BUY.tickChance) return;
            taBuy(false);
        }, TA_BUY.tickMs);
    }

    window.Shop = {
        open,
        close,
        taBuy: () => taBuy(true),
        get orders() { return load().orders; }
    };
    window.MarketGoods = GOODS;

    bootTaBuy();
})();
