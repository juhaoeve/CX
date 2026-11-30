/**
 * tease.js —— 朝对方头像扔东西 / 擦干净要对方同意 / 偷吃警告·锁屏警告
 *
 * 全部是本地模拟：没有后端，随机数决定对方的心软与拒绝。
 */
(function () {
    'use strict';

    const ITEMS = [
        { k: 'tomato', emoji: '🍅', name: '番茄' },
        { k: 'poop', emoji: '💩', name: '大便' },
        { k: 'egg', emoji: '🥚', name: '鸡蛋' }
    ];

    const CFG = {
        warnChance: 0.16,       // 每次对方回完话，16% 概率来一张警告
        hitBackChance: 0.45,    // 我扔完，对方 45% 概率扔回来
        cleanAgreeChance: 0.55, // 我请求擦干净时，对方 55% 同意
        softChance: 0.6         // 求饶后对方 60% 心软
    };

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[c]);
    }

    function partnerName() {
        try { return (typeof settings !== 'undefined' && settings.partnerName) || '对方'; } catch (e) { return '对方'; }
    }

    function rand(a, b) { return a + Math.random() * (b - a); }

    /* ---------- 状态 ---------- */
    function sessionReady() {
        try {
            if (typeof SESSION_ID !== 'undefined' && SESSION_ID) return true;
        } catch (e) { }
        return false;
    }

    function key() {
        try { return getStorageKey('teaseState'); }
        catch (e) { return (window.APP_PREFIX || 'CHAT_APP_V3_') + 'teaseState'; }
    }

    function empty() { return { ta: { tomato: 0, poop: 0, egg: 0 }, me: { tomato: 0, poop: 0, egg: 0 } }; }

    let state = null;

    function getState() {
        if (state) return state;
        try {
            const raw = localStorage.getItem(key());
            if (raw) {
                const o = JSON.parse(raw);
                state = Object.assign(empty(), o || {});
                state.ta = Object.assign({ tomato: 0, poop: 0, egg: 0 }, o && o.ta);
                state.me = Object.assign({ tomato: 0, poop: 0, egg: 0 }, o && o.me);
                return state;
            }
        } catch (e) { }
        state = empty();
        return state;
    }

    function saveState() {
        try { localStorage.setItem(key(), JSON.stringify(getState())); } catch (e) { }
    }

    function total(who) {
        const s = getState()[who] || {};
        return ITEMS.reduce((n, it) => n + (s[it.k] || 0), 0);
    }

    /* ---------- 头像上的脏东西 ---------- */
    function renderOne(who, containerId) {
        const wrap = document.getElementById(containerId);
        if (!wrap) return;
        // 挂在头像圆形本体上，脏东西才不会跑到圆外面
        const c = wrap.querySelector('.avatar') || wrap;
        let layer = c.querySelector('.splat-layer');
        if (!layer) {
            layer = document.createElement('div');
            layer.className = 'splat-layer';
            if (getComputedStyle(c).position === 'static') c.style.position = 'relative';
            c.appendChild(layer);
        }
        const counts = getState()[who] || {};
        const parts = [];
        let idx = 0;
        ITEMS.forEach(it => {
            const n = Math.min(Number(counts[it.k] || 0), 14);
            for (let i = 0; i < n; i++) {
                const seed = (idx * 37) % 100;
                const left = 8 + (seed % 78);
                const top = 12 + ((seed * 3) % 70);
                const rot = (seed % 90) - 45;
                const size = 11 + ((seed * 7) % 7);
                parts.push(`<span style="left:${left}%;top:${top}%;transform:rotate(${rot}deg);font-size:${size}px;">${it.emoji}</span>`);
                idx++;
            }
        });
        layer.innerHTML = parts.join('');
        layer.style.display = parts.length ? 'block' : 'none';
        c.classList.toggle('has-splat', parts.length > 0);
    }

    function renderAll() {
        renderOne('ta', 'partner-avatar-container');
        renderOne('me', 'my-avatar-container');
    }

    /* ---------- 消息 ---------- */
    function addSys(text) {
        try {
            addMessage({
                id: Date.now() + Math.random(),
                sender: null,
                type: 'system',
                text: text,
                timestamp: new Date(),
                status: 'received'
            });
        } catch (e) { }
    }

    function addTaCard(card, state2) {
        try {
            addMessage({
                id: Date.now() + Math.random(),
                sender: partnerName(),
                text: '',
                type: 'normal',
                special: { kind: 'card', card: card, state: state2 || 'pending' },
                timestamp: new Date(),
                status: 'received',
                favorited: false,
                note: null
            });
            if (typeof playSound === 'function') { try { playSound('message'); } catch (e) { } }
        } catch (e) { console.warn('[tease] 卡片发送失败', e); }
    }

    function addMyCard(card) {
        try {
            addMessage({
                id: Date.now() + Math.random(),
                sender: 'user',
                text: '',
                type: 'normal',
                special: { kind: 'card', card: card, state: 'pending' },
                timestamp: new Date(),
                status: 'sent',
                favorited: false,
                note: null
            });
        } catch (e) { }
    }

    function findMsg(id) {
        try {
            if (Array.isArray(messages)) return messages.find(m => String(m.id) === String(id)) || null;
        } catch (e) { }
        return null;
    }

    function refresh() {
        try { if (typeof renderMessages === 'function') renderMessages(true); } catch (e) { }
        try { if (typeof saveData === 'function') saveData(); } catch (e) { }
    }

    function cardLine(maxLen) {
        try {
            if (typeof window.pickCardLine === 'function') {
                const t = window.pickCardLine(maxLen || 40, null);
                if (t) return t;
            }
        } catch (e) { }
        return '';
    }

    function taSay(text) {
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
        } catch (e) { }
    }

    /* ---------- 扔东西 ---------- */
    function throwItem(k) {
        const it = ITEMS.find(x => x.k === k);
        if (!it) return;
        const st = getState();
        st.ta[k] = (st.ta[k] || 0) + 1;
        saveState();
        renderAll();
        closeMenu();
        addSys(`你朝「${partnerName()}」扔了一个${it.name}`);

        // 对方反应：可能直接扔回来
        setTimeout(() => {
            if (Math.random() < CFG.hitBackChance) {
                const back = ITEMS[Math.floor(Math.random() * ITEMS.length)];
                st.me[back.k] = (st.me[back.k] || 0) + 1;
                saveState();
                renderAll();
                addSys(`「${partnerName()}」朝你扔了一个${back.name}`);
                setTimeout(() => {
                    askCleanMine(back);
                }, 2200 + Math.random() * 2000);
            } else {
                const line = cardLine(40) || '你几岁了。';
                taSay(line);
            }
        }, 1600 + Math.random() * 2200);
    }

    /* 我请求擦干净对方的脸（要他同意） */
    function requestCleanTa() {
        closeMenu();
        if (total('ta') <= 0) {
            notify('他脸上挺干净的', 'info');
            return;
        }
        const card = {
            title: '清理请求',
            text: `你想把「${partnerName()}」脸上的东西擦掉`,
            options: []
        };
        addMyCard(card);
        refresh();
        setTimeout(() => {
            // 找到刚发的那张（sender 是我、state pending、标题清理请求）
            let msg = null;
            try {
                msg = (messages || []).slice().reverse().find(m => m.special && m.special.kind === 'card' && m.sender === 'user' && m.special.state === 'pending' && m.special.card && m.special.card.title === '清理请求');
            } catch (e) { }
            const agree = Math.random() < CFG.cleanAgreeChance;
            if (msg) {
                msg.special.state = agree ? 'agree' : 'refuse';
                msg.special.card.result = agree ? `「${partnerName()}」同意了，擦干净了` : `「${partnerName()}」不同意，说留着`;
            }
            if (agree) {
                getState().ta = { tomato: 0, poop: 0, egg: 0 };
                saveState();
                renderAll();
            }
            refresh();
            setTimeout(() => {
                taSay(agree ? (cardLine(40) || '擦吧。') : (cardLine(40) || '不许擦，留着。'));
            }, 900);
        }, 1800 + Math.random() * 1600);
    }

    /* 对方扔完我，问要不要帮我擦 */
    function askCleanMine(item) {
        addTaCard({
            title: '要我帮你擦掉吗',
            text: `你脸上挂着${item.name}，我帮你擦？`,
            options: [
                { v: 'clean-yes', label: '同意', tone: 'yes' },
                { v: 'clean-no', label: '不同意', tone: 'no' }
            ]
        });
        refresh();
    }

    /* ---------- 警告 ---------- */
    function maybeWarn() {
        if (Math.random() > CFG.warnChance) return;
        const isEat = Math.random() < 0.5;
        const card = isEat ? {
            title: '偷吃警告',
            head: 'eat',
            text: `你是不是又背着我偷吃了？${Math.random() < 0.5 ? '嘴巴还没擦干净。' : '热量我先记下了。'}`,
            options: [
                { v: 'plead', label: '求饶', tone: 'yes' },
                { v: 'ignore', label: '无视', tone: 'no' }
            ]
        } : {
            title: '锁屏警告',
            head: 'lock',
            text: `屏幕亮了。${Math.random() < 0.5 ? '又在偷偷看我消息？' : '睡觉前不许再刷。'}`,
            options: [
                { v: 'plead', label: '求饶', tone: 'yes' },
                { v: 'ignore', label: '无视', tone: 'no' }
            ]
        };
        setTimeout(() => {
            addTaCard(card);
            refresh();
        }, 1200 + Math.random() * 1600);
    }

    function resolveWarn(msg, act) {
        const card = msg.special.card;
        const isEat = /偷吃/.test(card.title || '');
        if (act === 'plead') {
            msg.special.state = 'plead';
            msg.special.card.result = '你求饶了，等他心软';
            refresh();
            setTimeout(() => {
                const soft = Math.random() < CFG.softChance;
                msg.special.state = soft ? 'soft' : 'hard';
                msg.special.card.result = soft ? `「${partnerName()}」心软了，说下次不许` : `「${partnerName()}」不接受求饶`;
                refresh();
                setTimeout(() => {
                    taSay(soft
                        ? (cardLine(40) || (isEat ? '这次算了。' : '下次记得锁屏。'))
                        : (cardLine(40) || (isEat ? '不吃这套。' : '没收手机。')));
                }, 800);
            }, 1500 + Math.random() * 1400);
        } else {
            msg.special.state = 'ignore';
            msg.special.card.result = '你选择了无视';
            refresh();
            setTimeout(() => {
                const angry = Math.random() < 0.5;
                taSay(angry
                    ? (cardLine(40) || (isEat ? '行，那我自己查。' : '那我把屏幕锁了。'))
                    : (cardLine(40) || '算了。'));
            }, 1200 + Math.random() * 1200);
        }
    }

    /* ---------- 菜单 ---------- */
    let menu = null;

    function closeMenu() {
        if (menu) { menu.remove(); menu = null; }
    }

    function openMenu(anchor, target) {
        closeMenu();
        const isTa = target === 'ta';
        const counts = getState()[target] || {};
        const n = total(target);
        menu = document.createElement('div');
        menu.className = 'tease-menu';
        menu.innerHTML = `
            <div class="tease-menu-title">${isTa ? '朝' + esc(partnerName()) + '扔点什么' : '扔自己一脸？'}</div>
            ${ITEMS.map(it => `<button class="tease-item" data-throw="${it.k}">
                <span class="tease-emoji">${it.emoji}</span>
                <span class="tease-name">${it.name}</span>
                <span class="tease-count">${counts[it.k] || 0}</span>
            </button>`).join('')}
            ${n > 0 ? `<button class="tease-clean" data-clean="1"><i class="fas fa-broom"></i> 擦干净（要他同意）</button>` : ''}
        `;
        document.body.appendChild(menu);
        const r = anchor.getBoundingClientRect();
        const w = menu.offsetWidth || 180;
        let left = r.left + r.width / 2 - w / 2;
        left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
        let top = r.bottom + 8;
        if (top + (menu.offsetHeight || 200) > window.innerHeight) {
            top = Math.max(8, r.top - (menu.offsetHeight || 200) - 8);
        }
        menu.style.left = left + 'px';
        menu.style.top = top + 'px';

        menu.addEventListener('click', (e) => {
            const t = e.target.closest('[data-throw]');
            if (t) { throwItem(t.dataset.throw); return; }
            if (e.target.closest('[data-clean]')) { requestCleanTa(); }
        });
    }

    function notify(text, type) {
        if (typeof window.showNotification === 'function') window.showNotification(text, type || 'info', 2200);
    }

    /* ---------- 绑定 ---------- */
    function closeAvatarModal() {
        const m = document.getElementById('avatar-modal');
        if (!m) return;
        try {
            if (typeof hideModal === 'function') { hideModal(m); return; }
        } catch (e) { }
        m.style.display = 'none';
    }

    /*
     * 头像单击本来是「换头像」，跟双击抢事件，会把扔东西的菜单盖住；
     * 所以这里用「按住 0.42 秒」当主入口（手机和鼠标都一样），
     * 双击保留做桌面端备用，并且先关掉被单击带出来的换头像弹窗。
     */
    function bindAvatarHits() {
        const ta = document.getElementById('partner-avatar-container');
        if (!ta || ta.dataset.teaseBound === '1') return;
        ta.dataset.teaseBound = '1';
        ta.style.touchAction = 'manipulation';
        ta.style.webkitUserSelect = 'none';
        ta.style.userSelect = 'none';

        let holdTimer = null;
        let longFired = false;
        let startX = 0, startY = 0;

        const clearHold = () => {
            if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
        };

        ta.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            startX = e.clientX; startY = e.clientY;
            longFired = false;
            clearHold();
            holdTimer = setTimeout(() => {
                holdTimer = null;
                longFired = true;
                closeAvatarModal();
                openMenu(ta, 'ta');
                try { if (navigator.vibrate) navigator.vibrate(18); } catch (err) { }
            }, 420);
        }, true);

        ta.addEventListener('pointermove', (e) => {
            if (!holdTimer) return;
            if (Math.abs(e.clientX - startX) > 12 || Math.abs(e.clientY - startY) > 12) clearHold();
        }, true);

        ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => {
            ta.addEventListener(ev, clearHold, true);
        });

        // 长按成功后吞掉松手带出来的 click，别让「换头像」弹窗再冒出来
        ta.addEventListener('click', (e) => {
            if (!longFired) return;
            longFired = false;
            e.preventDefault();
            e.stopImmediatePropagation();
        }, true);

        ta.addEventListener('dblclick', (e) => {
            e.preventDefault();
            e.stopImmediatePropagation();
            clearHold();
            longFired = false;
            closeAvatarModal();
            openMenu(ta, 'ta');
        }, true);
    }

    document.addEventListener('click', (e) => {
        if (menu && !e.target.closest('.tease-menu')) closeMenu();

        const btn = e.target.closest('[data-card-act]');
        if (!btn) return;
        const act = btn.dataset.cardAct;
        const id = btn.dataset.cardId;
        if (!['plead', 'ignore', 'clean-yes', 'clean-no'].includes(act)) return;
        e.preventDefault();
        e.stopPropagation();
        const msg = findMsg(id);
        if (!msg || !msg.special || msg.special.state !== 'pending') return;
        if (act === 'plead' || act === 'ignore') {
            resolveWarn(msg, act);
        } else if (act === 'clean-yes') {
            getState().me = { tomato: 0, poop: 0, egg: 0 };
            saveState();
            renderAll();
            msg.special.state = 'agree';
            msg.special.card.result = '你同意了，擦干净了';
            refresh();
            setTimeout(() => taSay(cardLine(40) || '下次别挡。'), 900);
        } else {
            msg.special.state = 'refuse';
            msg.special.card.result = '你不同意，就挂着';
            refresh();
            setTimeout(() => taSay(cardLine(40) || '行，挂着吧。'), 900);
        }
    });

    function boot() {
        // 会话还没载入时不要碰存储键，等 SESSION_ID 就绪再绑
        let tries = 0;
        const timer = setInterval(() => {
            tries++;
            if (sessionReady()) {
                clearInterval(timer);
                bindAvatarHits();
                renderAll();
            } else if (tries > 100) {
                clearInterval(timer);
            }
        }, 200);
        if (sessionReady()) {
            clearInterval(timer);
            bindDbl();
            renderAll();
        }
        setInterval(() => {
            if (!sessionReady()) return;
            if (total('ta') > 0 && !document.querySelector('#partner-avatar-container .splat-layer')) renderOne('ta', 'partner-avatar-container');
            if (total('me') > 0 && !document.querySelector('#my-avatar-container .splat-layer')) renderOne('me', 'my-avatar-container');
        }, 3000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    window.Tease = {
        throwItem,
        requestCleanTa,
        maybeWarn,
        renderAll,
        openMenu,
        get state() { return Object.assign({}, getState()); }
    };
})();
