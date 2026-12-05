/* 上线提醒：对方有概率「上线了」，聊天里留一条系统提示 */
(function () {
    'use strict';

    var CFG = {
        bootChance: 0.5,          // 进站时会不会上线
        bootMin: 6000,
        bootMax: 22000,
        tickMs: 12 * 60 * 1000,   // 之后每 12 分钟掷一次
        tickChance: 0.10,
        cooldown: 45 * 60 * 1000  // 两次之间至少隔 45 分钟
    };
    if (window.BindProb) window.BindProb(CFG, {
        bootChance: 'presenceBoot',
        tickChance: 'presenceTick'
    });

    function key() {
        try { return getStorageKey('presence'); } catch (e) { return 'presence'; }
    }

    function load() {
        try { return JSON.parse(localStorage.getItem(key()) || '{}') || {}; } catch (e) { return {}; }
    }

    function save(o) {
        try { localStorage.setItem(key(), JSON.stringify(o || {})); } catch (e) { }
    }

    function partnerName() {
        try {
            if (typeof settings !== 'undefined' && settings.partnerName) return settings.partnerName;
        } catch (e) { }
        return '对方';
    }

    /* 群聊开了就报群里某个人的名字，「谁上线了」不该说成群名 */
    function onlineName() {
        try {
            if (window.GroupRoles && typeof window.GroupRoles.onlineName === 'function') {
                var n = window.GroupRoles.onlineName();
                if (n) return n;
            }
        } catch (e) { }
        return partnerName();
    }

    function rand(a, b) { return a + Math.random() * (b - a); }

    function setOnline() {
        var box = document.getElementById('partner-status');
        if (box) {
            var span = box.querySelector('span') || box;
            span.textContent = '在线';
            box.classList.remove('is-away');
        }
        try {
            var k = (typeof getStorageKey === 'function') ? getStorageKey('chatLeave') : 'chatLeave';
            var st = JSON.parse(localStorage.getItem(k) || '{}') || {};
            if (st.taAwayAt) { st.taAwayAt = 0; localStorage.setItem(k, JSON.stringify(st)); }
        } catch (e) { }
    }

    function online() {
        var name = onlineName();
        var done = false;
        /* 统一交给 LeaveChat：他上线一定留一条提示，点也跟着变绿 */
        try {
            if (window.LeaveChat && typeof window.LeaveChat.sayOnline === 'function') {
                window.LeaveChat.sayOnline();
                done = true;
            }
        } catch (e) { }
        if (!done) {
            var msg = {
                id: Date.now() + Math.random(),
                sender: 'system',
                text: '「' + name + '」上线了',
                timestamp: new Date(),
                type: 'system'
            };
            try {
                if (typeof addMessage === 'function') addMessage(msg);
                else if (typeof window.addMessage === 'function') window.addMessage(msg);
            } catch (e) { }
            setOnline();
        }
        var s = load();
        s.at = Date.now();
        save(s);
    }

    function boot() {
        setTimeout(function () {
            if (Math.random() < CFG.bootChance) {
                setTimeout(online, rand(CFG.bootMin, CFG.bootMax));
            }
        }, 2500);

        setInterval(function () {
            var last = Number(load().at) || 0;
            if (Date.now() - last < CFG.cooldown) return;
            if (Math.random() > CFG.tickChance) return;
            online();
        }, CFG.tickMs);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    window.Presence = { online: online, cfg: CFG };
})();
