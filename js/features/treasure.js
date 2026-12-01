/**
 * treasure.js —— 最最最珍贵的宝贝
 *
 * 他偷偷收着的东西：你送他的礼物、你写给他的信和邮件、你发给他的照片。
 * 每样东西进不进「宝贝」是掷骰子的，收进来的时候他会留一句话（字卡库）。
 */
(function () {
    'use strict';

    const CFG = {
        photoChance: 0.45,      // 你发的照片被他收藏的概率
        letterChance: 0.5,      // 你写的信 / 邮件被他收藏的概率
        scanMs: 90 * 1000,      // 每隔多久扫一次新东西
        bootDelay: 6000,
        maxItems: 60,
        maxPhotos: 12,
        maxImgLen: 420000       // 太大的图不存，免得撑爆 localStorage
    };

    let S = null;
    let screen = null;
    let openId = null;

    function storeKey() {
        try { return getStorageKey('treasure'); } catch (e) { return 'treasure'; }
    }

    function partnerName() {
        try { return (typeof settings !== 'undefined' && settings.partnerName) || '对方'; } catch (e) { return '对方'; }
    }

    function load() {
        if (S) return S;
        try {
            const raw = localStorage.getItem(storeKey());
            const o = raw ? JSON.parse(raw) : null;
            if (o && Array.isArray(o.items)) {
                S = { items: o.items, seen: o.seen || {} };
                return S;
            }
        } catch (e) { }
        S = { items: [], seen: {} };
        return S;
    }

    function save() {
        try { localStorage.setItem(storeKey(), JSON.stringify({ items: S.items, seen: S.seen })); } catch (e) { }
    }

    function uid() {
        return 'tr' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    }

    function esc(str) {
        return String(str == null ? '' : str).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    }

    function toast(text) {
        if (typeof window.showNotification === 'function') window.showNotification(text, 'info', 2600);
    }

    function cardLine(max) {
        try {
            if (typeof window.pickCardLine === 'function') return window.pickCardLine(max || 46, null) || '';
        } catch (e) { }
        try {
            if (Array.isArray(customReplies) && customReplies.length) {
                return String(customReplies[Math.floor(Math.random() * customReplies.length)] || '');
            }
        } catch (e) { }
        return '';
    }

    function money(n) {
        const v = Number(n) || 0;
        return '¥' + v.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }

    function fmtDate(t) {
        const d = new Date(t);
        const p = n => String(n).padStart(2, '0');
        return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
    }

    /* 收进宝贝：外面已经判过概率的直接调这个 */
    function offer(obj) {
        load();
        if (!obj || !obj.kind) return null;
        if (obj.kind === 'photo' && (!obj.img || String(obj.img).length > CFG.maxImgLen)) return null;
        const item = {
            id: uid(),
            kind: obj.kind,                  // gift | letter | photo
            title: obj.title || '没名字的东西',
            emoji: obj.emoji || '',
            price: Number(obj.price) || 0,
            img: obj.img || '',
            text: String(obj.text || '').slice(0, 600),
            note: String(obj.note || '').slice(0, 80),
            time: Number(obj.time) || Date.now(),
            at: Date.now()
        };
        if (!item.note) item.note = cardLine(46);

        S.items.unshift(item);
        /* 照片限个数，太占地方 */
        if (item.kind === 'photo') {
            const photos = S.items.filter(i => i.kind === 'photo');
            if (photos.length > CFG.maxPhotos) {
                const drop = photos.slice(CFG.maxPhotos).map(i => i.id);
                S.items = S.items.filter(i => drop.indexOf(i.id) < 0);
            }
        }
        S.items = S.items.slice(0, CFG.maxItems);
        save();
        if (screen && !screen.classList.contains('tr-hidden') && !openId) render();
        return item;
    }

    /* 扫一遍：照片、信、邮件 */
    function scan() {
        load();
        let changed = false;

        /* 我发出去的照片 */
        try {
            if (typeof messages !== 'undefined' && Array.isArray(messages)) {
                messages.forEach(m => {
                    if (!m || m.sender !== 'user' || !m.image) return;
                    const k = 'p' + m.id;
                    if (S.seen[k]) return;
                    S.seen[k] = 1;
                    changed = true;
                    if (Math.random() >= CFG.photoChance) return;
                    const it = offer({
                        kind: 'photo',
                        title: '你发给他的照片',
                        img: m.image,
                        time: m.timestamp ? new Date(m.timestamp).getTime() : Date.now()
                    });
                    if (it) toast(`「${partnerName()}」把你发的一张照片收进了宝贝`);
                });
            }
        } catch (e) { }

        /* 信箱里我寄出去的信 */
        try {
            const env = window.Envelope && window.Envelope.data;
            const outbox = env && Array.isArray(env.outbox) ? env.outbox : [];
            outbox.forEach(l => {
                if (!l || !l.id) return;
                const k = 'l' + l.id;
                if (S.seen[k]) return;
                S.seen[k] = 1;
                changed = true;
                if (Math.random() >= CFG.letterChance) return;
                const it = offer({
                    kind: 'letter',
                    title: '你寄给他的信',
                    text: l.content,
                    time: l.sentTime || Date.now()
                });
                if (it) toast(`「${partnerName()}」把你写的信收进了宝贝`);
            });
        } catch (e) { }

        if (changed) save();
    }

    /* ---------- 界面 ---------- */
    function build() {
        if (screen) return screen;
        screen = document.createElement('div');
        screen.id = 'treasure-screen';
        screen.className = 'tr-hidden';
        screen.innerHTML = `
            <div class="tr-head">
                <button class="tr-back" id="tr-back"><i class="fas fa-chevron-left"></i></button>
                <div>
                    <div class="tr-title">最最最珍贵的宝贝</div>
                    <div class="tr-sub" id="tr-sub">他偷偷收着的</div>
                </div>
                <div class="tr-count" id="tr-count">0</div>
            </div>
            <div class="tr-body">
                <div class="tr-grid" id="tr-grid"></div>
            </div>
            <div class="tr-view tr-hidden" id="tr-view"></div>`;
        document.body.appendChild(screen);
        screen.querySelector('#tr-back').addEventListener('click', () => {
            if (openId) { openId = null; screen.querySelector('#tr-view').classList.add('tr-hidden'); render(); return; }
            close();
        });
        screen.querySelector('#tr-grid').addEventListener('click', (e) => {
            const c = e.target.closest('[data-tr]');
            if (!c) return;
            view(c.dataset.tr);
        });
        screen.querySelector('#tr-view').addEventListener('click', (e) => {
            if (e.target.id === 'tr-view' || e.target.closest('#tr-view-close')) {
                openId = null;
                screen.querySelector('#tr-view').classList.add('tr-hidden');
            }
        });
        return screen;
    }

    function thumb(it) {
        if (it.kind === 'photo') {
            return `<span class="tr-thumb-img"><img src="${esc(it.img)}" alt=""></span>`;
        }
        if (it.kind === 'gift') {
            return `<span class="tr-thumb-emoji">${esc(it.emoji || '🎁')}</span>`;
        }
        return `<span class="tr-thumb-emoji"><i class="fas fa-envelope-open-text"></i></span>`;
    }

    function kindName(k) {
        return k === 'gift' ? '礼物' : k === 'photo' ? '照片' : '写给他的';
    }

    function render() {
        if (!screen) return;
        load();
        const sub = screen.querySelector('#tr-sub');
        if (sub) sub.textContent = `他偷偷收着的 · ${partnerName()}`;
        const cnt = screen.querySelector('#tr-count');
        if (cnt) cnt.textContent = String(S.items.length);

        const grid = screen.querySelector('#tr-grid');
        if (!grid) return;
        if (!S.items.length) {
            grid.innerHTML = `
                <div class="tr-empty">
                    <i class="fas fa-gem"></i>
                    <div>还没有东西被收进来</div>
                    <em>给他买点礼物、写封信、发张照片，他可能会偷偷收着</em>
                </div>`;
            return;
        }
        grid.innerHTML = S.items.map(it => `
            <button class="tr-card tr-${it.kind}" data-tr="${it.id}">
                ${thumb(it)}
                <span class="tr-card-kind">${kindName(it.kind)}</span>
                <span class="tr-card-title">${esc(it.title)}</span>
                <span class="tr-card-time">${fmtDate(it.at)}</span>
                ${it.note ? `<span class="tr-card-note">“${esc(it.note)}”</span>` : ''}
            </button>`).join('');
    }

    function view(id) {
        load();
        const it = S.items.find(x => x.id === id);
        if (!it) return;
        openId = id;
        const el = screen.querySelector('#tr-view');
        const body = it.kind === 'photo'
            ? `<img class="tr-full-img" src="${esc(it.img)}" alt="">`
            : it.kind === 'letter'
                ? `<div class="tr-full-text">${esc(it.text || '（空）').replace(/\n/g, '<br>')}</div>`
                : `<div class="tr-full-gift"><span>${esc(it.emoji || '🎁')}</span><b>${esc(it.title)}</b>
                   ${it.price ? `<em>${money(it.price)}</em>` : ''}</div>
                   ${it.text ? `<div class="tr-full-text">${esc(it.text)}</div>` : ''}`;
        el.innerHTML = `
            <div class="tr-view-box">
                <button class="tr-view-close" id="tr-view-close"><i class="fas fa-times"></i></button>
                <div class="tr-view-kind">${kindName(it.kind)}</div>
                ${body}
                ${it.note ? `<div class="tr-view-note"><i class="fas fa-quote-left"></i>${esc(it.note)}</div>` : ''}
                <div class="tr-view-time">收进来：${new Date(it.at).toLocaleString('zh-CN')}</div>
            </div>`;
        el.classList.remove('tr-hidden');
    }

    function open() {
        scan();
        build();
        render();
        openId = null;
        screen.querySelector('#tr-view').classList.add('tr-hidden');
        screen.classList.remove('tr-hidden');
    }

    function close() {
        if (!screen) return;
        screen.classList.add('tr-hidden');
    }

    function boot() {
        setTimeout(scan, CFG.bootDelay);
        setInterval(scan, CFG.scanMs);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    window.Treasure = {
        open,
        close,
        offer,
        scan,
        get items() { return load().items; },
        get count() { return load().items.length; }
    };
})();
