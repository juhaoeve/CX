/**
 * patrol-me.js —— 对方反过来查我的岗
 *
 * TA 会时不时查：「刚才在干嘛」。
 * 卡片上两个选择：求饶 / 无视。
 * 求饶大概率被放过；无视有一半概率让 TA 生气，
 * 生气之后有较大概率直接锁屏 —— 整屏变黑，倒计时结束才解开。
 */
(function () {
    'use strict';

    const CFG = {
        bootChance: 0.08,        // 进站 40 秒后掷一次
        tickChance: 0.14,        // 之后每 4 分钟掷一次
        tickMs: 4 * 60 * 1000,
        cooldown: 25 * 60 * 1000,
        pleaPass: 0.8,           // 求饶被放过的概率
        ignoreAngry: 0.5,        // 无视之后对方生气的概率
        lockChance: 0.6,         // 生气之后再锁屏的概率
        lockSeconds: 30,
        pleaChance: 0.6          // 锁屏上求饶被放过的概率（只有一次机会）
    };
    if (window.BindProb) window.BindProb(CFG, {
        bootChance: 'patrolMeBoot',
        tickChance: 'patrolMeTick',
        pleaPass: 'patrolMePlea',
        ignoreAngry: 'patrolMeAngry',
        lockChance: 'patrolMeLock',
        pleaChance: 'patrolMeLockPlea'
    });

    function key() {
        try { return getStorageKey('patrolMe'); } catch (e) { return 'patrolMe'; }
    }

    function state() {
        try { return JSON.parse(localStorage.getItem(key()) || '{}') || {}; } catch (e) { return {}; }
    }

    function saveState(s) {
        try { localStorage.setItem(key(), JSON.stringify(s)); } catch (e) { }
    }

    function partnerName() {
        try { return (typeof settings !== 'undefined' && settings.partnerName) || '对方'; }
        catch (e) { return '对方'; }
    }

    function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

    function notify(text) {
        if (typeof window.showNotification === 'function') window.showNotification(text, 'info', 2400);
    }

    function sysText(text) {
        try {
            addMessage({
                id: Date.now() + Math.random(),
                sender: null,
                type: 'system',
                text: text,
                timestamp: new Date(),
                status: 'received',
                favorited: false,
                note: null
            });
        } catch (e) { }
    }

    function taSay(text) {
        if (!text) return;
        try {
            addMessage({
                id: Date.now() + Math.random(),
                sender: partnerName(),
                text: text,
                timestamp: new Date(),
                status: 'received',
                favorited: false,
                note: null,
                type: 'normal'
            });
        } catch (e) { }
    }

    function cardLine() {
        try {
            if (typeof window.pickCardLine === 'function') return window.pickCardLine(40, null) || '';
        } catch (e) { }
        return '';
    }

    function refresh() {
        try { if (typeof renderMessages === 'function') renderMessages(true); } catch (e) { }
        try { if (typeof saveData === 'function') saveData(); } catch (e) { }
    }

    function taCard(card) {
        try {
            addMessage({
                id: Date.now() + Math.random(),
                sender: partnerName(),
                text: '',
                type: 'normal',
                special: { kind: 'card', card: card, state: 'pending' },
                timestamp: new Date(),
                status: 'received',
                favorited: false,
                note: null
            });
            if (typeof playSound === 'function') { try { playSound('message'); } catch (e) { } }
        } catch (e) { }
    }

    function sessionReady() {
        try { return !!document.getElementById('chat-container') && typeof addMessage === 'function'; }
        catch (e) { return false; }
    }

    /* ---------- 锁屏 ---------- */
    let lockEl = null;
    let lockTimer = null;

    function lockScreen(seconds) {
        const total = Math.max(3, Number(seconds) || CFG.lockSeconds) * 1000;
        const endAt = Date.now() + total;
        unlock();

        lockEl = document.createElement('div');
        lockEl.className = 'pm-lock';
        lockEl.innerHTML = `
            <div class="pm-lock-inner">
                <div class="pm-lock-icon"><i class="fas fa-lock"></i></div>
                <div class="pm-lock-title">「${partnerName()}」把手机锁了</div>
                <div class="pm-lock-num" id="pm-lock-num">${Math.ceil(total / 1000)}</div>
                <div class="pm-lock-sub">等一会儿再解锁</div>
                <button class="pm-lock-plea" id="pm-lock-plea" type="button">求饶一次</button>
            </div>`;
        document.body.appendChild(lockEl);

        const pleaBtn = lockEl.querySelector('#pm-lock-plea');
        if (pleaBtn) {
            pleaBtn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                if (pleaBtn.disabled) return;
                pleaBtn.disabled = true;
                if (Math.random() < CFG.pleaChance) {
                    unlock();
                    sysText('你跟他求了饶，锁开了');
                    setTimeout(() => taSay(cardLine() || pick(['行吧，这次算了。', '下次记得回我。', '开了。'])), 500);
                } else {
                    pleaBtn.textContent = '他不为所动';
                    pleaBtn.classList.add('is-off');
                }
            });
        }

        const num = lockEl.querySelector('#pm-lock-num');
        lockTimer = setInterval(() => {
            const left = Math.max(0, endAt - Date.now());
            if (num) num.textContent = String(Math.ceil(left / 1000));
            if (left <= 0) {
                unlock();
                sysText('锁屏解开了');
                setTimeout(() => taSay(cardLine() || pick(['下不为例。', '记住这次。', '解开了。'])), 600);
                refresh();
            }
        }, 200);

        if (typeof playSound === 'function') { try { playSound('message'); } catch (e) { } }
    }

    function unlock() {
        if (lockTimer) { clearInterval(lockTimer); lockTimer = null; }
        if (lockEl && lockEl.parentNode) lockEl.remove();
        lockEl = null;
    }

    /* ---------- 生气 → 可能锁屏 ---------- */
    function getAngry(reason) {
        if (Math.random() > CFG.lockChance) {
            setTimeout(() => taSay(cardLine() || pick(['算了，不问了。', '不说就不说。', '行吧。'])), 900);
            refresh();
            return;
        }
        setTimeout(() => {
            sysText(`「${partnerName()}」生气了，把你的手机锁了`);
            lockScreen(CFG.lockSeconds);
        }, 900 + Math.random() * 800);
    }

    /* ---------- 出卡片 ---------- */
    function patrolMe() {
        if (!sessionReady()) return false;
        taCard({
            title: '查岗 · ' + partnerName(),
            text: `「${partnerName()}」问你：刚才在干嘛，怎么不回我。`,
            options: [
                { v: 'pm-plea', label: '求饶', tone: 'yes' },
                { v: 'pm-ignore', label: '无视', tone: 'no' }
            ]
        });
        refresh();
        return true;
    }

    function maybePatrol(force) {
        if (!sessionReady()) return false;
        const st = state();
        if (!force) {
            if (Date.now() - Number(st.lastAt || 0) < CFG.cooldown) return false;
            if (Math.random() > CFG.tickChance) return false;
        }
        st.lastAt = Date.now();
        saveState(st);
        return patrolMe();
    }

    /* ---------- 卡片按钮 ---------- */
    function handlePlea(msg) {
        const pass = Math.random() < CFG.pleaPass;
        msg.special.state = pass ? 'agree' : 'refuse';
        msg.special.card.result = pass
            ? `「${partnerName()}」说：行吧，这次算了`
            : `「${partnerName()}」没消气`;
        refresh();
        if (pass) {
            setTimeout(() => taSay(cardLine() || pick(['行吧，这次算了。', '知道就好。', '过来。'])), 800);
            refresh();
        } else {
            getAngry('plea');
        }
    }

    function handleIgnore(msg) {
        const angry = Math.random() < CFG.ignoreAngry;
        msg.special.state = angry ? 'refuse' : 'agree';
        msg.special.card.result = angry
            ? `「${partnerName()}」更不高兴了`
            : `「${partnerName()}」没再追问`;
        refresh();
        if (angry) getAngry('ignore');
        else setTimeout(() => taSay(cardLine() || '那我等你说。'), 900);
    }

    document.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-card-act]');
        if (!btn) return;
        const act = btn.dataset.cardAct;
        if (act !== 'pm-plea' && act !== 'pm-ignore') return;
        e.preventDefault();
        e.stopPropagation();
        let msg = null;
        try {
            msg = (messages || []).find(m => String(m.id) === String(btn.dataset.cardId)) || null;
        } catch (err) { }
        if (!msg || !msg.special || msg.special.state !== 'pending') return;
        if (act === 'pm-plea') handlePlea(msg);
        else handleIgnore(msg);
    }, true);

    /* ---------- 启动 ---------- */
    function boot() {
        setTimeout(() => {
            if (Math.random() < CFG.bootChance) maybePatrol(true);
        }, 40000);
        setInterval(() => { maybePatrol(false); }, CFG.tickMs);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    window.PatrolMe = {
        patrol: () => maybePatrol(true),
        lock: lockScreen,
        unlock
    };
})();
