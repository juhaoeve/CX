/* bg-alive.js —— 记住你停在哪
   以前这里还有一套「后台每 10 分钟掷概率发一句」，现在删掉了：
   页面在后台要说话，统一走设置里的「主动发送」（simulateReply，整条流程都走），
   这里再掷一遍纯属重复，而且只会从回复库里挑一句干巴巴的文本。

   现在只干两件事：
   1) 回来时回到聊天页、原来的滚动位置，别像被刷新过
   2) 不补发任何「旧时间」的消息
*/
(function () {
    'use strict';

    function k() {
        try { return getStorageKey('bgAlive'); } catch (e) { return null; }
    }

    var st = { lastSeen: 0, hiddenAt: 0, chatOpen: false, scroll: 0 };
    var stateLoaded = false;

    /* SESSION_ID 要等 core 初始化完才有存储键，读太早会读到空 */
    function ensureState() {
        if (stateLoaded) return !!k();
        var key = k();
        if (!key) return false;
        stateLoaded = true;
        try {
            var raw = localStorage.getItem(key);
            var o = raw ? JSON.parse(raw) : null;
            if (o && typeof o === 'object') {
                if (o.lastSeen) st.lastSeen = Number(o.lastSeen) || 0;
                if (o.hiddenAt) st.hiddenAt = Number(o.hiddenAt) || 0;
                st.chatOpen = !!o.chatOpen;
                st.scroll = Number(o.scroll) || 0;
            }
        } catch (e) { }
        return true;
    }

    function save() {
        try {
            var key = k();
            if (key) {
                stateLoaded = true;
                localStorage.setItem(key, JSON.stringify(st));
            }
        } catch (e) { }
    }

    /* 保留接口：不再补发任何消息，只把时间戳推平 */
    function catchUp() {
        ensureState();
        st.hiddenAt = 0;
        st.lastSeen = Date.now();
        save();
        return 0;
    }

    /* ---------- 进出后台 ---------- */
    function onHide() {
        ensureState();
        st.hiddenAt = Date.now();
        st.lastSeen = st.hiddenAt;
        try { st.chatOpen = !!document.querySelector('#home-screen.hs-hidden'); } catch (e) { }
        try {
            var c = document.querySelector('#chat-container');
            st.scroll = c ? c.scrollTop : 0;
        } catch (e) { }
        save();
    }

    function onShow() {
        ensureState();
        catchUp();
    }

    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') onHide();
        else onShow();
    });
    window.addEventListener('pagehide', onHide);

    /* ---------- 启动 ---------- */
    function whenReady(cb, tries) {
        tries = tries || 0;
        if (ensureState()) { cb(); return; }
        if (tries > 40) { cb(); return; }
        setTimeout(function () { whenReady(cb, tries + 1); }, 250);
    }

    function boot() {
        whenReady(function () {
            var backToChat = false;
            try { backToChat = !!st.chatOpen && typeof messages !== 'undefined' && messages.length > 0; } catch (e) { }

            if (backToChat) {
                setTimeout(function () {
                    try { if (window.hideHome) window.hideHome(); } catch (e) { }
                    setTimeout(function () {
                        try {
                            var c = document.querySelector('#chat-container');
                            if (c && st.scroll) c.scrollTop = Math.min(st.scroll, c.scrollHeight);
                        } catch (e) { }
                    }, 500);
                }, 1200);
            }

            st.hiddenAt = 0;
            st.lastSeen = Date.now();
            save();
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();

    window.BgAlive = { catchUp: catchUp, save: save };
})();
