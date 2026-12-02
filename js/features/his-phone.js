/**
 * his-phone.js —— 「他的手机」
 *
 * 一台摆在你面前的手机：先过锁屏（随机四位数字，他设的），
 * 进去以后是反过来的一屏聊天——他在右、我在左，历史记录一条不少；
 * 他只能从字卡里挑一句发出来，偶尔前面会挂一个 ×（没发送成功）。
 * 主屏上还有「宝贝」。
 */
(function () {
    'use strict';

    const STORE_NAME = 'hisPhone';
    const FAIL_CHANCE = 0.14;        // 发出去但没送到
    const ASK_COOLDOWN = 20 * 1000;  // 问一次「要查手机」的冷却
    const RESET_COOLDOWN = 25 * 1000; // 求他换密码的冷却
    const RESET_AGREE = 0.55;        // 他愿意把密码换成你推荐的那串
    const MAX_MSGS = 400;            // 聊天里最多铺这么多条
    const CARDS_PER_PAGE = 15;       // 字卡一页 3 列 × 5 行，跟聊天里的「翻转」一样

    let S = null;                    // { pin, peeked, seenAt, askedAt, resetAt, failed: [], notes: [] }
    let screen = null;
    let view = 'lock';
    let unlocked = false;
    let buf = '';                    // 正在按的密码
    let clockTimer = null;
    let refreshTimer = null;
    let cardPage = 0;                // 字卡翻到第几页
    let resetMode = false;           // 正在推荐一个新密码
    let curNote = '';                // 正在看的备忘录

    /* ---------- 存取 ---------- */
    function storeKey() {
        try { return getStorageKey(STORE_NAME); }
        catch (e) { return 'hisPhone'; }
    }

    function newPin() {
        return String(Math.floor(1000 + Math.random() * 9000));
    }

    function seedNotes() {
        const now = Date.now();
        return [
            { id: 'n1', t: '她不吃香菜', b: '点外卖记得备注，别每次都忘。奶茶三分糖，去冰。', at: now - 4 * 86400000 },
            { id: 'n2', t: '别再说那句话', b: '上次那句「随便你」，她沉默了很久。以后不准说。', at: now - 2 * 86400000 - 3600000 },
            { id: 'n3', t: '下个月', b: '她看了三次的那个杯子，发工资就买。', at: now - 5 * 3600000 }
        ];
    }

    function load() {
        let raw = {};
        try { raw = JSON.parse(localStorage.getItem(storeKey()) || '{}') || {}; } catch (e) { raw = {}; }
        S = {
            pin: /^\d{4}$/.test(String(raw.pin || '')) ? String(raw.pin) : newPin(),
            peeked: !!raw.peeked,
            seenAt: Number(raw.seenAt || 0),
            askedAt: Number(raw.askedAt || 0),
            resetAt: Number(raw.resetAt || 0),
            failed: Array.isArray(raw.failed) ? raw.failed.filter(f => f && f.text).map(f => ({
                id: String(f.id || ''),
                text: String(f.text || '').slice(0, 300),
                ts: Number(f.ts || 0)
            })) : [],
            notes: Array.isArray(raw.notes) ? raw.notes.filter(n => n && (n.t || n.b)).map(n => ({
                id: String(n.id || ('n' + Math.random().toString(36).slice(2, 8))),
                t: String(n.t || '').slice(0, 40),
                b: String(n.b || '').slice(0, 600),
                at: Number(n.at || Date.now())
            })) : seedNotes()
        };
        save();
        return S;
    }

    function save() {
        try { localStorage.setItem(storeKey(), JSON.stringify(S)); } catch (e) { }
    }

    /* ---------- 小工具 ---------- */
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[c]);
    }

    function pad(n) { return String(n).padStart(2, '0'); }

    function partnerName() {
        try { return (typeof settings !== 'undefined' && settings.partnerName) || '他'; }
        catch (e) { return '他'; }
    }

    function myName() {
        try { return (typeof settings !== 'undefined' && settings.myName) || '我'; }
        catch (e) { return '我'; }
    }

    function partnerAvatar() {
        try { return (typeof settings !== 'undefined' && settings.partnerAvatar) || ''; } catch (e) { return ''; }
    }

    function myAvatar() {
        try { return (typeof settings !== 'undefined' && settings.myAvatar) || ''; } catch (e) { return ''; }
    }

    function avatarHTML(src, name, cls) {
        if (src) return `<span class="hp-ava ${cls}"><img src="${esc(src)}" alt=""></span>`;
        return `<span class="hp-ava ${cls}"><b>${esc(String(name || '·').slice(0, 1))}</b></span>`;
    }

    function notify(text) {
        if (typeof window.showNotification === 'function') window.showNotification(text, 'info', 2000);
    }

    function timeText(ts) {
        const d = new Date(ts);
        return pad(d.getHours()) + ':' + pad(d.getMinutes());
    }

    function dateText() {
        const d = new Date();
        const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
        return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + wd;
    }

    /* ---------- 聊天条目 ---------- */
    function summaryOf(m) {
        if (m.recalled) return '撤回了一条消息';
        const sp = m.special || null;
        if (sp && (sp.kind === 'transfer' || sp.kind === 'redpacket')) {
            const amt = Number(sp.amount || 0).toFixed(2);
            return '[' + (sp.kind === 'redpacket' ? '红包' : '转账') + '] ¥' + amt + (sp.memo ? ' · ' + sp.memo : '');
        }
        if (sp && sp.kind === 'gift' && sp.gift) {
            return '[礼物] ' + (sp.gift.name || '') + (sp.gift.price ? ' · ¥' + Number(sp.gift.price).toFixed(2) : '');
        }
        if (sp && sp.card) {
            const c = sp.card;
            return '[卡片] ' + (c.title || '') + (c.text ? '：' + c.text : '');
        }
        const t = String(m.text || '').trim();
        if (t) return t.slice(0, 300);
        if (m.image) return '';
        if (m.type === 'call-event') return '[通话]';
        if (sp && sp.survey) return '[问卷]';
        return '[消息]';
    }

    function chatEntries() {
        const out = [];
        const list = (typeof messages !== 'undefined' && Array.isArray(messages)) ? messages : [];
        list.forEach((m) => {
            if (!m) return;
            if (m.type === 'system' || m.sender === 'system' || m.sender == null) return;
            const ts = new Date(m.timestamp).getTime() || 0;
            out.push({
                side: m.sender === 'user' ? 'me' : 'ta',
                ts: ts,
                text: summaryOf(m),
                img: (!m.recalled && m.image) ? m.image : '',
                recalled: !!m.recalled,
                failed: false
            });
        });
        (S.failed || []).forEach((f) => {
            out.push({ side: 'ta', ts: f.ts, text: f.text, img: '', recalled: false, failed: true });
        });
        out.sort((a, b) => a.ts - b.ts);
        return out;
    }

    function unreadCount() {
        return chatEntries().filter(e => e.side === 'ta' && e.ts > Number(S.seenAt || 0)).length;
    }

    /* ---------- 渲染 ---------- */
    function dotsHTML() {
        let h = '';
        for (let i = 0; i < 4; i++) h += `<i class="hp-dot${i < buf.length ? ' on' : ''}"></i>`;
        return h;
    }

    function renderLock() {
        if (!screen) return;
        const clock = screen.querySelector('#hp-lock-clock');
        if (clock) clock.textContent = timeText(Date.now());
        const date = screen.querySelector('#hp-lock-date');
        if (date) date.textContent = dateText();
        const dots = screen.querySelector('#hp-dots');
        if (dots) dots.innerHTML = dotsHTML();

        // 屏幕上的密码一律打码，偷看过也只是记得，不再明写
        const hint = screen.querySelector('#hp-lock-hint');
        if (hint) {
            hint.textContent = S.peeked ? '密码 · ✕✕✕✕' : '';
            hint.classList.toggle('is-on', !!S.peeked);
        }

        const acts = screen.querySelector('#hp-lock-acts');
        if (acts) acts.style.display = resetMode ? 'none' : 'flex';
        const reset = screen.querySelector('#hp-reset');
        if (reset) reset.classList.toggle('is-on', resetMode);
        if (resetMode) {
            const tip = screen.querySelector('#hp-reset-tip');
            if (tip) tip.textContent = buf.length < 4
                ? '按 4 位，推荐给他当新密码' + (buf.length ? '（' + buf.length + '/4）' : '')
                : '就这 4 位，推荐给他？';
            const go = screen.querySelector('#hp-reset-go');
            if (go) go.disabled = buf.length !== 4;
        }
    }

    function renderHome() {
        if (!screen) return;
        const clock = screen.querySelector('#hp-home-clock');
        if (clock) clock.textContent = timeText(Date.now());
        const badge = screen.querySelector('#hp-badge-chat');
        if (badge) {
            const n = unreadCount();
            badge.textContent = n > 99 ? '99+' : String(n);
            badge.style.display = n > 0 ? 'flex' : 'none';
        }
    }

    function renderChat(keepScroll) {
        if (!screen) return;
        const box = screen.querySelector('#hp-msgs');
        if (!box) return;

        const all = chatEntries();
        const list = all.slice(Math.max(0, all.length - MAX_MSGS));

        let html = '';
        let lastTs = 0;
        list.forEach((e) => {
            if (!lastTs || e.ts - lastTs > 6 * 60 * 1000) {
                html += `<div class="hp-time-div">${timeText(e.ts)}</div>`;
            }
            lastTs = e.ts;

            const who = e.side === 'me' ? 'me' : 'ta';
            const ava = e.side === 'me'
                ? avatarHTML(myAvatar(), myName(), 'is-me')
                : avatarHTML(partnerAvatar(), partnerName(), 'is-ta');

            const body = e.img
                ? `<img class="hp-img" src="${esc(e.img)}" alt="">${e.text ? `<span>${esc(e.text)}</span>` : ''}`
                : `<span>${esc(e.text)}</span>`;

            html += `<div class="hp-row is-${who}${e.failed ? ' is-failed' : ''}">
                ${who === 'me' ? ava : ''}
                <div class="hp-bwrap">
                    ${e.failed ? '<i class="hp-fail">×</i>' : ''}
                    <div class="hp-bubble${e.recalled ? ' is-recalled' : ''}${(e.img && !e.text) ? ' is-photo' : ''}">${body}</div>
                </div>
                ${who === 'ta' ? ava : ''}
            </div>`;
        });

        box.innerHTML = html || '<div class="hp-empty">还没聊过。<br>挑一张字卡，让他先说一句。</div>';
        if (!keepScroll) {
            const toBottom = () => {
                if (!box.isConnected) return;
                box.scrollTop = box.scrollHeight;
            };
            requestAnimationFrame(toBottom);
            setTimeout(toBottom, 80);
            setTimeout(toBottom, 240);
        }
    }

    function cardPool() {
        try { return (window.CardPool && window.CardPool.all()) || []; } catch (e) { return []; }
    }

    function renderCards() {
        if (!screen) return;
        const box = screen.querySelector('#hp-cards');
        if (!box) return;
        const pager = screen.querySelector('#hp-pager');

        const all = cardPool();
        if (!all.length) {
            box.innerHTML = '<div class="hp-cards-empty">字卡库还是空的。先去「字卡回复库」写几张，他才有话可说。</div>';
            if (pager) pager.style.display = 'none';
            return;
        }

        const total = Math.max(1, Math.ceil(all.length / CARDS_PER_PAGE));
        if (cardPage > total - 1) cardPage = total - 1;
        if (cardPage < 0) cardPage = 0;
        const start = cardPage * CARDS_PER_PAGE;
        const slice = all.slice(start, start + CARDS_PER_PAGE);

        box.innerHTML = slice.map((t, i) => {
            const idx = start + i;
            return `<button class="hp-card" data-line="${esc(t)}" title="${esc(t)}">${esc(t)}</button>`;
        }).join('');
        box.scrollTop = 0;

        if (pager) {
            pager.style.display = 'flex';
            const info = screen.querySelector('#hp-page-info');
            const count = screen.querySelector('#hp-card-count');
            if (info) info.textContent = (cardPage + 1) + ' / ' + total;
            if (count) count.textContent = '共 ' + all.length + ' 张';
            const prev = screen.querySelector('#hp-prev');
            const next = screen.querySelector('#hp-next');
            if (prev) prev.disabled = cardPage === 0;
            if (next) next.disabled = cardPage >= total - 1;
        }
    }

    function turnCards(d) {
        const total = Math.max(1, Math.ceil(cardPool().length / CARDS_PER_PAGE));
        const next = cardPage + d;
        if (next < 0 || next > total - 1) return;
        cardPage = next;
        renderCards();
    }

    /* ---------- 备忘录 ---------- */
    function noteDate(ts) {
        const d = new Date(ts);
        return (d.getMonth() + 1) + '月' + d.getDate() + '日';
    }

    function renderNotes() {
        if (!screen) return;
        const list = screen.querySelector('#hp-note-list');
        if (!list) return;
        const notes = S.notes.slice().sort((a, b) => b.at - a.at);
        if (!notes.length) {
            list.innerHTML = '<div class="hp-empty">还没有备忘录。<br>右上角 + 记一条。</div>';
            return;
        }
        list.innerHTML = notes.map(n => {
            const title = n.t || (n.b || '').slice(0, 12) || '无标题';
            const snip = (n.b || '').replace(/\s+/g, ' ').slice(0, 40);
            return `<button class="hp-note-row" data-note="${esc(n.id)}">
                <span class="hp-note-row-top"><b>${esc(title)}</b><em>${noteDate(n.at)}</em></span>
                <span class="hp-note-row-snip">${esc(snip || '（空）')}</span>
            </button>`;
        }).join('');
        list.scrollTop = 0;
    }

    function openNote(id) {
        curNote = id;
        showView('note');
    }

    function renderNote() {
        if (!screen) return;
        const n = S.notes.find(x => x.id === curNote);
        if (!n) { showView('notes'); return; }
        const t = screen.querySelector('#hp-note-v-title');
        const time = screen.querySelector('#hp-note-v-time');
        const body = screen.querySelector('#hp-note-v-body');
        if (t) t.textContent = n.t || '无标题';
        if (time) time.textContent = '记于 ' + noteDate(n.at);
        if (body) body.textContent = n.b || '（空）';
    }

    function openNoteEditor() {
        const ed = screen.querySelector('#hp-note-editor');
        if (!ed) return;
        ed.classList.add('is-open');
        const ti = screen.querySelector('#hp-note-title');
        const bo = screen.querySelector('#hp-note-body');
        if (ti) { ti.value = ''; }
        if (bo) { bo.value = ''; }
        setTimeout(() => { if (ti) ti.focus(); }, 60);
    }

    function closeNoteEditor() {
        const ed = screen.querySelector('#hp-note-editor');
        if (ed) ed.classList.remove('is-open');
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    }

    function saveNote() {
        const ti = screen.querySelector('#hp-note-title');
        const bo = screen.querySelector('#hp-note-body');
        const t = (ti ? ti.value : '').trim();
        const b = (bo ? bo.value : '').trim();
        if (!t && !b) { notify('空的，没记下来'); return; }
        S.notes.push({ id: 'n' + Date.now().toString(36), t: t.slice(0, 40), b: b.slice(0, 600), at: Date.now() });
        save();
        closeNoteEditor();
        renderNotes();
        notify('记下来了');
    }

    function deleteNote() {
        const n = S.notes.find(x => x.id === curNote);
        if (!n) return;
        S.notes = S.notes.filter(x => x.id !== curNote);
        save();
        curNote = '';
        showView('notes');
        notify('撕掉了');
    }

    /* ---------- 相册 ---------- */
    let albumManual = [];            // 我自己塞进他相册的照片（IndexedDB）
    let albumLoaded = false;
    let curPhoto = '';

    function lfStore() {
        try { return typeof localforage !== 'undefined' ? localforage : null; } catch (e) { return null; }
    }

    function albumKey() {
        try { return getStorageKey('hisAlbum'); } catch (e) { return 'hisAlbum'; }
    }

    function loadAlbum() {
        const store = lfStore();
        if (!store) { albumLoaded = true; return Promise.resolve(); }
        return store.getItem(albumKey()).then((v) => {
            albumManual = Array.isArray(v) ? v.filter(p => p && p.src) : [];
            albumLoaded = true;
        }).catch(() => { albumLoaded = true; });
    }

    function saveAlbum() {
        const store = lfStore();
        if (!store) return;
        try { store.setItem(albumKey(), albumManual); } catch (e) { }
    }

    /* 他相册里的照片 = 我在聊天里发给他的 + 我自己加进去的 */
    function albumPhotos() {
        const out = [];
        const list = (typeof messages !== 'undefined' && Array.isArray(messages)) ? messages : [];
        list.forEach((m) => {
            if (!m || m.recalled || !m.image) return;
            if (m.sender !== 'user') return;
            out.push({
                id: 'm' + String(m.id),
                src: m.image,
                ts: new Date(m.timestamp).getTime() || 0,
                auto: true
            });
        });
        albumManual.forEach((p) => {
            out.push({ id: String(p.id), src: p.src, ts: Number(p.ts || 0), auto: false });
        });
        out.sort((a, b) => b.ts - a.ts);
        return out;
    }

    function photoDate(ts) {
        const d = new Date(ts);
        return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    }

    function gridHTML(photos, attr) {
        if (!photos.length) return '<div class="hp-empty">相册还是空的。<br>聊天里发的照片会自己收进来。</div>';
        return photos.map(p => `<button class="hp-album-cell" data-${attr}="${esc(p.id)}"><img src="${esc(p.src)}" alt="" loading="lazy"></button>`).join('');
    }

    function renderAlbum() {
        if (!screen) return;
        const box = screen.querySelector('#hp-album-grid');
        if (!box) return;
        const photos = albumPhotos();
        const cnt = screen.querySelector('#hp-album-count');
        if (cnt) cnt.textContent = photos.length ? photos.length + ' 张 · 他收着的' : '他收着的照片';
        box.innerHTML = gridHTML(photos, 'photo');
    }

    function renderPickPhoto() {
        if (!screen) return;
        const box = screen.querySelector('#hp-pick-grid');
        if (!box) return;
        const photos = albumPhotos();
        box.innerHTML = photos.length
            ? gridHTML(photos, 'sendphoto')
            : '<div class="hp-empty">他相册里还没有照片。</div>';
    }

    function openPhoto(id) {
        const p = albumPhotos().find(x => x.id === id);
        if (!p) return;
        curPhoto = id;
        const img = screen.querySelector('#hp-photo-img');
        const date = screen.querySelector('#hp-photo-date');
        if (img) img.src = p.src;
        if (date) date.textContent = photoDate(p.ts);
        const del = screen.querySelector('#hp-photo-del');
        if (del) del.style.visibility = p.auto ? 'hidden' : 'visible';
        const view = screen.querySelector('#hp-photo');
        if (view) view.classList.add('is-on');
    }

    function closePhoto() {
        const view = screen.querySelector('#hp-photo');
        if (view) view.classList.remove('is-on');
        curPhoto = '';
    }

    function deletePhoto() {
        if (!curPhoto || curPhoto.charAt(0) === 'm') { closePhoto(); return; }
        albumManual = albumManual.filter(p => String(p.id) !== curPhoto);
        saveAlbum();
        closePhoto();
        renderAlbum();
        notify('删掉了');
    }

    function readFile(file) {
        return new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = e => resolve(e.target.result);
            r.onerror = reject;
            r.readAsDataURL(file);
        });
    }

    /* 照片压到最长边 520，塞得进 IndexedDB 也不糊 */
    function shrinkPhoto(file) {
        return readFile(file).then(src => new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                const build = (maxSide, quality) => {
                    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
                    const w = Math.max(1, Math.round(img.width * scale));
                    const h = Math.max(1, Math.round(img.height * scale));
                    const cv = document.createElement('canvas');
                    cv.width = w; cv.height = h;
                    const ctx = cv.getContext('2d');
                    ctx.drawImage(img, 0, 0, w, h);
                    try { return cv.toDataURL('image/jpeg', quality); } catch (e) { return src; }
                };
                let out = build(520, 0.82);
                if (out.length > 420000) out = build(430, 0.72);
                if (out.length > 420000) out = build(360, 0.66);
                resolve(out);
            };
            img.onerror = () => resolve(src);
            img.src = src;
        }));
    }

    function addPhotoFile(file) {
        if (!file) return;
        shrinkPhoto(file).then((src) => {
            albumManual.unshift({ id: 'p' + Date.now().toString(36), src: src, ts: Date.now() });
            saveAlbum();
            renderAlbum();
            notify('放进他相册了');
        }).catch(() => notify('这张没读出来'));
    }

    /* 他用相册里的照片发给我 */
    function sendPhoto(src) {
        if (!src) return;
        try {
            addMessage({
                id: Date.now() + Math.random(),
                sender: partnerName(),
                text: '',
                image: src,
                timestamp: new Date(),
                status: 'received',
                type: 'normal',
                favorited: false,
                note: null
            });
        } catch (e) {
            notify('照片没发出去');
            return;
        }
        closePickPhoto();
        renderChat();
        notify('他发了一张照片');
    }

    function openPickPhoto() {
        renderPickPhoto();
        const panel = screen.querySelector('#hp-photo-pick');
        if (panel) panel.classList.add('is-on');
    }

    function closePickPhoto() {
        const panel = screen.querySelector('#hp-photo-pick');
        if (panel) panel.classList.remove('is-on');
    }

    function showView(v) {
        view = v;
        if (!screen) return;
        ['lock', 'home', 'chat', 'notes', 'note', 'album'].forEach((name) => {
            const el = screen.querySelector('#hp-' + name);
            if (el) el.classList.toggle('is-on', name === v);
        });
        screen.classList.toggle('hp-deep', v !== 'lock' && v !== 'home');
        if (v !== 'chat') closePickPhoto();
        if (v === 'lock') renderLock();
        if (v === 'home') renderHome();
        if (v === 'chat') {
            S.seenAt = Date.now();
            save();
            cardPage = 0;
            renderChat();
            renderCards();
        }
        if (v === 'notes') renderNotes();
        if (v === 'note') renderNote();
        if (v === 'album') { renderAlbum(); if (!albumLoaded) loadAlbum().then(renderAlbum); }
    }

    /* ---------- 开锁 ---------- */
    function press(d) {
        if (buf.length >= 4) return;
        buf += d;
        renderLock();

        // 正在推荐新密码：4 位按满就先别比对，等你说「推荐给他」
        if (resetMode) {
            if (buf.length === 4) {
                const msg = screen.querySelector('#hp-lock-msg');
                if (msg) { msg.textContent = '就这 4 位？'; msg.className = 'hp-lock-msg is-ok'; }
            }
            return;
        }

        if (buf.length === 4) {
            const ok = buf === S.pin;
            const msg = screen.querySelector('#hp-lock-msg');
            if (ok) {
                unlocked = true;
                buf = '';
                if (msg) { msg.textContent = '开了'; msg.className = 'hp-lock-msg is-ok'; }
                setTimeout(() => {
                    if (msg) { msg.textContent = ''; msg.className = 'hp-lock-msg'; }
                    showView('home');
                }, 340);
            } else {
                if (msg) { msg.textContent = '密码不对'; msg.className = 'hp-lock-msg is-bad'; }
                const keypad = screen.querySelector('#hp-lock');
                if (keypad) {
                    keypad.classList.add('is-shake');
                    setTimeout(() => keypad.classList.remove('is-shake'), 420);
                }
                setTimeout(() => {
                    buf = '';
                    renderLock();
                    if (msg) { msg.textContent = ''; msg.className = 'hp-lock-msg'; }
                }, 600);
            }
        }
    }

    function peek() {
        S.peeked = true;
        save();
        renderLock();
        notify('密码是 ' + S.pin);
    }

    /* ---------- 忘记密码：推荐一个给他 ---------- */
    function startReset() {
        resetMode = true;
        buf = '';
        const msg = screen.querySelector('#hp-lock-msg');
        if (msg) { msg.textContent = ''; msg.className = 'hp-lock-msg'; }
        const bubble = screen.querySelector('#hp-ask-reply');
        if (bubble) bubble.classList.remove('is-on');
        renderLock();
    }

    function cancelReset() {
        resetMode = false;
        buf = '';
        const msg = screen.querySelector('#hp-lock-msg');
        if (msg) { msg.textContent = ''; msg.className = 'hp-lock-msg'; }
        renderLock();
    }

    const RESET_YES = ['行，改成你按的那串。', '换就换，反正你记不住。', '好，就用这个，别又忘了。'];
    const RESET_NO = ['不换，这个我用惯了。', '密码就别改了。', '记不住就多按几次。'];

    function submitReset() {
        if (!resetMode || buf.length !== 4) return;
        const now = Date.now();
        if (now - Number(S.resetAt || 0) < RESET_COOLDOWN) {
            notify('他刚说完，等一会儿再提');
            return;
        }
        S.resetAt = now;
        const want = buf;
        resetMode = false;
        buf = '';
        const msg = screen.querySelector('#hp-lock-msg');
        if (msg) { msg.textContent = ''; msg.className = 'hp-lock-msg'; }
        renderLock();

        const yes = Math.random() < RESET_AGREE;
        const line = (yes ? RESET_YES : RESET_NO)[Math.floor(Math.random() * (yes ? RESET_YES.length : RESET_NO.length))];
        const box = screen.querySelector('#hp-ask-reply');
        if (box) {
            box.innerHTML = `${avatarHTML(partnerAvatar(), partnerName(), 'is-ta')}<span>${esc(line)}</span>`;
            box.classList.add('is-on');
        }
        if (yes) {
            S.pin = want;
            save();
            setTimeout(() => {
                if (!screen) return;
                const b = screen.querySelector('#hp-ask-reply');
                if (b) b.classList.remove('is-on');
                unlocked = true;
                showView('home');
            }, 1100);
        } else {
            setTimeout(() => {
                const b = screen.querySelector('#hp-ask-reply');
                if (b) b.classList.remove('is-on');
            }, 2600);
        }
    }

    const AGREE_LINES = ['行，你看吧。', '密码我写在纸上了，自己按。', '看吧，别翻我备忘录。'];
    const REFUSE_LINES = ['等会儿，我先删点东西。', '手机没什么好看的。', '不给看。'];

    function askWatch() {
        const now = Date.now();
        if (now - Number(S.askedAt || 0) < ASK_COOLDOWN) {
            notify('他刚说完，等一会儿再问');
            return;
        }
        S.askedAt = now;
        save();

        const yes = Math.random() < 0.52;
        const line = (yes ? AGREE_LINES : REFUSE_LINES)[Math.floor(Math.random() * (yes ? AGREE_LINES.length : REFUSE_LINES.length))];
        const box = screen.querySelector('#hp-ask-reply');
        if (box) {
            box.innerHTML = `${avatarHTML(partnerAvatar(), partnerName(), 'is-ta')}<span>${esc(line)}</span>`;
            box.classList.add('is-on');
        }
        if (yes) {
            setTimeout(() => {
                if (!screen) return;
                const b = screen.querySelector('#hp-ask-reply');
                if (b) b.classList.remove('is-on');
                unlocked = true;
                buf = '';
                showView('home');
            }, 900);
        } else {
            setTimeout(() => {
                const b = screen.querySelector('#hp-ask-reply');
                if (b) b.classList.remove('is-on');
            }, 2600);
        }
    }

    /* ---------- 发一张字卡 ---------- */
    function sendCard(text) {
        const t = String(text || '').trim();
        if (!t) return;
        if (Math.random() < FAIL_CHANCE) {
            S.failed.push({ id: String(Date.now() + Math.random()), text: t.slice(0, 300), ts: Date.now() });
            save();
            renderChat();
            return;
        }
        try {
            addMessage({
                id: Date.now() + Math.random(),
                sender: partnerName(),
                text: t,
                timestamp: new Date(),
                status: 'received',
                type: 'normal',
                favorited: false,
                note: null
            });
        } catch (e) {
            S.failed.push({ id: String(Date.now() + Math.random()), text: t.slice(0, 300), ts: Date.now() });
            save();
        }
        renderChat();
    }

    /* ---------- 外壳 ---------- */
    function build() {
        if (screen) return screen;
        screen = document.createElement('div');
        screen.className = 'hp-mask hp-hidden';
        screen.innerHTML = `
            <div class="hp-phone">
                <div class="hp-statusbar">
                    <span id="hp-clock">${timeText(Date.now())}</span>
                    <span class="hp-sig"><i class="fas fa-signal"></i><i class="fas fa-wifi"></i><i class="fas fa-battery-three-quarters"></i></span>
                </div>

                <div class="hp-stage">
                    <section class="hp-screen hp-lock" id="hp-lock">
                        <div class="hp-lock-top">
                            <div class="hp-lock-clock" id="hp-lock-clock">${timeText(Date.now())}</div>
                            <div class="hp-lock-date" id="hp-lock-date">${dateText()}</div>
                        </div>
                        <div class="hp-lock-mid">
                            ${avatarHTML(partnerAvatar(), partnerName(), 'is-big')}
                            <div class="hp-lock-name">${esc(partnerName())}的手机</div>
                            <div class="hp-dots" id="hp-dots">${dotsHTML()}</div>
                            <div class="hp-lock-msg" id="hp-lock-msg"></div>
                            <button class="hp-lock-hint" id="hp-lock-hint"></button>
                        </div>
                        <div class="hp-keypad" id="hp-keypad">
                            ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button class="hp-key" data-key="${n}">${n}</button>`).join('')}
                            <span class="hp-key is-blank"></span>
                            <button class="hp-key" data-key="0">0</button>
                            <button class="hp-key is-del" data-del="1"><i class="fas fa-delete-left"></i></button>
                        </div>
                        <div class="hp-ask-reply" id="hp-ask-reply"></div>
                        <div class="hp-lock-acts" id="hp-lock-acts">
                            <button id="hp-peek">偷看密码</button>
                            <button id="hp-forgot">忘记密码</button>
                            <button id="hp-ask">告诉他要查手机</button>
                        </div>
                        <div class="hp-reset" id="hp-reset">
                            <div class="hp-reset-tip" id="hp-reset-tip">按 4 位，推荐给他当新密码</div>
                            <div class="hp-reset-btns">
                                <button id="hp-reset-cancel">算了</button>
                                <button id="hp-reset-go" class="is-main" disabled>推荐给他</button>
                            </div>
                        </div>
                    </section>

                    <section class="hp-screen hp-home" id="hp-home">
                        <div class="hp-home-top">
                            <span id="hp-home-clock">${timeText(Date.now())}</span>
                            <span class="hp-home-note">他的手机</span>
                        </div>
                        <div class="hp-apps">
                            <button class="hp-app" data-app="chat">
                                <span class="hp-app-ico is-chat"><i class="fas fa-comment-dots"></i></span>
                                <span class="hp-app-label">聊天</span>
                                <em class="hp-badge" id="hp-badge-chat" style="display:none"></em>
                            </button>
                            <button class="hp-app" data-app="treasure">
                                <span class="hp-app-ico is-treasure"><i class="fas fa-gem"></i></span>
                                <span class="hp-app-label">宝贝</span>
                            </button>
                            <button class="hp-app" data-app="notes">
                                <span class="hp-app-ico is-note"><i class="fas fa-note-sticky"></i></span>
                                <span class="hp-app-label">备忘录</span>
                            </button>
                            <button class="hp-app" data-app="album">
                                <span class="hp-app-ico is-album"><i class="fas fa-images"></i></span>
                                <span class="hp-app-label">相册</span>
                            </button>
                        </div>
                        <div class="hp-home-foot">${esc(partnerName())} · 主屏</div>
                    </section>

                    <section class="hp-screen hp-chat" id="hp-chat">
                        <div class="hp-chat-head">
                            <button class="hp-back" id="hp-back"><i class="fas fa-chevron-left"></i></button>
                            <div class="hp-chat-title"><b>${esc(partnerName())}</b><span>他的手机 · 聊天</span></div>
                            ${avatarHTML(partnerAvatar(), partnerName(), 'is-head')}
                            <button class="hp-close" data-close="1" title="放下手机"><i class="fas fa-xmark"></i></button>
                        </div>
                        <div class="hp-msgs" id="hp-msgs"></div>
                        <div class="hp-drawer">
                            <div class="hp-drawer-head">从字卡里挑一句<em>× 是没发出去</em></div>
                            <div class="hp-cards" id="hp-cards"></div>
                            <div class="hp-pager" id="hp-pager">
                                <span class="hp-pager-info"><b id="hp-page-info">1 / 1</b><span id="hp-card-count"></span></span>
                                <span class="hp-pager-btns">
                                    <button class="is-pick" id="hp-camera" title="发一张照片"><i class="fas fa-image"></i></button>
                                    <button class="is-pick" id="hp-pick" title="让他自己挑一句">让他挑</button>
                                    <button id="hp-prev" title="上一页"><i class="fas fa-chevron-left"></i></button>
                                    <button id="hp-next" title="下一页"><i class="fas fa-chevron-right"></i></button>
                                </span>
                            </div>
                        </div>
                        <div class="hp-photo-pick" id="hp-photo-pick">
                            <div class="hp-pick-bar"><span>他的相册 · 挑一张发给你</span><button id="hp-pick-close"><i class="fas fa-xmark"></i></button></div>
                            <div class="hp-album-grid is-pick" id="hp-pick-grid"></div>
                        </div>
                    </section>

                    <section class="hp-screen hp-notes" id="hp-notes">
                        <div class="hp-chat-head">
                            <button class="hp-back" data-go="home"><i class="fas fa-chevron-left"></i></button>
                            <div class="hp-chat-title"><b>备忘录</b><span>他记下来的事</span></div>
                            <button class="hp-note-add" id="hp-note-add" title="新记一条"><i class="fas fa-plus"></i></button>
                            <button class="hp-close" data-close="1" title="放下手机"><i class="fas fa-xmark"></i></button>
                        </div>
                        <div class="hp-note-list" id="hp-note-list"></div>
                        <div class="hp-note-editor" id="hp-note-editor">
                            <div class="hp-note-editor-head">新的一条</div>
                            <input class="hp-note-input" id="hp-note-title" maxlength="24" placeholder="标题">
                            <textarea class="hp-note-textarea" id="hp-note-body" rows="5" maxlength="300" placeholder="记点什么…"></textarea>
                            <div class="hp-note-editor-btns">
                                <button id="hp-note-cancel">算了</button>
                                <button id="hp-note-save" class="is-main">记下来</button>
                            </div>
                        </div>
                    </section>

                    <section class="hp-screen hp-album" id="hp-album">
                        <div class="hp-chat-head">
                            <button class="hp-back" data-go="home"><i class="fas fa-chevron-left"></i></button>
                            <div class="hp-chat-title"><b>相册</b><span id="hp-album-count">他收着的照片</span></div>
                            <button class="hp-note-add" id="hp-album-add" title="往里放一张"><i class="fas fa-plus"></i></button>
                            <button class="hp-close" data-close="1" title="放下手机"><i class="fas fa-xmark"></i></button>
                        </div>
                        <div class="hp-album-grid" id="hp-album-grid"></div>
                        <input type="file" accept="image/*" id="hp-album-file" style="display:none">
                        <div class="hp-photo" id="hp-photo">
                            <div class="hp-photo-bar">
                                <button class="hp-back" id="hp-photo-back"><i class="fas fa-chevron-left"></i></button>
                                <span id="hp-photo-date"></span>
                                <button class="hp-photo-del" id="hp-photo-del"><i class="fas fa-trash-can"></i></button>
                            </div>
                            <div class="hp-photo-body"><img id="hp-photo-img" alt=""></div>
                        </div>
                    </section>

                    <section class="hp-screen hp-note" id="hp-note">
                        <div class="hp-chat-head">
                            <button class="hp-back" data-go="notes"><i class="fas fa-chevron-left"></i></button>
                            <div class="hp-chat-title"><b id="hp-note-v-title">备忘录</b><span id="hp-note-v-time"></span></div>
                            <button class="hp-note-del" id="hp-note-del" title="撕掉这一页"><i class="fas fa-trash-can"></i></button>
                            <button class="hp-close" data-close="1" title="放下手机"><i class="fas fa-xmark"></i></button>
                        </div>
                        <div class="hp-note-view" id="hp-note-v-body"></div>
                    </section>
                </div>

                <button class="hp-x" id="hp-x" title="放下手机"><i class="fas fa-xmark"></i></button>
            </div>`;
        document.body.appendChild(screen);

        const albumFile = screen.querySelector('#hp-album-file');
        if (albumFile) {
            albumFile.addEventListener('change', () => {
                const f = albumFile.files && albumFile.files[0];
                if (f) addPhotoFile(f);
                albumFile.value = '';
            });
        }

        screen.addEventListener('click', (e) => {
            if (e.target === screen) { close(); return; }
            if (e.target.closest('#hp-x')) { close(); return; }
            if (e.target.closest('[data-close]')) { close(); return; }

            const key = e.target.closest('[data-key]');
            if (key) { press(key.dataset.key); return; }
            if (e.target.closest('[data-del]')) {
                if (buf.length) { buf = buf.slice(0, -1); renderLock(); }
                return;
            }

            if (e.target.closest('#hp-peek')) { peek(); return; }
            if (e.target.closest('#hp-lock-hint')) { if (S.peeked) notify('密码是 ' + S.pin); return; }
            if (e.target.closest('#hp-ask')) { askWatch(); return; }
            if (e.target.closest('#hp-forgot')) { startReset(); return; }
            if (e.target.closest('#hp-reset-cancel')) { cancelReset(); return; }
            if (e.target.closest('#hp-reset-go')) { submitReset(); return; }

            const go = e.target.closest('[data-go]');
            if (go) { showView(go.dataset.go); return; }

            const app = e.target.closest('[data-app]');
            if (app) {
                if (app.dataset.app === 'chat') { showView('chat'); return; }
                if (app.dataset.app === 'notes') { showView('notes'); return; }
                if (app.dataset.app === 'album') { showView('album'); return; }
                if (app.dataset.app === 'treasure') {
                    if (window.Treasure && typeof window.Treasure.open === 'function') {
                        window.Treasure.open();
                        const el = document.getElementById('treasure-screen');
                        if (el) el.style.zIndex = '2700';
                    } else notify('宝贝还没加载好');
                    return;
                }
            }

            if (e.target.closest('#hp-back')) { showView('home'); return; }

            if (e.target.closest('#hp-prev')) { turnCards(-1); return; }
            if (e.target.closest('#hp-next')) { turnCards(1); return; }
            if (e.target.closest('#hp-pick')) {
                const all = cardPool();
                if (!all.length) return;
                sendCard(all[Math.floor(Math.random() * all.length)]);
                return;
            }

            const card = e.target.closest('[data-line]');
            if (card) { sendCard(card.dataset.line); return; }

            if (e.target.closest('#hp-note-add')) { openNoteEditor(); return; }
            if (e.target.closest('#hp-note-cancel')) { closeNoteEditor(); return; }
            if (e.target.closest('#hp-note-save')) { saveNote(); return; }
            if (e.target.closest('#hp-note-del')) { deleteNote(); return; }
            const row = e.target.closest('[data-note]');
            if (row) { openNote(row.dataset.note); return; }

            // 相册
            if (e.target.closest('#hp-album-add')) {
                const input = screen.querySelector('#hp-album-file');
                if (input) input.click();
                return;
            }
            if (e.target.closest('#hp-photo-back')) { closePhoto(); return; }
            if (e.target.closest('#hp-photo-del')) { deletePhoto(); return; }
            const cell = e.target.closest('[data-photo]');
            if (cell) { openPhoto(cell.dataset.photo); return; }

            // 从他相册里挑一张发给我
            if (e.target.closest('#hp-camera')) { openPickPhoto(); return; }
            if (e.target.closest('#hp-pick-close')) { closePickPhoto(); return; }
            const sendCell = e.target.closest('[data-sendphoto]');
            if (sendCell) {
                const p = albumPhotos().find(x => x.id === sendCell.dataset.sendphoto);
                if (p) sendPhoto(p.src);
                return;
            }
        });

        return screen;
    }

    /* ---------- 开关 ---------- */
    function open() {
        load();
        build();
        buf = '';
        unlocked = false;
        cardPage = 0;
        resetMode = false;
        curNote = '';
        closeNoteEditor();
        closePhoto();
        closePickPhoto();
        loadAlbum();
        screen.classList.remove('hp-hidden');
        screen.querySelector('#hp-lock').classList.remove('is-shake');
        const msg = screen.querySelector('#hp-lock-msg');
        if (msg) { msg.textContent = ''; msg.className = 'hp-lock-msg'; }
        const reply = screen.querySelector('#hp-ask-reply');
        if (reply) reply.classList.remove('is-on');
        showView('lock');

        if (clockTimer) clearInterval(clockTimer);
        clockTimer = setInterval(() => {
            if (!screen || screen.classList.contains('hp-hidden')) return;
            if (view === 'lock') renderLock();
            if (view === 'home') renderHome();
            const c = screen.querySelector('#hp-clock');
            if (c) c.textContent = timeText(Date.now());
        }, 20000);

        if (refreshTimer) clearInterval(refreshTimer);
        refreshTimer = setInterval(() => {
            if (!screen || screen.classList.contains('hp-hidden')) return;
            if (view === 'chat') renderChat(true);
            if (view === 'home') renderHome();
        }, 3000);
    }

    function close() {
        if (!screen) return;
        screen.classList.add('hp-hidden');
        if (clockTimer) { clearInterval(clockTimer); clockTimer = null; }
        if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; }
        const el = document.getElementById('treasure-screen');
        if (el) el.style.zIndex = '';
    }

    window.HisPhone = { open: open, close: close };
})();
