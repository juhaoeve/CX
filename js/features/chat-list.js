/**
 * chat-list.js —— 聊天列表（会话选择页）
 *
 * 设计说明：
 * 本站每个「会话」= 一个独立的梦角世界（名字 / 头像 / 聊天记录 / 字卡 / 信封 / 心情…），
 * 存储键统一为 {APP_PREFIX}{会话ID}_{键名}，天然互相隔离。
 * 本模块只做一件事：把这些会话以「微信聊天列表」的形式呈现，并提供新建 / 重命名 / 删除 / 进入。
 * 切换会话沿用站点原有机制：改写 location.hash 后 reload。
 */
(function () {
    'use strict';

    const PFX = () => window.APP_PREFIX || 'CHAT_APP_V3_';

    let screen = null;
    let built = false;
    let items = [];
    let menuTargetId = null;

    function esc(str) {
        return String(str == null ? '' : str).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[c]);
    }

    function pad(n) { return String(n).padStart(2, '0'); }

    function fmtTime(t) {
        if (!t) return '';
        const d = new Date(t);
        if (isNaN(d.getTime())) return '';
        const now = new Date();
        const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
        if (sameDay) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
        const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
        if (d.toDateString() === yest.toDateString()) return '昨天';
        return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }

    function groupKeyOf(sid) {
        return 'groupChatSettings_' + sid;
    }

    /* ---------------- 读取所有会话 ---------------- */
    async function collect() {
        let list = [];
        try {
            list = (await localforage.getItem(PFX() + 'sessionList')) || [];
        } catch (e) {
            console.warn('[chatlist] 读取会话列表失败', e);
        }

        const out = [];
        for (const s of list) {
            const p = PFX() + s.id + '_';
            const rec = {
                id: s.id,
                name: s.name || '未命名',
                avatar: null,
                last: '',
                time: s.createdAt || null,
                isGroup: false,
                mine: s.id === SESSION_ID
            };
            try {
                const st = await localforage.getItem(p + 'chatSettings');
                if (st && st.partnerName) rec.name = st.partnerName;
                rec.avatar = await localforage.getItem(p + 'partnerAvatar');

                const gsRaw = localStorage.getItem(groupKeyOf(s.id));
                if (gsRaw) {
                    const gs = JSON.parse(gsRaw);
                    if (gs && gs.enabled) {
                        rec.isGroup = true;
                        const cnt = (gs.members || []).length;
                        rec.name = (st && st.partnerName ? st.partnerName : s.name) + (cnt ? `（${cnt + 2}人）` : '');
                    }
                }

                const msgs = await localforage.getItem(p + 'chatMessages');
                if (Array.isArray(msgs) && msgs.length) {
                    const last = msgs[msgs.length - 1];
                    rec.last = last.image && !last.text ? '[图片]' : String(last.text || '').replace(/\s+/g, ' ').slice(0, 60);
                    if (!rec.last && last.type === 'system') rec.last = '系统消息';
                    if (last.timestamp) rec.time = last.timestamp;
                }
            } catch (e) {
                console.warn('[chatlist] 读取会话失败', s.id, e);
            }
            out.push(rec);
        }

        // 按最新活动排序，当前会话置顶
        out.sort((a, b) => {
            if (a.mine !== b.mine) return a.mine ? -1 : 1;
            return new Date(b.time || 0) - new Date(a.time || 0);
        });
        return out;
    }

    /* ---------------- 结构 ---------------- */
    function build() {
        if (built) return;

        screen = document.createElement('div');
        screen.id = 'chat-list-screen';
        screen.className = 'cl-hidden';
        screen.innerHTML = `
            <div class="cl-header">
                <button class="cl-back" id="cl-back-btn" title="返回主页"><i class="fas fa-chevron-left"></i></button>
                <div class="cl-title">聊天</div>
                <button class="cl-new" id="cl-new-btn" title="新建会话"><i class="fas fa-plus"></i></button>
            </div>
            <div class="cl-body" id="cl-body"></div>
            <button class="cl-fab" id="cl-fab" title="新建会话"><i class="fas fa-pen"></i></button>`;
        document.body.appendChild(screen);

        // 新建弹窗
        const modal = document.createElement('div');
        modal.className = 'hs-modal cl-hidden';
        modal.id = 'cl-create-modal';
        modal.innerHTML = `
            <div class="hs-modal-card">
                <div class="hs-modal-title">新建会话</div>
                <div class="hs-modal-desc">给这段关系起个名字，之后所有聊天、字卡、信件都归在它下面。</div>
                <div class="cl-type-row" id="cl-type-row">
                    <button class="cl-type-btn active" data-type="single"><i class="fas fa-user"></i> 单聊</button>
                    <button class="cl-type-btn" data-type="group"><i class="fas fa-users"></i> 群聊</button>
                </div>
                <input class="hs-date-input" id="cl-name-input" type="text" maxlength="20" placeholder="例如：梦角1">
                <div class="hs-modal-actions">
                    <button class="hs-btn" id="cl-cancel-btn">取消</button>
                    <button class="hs-btn hs-btn-primary" id="cl-create-btn">创建</button>
                </div>
            </div>`;
        document.body.appendChild(modal);

        // 操作菜单
        const menu = document.createElement('div');
        menu.className = 'hs-modal cl-hidden';
        menu.id = 'cl-menu-modal';
        menu.innerHTML = `
            <div class="hs-modal-card cl-menu-card">
                <button class="cl-menu-item" id="cl-menu-rename"><i class="fas fa-pen"></i> 重命名</button>
                <button class="cl-menu-item cl-danger" id="cl-menu-delete"><i class="fas fa-trash-can"></i> 删除这个会话</button>
                <button class="cl-menu-item cl-cancel" id="cl-menu-cancel">取消</button>
            </div>`;
        document.body.appendChild(menu);

        bind();
        built = true;
    }

    function renderList() {
        const body = document.getElementById('cl-body');
        if (!body) return;

        if (!items.length) {
            body.innerHTML = `<div class="cl-empty"><i class="fas fa-comment-dots"></i><div>还没有任何会话</div><div class="cl-empty-sub">点右下角按钮，添加第一个梦角</div></div>`;
            return;
        }

        body.innerHTML = items.map(it => {
            const av = it.avatar ? `<img src="${esc(it.avatar)}" alt="">` : `<i class="fas ${it.isGroup ? 'fa-users' : 'fa-user'}"></i>`;
            return `
            <div class="cl-item ${it.mine ? 'active' : ''}" data-id="${esc(it.id)}">
                <div class="cl-avatar">${av}</div>
                <div class="cl-main">
                    <div class="cl-row">
                        <span class="cl-name">${esc(it.name)}${it.mine ? '<em class="cl-badge">当前</em>' : ''}</span>
                        <span class="cl-time">${esc(fmtTime(it.time))}</span>
                    </div>
                    <div class="cl-msg">${esc(it.last || '还没有聊过')}</div>
                </div>
                <button class="cl-more" data-more="${esc(it.id)}" title="更多"><i class="fas fa-ellipsis"></i></button>
            </div>`;
        }).join('');
    }

    async function refresh() {
        items = await collect();
        renderList();
    }

    /* ---------------- 动作 ---------------- */
    /**
     * 无刷新切换会话：
     * 1) 先把当前会话落盘
     * 2) 切换 SESSION_ID
     * 3) 清空内存中的会话态
     * 4) 用原有 loadData() 重新装载新会话（内部已按 SESSION_ID 取键）
     * 5) 让各功能模块按新会话重新初始化
     * 任何一步出错就退回到整页重载，保证不会卡死在半截状态。
     */
    async function softSwitch(id) {
        try {
            if (id === SESSION_ID) return true;

            if (typeof saveData === 'function') {
                try { await saveData(); } catch (e) { console.warn('[chatlist] 保存当前会话失败', e); }
            }
            // 取消还在排队中的节流保存，否则旧会话的数据可能在切换后写进新会话
            try {
                if (typeof saveTimeout !== 'undefined' && saveTimeout) {
                    clearTimeout(saveTimeout);
                    saveTimeout = null;
                }
            } catch (e) { }

            SESSION_ID = id;
            // 从这里到 loadData 跑完，内存里还是上一个会话的数据，
            // 用锁挡住期间任何自动保存，否则会把旧角色写进新会话。
            window.__sessionLock = true;
            try { history.replaceState(null, '', '#' + id); } catch (e) { window.location.hash = id; }
            try { await localforage.setItem(PFX() + 'lastSessionId', id); } catch (e) { }

            // 清空会话相关内存态，避免旧会话数据残留
            try {
                if (Array.isArray(messages)) messages.length = 0;
                if (typeof getDefaultSettings === 'function') settings = getDefaultSettings();
                if (Array.isArray(customReplies)) customReplies.length = 0;
                window.customReplyGroups = [];
                if (Array.isArray(anniversaries)) anniversaries.length = 0;
                if (Array.isArray(stickerLibrary)) stickerLibrary.length = 0;
                if (Array.isArray(myStickerLibrary)) myStickerLibrary.length = 0;
                if (Array.isArray(customPokes)) customPokes.length = 0;
                if (Array.isArray(customStatuses)) customStatuses.length = 0;
                if (Array.isArray(customMottos)) customMottos.length = 0;
                if (Array.isArray(customIntros)) customIntros.length = 0;
                if (typeof customEmojis !== 'undefined' && Array.isArray(customEmojis)) customEmojis.length = 0;
                if (typeof partnerPersonas !== 'undefined' && Array.isArray(partnerPersonas)) partnerPersonas.length = 0;
            } catch (e) { console.warn('[chatlist] 清理内存态失败', e); }

            if (typeof loadData !== 'function') throw new Error('loadData 不可用');
            await loadData();

            // 关键：把界面也换成新会话的样子，否则数据换了、屏幕上还是上一个角色的名字和聊天记录
            try {
                if (typeof updateUI === 'function') updateUI();
                else if (typeof renderMessages === 'function') renderMessages();
            } catch (e) { console.warn('[chatlist] 刷新界面失败', e); }
            try {
                if (typeof window.updateDynamicNames === 'function') window.updateDynamicNames();
            } catch (e) { }

            if (typeof window.__reloadGroupChatForSession === 'function') window.__reloadGroupChatForSession();
            if (typeof window.reloadMomentsForSession === 'function') window.reloadMomentsForSession();
            if (typeof window.HomeScreen === 'object' && typeof window.HomeScreen.refreshSession === 'function') {
                await window.HomeScreen.refreshSession();
            }
            window.__sessionLock = false;
            return true;
        } catch (e) {
            window.__sessionLock = false;
            console.error('[chatlist] 无刷新切换失败，退回整页重载', e);
            window.location.hash = id;
            window.location.reload();
            return false;
        }
    }
    window.switchSessionSoft = softSwitch;

    async function enterSession(id) {
        hide();
        if (id === SESSION_ID) return;          // 就是当前会话，直接进聊天
        await softSwitch(id);                    // 不刷新页面
    }

    async function createSession(name, type) {
        const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        let list = [];
        try {
            list = (await localforage.getItem(PFX() + 'sessionList')) || [];
        } catch (e) { list = []; }

        list.push({ id, name, createdAt: Date.now(), type });
        await localforage.setItem(PFX() + 'sessionList', list);

        // 初始化这个会话的角色信息，避免进去后还是「梦角」
        try {
            await localforage.setItem(PFX() + id + '_chatSettings', {
                partnerName: name,
                myName: (typeof settings !== 'undefined' && settings.myName) || '我'
            });
        } catch (e) { console.warn('[chatlist] 初始化设置失败', e); }

        if (type === 'group') {
            try {
                localStorage.setItem(groupKeyOf(id), JSON.stringify({
                    enabled: true,
                    showAvatar: true,
                    showName: true,
                    members: []
                }));
            } catch (e) { console.warn('[chatlist] 群聊初始化失败', e); }
        }

        // 建完直接切过去，不刷新页面
        hide();
        await softSwitch(id);

        // 收尾兜底：新建的会话一定是「空聊天 + 这个角色的名字」，
        // 万一切换过程中被别的保存覆盖了，这里再钉一次。
        try {
            if (typeof settings !== 'undefined') settings.partnerName = name;
            if (typeof messages !== 'undefined' && Array.isArray(messages)) messages.length = 0;
            if (typeof updateUI === 'function') updateUI();
            if (typeof saveData === 'function') await saveData();
        } catch (e) { console.warn('[chatlist] 新会话兜底失败', e); }

        await refresh();
        if (typeof window.showNotification === 'function') {
            window.showNotification(`「${name}」已建好`, 'success', 2000);
        }
    }

    async function renameSession(id, newName) {
        try {
            const list = (await localforage.getItem(PFX() + 'sessionList')) || [];
            const s = list.find(x => x.id === id);
            if (s) s.name = newName;
            await localforage.setItem(PFX() + 'sessionList', list);

            const st = (await localforage.getItem(PFX() + id + '_chatSettings')) || {};
            st.partnerName = newName;
            await localforage.setItem(PFX() + id + '_chatSettings', st);
        } catch (e) {
            console.warn('[chatlist] 重命名失败', e);
        }
        await refresh();
    }

    async function deleteSession(id) {
        try {
            const list = (await localforage.getItem(PFX() + 'sessionList')) || [];
            const rest = list.filter(x => x.id !== id);
            await localforage.setItem(PFX() + 'sessionList', rest);

            // 清掉该会话的所有存储键
            const keys = await localforage.keys();
            const prefix = PFX() + id + '_';
            for (const k of keys) {
                if (k.indexOf(prefix) === 0) {
                    try { await localforage.removeItem(k); } catch (e) { }
                }
            }
            try { localStorage.removeItem(groupKeyOf(id)); } catch (e) { }

            if (id === SESSION_ID) {
                const next = rest[0];
                if (next) {
                    await softSwitch(next.id);
                    await refresh();
                    return;
                }
                window.location.hash = '';
                window.location.reload();
                return;
            }
        } catch (e) {
            console.warn('[chatlist] 删除失败', e);
        }
        await refresh();
    }

    /* ---------------- 事件 ---------------- */
    function ensureBackButton() {
        if (document.getElementById('chat-back-btn')) return;
        const inner = document.querySelector('.header-inner');
        if (!inner) return;
        const btn = document.createElement('button');
        btn.id = 'chat-back-btn';
        btn.className = 'chat-back-btn';
        btn.title = '返回聊天列表';
        btn.innerHTML = '<i class="fas fa-chevron-left"></i>';
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            open();
        });
        inner.insertBefore(btn, inner.firstChild);
    }

    function bind() {
        ensureBackButton();
        document.getElementById('cl-back-btn').addEventListener('click', () => {
            hide();
            if (typeof window.showHome === 'function') window.showHome();
        });

        document.getElementById('cl-new-btn').addEventListener('click', openCreate);
        document.getElementById('cl-fab').addEventListener('click', openCreate);

        // 列表点击
        document.getElementById('cl-body').addEventListener('click', (e) => {
            const more = e.target.closest('[data-more]');
            if (more) {
                e.stopPropagation();
                openMenu(more.dataset.more);
                return;
            }
            const item = e.target.closest('[data-id]');
            if (item) enterSession(item.dataset.id);
        });

        // 新建弹窗
        const createModal = document.getElementById('cl-create-modal');
        let createType = 'single';
        document.getElementById('cl-type-row').addEventListener('click', (e) => {
            const btn = e.target.closest('[data-type]');
            if (!btn) return;
            createType = btn.dataset.type;
            document.querySelectorAll('#cl-type-row .cl-type-btn').forEach(b => {
                b.classList.toggle('active', b.dataset.type === createType);
            });
        });
        document.getElementById('cl-cancel-btn').addEventListener('click', () => createModal.classList.add('cl-hidden'));
        createModal.addEventListener('click', (e) => { if (e.target === createModal) createModal.classList.add('cl-hidden'); });

        const doCreate = () => {
            const input = document.getElementById('cl-name-input');
            const name = (input.value || '').trim();
            if (!name) {
                showNotification('给它起个名字吧', 'warning', 2000);
                return;
            }
            createModal.classList.add('cl-hidden');
            createSession(name, createType);
        };
        document.getElementById('cl-create-btn').addEventListener('click', doCreate);
        document.getElementById('cl-name-input').addEventListener('keydown', (e) => {
            if (e.key === 'Enter') doCreate();
        });

        // 操作菜单
        const menu = document.getElementById('cl-menu-modal');
        document.getElementById('cl-menu-cancel').addEventListener('click', () => menu.classList.add('cl-hidden'));
        menu.addEventListener('click', (e) => { if (e.target === menu) menu.classList.add('cl-hidden'); });

        document.getElementById('cl-menu-rename').addEventListener('click', async () => {
            menu.classList.add('cl-hidden');
            const cur = items.find(i => i.id === menuTargetId);
            const val = window.prompt('新的名字', cur ? cur.name : '');
            if (val && val.trim()) {
                await renameSession(menuTargetId, val.trim());
                showNotification('已重命名', 'success', 1800);
            }
        });

        document.getElementById('cl-menu-delete').addEventListener('click', async () => {
            menu.classList.add('cl-hidden');
            const cur = items.find(i => i.id === menuTargetId);
            const yes = window.confirm(`确定删除「${cur ? cur.name : '这个会话'}」？\n聊天记录、字卡、信件等都会一起删除，不可恢复。`);
            if (!yes) return;
            await deleteSession(menuTargetId);
            showNotification('已删除', 'success', 1800);
        });
    }

    function openCreate() {
        const modal = document.getElementById('cl-create-modal');
        const input = document.getElementById('cl-name-input');
        input.value = '';
        modal.classList.remove('cl-hidden');
        setTimeout(() => input.focus(), 220);
    }

    function openMenu(id) {
        menuTargetId = id;
        document.getElementById('cl-menu-modal').classList.remove('cl-hidden');
    }

    /* ---------------- 对外 ---------------- */
    async function open() {
        build();
        ensureBackButton();
        if (typeof window.hideHome === 'function') window.hideHome();
        screen.classList.remove('cl-hidden');
        await refresh();
    }

    function hide() {
        if (screen) screen.classList.add('cl-hidden');
    }

    window.openChatList = open;
    window.ChatList = { open, hide, refresh };

    // 聊天页左上角的返回按钮：进站就挂上，不必等列表被打开过
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', ensureBackButton);
    } else {
        ensureBackButton();
    }
})();
