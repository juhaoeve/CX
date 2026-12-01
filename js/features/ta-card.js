/**
 * ta-card.js —— 对方的存款卡
 *
 * 点钱包里「对方 的余额」那张卡，翻开他的储蓄卡：
 * 卡面、余额、最近收支流水。卡里的钱会自己动 —— 有进有出，都记在流水里。
 * 余额与 wallet.js 共用 {APP_PREFIX}{SESSION}_walletBalance。
 */
(function () {
    'use strict';

    const CFG = {
        tickMs: 3 * 60 * 1000,
        tickChance: 0.26,
        maxFlow: 14
    };

    const INCOME = [
        { title: '工资入账', min: 5200, max: 11800 },
        { title: '项目尾款', min: 800, max: 4200 },
        { title: '报销到账', min: 60, max: 480 },
        { title: '转账收到', min: 50, max: 600 },
        { title: '理财收益', min: 8, max: 160 },
        { title: '退款', min: 12, max: 260 }
    ];

    const SPEND = [
        { title: '外卖', min: 18, max: 62 },
        { title: '奶茶', min: 9, max: 32 },
        { title: '打车', min: 12, max: 58 },
        { title: '超市', min: 40, max: 320 },
        { title: '电影票', min: 39, max: 96 },
        { title: '游戏充值', min: 6, max: 328 },
        { title: '房租', min: 1600, max: 3200 },
        { title: '话费', min: 30, max: 100 }
    ];

    let card = null;
    let panel = null;

    function key() {
        try { return getStorageKey('taCard'); } catch (e) { return 'taCard'; }
    }

    function partnerName() {
        try { return (typeof settings !== 'undefined' && settings.partnerName) || '对方'; } catch (e) { return '对方'; }
    }

    function wallet() {
        return (window.WalletFeature && typeof window.WalletFeature.adjust === 'function') ? window.WalletFeature : null;
    }

    function taBal() {
        const w = window.WalletFeature;
        return w && w.balance ? Number(w.balance.ta) || 0 : 0;
    }

    function money(n) {
        const v = Number(n) || 0;
        return '¥' + v.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }

    function rnd(a, b) { return a + Math.random() * (b - a); }
    function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

    function fmtDate(t) {
        const d = new Date(t);
        const p = n => String(n).padStart(2, '0');
        return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
    }

    function makeFlow(t, forceIn) {
        const isIn = typeof forceIn === 'boolean' ? forceIn : Math.random() < 0.36;
        const src = isIn ? pick(INCOME) : pick(SPEND);
        let v = rnd(src.min, src.max);
        if (v > 500) v = Math.round(v / 10) * 10;
        else if (v > 50) v = Math.round(v);
        else v = Math.round(v * 10) / 10;
        return {
            id: String(t) + '-' + Math.random().toString(36).slice(2, 6),
            t: t,
            title: src.title,
            amount: isIn ? v : -v
        };
    }

    function load() {
        if (card) return card;
        try {
            const raw = localStorage.getItem(key());
            if (raw) {
                const o = JSON.parse(raw);
                if (o && Array.isArray(o.flow)) { card = o; return card; }
            }
        } catch (e) { }
        const now = Date.now();
        card = {
            kind: '储蓄卡',
            no: '5200 **** **** 3344',
            flow: [],
            lastAt: now
        };
        for (let i = 6; i >= 1; i--) {
            card.flow.push(makeFlow(now - i * rnd(3, 11) * 3600 * 1000));
        }
        card.flow.sort((a, b) => b.t - a.t);
        save();
        return card;
    }

    function save() {
        try { localStorage.setItem(key(), JSON.stringify(card)); } catch (e) { }
    }

    function toast(text) {
        if (typeof window.showNotification === 'function') window.showNotification(text, 'info', 2600);
    }

    /* 卡里自己动一笔 */
    function rollOnce(silent) {
        load();
        const f = makeFlow(Date.now());
        card.flow.unshift(f);
        card.flow = card.flow.slice(0, CFG.maxFlow);
        card.lastAt = Date.now();
        save();
        const w = wallet();
        if (w) w.adjust('ta', f.amount);
        if (!silent) {
            if (panel && !panel.classList.contains('tc-hidden')) render();
        }
        if (!silent && Math.abs(f.amount) >= 200) {
            toast(`「${partnerName()}」的卡里${f.amount > 0 ? '进账' : '支出'} ${money(Math.abs(f.amount))}`);
        }
        return f;
    }

    function maybeTick() {
        if (Math.random() > CFG.tickChance) return null;
        return rollOnce(false);
    }

    /* ---------- 界面 ---------- */
    function build() {
        if (panel) return panel;
        panel = document.createElement('div');
        panel.id = 'ta-card-screen';
        panel.className = 'tc-hidden';
        panel.innerHTML = `
            <div class="tc-wrap">
                <button class="tc-close" id="tc-close"><i class="fas fa-times"></i></button>
                <div class="tc-title">存款卡</div>

                <div class="tc-card" id="tc-card">
                    <div class="tc-card-top">
                        <span class="tc-bank"></span>
                        <span class="tc-kind" id="tc-kind">储蓄卡</span>
                    </div>
                    <div class="tc-chip"></div>
                    <div class="tc-num" id="tc-num">6225 **** **** 0000</div>
                    <div class="tc-bal-label">余额</div>
                    <div class="tc-bal" id="tc-bal">¥0.00</div>
                    <div class="tc-holder"><span id="tc-holder">对方</span></div>
                </div>

                <div class="tc-flow-head">
                    <span>最近收支</span>
                </div>
                <div class="tc-flow" id="tc-flow"></div>
                <div class="tc-tip">卡里的钱会自己动，进账支出都会记在这儿</div>
            </div>`;
        document.body.appendChild(panel);
        panel.addEventListener('click', (e) => { if (e.target === panel) close(); });
        panel.querySelector('#tc-close').addEventListener('click', close);
        return panel;
    }

    function render() {
        if (!panel) return;
        load();
        const q = id => panel.querySelector(id);
        const bal = taBal();
        if (q('#tc-kind')) q('#tc-kind').textContent = card.kind || '储蓄卡';
        if (q('#tc-num')) q('#tc-num').textContent = card.no || '5200 **** **** 3344';
        if (q('#tc-bal')) q('#tc-bal').textContent = money(bal);
        if (q('#tc-holder')) q('#tc-holder').textContent = partnerName();

        const list = panel.querySelector('#tc-flow');
        if (list) {
            list.innerHTML = card.flow.map(f => `
                <div class="tc-flow-row">
                    <div class="tc-flow-main">
                        <b>${f.title}</b>
                        <em>${fmtDate(f.t)}</em>
                    </div>
                    <span class="tc-amt ${f.amount > 0 ? 'in' : 'out'}">${f.amount > 0 ? '+' : '-'}${money(Math.abs(f.amount))}</span>
                </div>`).join('') || '<div class="tc-empty">还没有流水</div>';
        }
    }

    function open() {
        build();
        load();
        if (Math.random() < 0.45) rollOnce(true);
        render();
        panel.classList.remove('tc-hidden');
    }

    function close() {
        if (panel) panel.classList.add('tc-hidden');
    }

    /* 点钱包里的「对方 的余额」卡就翻出来 */
    document.addEventListener('click', (e) => {
        const t = e.target.closest('#wx-bal-card-ta');
        if (!t) return;
        e.preventDefault();
        e.stopPropagation();
        open();
    }, true);

    function boot() {
        setTimeout(() => { load(); }, 1800);
        setInterval(maybeTick, CFG.tickMs);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    window.TaCard = { open, close, roll: () => rollOnce(true), get data() { return load(); } };
})();
