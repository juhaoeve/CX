/**
 * intimate.js —— 亲密付
 *
 * 钱包里的一格：请求对方开通亲密付，开通之后买东西可以直接刷他的钱，
 * 每一笔都会通知到他，并且生成一张账单寄到他的邮箱。
 */
(function () {
    'use strict';

    const CFG = {
        agreeChance: 0.62,
        limitMin: 300,
        limitMax: 2000,
        cycleDays: 30,
        raiseChance: 0.55,      // 申请提额时他同意的概率
        raiseMin: 300,
        raiseMax: 1200,
        raiseCooldown: 24 * 60 * 60 * 1000   // 一天只能求一次提额
    };

    let st = null;

    function key() {
        try { return getStorageKey('intimatePay'); } catch (e) { return 'intimatePay'; }
    }

    function partnerName() {
        try { return (typeof settings !== 'undefined' && settings.partnerName) || '对方'; } catch (e) { return '对方'; }
    }

    function money(n) {
        const v = Number(n) || 0;
        return '¥' + v.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }

    function todayKey() {
        const d = new Date();
        return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    }

    function load() {
        if (st) return st;
        let o = null;
        try { o = JSON.parse(localStorage.getItem(key()) || 'null'); } catch (e) { }
        st = Object.assign({
            on: false,
            requestedAt: 0,
            limit: 0,
            used: 0,
            cycleAt: 0,
            lastRaise: 0,
            history: []
        }, o || {});
        if (!Array.isArray(st.history)) st.history = [];
        /* 满 30 天额度重置 */
        if (st.on && st.cycleAt && Date.now() - st.cycleAt > CFG.cycleDays * 86400000) {
            st.used = 0;
            st.cycleAt = Date.now();
            save();
        }
        return st;
    }

    function save() {
        try { localStorage.setItem(key(), JSON.stringify(st)); } catch (e) { }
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

    function cardLine() {
        try {
            if (typeof window.pickCardLine === 'function') return window.pickCardLine(40, null) || '';
        } catch (e) { }
        return '';
    }

    function toast(text) {
        if (typeof window.showNotification === 'function') window.showNotification(text, 'success', 2400);
    }

    /* ---------- 请求开通 ---------- */
    function request() {
        load();
        if (st.on) return true;
        st.requestedAt = Date.now();
        const ok = Math.random() < CFG.agreeChance;
        if (ok) {
            st.on = true;
            st.limit = Math.round((CFG.limitMin + Math.random() * (CFG.limitMax - CFG.limitMin)) / 50) * 50;
            st.used = 0;
            st.cycleAt = Date.now();
        }
        save();
        render();
        if (ok) {
            sysMsg(`「${partnerName()}」给你开了亲密付，每月额度 ${money(st.limit)}`);
            setTimeout(() => taSays(cardLine() || '随便刷，别太狠。'), 900);
            toast('亲密付开通了');
            try {
                if (window.Mailbox) {
                    window.Mailbox.pushNotice({
                        subject: '亲密付已开通',
                        body: `已为对方开通亲密付，每月额度 ${money(st.limit)}，每一笔消费都会同步账单。`,
                        fromMe: false
                    });
                }
            } catch (e) { }
        } else {
            sysMsg(`「${partnerName()}」没同意开通亲密付`);
            setTimeout(() => taSays(cardLine() || '这事以后再说。'), 900);
        }
        return ok;
    }

    function closeIt() {
        load();
        st.on = false;
        st.used = 0;
        save();
        render();
        sysMsg(`「${partnerName()}」关闭了亲密付`);
    }

    /* ---------- 申请提高额度 ---------- */
    function raiseLeftMs() {
        load();
        return Math.max(0, CFG.raiseCooldown - (Date.now() - Number(st.lastRaise || 0)));
    }

    function raiseLimit() {
        load();
        if (!st.on) return { ok: false, why: 'off' };
        const left = raiseLeftMs();
        if (left > 0) {
            toast('刚提过，' + Math.ceil(left / 3600000) + ' 小时后再求他');
            return { ok: false, why: 'cool' };
        }
        st.lastRaise = Date.now();
        const before = st.limit;
        const ok = Math.random() < CFG.raiseChance;
        if (ok) {
            const add = Math.round((CFG.raiseMin + Math.random() * (CFG.raiseMax - CFG.raiseMin)) / 50) * 50;
            st.limit = Number((before + add).toFixed(2));
            save();
            render();
            sysMsg(`「${partnerName()}」把你的亲密付额度提到 ${money(st.limit)}`);
            setTimeout(() => taSays(cardLine() || '不够用再说。'), 900);
            toast('额度提高了 ' + money(add));
            try {
                if (window.Mailbox && window.Mailbox.pushNotice) {
                    window.Mailbox.pushNotice({
                        subject: '亲密付额度调整',
                        body: `每月额度从 ${money(before)} 调整为 ${money(st.limit)}。`
                    });
                }
            } catch (e) { }
        } else {
            save();
            render();
            sysMsg(`「${partnerName()}」没同意提高额度`);
            setTimeout(() => taSays(cardLine() || '先按这个额度用。'), 900);
        }
        return { ok: ok, limit: st.limit };
    }

    /* ---------- 花钱 ---------- */
    function canUse(amount) {
        load();
        if (!st.on) return { ok: false, why: 'off' };
        if (Number(amount) > st.limit - st.used) return { ok: false, why: 'limit' };
        return { ok: true, why: '' };
    }

    function spend(amount, title, orderId) {
        load();
        const amt = Number(amount) || 0;
        const chk = canUse(amt);
        if (!chk.ok) return chk;
        if (window.WalletFeature && window.WalletFeature.adjust) {
            window.WalletFeature.adjust('ta', -amt);
        }
        st.used = Number((st.used + amt).toFixed(2));
        st.history.unshift({ t: Date.now(), title: title || '消费', amount: amt, orderId: orderId || '' });
        st.history = st.history.slice(0, 12);
        save();
        sysMsg(`你用亲密付买了「${title}」，${money(amt)} 从「${partnerName()}」的账户扣了`);
        try {
            if (window.Mailbox && window.Mailbox.pushBill) {
                window.Mailbox.pushBill({ title: title, amount: amt, orderId: orderId });
            }
        } catch (e) { }
        return { ok: true, why: '' };
    }

    /* ---------- 渲染 ---------- */
    let host = null;

    function render() {
        if (!host) return;
        load();
        if (!st.on) {
            host.innerHTML = `
                <div class="im-card">
                    <div class="im-head"><i class="fas fa-hand-holding-heart"></i> 亲密付</div>
                    <div class="im-sub">开通之后，你买东西可以直接刷「${partnerName()}」的钱，每一笔都会通知到他，并寄一份账单到他的邮箱。</div>
                    <button class="rs-go im-btn" id="im-req">请求开通亲密付</button>
                    <div class="im-hint">${st.requestedAt ? '上次求过了，再求一次也行。' : '他会不会答应，看他的心情。'}</div>
                </div>`;
        } else {
            const left = Math.max(0, st.limit - st.used);
            const pct = Math.min(100, Math.round((st.used / Math.max(1, st.limit)) * 100));
            host.innerHTML = `
                <div class="im-card">
                    <div class="im-head"><i class="fas fa-hand-holding-heart"></i> 亲密付 <span class="im-on">已开通</span></div>
                    <div class="im-nums">
                        <div><span>每月额度</span><b>${money(st.limit)}</b></div>
                        <div><span>本期已用</span><b>${money(st.used)}</b></div>
                        <div><span>还能刷</span><b class="im-left">${money(left)}</b></div>
                    </div>
                    <div class="im-bar"><i style="width:${pct}%"></i></div>
                    <div class="im-list">
                        ${st.history.length ? st.history.map(h => `
                            <div class="im-row">
                                <b>${h.title}</b>
                                <span>-${money(h.amount)}</span>
                            </div>`).join('') : '<div class="im-empty">还没刷过他的钱</div>'}
                    </div>
                    <button class="im-raise" id="im-raise"><i class="fas fa-arrow-up"></i> 申请提高额度</button>
                    <div class="im-hint">${raiseLeftMs() > 0
                        ? '刚提过，' + Math.ceil(raiseLeftMs() / 3600000) + ' 小时后才能再求他'
                        : '额度不够的话，可以再跟他商量商量'}</div>
                    <button class="im-off" id="im-off">解除亲密付</button>
                </div>`;
        }
        const req = host.querySelector('#im-req');
        if (req) req.addEventListener('click', request);
        const off = host.querySelector('#im-off');
        if (off) off.addEventListener('click', closeIt);
        const raise = host.querySelector('#im-raise');
        if (raise) raise.addEventListener('click', () => raiseLimit());
    }

    function mount(el) {
        host = el;
        render();
        return true;
    }

    window.Intimate = {
        mount,
        request,
        render,
        spend,
        canUse,
        raise: raiseLimit,
        get raiseLeftMs() { return raiseLeftMs(); },
        get state() { return load(); },
        get on() { return !!load().on; }
    };
})();
