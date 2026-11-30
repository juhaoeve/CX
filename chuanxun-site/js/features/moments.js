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
        try {
            return getStorageKey('home_moments');
        } catch (e) {
            return (window.APP_PREFIX || 'CHAT_APP_V3_') + 'home_moments';
        }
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

    function avatarOf(author) {
        return author === 'ta' ? (settings.partnerAvatar || '') : (settings.myAvatar || '');
    }

    function nameOf(author) {
        return author === 'ta' ? (settings.partnerName || '梦角') : (settings.myName || '我');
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
            const data = await localforage.getItem(storageKey());
            if (Array.isArray(data)) moments = data;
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
            const av = avatarOf(m.author);
            const avHtml = av
                ? `<img src="${esc(av)}" alt="">`
                : `<i class="fas fa-user"></i>`;
            const imgs = (m.images && m.images.length)
                ? `<div class="mm-item-imgs">${m.images.map(src => `<img src="${esc(src)}" alt="">`).join('')}</div>`
                : '';
            return `
            <div class="mm-item" data-id="${esc(m.id)}">
                <div class="mm-item-head">
                    <div class="mm-item-avatar">${avHtml}</div>
                    <div class="mm-item-meta">
                        <div class="mm-item-name">${esc(nameOf(m.author))}</div>
                        <div class="mm-item-time">${esc(fmtTime(m.time))}</div>
                    </div>
                    <button class="mm-item-del" data-del="${esc(m.id)}" title="删除"><i class="fas fa-trash-can"></i></button>
                </div>
                ${m.text ? `<div class="mm-item-text">${esc(m.text)}</div>` : ''}
                ${imgs}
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
            const btn = e.target.closest('[data-del]');
            if (!btn) return;
            const id = btn.dataset.del;
            if (!confirm('确定删除这条动态？')) return;
            moments = moments.filter(m => m.id !== id);
            await persist();
            renderList();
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
            time: new Date().toISOString()
        };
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
    }

    /* ---------- 开关 ---------- */
    async function open() {
        buildSheet();
        bindOnce();
        await load();
        renderList();
        renderThumbs();
        refreshSendState();
        sheet.classList.remove('mm-hidden');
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
    // 会话切换时重置缓存，避免把上一个角色的动态带过来
    window.reloadMomentsForSession = function () {
        moments = [];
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
            });
        }
    };
    window.MomentsFeature = {
        open,
        close,
        refresh: () => { renderList(); }
    };
})();
