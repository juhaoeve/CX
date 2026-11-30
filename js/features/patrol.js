/**
 * patrol.js —— 查岗 + 角色翻转
 *
 * 查岗：输入框左边的放大镜，二级菜单选「定位 / 状态 / 手机」，
 *       由对方决定同意还是拒绝（本地概率模拟）。
 * 角色翻转：输入框换成 TA 的字卡库，只能点字卡说话，点「返回」退出。
 */
(function () {
    'use strict';

    function partnerName() {
        try { return (typeof settings !== 'undefined' && settings.partnerName) || '对方'; }
        catch (e) { return '对方'; }
    }

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[c]);
    }

    function notify(text, type) {
        if (typeof window.showNotification === 'function') window.showNotification(text, type || 'info', 2000);
    }

    function rand(a, b) { return a + Math.random() * (b - a); }

    function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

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

    function cardFromPartner(card, state) {
        try {
            addMessage({
                id: Date.now() + Math.random(),
                sender: partnerName(),
                text: '',
                timestamp: new Date(),
                status: 'received',
                type: 'normal',
                favorited: false,
                note: null,
                special: { kind: 'card', state: state || 'done', card: card }
            });
        } catch (e) { }
    }

    function taLine(text) {
        try {
            addMessage({
                id: Date.now() + Math.random(),
                sender: partnerName(),
                text: text,
                timestamp: new Date(),
                status: 'received',
                type: 'normal',
                favorited: false,
                note: null
            });
        } catch (e) { }
    }

    /* ================= 查岗 ================= */
    const PATROL = {
        loc: {
            label: '定位',
            items: [
                '学校图书馆三楼自习区 · 刚刚',
                '宿舍床上，被子蒙着头 · 3 分钟前',
                '楼下便利店，正在挑酸奶 · 刚刚',
                '地铁 2 号线，靠门站着 · 1 分钟前',
                '奶茶店门口排队，第 4 个 · 刚刚',
                '家里客厅沙发，抱着抱枕 · 5 分钟前'
            ],
            ok: ['看吧，没乱跑。', '查就查，又没做亏心事。', '位置都给你了，安心了吧。']
        },
        act: {
            label: '状态',
            items: [
                '在写作业，手机扣在桌上 · 刚刚',
                '刚吃完饭，在刷短视频 · 2 分钟前',
                '说睡着了，其实灯还亮着 · 刚刚',
                '在跟你聊天啊，还能干嘛 · 刚刚',
                '在洗头，手上全是泡 · 4 分钟前'
            ],
            ok: ['就这些，没藏。', '都告诉你了，别多想。', '还要查什么，一次问完。']
        },
        phone: {
            label: '手机',
            items: [
                '相册最新一张是食堂的饭 · 刚刚',
                '聊天列表第一个是你 · 刚刚',
                '电量 23%，没在充电 · 刚刚',
                '屏幕使用时间 4 小时 12 分 · 今天',
                '后台开着购物软件，购物车里全是零食 · 刚刚'
            ],
            ok: ['喏，自己看。', '没什么不能看的。', '查完记得还我。']
        }
    };

    const REFUSE = [
        '不查。', '凭什么给你看。', '这是我的事。', '不查，别问了。'
    ];

    let patrolMenu = null;

    function closePatrol() {
        if (patrolMenu) { patrolMenu.remove(); patrolMenu = null; }
    }

    function openPatrol(anchor) {
        closePatrol();
        const m = document.createElement('div');
        m.className = 'patrol-menu';
        m.innerHTML = `
            <div class="patrol-menu-title">查「${esc(partnerName())}」的岗</div>
            ${Object.keys(PATROL).map(k => `<button class="patrol-item" data-kind="${k}">
                <i class="fas ${k === 'loc' ? 'fa-location-dot' : k === 'act' ? 'fa-hourglass-half' : 'fa-mobile-screen'}"></i>
                <span>查${PATROL[k].label}</span>
            </button>`).join('')}
            <div class="patrol-menu-tip">TA 可以同意，也可以拒绝</div>`;
        document.body.appendChild(m);
        patrolMenu = m;
        const r = anchor.getBoundingClientRect();
        const w = m.offsetWidth || 168;
        let left = r.left;
        left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
        m.style.left = left + 'px';
        m.style.top = Math.max(8, r.top - (m.offsetHeight || 170) - 8) + 'px';
        m.addEventListener('click', (e) => {
            const b = e.target.closest('[data-kind]');
            if (!b) return;
            closePatrol();
            doPatrol(b.dataset.kind);
        });
    }

    function doPatrol(kind) {
        const cfg = PATROL[kind];
        if (!cfg) return;
        const name = partnerName();
        sysText(`你查了「${name}」的岗 · ${cfg.label}`);
        const pass = Math.random() < 0.7;
        const detail = pick(cfg.items);
        setTimeout(() => {
            if (pass) {
                cardFromPartner({
                    title: '查岗通过 · ' + cfg.label,
                    text: detail,
                    result: '「' + name + '」同意了这次查岗'
                }, 'pass');
                setTimeout(() => { taLine(pick(cfg.ok)); }, 700);
            } else {
                cardFromPartner({
                    title: '查岗被拒绝',
                    text: `「${name}」没有同意你查${cfg.label}。`,
                    result: 'TA 说：' + pick(REFUSE)
                }, 'refused');
            }
        }, rand(2000, 4200));
    }

    /* ================= 角色翻转 ================= */
    function swapKey() {
        try { return getStorageKey('roleSwap'); } catch (e) { return 'roleSwap'; }
    }

    function isSwapped() {
        try { return localStorage.getItem(swapKey()) === '1'; } catch (e) { return false; }
    }

    function setSwapped(on) {
        try { localStorage.setItem(swapKey(), on ? '1' : '0'); } catch (e) { }
    }

    function cards() {
        try {
            if (window.CardPool && typeof window.CardPool.all === 'function') return window.CardPool.all();
        } catch (e) { }
        return [];
    }

    function buildPanel() {
        if (document.getElementById('swap-panel')) return document.getElementById('swap-panel');
        const wrap = document.querySelector('.input-area-wrapper');
        if (!wrap) return null;
        const panel = document.createElement('div');
        panel.id = 'swap-panel';
        panel.innerHTML = `
            <div class="swap-head">
                <span class="swap-title"><i class="fas fa-arrows-rotate"></i> 角色翻转中 · 你是「<b id="swap-who"></b>」的字卡</span>
                <button id="swap-exit" title="退出角色翻转"><i class="fas fa-reply"></i> 返回</button>
            </div>
            <div class="swap-cards" id="swap-cards"></div>`;
        wrap.insertBefore(panel, wrap.firstChild);
        panel.querySelector('#swap-exit').addEventListener('click', () => exitSwap());
        return panel;
    }

    function renderCards() {
        const box = document.getElementById('swap-cards');
        if (!box) return;
        const list = cards();
        if (!list.length) {
            box.innerHTML = '<div class="swap-empty">TA 的字卡库还是空的，先去「字卡回复」里加几张</div>';
            return;
        }
        box.innerHTML = list.map((t, i) =>
            `<button class="swap-card" data-i="${i}">${esc(t.length > 26 ? t.slice(0, 26) + '…' : t)}</button>`
        ).join('');
        box.querySelectorAll('.swap-card').forEach(b => {
            b.addEventListener('click', () => sendCard(list[Number(b.dataset.i)]));
        });
    }

    function sendCard(text) {
        if (!text) return;
        addMessage({
            id: Date.now() + Math.random(),
            sender: 'user',
            text: text,
            timestamp: new Date(),
            status: 'sent',
            type: 'normal',
            favorited: false,
            note: null
        });
        const el = document.getElementById('swap-cards');
        if (el) el.scrollTop = el.scrollHeight;
        setTimeout(() => {
            let line = '';
            try { line = window.pickCardLine(60, null) || ''; } catch (e) { }
            if (line) taLine(line);
        }, rand(1100, 2400));
    }

    function enterSwap() {
        const panel = buildPanel();
        if (!panel) return;
        setSwapped(true);
        document.body.classList.add('role-swap');
        const who = document.getElementById('swap-who');
        if (who) who.textContent = partnerName();
        const area = document.querySelector('.input-area');
        if (area) area.style.display = 'none';
        renderCards();
        sysText('角色翻转已开启：你现在用「' + partnerName() + '」的字卡说话，点右上角「返回」退出');
    }

    function exitSwap() {
        setSwapped(false);
        document.body.classList.remove('role-swap');
        const panel = document.getElementById('swap-panel');
        if (panel) panel.style.display = 'none';
        const area = document.querySelector('.input-area');
        if (area) area.style.display = '';
        sysText('角色翻转结束');
    }

    function restoreSwap() {
        if (!isSwapped()) return;
        const panel = buildPanel();
        if (!panel) return;
        document.body.classList.add('role-swap');
        const who = document.getElementById('swap-who');
        if (who) who.textContent = partnerName();
        const area = document.querySelector('.input-area');
        if (area) area.style.display = 'none';
        renderCards();
    }

    /* ================= 按钮挂载 ================= */
    function mkBtn(id, icon, title) {
        const b = document.createElement('button');
        b.id = id;
        b.className = 'attachment-btn input-btn collapse-hideable';
        b.title = title;
        b.innerHTML = '<i class="fas ' + icon + '"></i>';
        return b;
    }

    function mount() {
        const area = document.querySelector('.input-area');
        if (!area) return false;
        if (!document.getElementById('patrol-btn')) {
            const b = mkBtn('patrol-btn', 'fa-magnifying-glass', '查岗（定位 / 状态 / 手机）');
            b.addEventListener('click', (e) => { e.preventDefault(); openPatrol(b); });
            const combo = document.getElementById('combo-btn');
            (combo && combo.parentElement === area) ? combo.insertAdjacentElement('afterend', b) : area.insertBefore(b, area.firstChild);
        }
        if (!document.getElementById('swap-btn')) {
            const b2 = mkBtn('swap-btn', 'fa-arrows-rotate', '角色翻转（用 TA 的字卡说话）');
            b2.addEventListener('click', (e) => {
                e.preventDefault();
                if (isSwapped()) exitSwap(); else enterSwap();
            });
            const patrol = document.getElementById('patrol-btn');
            patrol ? patrol.insertAdjacentElement('afterend', b2) : area.insertBefore(b2, area.firstChild);
        }
        // 折叠「更多」面板里的第二层入口
        const grid = document.querySelector('#collapsed-extras-panel .collapsed-extras-inner > div');
        if (grid && !document.getElementById('patrol-btn-extra')) {
            const e1 = document.createElement('button');
            e1.className = 'collapsed-extra-btn';
            e1.id = 'patrol-btn-extra';
            e1.title = '查岗';
            e1.innerHTML = '<i class="fas fa-magnifying-glass"></i>';
            e1.addEventListener('click', () => {
                const p = document.getElementById('collapsed-extras-panel');
                if (p) p.style.display = 'none';
                const exp = document.getElementById('collapse-expand-btn');
                if (exp) exp.classList.remove('open');
                openPatrol(e1);
            });
            grid.appendChild(e1);

            const e2 = document.createElement('button');
            e2.className = 'collapsed-extra-btn';
            e2.id = 'swap-btn-extra';
            e2.title = '角色翻转';
            e2.innerHTML = '<i class="fas fa-arrows-rotate"></i>';
            e2.addEventListener('click', () => {
                const p = document.getElementById('collapsed-extras-panel');
                if (p) p.style.display = 'none';
                const exp = document.getElementById('collapse-expand-btn');
                if (exp) exp.classList.remove('open');
                if (isSwapped()) exitSwap(); else enterSwap();
            });
            grid.appendChild(e2);
        }
        return true;
    }

    function boot() {
        if (mount()) { restoreSwap(); }
        let tries = 0;
        const timer = setInterval(() => {
            tries++;
            if (mount()) {
                restoreSwap();
                if (tries > 2) clearInterval(timer);
            }
            if (tries > 40) clearInterval(timer);
        }, 300);
        document.addEventListener('click', (e) => {
            if (patrolMenu && !e.target.closest('.patrol-menu') && !e.target.closest('#patrol-btn')) closePatrol();
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    window.Patrol = { openPatrol, doPatrol, enterSwap, exitSwap };
})();
