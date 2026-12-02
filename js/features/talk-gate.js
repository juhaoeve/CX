/* 说话闸门：拉黑（我）或禁言（他）期间，他的一切消息都不进聊天 */
(function () {
    'use strict';

    var lastAllow = 0;

    function readKey(name) {
        try {
            var raw = localStorage.getItem(getStorageKey(name));
            return raw ? JSON.parse(raw) : null;
        } catch (e) { return null; }
    }

    function blockedByMe() {
        var o = readKey('block');
        return !!(o && o.byMe);
    }

    function mutedByMe() {
        var o = readKey('yellowCard');
        return !!(o && Number(o.banTaUntil) > Date.now());
    }

    function isTa(msg) {
        if (!msg || typeof msg !== 'object') return false;
        if (msg.type === 'system') return false;
        if (msg.sender === 'user' || msg.sender === 'me') return false;
        return !!msg.sender;
    }

    /* 允许这一次（求饶之类必须能说话的场景） */
    function permit() { lastAllow = Date.now(); }

    function shouldDrop(msg) {
        if (!isTa(msg)) return false;
        if (Date.now() - lastAllow < 1200) return false;
        if (mutedByMe()) return true;
        if (blockedByMe()) return true;
        return false;
    }

    window.TalkGate = {
        shouldDrop: shouldDrop,
        permit: permit,
        isBlocked: blockedByMe,
        isMuted: mutedByMe
    };
})();
