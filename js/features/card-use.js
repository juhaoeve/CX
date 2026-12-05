/**
 * card-use.js —— 字卡使用次数统计
 *
 * TA 每次从字卡库抽一句话（弹幕、朋友圈、游戏气泡、摸鱼、调皮话……），
 * 都算这张字卡被用了一次。次数以字卡原文为键。
 *
 * 存储：**主存放在 IndexedDB（cxCardUse / kv）**，不占 localStorage 那 5MB。
 *   - 启动时把 localStorage 里遗留的旧账并进大仓库，然后把它删掉；
 *   - 平时写入只进大仓库，localStorage 只在页面关闭时留一份冷备份，
 *     下次启动合并后自动清掉（防止关页面时 IDB 没写完）；
 *   - 大仓库万一不可用（隐私模式等）才退回 localStorage。
 *
 * 数据一变就通知订阅者，回复库收到后就地刷新角标，不用重渲染。
 */
(function () {
    'use strict';

    var KEY = 'cx_card_use_count';
    var DB = 'cxCardUse';
    var STORE = 'kv';

    var mem = null;
    var timer = null;
    var DIRTY = false;
    var listeners = [];
    var notifyTimer = null;
    var dbp = null;
    var ready = false;

    /* ---------- 大仓库 ---------- */
    function db() {
        if (dbp) return dbp;
        dbp = new Promise(function (resolve, reject) {
            try {
                if (!window.indexedDB) return reject(new Error('no idb'));
                var req = indexedDB.open(DB, 1);
                req.onupgradeneeded = function () {
                    var d = req.result;
                    if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE);
                };
                req.onsuccess = function () { resolve(req.result); };
                req.onerror = function () { reject(req.error); };
            } catch (e) { reject(e); }
        });
        return dbp;
    }

    function idbGet() {
        return db().then(function (d) {
            return new Promise(function (resolve) {
                try {
                    var q = d.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
                    q.onsuccess = function () { resolve(q.result || null); };
                    q.onerror = function () { resolve(null); };
                } catch (e) { resolve(null); }
            });
        }).catch(function () { return null; });
    }

    function idbSet(raw) {
        return db().then(function (d) {
            return new Promise(function (resolve) {
                try {
                    var tx = d.transaction(STORE, 'readwrite');
                    tx.objectStore(STORE).put(raw, KEY);
                    tx.oncomplete = function () { resolve(true); };
                    tx.onerror = function () { resolve(false); };
                    tx.onabort = function () { resolve(false); };
                } catch (e) { resolve(false); }
            });
        }).catch(function () { return false; });
    }

    /* ---------- localStorage 只在迁移/关页时碰 ---------- */
    function lsGet() {
        try { return localStorage.getItem(KEY); } catch (e) { return null; }
    }
    function lsSet(raw) {
        try { localStorage.setItem(KEY, raw); return true; } catch (e) { return false; }
    }
    function lsDel() {
        try { localStorage.removeItem(KEY); } catch (e) { }
    }

    /* ---------- 内存态 ---------- */
    function parse(raw) {
        var out = {};
        if (!raw) return out;
        try {
            var o = typeof raw === 'string' ? JSON.parse(raw) : raw;
            if (o && typeof o === 'object' && !Array.isArray(o)) {
                for (var k in o) {
                    if (!Object.prototype.hasOwnProperty.call(o, k)) continue;
                    var n = parseInt(o[k], 10);
                    if (n > 0) out[k] = n;
                }
            }
        } catch (e) { }
        return out;
    }

    function load() {
        if (mem) return mem;
        mem = {};
        return mem;
    }

    function mergeInto(target, src) {
        var changed = false;
        for (var k in src) {
            if (!Object.prototype.hasOwnProperty.call(src, k)) continue;
            if ((target[k] || 0) < src[k]) { target[k] = src[k]; changed = true; }
        }
        return changed;
    }

    function notify() {
        if (!listeners.length) return;
        if (notifyTimer) return;
        notifyTimer = setTimeout(function () {
            notifyTimer = null;
            listeners.forEach(function (fn) {
                try { fn(); } catch (e) { }
            });
        }, 120);
    }

    function writeNow() {
        if (!mem || !DIRTY) return;
        var raw = JSON.stringify(mem);
        DIRTY = false;
        idbSet(raw).then(function (ok) {
            if (ok) return;
            // 大仓库打不开才退回 localStorage
            if (!lsSet(raw)) DIRTY = true;
        });
    }

    function flush() {
        if (timer) { clearTimeout(timer); timer = null; }
        writeNow();
    }

    /* 关页面/切后台：IDB 之外再留一份冷备份，防止异步没写完 */
    function flushWithBackup() {
        if (timer) { clearTimeout(timer); timer = null; }
        if (!mem) return;
        var raw = JSON.stringify(mem);
        DIRTY = false;
        idbSet(raw);
        lsSet(raw);
    }

    function schedule() {
        DIRTY = true;
        notify();
        if (timer) return;
        timer = setTimeout(function () {
            timer = null;
            writeNow();
        }, 600);
    }

    /* ---------- 启动：旧账搬家 + 与仓库合并 ---------- */
    function boot() {
        load();
        var lsData = parse(lsGet());
        idbGet().then(function (raw) {
            var hasLs = false;
            for (var k in lsData) { if (Object.prototype.hasOwnProperty.call(lsData, k)) { hasLs = true; break; } }
            mergeInto(mem, parse(raw));
            mergeInto(mem, lsData);
            ready = true;
            if (hasLs) {
                // 旧版存在 localStorage 里的次数：搬进大仓库，然后把旧账删掉腾空间
                DIRTY = true;
                writeNow();
                lsDel();
            }
            notify();
        });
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
        var raw = '{}';
        idbSet(raw);
        lsDel();
        notify();
    }

    /** 订阅变化：合并窗口 120ms，回复库借此就地刷新角标 */
    function subscribe(fn) {
        if (typeof fn === 'function' && listeners.indexOf(fn) < 0) listeners.push(fn);
    }

    window.addEventListener('pagehide', flushWithBackup);
    window.addEventListener('beforeunload', flushWithBackup);
    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') flushWithBackup();
    });

    window.CardUse = {
        add: add,
        get: get,
        forget: forget,
        rename: rename,
        reset: reset,
        flush: flush,
        subscribe: subscribe,
        all: function () { return load(); },
        isReady: function () { return ready; },
        KEY: KEY
    };

    boot();
})();
