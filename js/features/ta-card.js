/**
 * ta-card.js —— 对方的存款卡
 *
 * 点钱包里「对方 的余额」那张卡，翻开他的储蓄卡：
 * 卡面、余额、最近收支。卡里的钱会自己动 —— 有进有出，都记在流水里。
 * 支出收入不写细目，只用自己的标签（饮食 / 工资 …），标签可以自己加、自己删。
 * 余额与 wallet.js 共用 {APP_PREFIX}{SESSION}_walletBalance。
 */
(function () {
    'use strict';

    const CFG = {
        tickMs: 3 * 60 * 1000,
        tickChance: 0.26,
        maxFlow: 14,
        inRate: 0.36,          // 自动动一笔时，是进账的概率
        openRoll: 0.45,        // 每次翻开卡，额外补一笔的概率
        inMin: 100, inMax: 2000,    // 自建收入的默认金额区间
        outMin: 10, outMax: 300     // 自建支出的默认金额区间
    };
    if (window.BindProb) window.BindProb(CFG, {
        tickChance: 'taCardTick',
        inRate: 'taCardIn',
        openRoll: 'taCardOpen'
    });

    const DEFAULT_TAGS = {
        in: [
            { name: '工资', min: 3000, max: 9000 },
            { name: '红包', min: 20, max: 200 },
            { name: '报销', min: 50, max: 500 },
            { name: '理财', min: 10, max: 300 }
        ],
        out: [
            { name: '饮食', min: 10, max: 120 },
            { name: '日用', min: 20, max: 200 },
            { name: '出行', min: 10, max: 80 },
            { name: '房租', min: 1500, max: 3200 },
            { name: '娱乐', min: 20, max: 300 }
        ]
    };

    let card = null;
    let panel = null;

    function key() {
        try { return getStorageKey('taCard'); } catch (e) { return 'taCard'; }
    }

    function partnerName() { return (window.cxPartnerName ? window.cxPartnerName('对方') : (typeof settings !== 'undefined' && settings.partnerName || '对方')); }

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

    function cloneTags() {
        return {
            in: DEFAULT_TAGS.in.map(t => Object.assign({}, t)),
            out: DEFAULT_TAGS.out.map(t => Object.assign({}, t))
        };
    }

    /* ---------- 标签 ---------- */
    function tags() {
        load();
        if (!card.tags || !Array.isArray(card.tags.in) || !Array.isArray(card.tags.out)) {
            card.tags = cloneTags();
        }
        if (!card.tags.in.length) card.tags.in.push(Object.assign({}, DEFAULT_TAGS.in[0]));
        if (!card.tags.out.length) card.tags.out.push(Object.assign({}, DEFAULT_TAGS.out[0]));
        return card.tags;
    }

    function addTag(name, dir) {
        load();
        tags();
        const n = String(name || '').trim().slice(0, 6);
        if (!n) return { ok: false, msg: '先写个名字' };
        const d = dir === 'in' ? 'in' : 'out';
        if (card.tags[d].some(t => t.name === n)) return { ok: false, msg: '已经有这个标签了' };
        card.tags[d].push({
            name: n,
            min: d === 'in' ? CFG.inMin : CFG.outMin,
            max: d === 'in' ? CFG.inMax : CFG.outMax
        });
        save();
        return { ok: true };
    }

    function delTag(name, dir) {
        load();
        tags();
        const d = dir === 'in' ? 'in' : 'out';
        const list = card.tags[d];
        if (list.length <= 1) return { ok: false, msg: '这一类至少留一个标签' };
        const i = list.findIndex(t => t.name === name);
        if (i < 0) return { ok: false, msg: '没找到' };
        list.splice(i, 1);
        save();
        return { ok: true };
    }

    /* ---------- 流水 ---------- */
    function makeFlow(t, forceIn) {
        load();
        tags();
        const isIn = typeof forceIn === 'boolean' ? forceIn : Math.random() < CFG.inRate;
        const dir = isIn ? 'in' : 'out';
        const tag = pick(card.tags[dir]) || { name: isIn ? '收入' : '支出', min: 10, max: 100 };
        let v = rnd(tag.min, tag.max);
        if (v > 500) v = Math.round(v / 10) * 10;
        else if (v > 50) v = Math.round(v);
        else v = Math.round(v * 10) / 10;
        return {
            id: String(t) + '-' + Math.random().toString(36).slice(2, 6),
            t: t,
            tag: tag.name,
            amount: isIn ? v : -v
        };
    }

    function load() {
        if (card) return card;
        try {
            const raw = localStorage.getItem(key());
            if (raw) {
                const o = JSON.parse(raw);
                if (o && Array.isArray(o.flow)) {
                    card = o;
                    if (!Array.isArray(card.flow)) card.flow = [];
                    /* 老数据没有 tag，把细目当标签用 */
                    card.flow.forEach(f => { if (!f.tag) f.tag = f.title || '其他'; });
                    if (!card.tags) card.tags = cloneTags();
                    return card;
                }
            }
        } catch (e) { }
        const now = Date.now();
        card = {
            kind: '储蓄卡',
            no: '5200 **** **** 3344',
            flow: [],
            lastAt: now,
            tags: cloneTags()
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
            toast(`「${partnerName()}」的卡里${f.amount > 0 ? '进账' : '支出'} ${money(Math.abs(f.amount))}（${f.tag}）`);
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
                    <div class="tc-num" id="tc-num">5200 **** **** 3344</div>
                    <div class="tc-bal-label">余额<i class="fas fa-pen tc-bal-edit" id="tc-bal-edit" title="改余额"></i></div>
                    <div class="tc-bal" id="tc-bal">¥0.00</div>
                    <div class="tc-holder"><span id="tc-holder">对方</span></div>
                </div>

                <div class="tc-flow-head">
                    <span>最近收支</span>
                    <button class="tc-tags-btn" id="tc-tags-btn"><i class="fas fa-tags"></i> 收支标签</button>
                </div>
                <div class="tc-flow" id="tc-flow"></div>
                <div class="tc-tip">卡里的钱会自己动，只记标签不记细目 · 点余额右边的小笔可以自己改</div>
            </div>

            <div class="tc-edit tc-hidden" id="tc-edit">
                <div class="tc-edit-box">
                    <div class="tc-edit-title">改余额</div>
                    <div class="tc-edit-sub">这张卡是他的，改了就立刻生效</div>
                    <input class="tc-edit-input" id="tc-edit-input" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00">
                    <div class="tc-edit-btns">
                        <button class="tc-edit-cancel" id="tc-edit-cancel">算了</button>
                        <button class="tc-edit-ok" id="tc-edit-ok">改</button>
                    </div>
                </div>
            </div>

            <div class="tc-edit tc-hidden" id="tc-tags">
                <div class="tc-edit-box tc-tags-box">
                    <div class="tc-edit-title">收支标签</div>
                    <div class="tc-edit-sub">他自己的收支就从这些标签里出</div>
                    <div class="tc-tag-sec">
                        <div class="tc-tag-head"><i class="fas fa-arrow-up"></i> 收入</div>
                        <div class="tc-tag-list" id="tc-tag-in"></div>
                    </div>
                    <div class="tc-tag-sec">
                        <div class="tc-tag-head"><i class="fas fa-arrow-down"></i> 支出</div>
                        <div class="tc-tag-list" id="tc-tag-out"></div>
                    </div>
                    <div class="tc-tag-add">
                        <input class="tc-edit-input tc-tag-input" id="tc-tag-name" type="text" maxlength="6" placeholder="新标签，比如 宠物">
                        <div class="tc-tag-dir">
                            <button class="tc-tag-dir-btn active" data-dir="out">支出</button>
                            <button class="tc-tag-dir-btn" data-dir="in">收入</button>
                        </div>
                    </div>
                    <div class="tc-edit-btns">
                        <button class="tc-edit-cancel" id="tc-tags-cancel">关掉</button>
                        <button class="tc-edit-ok" id="tc-tag-add">加进去</button>
                    </div>
                </div>
            </div>`;
        document.body.appendChild(panel);
        panel.addEventListener('click', (e) => { if (e.target === panel) close(); });
        panel.querySelector('#tc-close').addEventListener('click', close);
        panel.querySelector('#tc-bal-edit').addEventListener('click', openEdit);
        panel.querySelector('#tc-edit-cancel').addEventListener('click', closeEdit);
        panel.querySelector('#tc-edit-ok').addEventListener('click', applyEdit);
        panel.querySelector('#tc-edit').addEventListener('click', (e) => {
            if (e.target.id === 'tc-edit') closeEdit();
        });
        panel.querySelector('#tc-tags-btn').addEventListener('click', openTags);
        panel.querySelector('#tc-tags-cancel').addEventListener('click', closeTags);
        panel.querySelector('#tc-tag-add').addEventListener('click', (e) => { e.preventDefault(); submitTag(); });
        panel.querySelector('#tc-tags').addEventListener('click', (e) => {
            if (e.target.id === 'tc-tags') closeTags();
            const chip = e.target.closest('[data-deltag]');
            if (chip) {
                const r = delTag(chip.dataset.deltag, chip.dataset.dir);
                if (!r.ok) { toast(r.msg); return; }
                renderTags();
            }
            const db = e.target.closest('[data-dir]');
            if (db) {
                tagDir = db.dataset.dir;
                panel.querySelectorAll('.tc-tag-dir-btn').forEach(b => {
                    b.classList.toggle('active', b.dataset.dir === tagDir);
                });
            }
        });
        return panel;
    }

    let tagDir = 'out';

    function renderTags() {
        if (!panel) return;
        tags();
        ['in', 'out'].forEach(dir => {
            const el = panel.querySelector(dir === 'in' ? '#tc-tag-in' : '#tc-tag-out');
            if (!el) return;
            el.innerHTML = card.tags[dir].map(t => `
                <span class="tc-tag-chip">${t.name}
                    <button class="tc-tag-x" data-deltag="${t.name}" data-dir="${dir}"><i class="fas fa-times"></i></button>
                </span>`).join('');
        });
    }

    function openTags() {
        build();
        renderTags();
        const inp = panel.querySelector('#tc-tag-name');
        if (inp) inp.value = '';
        panel.querySelector('#tc-tags').classList.remove('tc-hidden');
    }

    function closeTags() {
        if (!panel) return;
        panel.querySelector('#tc-tags').classList.add('tc-hidden');
        render();
    }

    function submitTag() {
        const inp = panel.querySelector('#tc-tag-name');
        const r = addTag(inp ? inp.value : '', tagDir);
        if (!r.ok) { toast(r.msg); return; }
        if (inp) inp.value = '';
        renderTags();
        toast('标签加好了');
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
                        <b>${f.tag || f.title || '其他'}</b>
                        <em>${fmtDate(f.t)}</em>
                    </div>
                    <span class="tc-amt ${f.amount > 0 ? 'in' : 'out'}">${f.amount > 0 ? '+' : '-'}${money(Math.abs(f.amount))}</span>
                </div>`).join('') || '<div class="tc-empty">还没有流水</div>';
        }
    }

    /* ---------- 手动改余额 ---------- */
    function openEdit() {
        if (!panel) return;
        const d = panel.querySelector('#tc-edit');
        const inp = panel.querySelector('#tc-edit-input');
        if (!d || !inp) return;
        inp.value = taBal().toFixed(2);
        d.classList.remove('tc-hidden');
        setTimeout(() => { try { inp.focus(); inp.select(); } catch (e) { } }, 120);
    }

    function closeEdit() {
        if (!panel) return;
        const d = panel.querySelector('#tc-edit');
        if (d) d.classList.add('tc-hidden');
    }

    function setBal(v) {
        const before = taBal();
        const w = window.WalletFeature;
        if (!w || typeof w.setBalance !== 'function') return before;
        w.setBalance('ta', v);
        const delta = Number((v - before).toFixed(2));
        if (delta !== 0) {
            load();
            card.flow.unshift({
                id: 'man' + Date.now(),
                t: Date.now(),
                tag: '手动调整',
                amount: delta
            });
            card.flow = card.flow.slice(0, CFG.maxFlow);
            save();
        }
        return v;
    }

    function applyEdit() {
        if (!panel) return;
        const inp = panel.querySelector('#tc-edit-input');
        const v = Number(String(inp ? inp.value : '').trim());
        if (!isFinite(v) || v < 0) { toast('填个正常的数'); return; }
        setBal(v);
        closeEdit();
        render();
        toast('余额改成 ' + money(v));
    }

    function open() {
        build();
        load();
        if (Math.random() < CFG.openRoll) rollOnce(true);
        render();
        panel.classList.remove('tc-hidden');
    }

    function close() {
        if (panel) panel.classList.add('tc-hidden');
    }

    /* 点钱包里的「对方 的余额」卡就翻出来；点「收支标签」入口直接翻到标签面板 */
    document.addEventListener('click', (e) => {
        const t = e.target.closest('#wx-bal-card-ta, #wx-tag-entry');
        if (!t) return;
        e.preventDefault();
        e.stopPropagation();
        open();
        if (t.id === 'wx-tag-entry') setTimeout(() => { openTags(); }, 60);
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

    window.TaCard = {
        open,
        close,
        openTags: () => { open(); openTags(); },
        roll: () => rollOnce(true),
        setBalance: (v) => { setBal(Number(v) || 0); if (panel && !panel.classList.contains('tc-hidden')) render(); },
        addTag,
        delTag,
        get tags() { return tags(); },
        get data() { return load(); }
    };
})();
