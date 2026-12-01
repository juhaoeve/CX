/* 工具行收纳：聊天框左边的「+」，点开是分页面板（一页最多 10 个按钮） */
(function () {
    'use strict';

    var PER_PAGE = 10;

    var LABELS = {
        'call-toolbar-btn': '通话',
        'attachment-btn': '图片',
        'combo-btn': '表情',
        'wallet-btn': '钱包',
        'patrol-btn': '查岗',
        'qa-btn': '问答',
        'swap-btn': '翻转',
        'sleep-btn': '睡觉',
        'leave-btn': '退出',
        'yellow-btn': '黄牌',
        'blk-btn': '拉黑',
        'collapse-expand-btn': '更多'
    };

    /* 顶栏按钮 → 面板上的短标签 */
    var HEAD_LABELS = {
        'home-btn': '主页',
        'session-manager-btn': '会话',
        'group-chat-btn': '群聊',
        'daily-greeting-btn': '公告',
        'theme-toggle': '主题',
        'settings-btn': '设置'
    };

    var open = false;
    var page = 0;
    var built = false;

    /* 固定排序：前 10 个留在第一页 */
    var ORDER = [
        'call-toolbar-btn', 'attachment-btn', 'combo-btn', 'wallet-btn', 'patrol-btn',
        'swap-btn', 'sleep-btn', 'qa-btn', 'leave-btn', 'block-btn',
        'yellow-btn'
    ];

    /* 顶栏功能的排列顺序 */
    var HEAD_ORDER = [
        'home-btn', 'session-manager-btn', 'group-chat-btn',
        'daily-greeting-btn', 'theme-toggle', 'settings-btn'
    ];

    function el(id) { return document.getElementById(id); }

    function labelOf(btn) {
        if (btn.id && LABELS[btn.id]) return LABELS[btn.id];
        var t = (btn.getAttribute('title') || '').replace(/[（(\[【].*?[）)\]】]/g, '').trim();
        if (!t) t = '工具';
        return t.length > 6 ? t.slice(0, 6) : t;
    }

    function tag(btn) {
        if (!btn.querySelector('.tools-label')) {
            var s = document.createElement('span');
            s.className = 'tools-label';
            s.textContent = labelOf(btn);
            btn.appendChild(s);
        }
    }

    /* ---------- 面板骨架 ---------- */
    function build() {
        if (built) return;
        var panel = document.querySelector('#tools-sheet .tools-sheet-panel');
        var src = el('input-tools');
        if (!panel || !src) return;

        var pager = document.createElement('div');
        pager.className = 'tools-pager';
        pager.id = 'tools-pager';
        pager.innerHTML =
            '<div class="tools-page on" data-page="0"><div class="tools-grid"></div></div>' +
            '<div class="tools-page" data-page="1"><div class="tools-grid"></div></div>';
        panel.appendChild(pager);

        var bar = document.createElement('div');
        bar.className = 'tools-pager-bar';
        bar.innerHTML =
            '<button class="tools-nav" id="tools-prev" title="上一页"><i class="fas fa-chevron-left"></i></button>' +
            '<div class="tools-dots" id="tools-dots"><i class="tools-dot on"></i><i class="tools-dot"></i></div>' +
            '<button class="tools-nav" id="tools-next" title="下一页"><i class="fas fa-chevron-right"></i></button>';
        panel.appendChild(bar);

        src.style.display = 'none';
        built = true;

        bar.querySelector('#tools-prev').addEventListener('click', function (e) {
            e.preventDefault();
            setPage(page - 1);
        });
        bar.querySelector('#tools-next').addEventListener('click', function (e) {
            e.preventDefault();
            setPage(page + 1);
        });
        bar.querySelector('#tools-dots').addEventListener('click', function (e) {
            var d = e.target.closest ? e.target.closest('.tools-dot') : null;
            if (!d) return;
            var list = bar.querySelectorAll('.tools-dot');
            for (var i = 0; i < list.length; i++) if (list[i] === d) setPage(i);
        });

        // 左右滑动翻页
        var sx = 0, sy = 0, tracking = false;
        pager.addEventListener('touchstart', function (e) {
            if (!e.touches || !e.touches.length) return;
            sx = e.touches[0].clientX; sy = e.touches[0].clientY; tracking = true;
        }, { passive: true });
        pager.addEventListener('touchend', function (e) {
            if (!tracking) return;
            tracking = false;
            var t = (e.changedTouches && e.changedTouches[0]) || null;
            if (!t) return;
            var dx = t.clientX - sx, dy = t.clientY - sy;
            if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy)) {
                setPage(page + (dx < 0 ? 1 : -1));
            }
        });
    }

    /* ---------- 把工具按钮摊到两页里 ---------- */
    function toolButtons() {
        var src = el('input-tools');
        var list = [];
        var seen = {};
        function push(b) {
            if (!b || b.nodeType !== 1 || String(b.tagName).toUpperCase() !== 'BUTTON') return;
            if (b.id === 'collapse-expand-btn') return;
            var k = b.id || ('x' + list.length);
            if (seen[k]) return;
            seen[k] = 1;
            list.push(b);
        }
        if (src) [].forEach.call(src.children, push);
        [].forEach.call(document.querySelectorAll('#tools-pager .tools-grid > button'), function (b) {
            if (b.dataset && b.dataset.head === '1') return;
            push(b);
        });
        list.sort(function (a, b) {
            var ia = ORDER.indexOf(a.id), ib = ORDER.indexOf(b.id);
            if (ia < 0) ia = 99;
            if (ib < 0) ib = 99;
            return ia - ib;
        });
        return list;
    }

    function layout() {
        build();
        if (!built) return;
        var g0 = document.querySelector('#tools-pager .tools-page[data-page="0"] .tools-grid');
        var g1 = document.querySelector('#tools-pager .tools-page[data-page="1"] .tools-grid');
        if (!g0 || !g1) return;

        var list = toolButtons();
        for (var i = 0; i < list.length; i++) {
            var b = list[i];
            tag(b);
            var target = i < PER_PAGE ? g0 : g1;
            if (b.parentNode !== target) target.appendChild(b);
        }

        try { buildHead(g1); } catch (e) { }

        // 第二页：顶部功能在前，剩下的工具在后
        if (g1) {
            var kids = [].slice.call(g1.children);
            kids.sort(function (a, b) {
                var ha = a.dataset && a.dataset.head === '1' ? 0 : 1;
                var hb = b.dataset && b.dataset.head === '1' ? 0 : 1;
                if (ha !== hb) return ha - hb;
                if (ha === 0) {
                    var ia = HEAD_ORDER.indexOf(String(a.id).replace('tools-h-', ''));
                    var ib2 = HEAD_ORDER.indexOf(String(b.id).replace('tools-h-', ''));
                    if (ia < 0) ia = 99;
                    if (ib2 < 0) ib2 = 99;
                    return ia - ib2;
                }
                var ta = ORDER.indexOf(a.id), tb = ORDER.indexOf(b.id);
                if (ta < 0) ta = 99;
                if (tb < 0) tb = 99;
                return ta - tb;
            });
            kids.forEach(function (k) { g1.appendChild(k); });
        }
        refreshDots();
    }

    /* ---------- 顶栏功能复制一份到第二页 ---------- */
    function buildHead(host) {
        if (!host) return;
        var heads = document.querySelectorAll('.header-actions button');
        [].forEach.call(heads, function (orig) {
            if (!orig.id) return;
            var short = HEAD_LABELS[orig.id];
            if (!short) return;
            var id = 'tools-h-' + orig.id;
            if (document.getElementById(id)) return;
            var b = document.createElement('button');
            b.id = id;
            b.className = 'tools-head-btn';
            b.dataset.head = '1';
            b.title = orig.title || short;
            var icon = orig.querySelector('i');
            b.innerHTML = '<i class="' + (icon ? icon.className : 'fas fa-circle') + '"></i>';
            var s = document.createElement('span');
            s.className = 'tools-label';
            s.textContent = short;
            b.appendChild(s);
            b.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                hide();
                setTimeout(function () {
                    try { orig.click(); } catch (err) { }
                }, 60);
            });
            host.appendChild(b);
        });
    }

    /* ---------- 翻页 ---------- */
    function pageCount() { return 2; }

    function refreshDots() {
        var dots = document.querySelectorAll('#tools-dots .tools-dot');
        for (var i = 0; i < dots.length; i++) {
            if (i === page) dots[i].classList.add('on');
            else dots[i].classList.remove('on');
        }
        var prev = el('tools-prev'), next = el('tools-next');
        if (prev) prev.disabled = page <= 0;
        if (next) next.disabled = page >= pageCount() - 1;
    }

    function setPage(i) {
        var n = pageCount();
        page = Math.max(0, Math.min(n - 1, i));
        var pages = document.querySelectorAll('#tools-pager .tools-page');
        for (var k = 0; k < pages.length; k++) {
            pages[k].classList.toggle('on', k === page);
        }
        var title = document.querySelector('#tools-sheet .tools-sheet-title');
        if (title) title.textContent = page === 0 ? '更多工具' : '顶部功能';
        refreshDots();
    }

    /* ---------- 开关 ---------- */
    function show() {
        var sheet = el('tools-sheet'), plus = el('tool-plus-btn');
        if (!sheet) return;
        build();
        try { layout(); } catch (e) { }
        setPage(page);
        sheet.classList.add('open');
        if (plus) plus.classList.add('is-open');
        open = true;
    }

    function hide() {
        var sheet = el('tools-sheet'), plus = el('tool-plus-btn');
        if (!sheet) return;
        sheet.classList.remove('open');
        if (plus) plus.classList.remove('is-open');
        open = false;
    }

    function toggle() { if (open) { hide(); } else { show(); } }

    function bind() {
        var plus = el('tool-plus-btn');
        if (plus && plus.dataset.dockBound !== '1') {
            plus.dataset.dockBound = '1';
            plus.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                toggle();
            });
        }
        var closeBtn = el('tools-sheet-close');
        if (closeBtn && closeBtn.dataset.dockBound !== '1') {
            closeBtn.dataset.dockBound = '1';
            closeBtn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                hide();
            });
        }
        var pager = el('tools-pager');
        if (pager && pager.dataset.dockBound !== '1') {
            pager.dataset.dockBound = '1';
            pager.addEventListener('click', function (e) {
                var b = e.target.closest ? e.target.closest('button') : null;
                if (!b) return;
                if (b.id === 'tools-prev' || b.id === 'tools-next') return;
                // 先让按钮自己的弹层量到位子，再把面板收起来
                setTimeout(hide, 110);
            }, true);
        }
    }

    document.addEventListener('click', function (e) {
        if (!open) return;
        var t = e.target;
        if (!t || !t.closest) return;
        if (t.closest('#tools-sheet') || t.closest('#tool-plus-btn')) return;
        hide();
    }, true);

    document.addEventListener('keydown', function (e) {
        if (open && (e.key === 'Escape' || e.keyCode === 27)) hide();
    });

    function boot() {
        bind();
        layout();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    // 各模块会陆续往 #input-tools 里挂按钮，定时补齐
    setInterval(function () {
        bind();
        layout();
    }, 2000);

    window.toolsDock = { show: show, hide: hide, toggle: toggle, isOpen: function () { return open; }, layout: layout };
})();
