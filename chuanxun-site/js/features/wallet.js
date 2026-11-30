/**
 * wallet.js —— 聊天里的转账 / 红包
 *
 * 在输入框旁边加一个钱包按钮，点开可以塞一笔转账或一个红包进对话。
 * 纯本地模拟：不收钱、不联网，对方会在几秒后「收款」并回你一句。
 */
(function () {
    'use strict';

    let sheet = null;
    let built = false;
    let kind = 'transfer';

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[c]);
    }

    function taName() {
        try { return (typeof settings !== 'undefined' && settings.partnerName) || '对方'; } catch (e) { return '对方'; }
    }

    function build() {
        if (sheet) return sheet;
        sheet = document.createElement('div');
        sheet.id = 'wallet-sheet';
        sheet.className = 'rs-hidden';
        sheet.innerHTML = `
            <div class="rs-panel">
                <div class="mm-header">
                    <div class="mm-title">转 账 · 红 包</div>
                    <button class="mm-close" id="wx-close"><i class="fas fa-times"></i></button>
                </div>

                <div class="wx-tabs" id="wx-tabs">
                    <button class="wx-tab active" data-kind="transfer"><i class="fas fa-yen-sign"></i> 转账</button>
                    <button class="wx-tab" data-kind="redpacket"><i class="fas fa-gift"></i> 红包</button>
                </div>

                <div class="wx-amount-row">
                    <span class="wx-yen">¥</span>
                    <input class="wx-amount" id="wx-amount" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00">
                </div>

                <input class="rs-input" id="wx-memo" type="text" maxlength="24" placeholder="附一句话（可不填）">

                <div class="wx-quick" id="wx-quick">
                    <button class="wx-quick-btn" data-amt="5.20">5.20</button>
                    <button class="wx-quick-btn" data-amt="13.14">13.14</button>
                    <button class="wx-quick-btn" data-amt="52.00">52.00</button>
                    <button class="wx-quick-btn" data-amt="99.99">99.99</button>
                </div>

                <button class="rs-go wx-send" id="wx-send">塞进对话里</button>
                <div class="rs-hint">只在这台设备的浏览器里记账，不涉及真实付款</div>
            </div>`;
        document.body.appendChild(sheet);

        sheet.addEventListener('click', (e) => { if (e.target === sheet) close(); });
        document.getElementById('wx-close').addEventListener('click', close);

        document.getElementById('wx-tabs').addEventListener('click', (e) => {
            const btn = e.target.closest('[data-kind]');
            if (!btn) return;
            kind = btn.dataset.kind;
            document.querySelectorAll('#wx-tabs .wx-tab').forEach(b => {
                b.classList.toggle('active', b.dataset.kind === kind);
            });
            const memo = document.getElementById('wx-memo');
            if (memo) {
                memo.placeholder = kind === 'redpacket' ? '恭喜发财，大吉大利' : '附一句话（可不填）';
            }
        });

        document.getElementById('wx-quick').addEventListener('click', (e) => {
            const btn = e.target.closest('[data-amt]');
            if (!btn) return;
            document.getElementById('wx-amount').value = btn.dataset.amt;
        });

        document.getElementById('wx-send').addEventListener('click', send);

        document.getElementById('wx-amount').addEventListener('keydown', (e) => {
            if (e.key === 'Enter') send();
        });

        return sheet;
    }

    function open() {
        build();
        kind = 'transfer';
        document.querySelectorAll('#wx-tabs .wx-tab').forEach(b => {
            b.classList.toggle('active', b.dataset.kind === 'transfer');
        });
        document.getElementById('wx-amount').value = '';
        document.getElementById('wx-memo').value = '';
        sheet.classList.remove('rs-hidden');
        setTimeout(() => {
            const el = document.getElementById('wx-amount');
            if (el) el.focus();
        }, 200);
    }

    function close() {
        if (sheet) sheet.classList.add('rs-hidden');
    }

    function send() {
        const raw = document.getElementById('wx-amount').value;
        const amt = Math.round(parseFloat(raw) * 100) / 100;
        if (!(amt > 0)) {
            showNotification('先填个金额吧', 'warning', 2000);
            return;
        }
        const memo = (document.getElementById('wx-memo').value || '').trim();
        const isRp = kind === 'redpacket';

        try {
            addMessage({
                id: Date.now() + Math.random(),
                sender: 'user',
                text: '',
                type: 'normal',
                special: { kind: isRp ? 'redpacket' : 'transfer', amount: amt, memo },
                timestamp: new Date(),
                status: 'sent',
                favorited: false,
                note: null
            });
            if (typeof playSound === 'function') playSound('message');
        } catch (e) {
            console.warn('[wallet] 发送失败', e);
            showNotification('发送失败，试试重开页面', 'warning', 2400);
            return;
        }

        close();

        // 对方收款 + 回一句
        setTimeout(() => {
            try {
                addMessage({
                    id: Date.now() + Math.random(),
                    sender: null,
                    text: `「${esc(taName())}」已收款 ¥${amt.toFixed(2)}`,
                    type: 'system',
                    timestamp: new Date(),
                    status: 'received'
                });
            } catch (e) { }
        }, 2000 + Math.random() * 1600);

        setTimeout(() => {
            try {
                let line = '';
                if (typeof window.pickCardLine === 'function') {
                    line = window.pickCardLine(40, null);
                }
                if (!line) {
                    const fb = isRp
                        ? ['红包我收了。', '谢谢，新的一年也一起。', '你这人真是……收下了。']
                        : ['收到了。', '怎么突然转钱。', '我记下了。'];
                    line = fb[Math.floor(Math.random() * fb.length)];
                }
                addMessage({
                    id: Date.now() + Math.random(),
                    sender: taName(),
                    text: line,
                    timestamp: new Date(),
                    status: 'received',
                    favorited: false,
                    note: null,
                    type: 'normal'
                });
            } catch (e) { }
        }, 4200 + Math.random() * 2200);
    }

    /* ---------- 在输入区插入按钮 ---------- */
    function mountButton() {
        if (document.getElementById('wallet-btn')) return true;
        const area = document.querySelector('.input-area');
        if (!area) return false;
        const btn = document.createElement('button');
        btn.id = 'wallet-btn';
        btn.className = 'attachment-btn input-btn collapse-hideable';
        btn.title = '转账 / 红包';
        btn.innerHTML = '<i class="fas fa-wallet"></i>';
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            open();
        });
        const combo = document.getElementById('combo-btn');
        if (combo && combo.parentElement === area) {
            combo.insertAdjacentElement('afterend', btn);
        } else {
            area.insertBefore(btn, area.firstChild);
        }
        return true;
    }

    /* ---------- 收纳模式下也要能打开 ---------- */
    function mountCollapsedExtra() {
        if (document.getElementById('wallet-btn-extra')) return true;
        const grid = document.querySelector('#collapsed-extras-panel .collapsed-extras-inner > div');
        if (!grid) return false;
        const btn = document.createElement('button');
        btn.className = 'collapsed-extra-btn';
        btn.id = 'wallet-btn-extra';
        btn.title = '转账 / 红包';
        btn.innerHTML = '<i class="fas fa-wallet"></i>';
        btn.addEventListener('click', () => {
            const panel = document.getElementById('collapsed-extras-panel');
            if (panel) panel.style.display = 'none';
            const exp = document.getElementById('collapse-expand-btn');
            if (exp) exp.classList.remove('open');
            open();
        });
        grid.appendChild(btn);
        return true;
    }

    function boot() {
        if (mountButton()) { mountCollapsedExtra(); return; }
        let tries = 0;
        const timer = setInterval(() => {
            tries++;
            if (mountButton()) mountCollapsedExtra();
            if ((document.getElementById('wallet-btn') && document.getElementById('wallet-btn-extra')) || tries > 40) {
                clearInterval(timer);
            }
        }, 300);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    window.openWallet = open;
    window.closeWallet = close;
    window.WalletFeature = { open, close, mountButton };
})();
