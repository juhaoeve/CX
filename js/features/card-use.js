/**
 * card-use.js —— 字卡使用次数统计
 *
 * TA 每次从字卡库抽一句话（弹幕、朋友圈、游戏气泡、摸鱼、调皮话……），
 * 都算这张字卡被用了一次。次数以字卡原文为键存在 localStorage，
 * 回复库里在每张字卡右下角显示。
 */
(function () {
    'use strict';

    var KEY = 'cx_card_use_count';
    var mem = null;
    var timer = null;
    var DIRTY = false;

    function load() {
        if (mem) return mem;
        mem = {};
        try {
            var raw = localStorage.getItem(KEY);
            if (raw) {
                var o = JSON.parse(raw);
                if (o && typeof o === 'object' && !Array.isArray(o)) {
                    for (var k in o) {
                        if (Object.prototype.hasOwnProperty.call(o, k)) {
                            var n = parseInt(o[k], 10);
                            if (n > 0) mem[k] = n;
                        }
                    }
                }
            }
        } catch (e) { mem = {}; }
        return mem;
    }

    function writeNow() {
        if (!DIRTY || !mem) return;
        try {
            localStorage.setItem(KEY, JSON.stringify(mem));
            DIRTY = false;
        } catch (e) {
            /* 存储满了：内存里继续算，界面照样能看到，只是这轮不落盘 */
        }
    }

    function flush() {
        if (timer) { clearTimeout(timer); timer = null; }
        writeNow();
    }

    function schedule() {
        DIRTY = true;
        if (timer) return;
        timer = setTimeout(function () {
            timer = null;
            writeNow();
        }, 600);
    }

    /** TA 用掉一张字卡：次数 +1 */
    function add(text) {
        if (typeof text !== 'string') return;
        var t = text.trim();
        if (!t) return;
        var m = load();
        m[t] = (m[t] || 0) + 1;
        schedule();
    }

    /** 读某张字卡被用过几次 */
    function get(text) {
        if (typeof text !== 'string') return 0;
        var m = load();
        return m[text.trim()] || 0;
    }

    /** 字卡删掉了：把它的次数一起清掉 */
    function forget(texts) {
        var list = Array.isArray(texts) ? texts : [texts];
        var m = load();
        var hit = false;
        list.forEach(function (t) {
            if (typeof t !== 'string') return;
            var k = t.trim();
            if (Object.prototype.hasOwnProperty.call(m, k)) { delete m[k]; hit = true; }
        });
        if (hit) schedule();
    }

    /** 字卡正文改了：次数跟着新正文走 */
    function rename(oldText, newText) {
        if (typeof oldText !== 'string' || typeof newText !== 'string') return;
        var a = oldText.trim(), b = newText.trim();
        if (!a || !b || a === b) return;
        var m = load();
        if (!Object.prototype.hasOwnProperty.call(m, a)) return;
        m[b] = (m[b] || 0) + m[a];
        delete m[a];
        schedule();
    }

    function reset() {
        mem = {};
        DIRTY = true;
        flush();
    }

    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') flush();
    });

    window.CardUse = {
        add: add,
        get: get,
        forget: forget,
        rename: rename,
        reset: reset,
        flush: flush,
        all: function () { return load(); },
        KEY: KEY
    };
})();
