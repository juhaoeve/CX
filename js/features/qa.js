/* 问答：我出题 + 给几个选项，对方自己挑一个 */
(function () {
    'use strict';

    var MIN_OPT = 2, MAX_OPT = 4, LETTERS = ['A', 'B', 'C', 'D'];

    function partnerName() {
        try {
            if (typeof settings !== 'undefined' && settings.partnerName) return settings.partnerName;
        } catch (e) { }
        return '对方';
    }

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function notify(t) {
        try {
            if (typeof showNotification === 'function') showNotification(t, 'info', 2200);
            else if (window.showNotification) window.showNotification(t, 'info', 2200);
        } catch (e) { }
    }

    function rand(a, b) { return a + Math.random() * (b - a); }

    /* ---------- 输入弹层 ---------- */
    var mask = null;

    function close() {
        if (mask && mask.parentNode) mask.remove();
        mask = null;
    }

    function rowHTML(value) {
        return '<div class="qa-opt"><span class="qa-k"></span>' +
            '<input class="qa-in" maxlength="30" value="' + esc(value || '') + '" placeholder="选项内容">' +
            '<button class="qa-del" type="button" aria-label="删除">×</button></div>';
    }

    function relabel() {
        if (!mask) return;
        var rows = mask.querySelectorAll('.qa-opt');
        for (var i = 0; i < rows.length; i++) {
            var k = rows[i].querySelector('.qa-k');
            if (k) k.textContent = LETTERS[i] || '';
            var del = rows[i].querySelector('.qa-del');
            if (del) del.style.visibility = rows.length > MIN_OPT ? 'visible' : 'hidden';
        }
        var add = mask.querySelector('#qa-add');
        if (add) add.style.display = rows.length >= MAX_OPT ? 'none' : '';
    }

    function open() {
        close();
        mask = document.createElement('div');
        mask.className = 'qa-mask';
        mask.innerHTML =
            '<div class="qa-card">' +
            '<div class="qa-title">问答</div>' +
            '<div class="qa-sub">写个问题，给几个选项，对方会自己挑一个</div>' +
            '<textarea class="qa-q" id="qa-q" spellcheck="false" placeholder="问什么？"></textarea>' +
            '<div class="qa-opts" id="qa-opts">' + rowHTML('') + rowHTML('') + '</div>' +
            '<button class="qa-add" id="qa-add" type="button"><i class="fas fa-plus"></i> 加一个选项</button>' +
            '<div class="qa-row">' +
            '<button class="pe-btn ghost" data-qa="cancel">取消</button>' +
            '<button class="pe-btn main" data-qa="send">发送</button>' +
            '</div>' +
            '</div>';
        document.body.appendChild(mask);
        relabel();

        mask.addEventListener('click', function (e) {
            if (e.target === mask) { close(); return; }
            if (e.target.closest('#qa-add')) {
                var box = mask.querySelector('#qa-opts');
                if (box.querySelectorAll('.qa-opt').length >= MAX_OPT) return;
                box.insertAdjacentHTML('beforeend', rowHTML(''));
                relabel();
                var ins = box.querySelectorAll('.qa-in');
                if (ins.length) ins[ins.length - 1].focus();
                return;
            }
            var del = e.target.closest('.qa-del');
            if (del) {
                var box2 = mask.querySelector('#qa-opts');
                if (box2.querySelectorAll('.qa-opt').length <= MIN_OPT) return;
                var row = del.closest('.qa-opt');
                if (row) row.remove();
                relabel();
                return;
            }
            var b = e.target.closest('[data-qa]');
            if (!b) return;
            if (b.dataset.qa === 'cancel') { close(); return; }
            send();
        });

        setTimeout(function () {
            try { mask.querySelector('#qa-q').focus(); } catch (e) { }
        }, 80);
    }

    /* ---------- 发送卡片 ---------- */
    function send() {
        if (!mask) return;
        var q = String(mask.querySelector('#qa-q').value || '').trim();
        var opts = [];
        var ins = mask.querySelectorAll('.qa-in');
        for (var i = 0; i < ins.length; i++) {
            var v = String(ins[i].value || '').trim();
            if (v) opts.push(v);
        }
        if (!q) { notify('先写个问题'); return; }
        if (opts.length < MIN_OPT) { notify('至少写两个选项'); return; }
        opts = opts.slice(0, MAX_OPT);

        var msg = {
            id: Date.now() + Math.random(),
            sender: 'user',
            text: '',
            timestamp: new Date(),
            status: 'sent',
            type: 'normal',
            favorited: false,
            note: null,
            special: {
                kind: 'card',
                state: 'pending',
                card: {
                    title: q,
                    text: '',
                    taPick: true,
                    options: opts.map(function (o) { return { label: o }; })
                }
            }
        };
        try {
            if (typeof addMessage === 'function') addMessage(msg);
            else if (typeof window.addMessage === 'function') window.addMessage(msg);
        } catch (e) { }
        close();

        resolveLater(msg.id, opts);
    }

    function resolveLater(id, opts) {
        var idx = Math.floor(Math.random() * opts.length);
        setTimeout(function () {
            var m = null;
            try { m = (messages || []).filter(function (x) { return String(x.id) === String(id); })[0] || null; } catch (e) { }
            if (!m || !m.special || m.special.state !== 'pending') return;
            m.special.state = 'pass';
            m.special.card.picked = idx;
            m.special.card.result = '「' + partnerName() + '」选了 ' + (LETTERS[idx] || '') + ' · ' + opts[idx];
            try { if (typeof renderMessages === 'function') renderMessages(true); } catch (e) { }
            try { if (typeof saveData === 'function') saveData(); } catch (e) { }
        }, rand(3200, 8200));
    }

    /* ---------- 按钮挂载 ---------- */
    function mkBtn() {
        var b = document.createElement('button');
        b.id = 'qa-btn';
        b.className = 'attachment-btn input-btn collapse-hideable';
        b.title = '问答（出题让 TA 选）';
        b.innerHTML = '<i class="fas fa-circle-question"></i>';
        b.addEventListener('click', function (e) { e.preventDefault(); open(); });
        return b;
    }

    function mount() {
        var area = document.querySelector('.input-area');
        if (!area) return false;
        var host = document.getElementById('input-tools') || area;
        if (document.getElementById('qa-btn')) return true;
        host.appendChild(mkBtn());
        return true;
    }

    function boot() {
        mount();
        setInterval(mount, 2500);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    window.QaFeature = { open: open, send: send };
})();
