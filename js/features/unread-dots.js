/**
 * unread-dots.js —— 主页图标上的未读红点
 *
 * 有新东西没看，对应图标右上角挂一个小红点；看完（进聊天 / 读了那封信或邮件）自动消掉。
 * 覆盖三处：聊天（对方发来我还没看过的消息）、信箱（TA 来信未读）、邮箱（未读邮件）。
 */
(function () {
    'use strict';

    const TICK = 1500;

    function seenKey(k) {
        try { return getStorageKey('seen_' + k); } catch (e) { return 'seen_' + k; }
    }

    function getSeen(k) {
        try { return Number(localStorage.getItem(seenKey(k)) || 0) || 0; } catch (e) { return 0; }
    }

    function setSeen(k, v) {
        try { localStorage.setItem(seenKey(k), String(v)); } catch (e) { }
    }

    function ensureSeen(k) {
        try {
            if (!localStorage.getItem(seenKey(k))) setSeen(k, Date.now());
        } catch (e) { }
    }

    /* ---------- 聊天：对方发来但没看过的 ---------- */
    function chatVisible() {
        try {
            const list = document.getElementById('chat-list-screen');
            const home = document.getElementById('home-screen');
            const listOpen = !!list && !list.classList.contains('cl-hidden') && getComputedStyle(list).display !== 'none';
            const homeOpen = !!home && !home.classList.contains('hs-hidden') && getComputedStyle(home).display !== 'none';
            // 看了会话列表（能看到每条预览）或者进了聊天，都算看过
            if (listOpen) return true;
            return !homeOpen;
        } catch (e) {
            return false;
        }
    }

    function chatUnread() {
        let arr = [];
        try { arr = messages; } catch (e) { return 0; }
        if (!Array.isArray(arr)) return 0;
        const seen = getSeen('chat');
        let n = 0;
        for (let i = 0; i < arr.length; i++) {
            const m = arr[i];
            if (!m || !m.sender) continue;
            if (m.sender === 'user' || m.type === 'system') continue;
            const t = new Date(m.timestamp).getTime();
            if (!isNaN(t) && t > seen) n++;
        }
        return n;
    }

    /* ---------- 信箱 / 邮箱：各自本来就有未读标记 ---------- */
    function envUnread() {
        try {
            const d = window.Envelope && window.Envelope.data;
            if (!d || !Array.isArray(d.inbox)) return 0;
            return d.inbox.filter(l => l && l.isNew).length;
        } catch (e) { return 0; }
    }

    function mailUnread() {
        try {
            const n = window.Mailbox && window.Mailbox.unread;
            return Number(n) || 0;
        } catch (e) { return 0; }
    }

    const SOURCES = [
        { key: 'chat', count: chatUnread },
        { key: 'envelope', count: envUnread },
        { key: 'mailbox', count: mailUnread }
    ];

    /* ---------- 画点 ---------- */
    function paintOne(key, n) {
        const btn = document.querySelector('#home-screen .hs-app[data-app="' + key + '"]');
        if (!btn) return;
        const icon = btn.querySelector('.hs-app-icon') || btn;
        if (icon !== btn && getComputedStyle(icon).position === 'static') icon.style.position = 'relative';
        let dot = null;
        for (let i = 0; i < icon.children.length; i++) {
            if (icon.children[i].classList && icon.children[i].classList.contains('hs-dot')) { dot = icon.children[i]; break; }
        }
        if (n > 0) {
            if (!dot) {
                dot = document.createElement('i');
                dot.className = 'hs-dot';
                icon.appendChild(dot);
            }
            dot.dataset.n = n > 99 ? '99+' : String(n);
        } else if (dot) {
            dot.remove();
        }
    }

    function tick() {
        try {
            if (chatVisible()) setSeen('chat', Date.now());
        } catch (e) { }
        SOURCES.forEach(s => {
            let n = 0;
            try { n = s.count(); } catch (e) { n = 0; }
            paintOne(s.key, n);
        });
    }

    function start() {
        ensureSeen('chat');
        setInterval(tick, TICK);
        setTimeout(tick, 400);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }

    window.UnreadDots = { tick, chatUnread };
})();
