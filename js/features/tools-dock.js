/* 工具行收纳：聊天框左边的「+」，点开才露出那一排小按钮 */
(function () {
    'use strict';

    var LABELS = {
        'call-toolbar-btn': '通话',
        'attachment-btn': '图片',
        'combo-btn': '表情',
        'wallet-btn': '钱包',
        'patrol-btn': '查岗',
        'swap-btn': '翻转',
        'sleep-btn': '睡觉',
        'leave-btn': '退出',
        'yellow-btn': '黄牌',
        'collapse-expand-btn': '更多'
    };

    var open = false;

    function el(id) { return document.getElementById(id); }

    function labelOf(btn) {
        if (btn.id && LABELS[btn.id]) return LABELS[btn.id];
        var t = (btn.getAttribute('title') || '').replace(/[（(\[【].*?[）)\]】]/g, '').trim();
        if (!t) t = '工具';
        return t.length > 6 ? t.slice(0, 6) : t;
    }

    function decorate() {
        var host = el('input-tools');
        if (!host) return;
        var kids = host.children;
        for (var i = 0; i < kids.length; i++) {
            var b = kids[i];
            if (!b || b.nodeType !== 1 || String(b.tagName).toUpperCase() !== 'BUTTON') continue;
            if (!b.querySelector('.tools-label')) {
                var s = document.createElement('span');
                s.className = 'tools-label';
                s.textContent = labelOf(b);
                b.appendChild(s);
            }
        }
    }

    function show() {
        var sheet = el('tools-sheet'), plus = el('tool-plus-btn');
        if (!sheet) return;
        decorate();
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
        var host = el('input-tools');
        if (host && host.dataset.dockBound !== '1') {
            host.dataset.dockBound = '1';
            host.addEventListener('click', function (e) {
                var b = e.target && e.target.closest ? e.target.closest('button') : null;
                if (!b || !host.contains(b)) return;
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
        decorate();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    // 有些按钮是各模块运行时挂进来的，定时补标签 + 补绑定
    setInterval(function () {
        bind();
        if (open) decorate();
    }, 2000);

    window.toolsDock = { show: show, hide: hide, toggle: toggle, isOpen: function () { return open; } };
})();
