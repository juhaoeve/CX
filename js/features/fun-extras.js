/* 额外玩法：拼好卡 / 梦角主动发红包转账 / 偷话提示 */
(function () {
    'use strict';

    const CFG = {
        composeChance: 0.14,   // 开启拼好卡后，每次回完话有 14% 概率拼一句
        moneyChance: 0.09,      // 每次回完话有 9% 概率发红包或转账
        minCards: 3,
        maxCards: 5
    };

    function S() {
        try { if (typeof settings !== 'undefined' && settings) return settings; } catch (e) {}
        try { if (window.settings) return window.settings; } catch (e) {}
        return null;
    }

    function partnerName() {
        const s = S();
        return (s && s.partnerName) || '对方';
    }

    function composeOn() {
        const s = S();
        return !(s && s.cardCompose === false);
    }

    function moneyOn() {
        const s = S();
        return !(s && s.partnerMoneyEnabled === false);
    }

    function rand(a, b) { return a + Math.random() * (b - a); }
    function randInt(a, b) { return Math.floor(rand(a, b + 1)); }

    /* 从字卡库随机抽 3-5 张，拼成一句话 */
    function buildCompose() {
        const pool = (window.CardPool && typeof window.CardPool.all === 'function') ? window.CardPool.all() : [];
        const cards = (pool || [])
            .map(c => (typeof c === 'string' ? c : (c && (c.text || c.content)) || ''))
            .map(s => String(s).trim())
            .filter(s => s && s.length <= 24);
        if (cards.length < CFG.minCards) return null;

        const uniq = Array.from(new Set(cards));
        const n = Math.min(uniq.length, randInt(CFG.minCards, CFG.maxCards));
        const picked = [];
        const used = new Set();
        while (picked.length < n) {
            const i = Math.floor(Math.random() * uniq.length);
            if (used.has(i)) continue;
            used.add(i);
            picked.push(uniq[i]);
        }

        // 首句不加标点，末句补个收尾，读起来像一句完整的话
        let out = picked.join('，');
        if (!/[。！？~…]$/.test(out)) out += '。';
        return { text: out, count: picked.length, cards: picked };
    }

    function pushPartnerMessage(text, special) {
        const msg = {
            id: Date.now() + Math.floor(Math.random() * 1000),
            sender: partnerName(),
            text: text || '',
            timestamp: new Date(),
            status: 'received',
            favorited: false,
            note: null,
            type: 'normal'
        };
        if (special) msg.special = special;
        if (typeof window.addMessage === 'function') {
            window.addMessage(msg);
        } else if (typeof addMessage === 'function') {
            addMessage(msg);
        } else {
            return false;
        }
        if (typeof window.playSound === 'function') { try { window.playSound('message'); } catch (e) {} }
        if (typeof window._sendPartnerNotification === 'function') {
            try { window._sendPartnerNotification(partnerName(), special ? (special.kind === 'transfer' ? '[转账]' : '[红包]') : text); } catch (e) {}
        }
        return true;
    }

    function maybeCompose() {
        if (!composeOn()) return;
        const built = buildCompose();
        if (!built) return;
        setTimeout(() => {
            pushPartnerMessage(built.text);
        }, rand(900, 2000));
    }

    function maybeMoney() {
        if (!moneyOn()) return;
        const isTransfer = Math.random() < 0.5;
        let amount = isTransfer
            ? Number((rand(8, 260)).toFixed(2))
            : Number((rand(2, 88)).toFixed(2));

        // 对方也要有存款：钱先从他那边预扣，我收下才算到手，退回去就还给他
        if (window.WalletFeature && typeof window.WalletFeature.reserveFromTa === 'function') {
            const got = window.WalletFeature.reserveFromTa(amount);
            if (!(got > 0)) return;         // 他兜里没钱就不发了
            amount = got;
        }
        const memoPool = isTransfer
            ? ['拿去喝奶茶', '这周零花钱', '别省着', '看到就收了', '买你想买的']
            : ['点了个小红包', '抢到记得说', '今天心情好', '分你一半', '小小意思'];
        const memo = memoPool[Math.floor(Math.random() * memoPool.length)];

        // 先发消息，几秒后提示“对方已发出”，保持和钱包一致的节奏
        setTimeout(() => {
            pushPartnerMessage('', {
                kind: isTransfer ? 'transfer' : 'redpacket',
                amount: amount,
                memo: memo,
                state: 'pending',
                dir: 'in'
            });
            setTimeout(() => {
                if (typeof window.showNotification === 'function') {
                    window.showNotification(`「${partnerName()}」给你发了一个${isTransfer ? '转账' : '红包'} ¥${amount.toFixed(2)}`, 'info', 3200);
                }
            }, 600);
        }, rand(1200, 2600));
    }

    function afterPartnerReply() {
        // 偷吃警告 / 锁屏警告：独立掷一次骰子，和钱、拼卡互不占用
        if (window.Tease && typeof window.Tease.maybeWarn === 'function') {
            try { window.Tease.maybeWarn(); } catch (e) { }
        }
        // 黄牌：TA 偶尔主动甩一张给你
        if (window.YellowCard && typeof window.YellowCard.maybeTaThrow === 'function') {
            try { window.YellowCard.maybeTaThrow(); } catch (e) { }
        }
        // 退出聊天：TA 偶尔不想聊了，也会因为回话而恢复在线
        if (window.LeaveChat && typeof window.LeaveChat.onPartnerReply === 'function') {
            try { window.LeaveChat.onPartnerReply(); } catch (e) { }
        }
        const roll = Math.random();
        if (roll < CFG.moneyChance) {
            maybeMoney();
        } else if (roll < CFG.moneyChance + CFG.composeChance) {
            maybeCompose();
        }
    }

    /* 偷话提示：被梦角偷走一句时告诉用户 */
    function notifyStolen(text) {
        const preview = String(text || '').slice(0, 18);
        if (typeof window.showNotification === 'function') {
            window.showNotification(`「${partnerName()}」偷偷收走了你说的话${preview ? '：' + preview : ''}`, 'info', 3400);
        }
    }

    window.FunExtras = {
        afterPartnerReply,
        buildCompose,
        maybeCompose,
        maybeMoney,
        notifyStolen,
        get composeOn() { return composeOn(); }
    };
})();
