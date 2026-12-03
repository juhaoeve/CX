/* bg-alive.js —— 切到后台也接着聊
   1) 后台靠 Worker 心跳按「窗口」掷概率：一个 10 分钟窗口最多找他一次
   2) 回到前台 / 页面被系统回收后重开：按同样的窗口把不在的这段时间补上，最多 3 句
   3) 记住你停在聊天页还是主页、聊天滚到哪，重开时回到原处，不像是"被刷新了"
*/
(function () {
    'use strict';

    var CFG = {
        slotMs: 10 * 60 * 1000,   // 一个窗口 10 分钟
        chance: 0.55,             // 每个窗口他发一句的概率
        catchMax: 3,              // 回来最多补几条
        minGap: 90 * 1000,        // 离开不到一分半不算
        tickMs: 30 * 1000,        // 心跳
        liveAfter: 60 * 1000      // 后台满一分钟才开始掷
    };
    if (window.BindProb) window.BindProb(CFG, { chance: 'bgAlive' });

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

    function chance() {
        try { return window.prob('bgAlive', CFG.chance); } catch (e) { return CFG.chance; }
    }

    function pname() {
        try { if (typeof settings !== 'undefined' && settings.partnerName) return settings.partnerName; } catch (e) { }
        return '对方';
    }

    function winIdx(ts) { return Math.floor(ts / CFG.slotMs); }

    var lastText = '';

    function pickLine() {
        var pool = [];
        try { if (typeof customReplies !== 'undefined' && customReplies && customReplies.length) pool = customReplies.slice(); } catch (e) { }
        if (!pool.length) pool = ['在干嘛。', '刚看到你在线。', '忙完了吗。', '想找你说话。'];
        var dis = {};
        try {
            var raw = localStorage.getItem('disabledReplyItems');
            if (raw) (JSON.parse(raw) || []).forEach(function (x) { dis[x] = 1; });
        } catch (e) { }
        pool = pool.filter(function (t) {
            return t && !dis[t] && String(t) !== lastText;
        });
        if (!pool.length) return '';
        var t = pool[Math.floor(Math.random() * pool.length)];
        lastText = String(t);
        return t;
    }

    function say(ts) {
        var text = pickLine();
        if (!text) return false;
        var who = pname();
        var msg = {
            id: 'bg' + ts.toString(36) + Math.random().toString(36).slice(2, 5),
            sender: who,
            text: text,
            timestamp: new Date(ts),
            status: 'received',
            favorited: false,
            note: null,
            type: 'normal'
        };
        try {
            if (typeof addMessage === 'function') addMessage(msg);
            else if (typeof window.addMessage === 'function') window.addMessage(msg);
            else return false;
        } catch (e) { return false; }
        /* 页面在后台时走系统通知，你才看得见 */
        try {
            if (document.visibilityState === 'hidden' && typeof window._sendPartnerNotification === 'function') {
                window._sendPartnerNotification(who, text);
            }
        } catch (e) { }
        return true;
    }

    /* 一个窗口只掷一次，掷过就不再掷（不论中没中） */
    var rolled = {};

    function roll(idx, ts) {
        if (rolled[idx]) return 0;
        rolled[idx] = 1;
        if (Math.random() > chance()) return 0;
        return say(ts) ? 1 : 0;
    }

    function catchUp() {
        ensureState();
        var now = Date.now();
        var from = Number(st.hiddenAt || st.lastSeen || 0);
        if (!from || from > now) return 0;
        var gap = now - from;
        if (gap < CFG.minGap) return 0;

        var startIdx = winIdx(from);
        var endIdx = winIdx(now);
        var n = 0;
        for (var i = startIdx; i <= endIdx && n < CFG.catchMax; i++) {
            var wStart = i * CFG.slotMs;
            var wEnd = wStart + CFG.slotMs;
            if (wEnd < from) continue;                  // 这个窗口在你离开前就结束了
            var lo = Math.max(from, wStart);
            var span = Math.min(CFG.slotMs, wEnd - lo);
            var ts = lo + Math.random() * span * 0.7;
            if (ts > now) ts = now;
            n += roll(i, ts);
        }
        st.hiddenAt = 0;
        st.lastSeen = now;
        save();
        return n;
    }

    /* ---------- 后台心跳 ---------- */
    var wk = null;
    var fallbackTimer = null;
    var liveFrom = 0;
    var lastBeatIdx = 0;

    function startLive() {
        if (wk || fallbackTimer) return;
        liveFrom = Date.now();
        lastBeatIdx = 0;
        try {
            var code = 'var t;onmessage=function(e){if(e.data==="s"){t=setInterval(function(){postMessage(1)},' + CFG.tickMs + ')}else{clearInterval(t);t=null}}';
            wk = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
            wk.onmessage = beat;
            wk.postMessage('s');
        } catch (e) {
            wk = null;
            fallbackTimer = setInterval(beat, CFG.tickMs);
        }
    }

    function stopLive() {
        try {
            if (wk) { wk.postMessage('t'); wk.terminate(); }
        } catch (e) { }
        wk = null;
        if (fallbackTimer) { clearInterval(fallbackTimer); fallbackTimer = null; }
    }

    function beat() {
        if (document.visibilityState !== 'hidden') return;
        var now = Date.now();
        if (now - liveFrom < CFG.liveAfter) return;
        var i = winIdx(now);
        if (i === lastBeatIdx) return;
        lastBeatIdx = i;
        roll(i, now - Math.random() * 60 * 1000);
        st.lastSeen = now;
        save();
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
        startLive();
    }

    function onShow() {
        ensureState();
        stopLive();
        catchUp();
        st.hiddenAt = 0;
        st.lastSeen = Date.now();
        save();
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

            /* 等消息渲染完再补，免得补完又被重绘吃掉 */
            setTimeout(function () { try { catchUp(); } catch (e) { } }, 2200);
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();

    window.BgAlive = { catchUp: catchUp, save: save, cfg: CFG };
})();
