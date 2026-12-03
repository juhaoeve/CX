/**
 * moments.js —— 朋友圈
 * 纯前端本地存储，按会话隔离（依赖 core.js 的 getStorageKey / SESSION_ID）
 * 数据键：{APP_PREFIX}{SESSION_ID}_home_moments
 */
(function () {
    'use strict';

    const MAX_IMAGES = 3;
    let moments = [];
    let draftImages = [];
    let draftAuthor = 'me';
    let sheet = null;
    let bound = false;
    let loaded = false;

    /* ---------- 工具 ---------- */
    function storageKey() {
        try { if (window.CxShared) return CxShared.key('home_moments'); } catch (e) { }
        try {
            return getStorageKey('home_moments');
        } catch (e) {
            return (window.APP_PREFIX || 'CHAT_APP_V3_') + 'home_moments';
        }
    }

    async function keyForLoad() {
        try { if (window.CxShared) return await CxShared.adoptLA('home_moments'); } catch (e) { }
        return storageKey();
    }

    function esc(str) {
        return String(str == null ? '' : str).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[c]);
    }

    function pad(n) { return String(n).padStart(2, '0'); }

    function fmtTime(iso) {
        const d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        const now = new Date();
        const md = `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
        return d.getFullYear() === now.getFullYear() ? `${md} ${hm}` : `${d.getFullYear()}-${md} ${hm}`;
    }

    const avatarCache = { ta: '', me: '' };

    function avatarOf(author) {
        const who = author === 'ta' ? 'ta' : 'me';
        if (avatarCache[who]) return avatarCache[who];
        // settings 里有时没有，退回聊天界面正在用的那张
        try {
            const live = author === 'ta' ? (settings.partnerAvatar || '') : (settings.myAvatar || '');
            if (live) return live;
        } catch (e) { }
        const el = document.querySelector(author === 'ta' ? '#partner-avatar img' : '#my-avatar img');
        return el ? el.src : '';
    }

    // 头像存在 localforage 里（和聊天用的是同一份）
    function loadAvatars() {
        try {
            const pTa = localforage.getItem(getStorageKey('partnerAvatar'));
            const pMe = localforage.getItem(getStorageKey('myAvatar'));
            Promise.all([pTa, pMe]).then(v => {
                avatarCache.ta = v[0] || '';
                avatarCache.me = v[1] || '';
                renderList();
            }).catch(() => { });
        } catch (e) { }
    }

    function nameOf(author) {
        return author === 'ta' ? (settings.partnerName || '梦角') : (settings.myName || '我');
    }

    /* 共用朋友圈之后，每条动态 / 留言都带自己的署名，不再只有「我」和「TA」两种身份 */
    function myLabel() {
        try { if (window.CxShared) return CxShared.myName(); } catch (e) { }
        try { return (settings.myName || '我'); } catch (e) { return '我'; }
    }

    function authorName(o) {
        if (!o) return '';
        if (o.name) return o.name;
        if (o.author === 'me') return myLabel();
        try { return CxShared.currentName(); } catch (e) { return nameOf('ta'); }
    }

    function authorAvatar(o) {
        if (!o) return '';
        if (o.author === 'me') return avatarOf('me');
        if (o.avatar) return o.avatar;
        const sid = o.sid || '';
        if (sid) {
            try {
                const av = CxShared.avatarOfSid(sid);
                if (av) return av;
            } catch (e) { }
        }
        return avatarOf('ta');
    }

    /* 这条动态属于哪个角色（用于「让谁说一句」和 AI 选择说话人） */
    function charOf(o) {
        try {
            if (window.CxShared) {
                if (o && o.author === 'ta' && o.sid) {
                    const p = CxShared.byId(o.sid);
                    if (p) return p;
                    return { id: o.sid, name: o.name || CxShared.currentName(), avatar: o.avatar || '' };
                }
                return CxShared.current();
            }
        } catch (e) { }
        return { id: '', name: nameOf('ta'), avatar: avatarOf('ta') };
    }

    function lastComment(m) {
        const cs = (m && Array.isArray(m.comments)) ? m.comments : [];
        return cs.length ? cs[cs.length - 1] : null;
    }

    async function persist() {
        try {
            await localforage.setItem(storageKey(), moments);
        } catch (e) {
            console.warn('[moments] 保存失败', e);
            showNotification('朋友圈保存失败，可能是本地空间已满', 'warning', 3000);
        }
    }

    async function load() {
        if (loaded) return;
        try {
            const data = await localforage.getItem(await keyForLoad());
            if (Array.isArray(data)) {
                moments = data.map(m => {
                    if (!m || typeof m !== 'object') return null;
                    if (!Array.isArray(m.comments)) m.comments = [];
                    /* 老动态只有 me / ta 两种身份，补上署名，别在列表里变成空白 */
                    if (!m.name) m.name = m.author === 'me' ? myLabel() : nameOf('ta');
                    if (!m.sid && m.author === 'ta') { try { m.sid = CxShared.sid(); } catch (e) { } }
                    m.comments.forEach(c => {
                        if (!c || typeof c !== 'object') return;
                        if (!c.name) c.name = c.author === 'me' ? myLabel() : nameOf('ta');
                        if (!c.sid && c.author === 'ta') { try { c.sid = CxShared.sid(); } catch (e) { } }
                    });
                    return m;
                }).filter(Boolean);
            }
        } catch (e) {
            console.warn('[moments] 读取失败', e);
        }
        loaded = true;
    }

    /* ---------- 结构 ---------- */
    function buildSheet() {
        if (sheet) return sheet;
        sheet = document.createElement('div');
        sheet.id = 'moments-sheet';
        sheet.className = 'mm-hidden';
        sheet.innerHTML = `
            <div class="mm-panel">
                <div class="mm-header">
                    <div class="mm-title">朋友圈</div>
                    <button class="mm-close" id="mm-close-btn" title="关闭"><i class="fas fa-times"></i></button>
                </div>
                <div class="mm-compose">
                    <div class="mm-identity" id="mm-identity">
                        <button class="mm-id-btn active" data-author="me">以 我 的身份</button>
                        <button class="mm-id-btn" data-author="ta">以 TA 的身份</button>
                    </div>
                    <textarea class="mm-input" id="mm-input" placeholder="此刻想说点什么…"></textarea>
                    <div class="mm-tools">
                        <div class="mm-thumbs" id="mm-thumbs"></div>
                        <div class="mm-actions">
                            <button class="mm-icon-btn" id="mm-pick-img" title="添加图片"><i class="fas fa-image"></i></button>
                            <button class="mm-send-btn" id="mm-send" disabled>发 布</button>
                        </div>
                    </div>
                    <input type="file" id="mm-file" accept="image/*" multiple style="display:none">
                </div>
                <div class="mm-list" id="mm-list"></div>
            </div>`;
        document.body.appendChild(sheet);
        return sheet;
    }

    function renderList() {
        const list = document.getElementById('mm-list');
        if (!list) return;

        if (!moments.length) {
            list.innerHTML = `<div class="mm-empty">还没有人发过动态<br><span style="font-size:10.5px;opacity:.8">写下第一句，这里就有了生活的痕迹</span></div>`;
            return;
        }

        list.innerHTML = moments.map(m => {
            const av = authorAvatar(m);
            const avHtml = av
                ? `<img src="${esc(av)}" alt="">`
                : `<i class="fas fa-user"></i>`;
            const imgs = (m.images && m.images.length)
                ? `<div class="mm-item-imgs">${m.images.map(src => `<img src="${esc(src)}" alt="">`).join('')}</div>`
                : '';
            const comments = Array.isArray(m.comments) ? m.comments : [];
            const commentHtml = `
                <div class="mm-comments">
                    ${comments.map(c => `<div class="mm-comment" data-cid="${esc(c.id || '')}"><b>${esc(authorName(c))}</b>${c.replyTo ? `<i class="mm-re">回复 ${esc(c.replyTo)}：</i>` : ''}<span>${esc(c.text)}</span></div>`).join('')}
                    <div class="mm-comment-bar">
                        <button class="mm-comment-add" data-comment="${esc(m.id)}"><i class="fas fa-comment-dots"></i> 留言</button>
                        <button class="mm-comment-add mm-comment-ta" data-tacomment="${esc(m.id)}"><i class="fas fa-wand-magic-sparkles"></i> 让 ${esc(charOf(m).name)} 说一句</button>
                    </div>
                </div>`;
            return `
            <div class="mm-item" data-id="${esc(m.id)}">
                <div class="mm-item-head">
                    <div class="mm-item-avatar">${avHtml}</div>
                    <div class="mm-item-meta">
                        <div class="mm-item-name">${esc(authorName(m))}</div>
                        <div class="mm-item-time">${esc(fmtTime(m.time))}</div>
                    </div>
                    <button class="mm-item-del" data-del="${esc(m.id)}" title="删除"><i class="fas fa-trash-can"></i></button>
                </div>
                ${m.text ? `<div class="mm-item-text">${esc(m.text)}</div>` : ''}
                ${imgs}
                ${commentHtml}
            </div>`;
        }).join('');
    }

    function renderThumbs() {
        const box = document.getElementById('mm-thumbs');
        if (!box) return;
        box.innerHTML = draftImages.map((src, i) => `
            <div class="mm-thumb">
                <img src="${esc(src)}" alt="">
                <button class="mm-thumb-del" data-thumb="${i}">×</button>
            </div>`).join('');
    }

    function refreshSendState() {
        const input = document.getElementById('mm-input');
        const btn = document.getElementById('mm-send');
        if (!input || !btn) return;
        btn.disabled = !(input.value.trim() || draftImages.length);
    }

    /* ---------- 交互 ---------- */
    function bindOnce() {
        if (bound) return;
        bound = true;

        document.getElementById('mm-close-btn').addEventListener('click', close);

        sheet.addEventListener('click', (e) => {
            if (e.target === sheet) close();
        });

        document.getElementById('mm-identity').addEventListener('click', (e) => {
            const btn = e.target.closest('[data-author]');
            if (!btn) return;
            draftAuthor = btn.dataset.author;
            document.querySelectorAll('#mm-identity .mm-id-btn').forEach(b => {
                b.classList.toggle('active', b.dataset.author === draftAuthor);
            });
        });

        const input = document.getElementById('mm-input');
        input.addEventListener('input', () => {
            input.style.height = 'auto';
            input.style.height = Math.min(input.scrollHeight, 140) + 'px';
            refreshSendState();
        });

        document.getElementById('mm-pick-img').addEventListener('click', () => {
            if (draftImages.length >= MAX_IMAGES) {
                showNotification(`最多只能加 ${MAX_IMAGES} 张图`, 'warning', 2200);
                return;
            }
            document.getElementById('mm-file').click();
        });

        document.getElementById('mm-file').addEventListener('change', async (e) => {
            const files = Array.from(e.target.files || []);
            e.target.value = '';
            if (!files.length) return;
            const room = MAX_IMAGES - draftImages.length;
            const use = files.slice(0, room);
            if (files.length > room) showNotification(`最多 ${MAX_IMAGES} 张，已取前 ${room} 张`, 'warning', 2400);
            for (const f of use) {
                try {
                    const b64 = await optimizeImage(f, 900, 0.72);
                    draftImages.push(b64);
                    renderThumbs();
                    refreshSendState();
                } catch (err) {
                    console.warn('[moments] 图片处理失败', err);
                }
            }
        });

        document.getElementById('mm-thumbs').addEventListener('click', (e) => {
            const btn = e.target.closest('[data-thumb]');
            if (!btn) return;
            draftImages.splice(Number(btn.dataset.thumb), 1);
            renderThumbs();
            refreshSendState();
        });

        document.getElementById('mm-send').addEventListener('click', publish);

        document.getElementById('mm-list').addEventListener('click', async (e) => {
            const delBtn = e.target.closest('[data-del]');
            if (delBtn) {
                const id = delBtn.dataset.del;
                if (!confirm('确定删除这条动态？')) return;
                moments = moments.filter(m => m.id !== id);
                await persist();
                renderList();
                return;
            }
            const cBtn = e.target.closest('[data-comment]');
            const taBtn = e.target.closest('[data-tacomment]');
            if (taBtn) {
                const item0 = moments.find(m => m.id === taBtn.dataset.tacomment);
                const ok = await charComment(taBtn.dataset.tacomment, item0 ? charOf(item0) : null);
                if (!ok) showNotification('刚说过话，先等一会儿', 'warning', 2000);
                return;
            }
            if (cBtn) {
                const item = moments.find(m => m.id === cBtn.dataset.comment);
                if (!item) return;
                const box = cBtn.closest('.mm-comments');
                if (!box) return;
                const openRow = box.querySelector('.mm-cinput-row');
                if (openRow) { openRow.querySelector('.mm-cinput').focus(); return; }
                const row = document.createElement('div');
                row.className = 'mm-cinput-row';
                row.innerHTML = `<input class="mm-cinput" type="text" maxlength="80" placeholder="留一句…">
                    <button class="mm-csend">发送</button>`;
                box.insertBefore(row, box.querySelector('.mm-comment-bar'));
                const inp = row.querySelector('.mm-cinput');
                inp.focus();
                const commit = async () => {
                    const text = (inp.value || '').trim();
                    if (!text) { row.remove(); return; }
                    if (!Array.isArray(item.comments)) item.comments = [];
                    item.comments.push({
                        id: 'c' + Date.now().toString(36),
                        author: 'me',
                        name: myLabel(),
                        text,
                        time: new Date().toISOString()
                    });
                    await persist();
                    renderList();
                    schedulePartnerReply(item.id);
                };
                row.querySelector('.mm-csend').addEventListener('click', commit);
                inp.addEventListener('keydown', (ev) => {
                    if (ev.key === 'Enter') { ev.preventDefault(); commit(); }
                    if (ev.key === 'Escape') row.remove();
                });
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && sheet && !sheet.classList.contains('mm-hidden')) close();
        });
    }

    async function publish() {
        const input = document.getElementById('mm-input');
        const text = (input.value || '').trim();
        if (!text && !draftImages.length) return;

        const item = {
            id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
            author: draftAuthor,
            text,
            images: draftImages.slice(),
            comments: [],
            time: new Date().toISOString()
        };
        if (draftAuthor === 'ta') {
            const c = charOf(null);
            item.sid = c.id || '';
            item.name = c.name || '';
            item.avatar = c.avatar || '';
        } else {
            item.name = myLabel();
        }
        moments.unshift(item);

        input.value = '';
        input.style.height = 'auto';
        draftImages = [];
        renderThumbs();
        renderList();
        refreshSendState();
        document.getElementById('mm-list').scrollTop = 0;

        await persist();
        showNotification('已发布', 'success', 1600);

        // 我发的动态，TA 有概率过一会儿来留言
        if (item.author === 'me') schedulePartnerReply(item.id);
    }

    /* ---------- 梦角自己的动静 ---------- */
    const TA_POST_FALLBACK = [
        '今天的光很好。', '刚刚想到你。', '有点累，但还好。', '一个人待了一会儿。',
        '路过一家店，想起你说过的话。', '夜里好像安静得过分。'
    ];
    const TA_REPLY_FALLBACK = [
        '看见了。', '这张不错。', '嗯，我知道。', '下次叫上我。', '你今天话很多。', '别删，留着。'
    ];

    let aiStarted = false;
    let autoPosted = 0;
    let lastAutoAt = 0;
    const AI_POST_CD = 25 * 60 * 1000;   // 自动发动态的最小间隔
    const AI_POST_MAX = 3;               // 一次打开页面最多自动发几条

    function cardLine(maxLen, fallback) {
        try {
            if (typeof window.pickCardLine === 'function') {
                const t = window.pickCardLine(maxLen || 48, fallback);
                if (t) return t;
            }
        } catch (e) { }
        return fallback[Math.floor(Math.random() * fallback.length)];
    }

    function taNewId(prefix) {
        return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }

    function repaintIfOpen() {
        const isOpen = sheet && !sheet.classList.contains('mm-hidden');
        if (isOpen) renderList();
    }

    async function taPost(char) {
        await load();
        const c = char || charOf(null);
        const text = cardLine(52, TA_POST_FALLBACK);
        if (!text) return;
        moments.unshift({
            id: taNewId('m'),
            author: 'ta',
            sid: c.id || '',
            name: c.name || '',
            avatar: c.avatar || '',
            text,
            images: [],
            comments: [],
            time: new Date().toISOString()
        });
        autoPosted++;
        lastAutoAt = Date.now();
        await persist();
        repaintIfOpen();
        try { showNotification(`「${c.name}」发了一条朋友圈`, 'success', 2600); } catch (e) { }
    }

    /* 某个角色来留一句：可以回我，也可以回别的梦角 */
    async function taComment(momentId, char) {
        await load();
        const item = moments.find(m => m.id === momentId);
        if (!item) return false;
        if (!Array.isArray(item.comments)) item.comments = [];

        const c = char || charOf(item);
        const last = lastComment(item);
        /* 同一个角色不连着说两句 */
        if (last && last.author === 'ta' && (last.sid || '') === (c.id || '')) return false;

        const replyTo = last
            ? (last.author === 'me' ? myLabel() : (last.name || ''))
            : '';
        const text = cardLine(44, TA_REPLY_FALLBACK);

        item.comments.push({
            id: taNewId('c'),
            author: 'ta',
            sid: c.id || '',
            name: c.name || '',
            text,
            replyTo: (replyTo && replyTo !== c.name) ? replyTo : '',
            time: new Date().toISOString()
        });
        await persist();
        repaintIfOpen();
        try {
            if (replyTo && replyTo !== c.name) {
                showNotification(`「${c.name}」回复了「${replyTo}」`, 'success', 2800);
            } else {
                const brief = String(item.text || '').slice(0, 10);
                showNotification(`「${c.name}」留言了${brief ? '：' + brief + '…' : ''}`, 'success', 2800);
            }
        } catch (e) { }
        return true;
    }

    function schedulePartnerReply(momentId) {
        // 同一条动态短时间只排一次
        if (!window.__mmReplyTimers) window.__mmReplyTimers = {};
        if (window.__mmReplyTimers[momentId]) return;
        if (Math.random() > (typeof window.prob === 'function' ? window.prob('momentsReply', 0.55) : 0.55)) return;
        const delay = 45000 + Math.random() * 135000;
        window.__mmReplyTimers[momentId] = true;
        setTimeout(() => {
            delete window.__mmReplyTimers[momentId];
            let c = null;
            try { c = CxShared.pickOther([]) || CxShared.current(); } catch (e) { }
            taComment(momentId, c).catch(() => { });
        }, delay);
    }

    /* 有人说过话、并且最后一句不是自己说的，就还有得聊 */
    function needsReply(m) {
        const last = lastComment(m);
        if (!last) return m.author === 'me';
        return true;
    }

    async function aiTick() {
        let pool = [];
        try { pool = await CxShared.peers(); } catch (e) { }
        pool = (pool || []).filter(Boolean);
        if (!pool.length) return;

        // 一、随便哪个梦角发一条
        if (autoPosted < AI_POST_MAX && Date.now() - lastAutoAt > AI_POST_CD && Math.random() < (typeof window.prob === 'function' ? window.prob('momentsPost', 0.18) : 0.18)) {
            const c = pool[Math.floor(Math.random() * pool.length)];
            taPost(c).catch(() => { });
            return;
        }
        // 二、挑一条还有话可说的动态，换一个角色去接
        if (Math.random() < (typeof window.prob === 'function' ? window.prob('momentsCatch', 0.16) : 0.16)) {
            const cand = moments.filter(needsReply).slice(0, 8);
            if (!cand.length) return;
            const pick = cand[Math.floor(Math.random() * cand.length)];
            const last = lastComment(pick);
            const lastSid = last ? (last.author === 'ta' ? (last.sid || '') : 'me') : '';
            const speakers = pool.filter(p => p.id !== lastSid);
            if (!speakers.length) return;
            const c = speakers[Math.floor(Math.random() * speakers.length)];
            taComment(pick.id, c).catch(() => { });
        }
    }

    function startAi() {
        if (aiStarted) return;
        aiStarted = true;
        setInterval(() => {
            try { aiTick(); } catch (e) { }
        }, 60000);
        // 打开页面 90 秒后先给一次机会
        setTimeout(() => { try { aiTick(); } catch (e) { } }, 90000);
    }

    /* ---------- 开关 ---------- */
    async function open() {
        buildSheet();
        bindOnce();
        /* 先把所有梦角的名字和头像拿回来，列表里才认得出是谁发的 */
        try { if (window.CxShared) await CxShared.peers(); } catch (e) { }
        await load();
        const taBtn = document.querySelector('#mm-identity [data-author="ta"]');
        if (taBtn) {
            let who = 'TA';
            try { who = CxShared.currentName(); } catch (e) { }
            taBtn.textContent = '以 ' + who + ' 的身份';
        }
        renderList();
        loadAvatars();
        renderThumbs();
        refreshSendState();
        sheet.classList.remove('mm-hidden');
        startAi();
        setTimeout(() => {
            const input = document.getElementById('mm-input');
            if (input && window.innerWidth > 700) input.focus();
        }, 320);
    }

    function close() {
        if (!sheet) return;
        sheet.classList.add('mm-hidden');
    }

    window.openMoments = open;
    window.closeMoments = close;
    // 朋友圈是公共的：切会话时不丢内容，只把草稿和身份收回来，重新读一遍再画
    window.reloadMomentsForSession = function () {
        draftImages = [];
        loaded = false;
        draftAuthor = 'me';
        const list = document.getElementById('mm-list');
        if (list) list.innerHTML = '';
        const isOpen = sheet && !sheet.classList.contains('mm-hidden');
        if (isOpen) {
            load().then(() => {
                renderList();
                renderThumbs();
                refreshSendState();
            }).catch(() => { });
        }
    };
    window.MomentsFeature = {
        open,
        close,
        refresh: () => { renderList(); },
        taPost,
        taComment,
        startAi
    };
})();
