/* 大仓库：把 localStorage 塞不下的大件搬到 IndexedDB
   —— localStorage 每个站点只有 5MB 硬上限，塞满之后写入静默失败
   —— IndexedDB 同一个站点按磁盘比例给，量级是 GB
   放法：值超过 20KB 的键一律进 IndexedDB，读取由这里代理返回，
         上层代码（localStorage.getItem / setItem / key / length）完全不用改。 */
(function () {
    'use strict';

    var DB_NAME = 'cxBigStore';
    var DB_VER = 1;
    var STORE = 'kv';
    var THRESHOLD = 20000;        /* 20KB 以上算大件 */
    var KEEP = ['_farm'];         /* 农场自己有 IndexedDB 双写，不重复搬 */

    var cache = new Map();        /* key -> string */
    var order = [];               /* 键顺序，保证 localStorage.key(i) 稳定 */
    var db = null;
    var readyPromise = null;

    var LS = null;
    var proto = null;
    var origGet, origSet, origRemove, origClear, origKey, lenDesc;

    function keepKey(k) {
        for (var i = 0; i < KEEP.length; i++) {
            if (k.indexOf(KEEP[i]) >= 0) return true;
        }
        return false;
    }

    /* ---------- IndexedDB ---------- */
    function openDB() {
        return new Promise(function (res) {
            var req;
            try { req = window.indexedDB.open(DB_NAME, DB_VER); } catch (e) { return res(null); }
            req.onupgradeneeded = function () {
                var d = req.result;
                if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE);
            };
            req.onsuccess = function () { res(req.result); };
            req.onerror = function () { res(null); };
            req.onblocked = function () { res(null); };
        });
    }

    function idbPut(key, val) {
        if (!db) return;
        try {
            var tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).put(val, key);
        } catch (e) { }
    }

    function idbDel(key) {
        if (!db) return;
        try {
            var tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).delete(key);
        } catch (e) { }
    }

    function idbClear() {
        if (!db) return;
        try {
            var tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).clear();
        } catch (e) { }
    }

    function idbAll() {
        return new Promise(function (res) {
            if (!db) return res(new Map());
            var out = new Map();
            try {
                var tx = db.transaction(STORE, 'readonly');
                var cur = tx.objectStore(STORE).openCursor();
                cur.onsuccess = function (e) {
                    var c = e.target.result;
                    if (!c) return res(out);
                    out.set(String(c.key), c.value);
                    c.continue();
                };
                cur.onerror = function () { res(out); };
            } catch (e) { res(out); }
        });
    }

    /* ---------- 内存缓存（保证 getItem 是同步的） ---------- */
    function defineProp(k) {
        /* 挂成 localStorage 的自有属性：这样 Object.keys(localStorage)
           和 localStorage[k] 这种写法也照样能看见搬走的键 */
        try {
            Object.defineProperty(LS, k, {
                configurable: true,
                enumerable: true,
                get: function () { return cache.get(k); },
                set: function (nv) { try { LS.setItem(k, nv); } catch (e) { } }
            });
        } catch (e) { }
    }

    function cachePut(k, v) {
        if (!cache.has(k)) {
            order.push(k);
            defineProp(k);
        }
        cache.set(k, v);
        idbPut(k, v);
    }

    function cacheDelete(k) {
        if (cache.has(k)) cache.delete(k);
        var i = order.indexOf(k);
        if (i >= 0) order.splice(i, 1);
        try { delete LS[k]; } catch (e) { }
        idbDel(k);
    }

    /* ---------- 代理 Storage ---------- */
    function patch() {
        LS = window.localStorage;
        proto = Object.getPrototypeOf(LS);
        origGet = proto.getItem;
        origSet = proto.setItem;
        origRemove = proto.removeItem;
        origClear = proto.clear;
        origKey = proto.key;
        lenDesc = Object.getOwnPropertyDescriptor(proto, 'length');

        proto.getItem = function (k) {
            if (this === LS && cache.has(k)) return cache.get(k);
            return origGet.call(this, k);
        };

        proto.setItem = function (k, v) {
            if (this !== LS || typeof v !== 'string') return origSet.call(this, k, v);
            if (cache.has(k) || (v.length >= THRESHOLD && !keepKey(k))) {
                /* 大件直接进大仓库，localStorage 里不再留副本，空间立刻让出来 */
                cachePut(k, v);
                try { origRemove.call(this, k); } catch (e) { }
                return;
            }
            try {
                return origSet.call(this, k, v);
            } catch (e) {
                /* 小件都写不进去了：还是进大仓库，别丢 */
                cachePut(k, v);
                try { origRemove.call(this, k); } catch (e2) { }
                return;
            }
        };

        proto.removeItem = function (k) {
            if (this === LS && cache.has(k)) { cacheDelete(k); return; }
            return origRemove.call(this, k);
        };

        proto.clear = function () {
            if (this === LS && order.length) {
                order.slice().forEach(function (k) { cacheDelete(k); });
            }
            return origClear.call(this);
        };

        proto.key = function (i) {
            if (this === LS) {
                if (i < order.length) return order[i];
                return origKey.call(this, i - order.length);
            }
            return origKey.call(this, i);
        };

        if (lenDesc && lenDesc.get) {
            Object.defineProperty(proto, 'length', {
                configurable: true,
                get: function () {
                    var n = lenDesc.get.call(this);
                    return this === LS ? n + order.length : n;
                }
            });
        }
    }

    /* ---------- 把已经塞在 localStorage 里的大件搬走 ---------- */
    function migrate() {
        var steam = [];
        var len = 0;
        try { len = origKey.call(LS, 0) === null && LS.length === 0 ? 0 : LS.length; } catch (e) { len = 0; }
        /* 注意：这里必须用原生 length，不能走被代理的那个 */
        try { len = lenDesc && lenDesc.get ? lenDesc.get.call(LS) : LS.length; } catch (e) { }
        var moved = 0, freed = 0;
        for (var i = 0; i < len; i++) {
            var k = null;
            try { k = origKey.call(LS, i); } catch (e) { continue; }
            if (!k || keepKey(k) || cache.has(k)) continue;
            var v = null;
            try { v = origGet.call(LS, k); } catch (e) { continue; }
            if (typeof v !== 'string' || v.length < THRESHOLD) continue;
            cachePut(k, v);
            try { origRemove.call(LS, k); } catch (e) { }
            moved++;
            freed += v.length;
        }
        if (moved) {
            console.info('[big-store] 搬进大仓库 ' + moved + ' 项，localStorage 让出约 ' +
                (freed / 1048576).toFixed(2) + ' MB');
        }
        return { moved: moved, freed: freed };
    }

    function ready() {
        if (readyPromise) return readyPromise;
        patch();
        readyPromise = openDB().then(function (d) {
            db = d;
            if (!db) return null;
            return idbAll().then(function (map) {
                map.forEach(function (v, k) {
                    if (!cache.has(k)) { cache.set(k, v); order.push(k); defineProp(k); }
                });
                return migrate();
            });
        }).catch(function () { return null; });
        return readyPromise;
    }

    function stats() {
        var chars = 0;
        cache.forEach(function (v) { chars += v.length; });
        return { count: cache.size, chars: chars, mb: +(chars / 1048576).toFixed(2), hasDB: !!db };
    }

    window.CxBig = {
        ready: ready,
        stats: stats,
        threshold: THRESHOLD,
        keys: function () { return order.slice(); },
        /* 完整键表：localStorage 里剩下的 + 搬进大仓库的。
           要遍历键时用这个，别用 Object.keys(localStorage) */
        allKeys: function () {
            var out = [];
            var n = 0;
            try { n = localStorage.length; } catch (e) { n = 0; }
            for (var i = 0; i < n; i++) {
                var k = null;
                try { k = localStorage.key(i); } catch (e) { k = null; }
                if (k) out.push(k);
            }
            return out;
        }
    };
})();
