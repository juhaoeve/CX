/**
 * time-gap.js —— 主页「时差」
 *
 * 只有一块表：他那边几点几分、几号星期几、这个点大概在做什么。
 * 时区只定一次（第一次随机，跟本地至少差 2 小时），存进 settings.partnerOffset 固定住；
 * 想换只有「换一个时间」这一个入口。他的手机的时钟读的是同一个偏移。
 */
(function () {
    'use strict';

    const WEEKS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const DEFAULT_OFF = 60;
    const MIN_GAP = 120;

    function partnerName() { return (window.cxViewName ? window.cxViewName('他') : (typeof settings !== 'undefined' && settings.partnerName || '他')); }

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[c]);
    }

    function myOffset() {
        return -new Date().getTimezoneOffset();
    }

    function pad(n) {
        return n < 10 ? '0' + n : '' + n;
    }

    function hhmm(d) {
        return pad(d.getHours()) + ':' + pad(d.getMinutes());
    }

    function dayText(d) {
        return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WEEKS[d.getDay()];
    }

    function moodText(h) {
        if (h >= 1 && h < 6) return '这个点，大概在睡';
        if (h >= 6 && h < 9) return '刚醒，或者还在赖床';
        if (h >= 9 && h < 12) return '上午，应该有点忙';
        if (h >= 12 && h < 14) return '午饭时间';
        if (h >= 14 && h < 18) return '下午，最容易犯困';
        if (h >= 18 && h < 22) return '晚上了，可能刚闲下来';
        if (h >= 22) return '夜里了，还没睡';
        return '刚过零点';
    }

    /* ---------- 那个固定的偏移：按人存，主页换了人时间也跟着换 ---------- */
    function offKey() {
        try { return window.cxViewKey ? window.cxViewKey('partnerOffset') : ''; } catch (e) { return ''; }
    }

    function readOff() {
        try {
            const k = offKey();
            if (k) {
                const raw = localStorage.getItem(k);
                if (raw !== null && raw !== '') {
                    const v = Number(raw);
                    if (isFinite(v) && Math.abs(v) <= 840) return v;
                }
            }
        } catch (e) { }
        try {
            /* 老存档只存在当前会话的 settings 里，只有看的就是他时才认 */
            const sidNow = (typeof SESSION_ID !== 'undefined') ? SESSION_ID : '';
            if (window.cxViewSid && window.cxViewSid() !== sidNow) return null;
            if (typeof settings === 'undefined' || !settings) return null;
            const v = Number(settings.partnerOffset);
            if (isFinite(v) && Math.abs(v) <= 840) return v;
        } catch (e) { }
        return null;
    }

    /* 还没有过偏移：按名字给一个稳的，不同的人不一样 */
    function fallbackOff() {
        const nm = partnerName();
        let h = 0;
        for (let i = 0; i < nm.length; i++) h = (h * 31 + nm.charCodeAt(i)) >>> 0;
        const mine = myOffset();
        const pool = [];
        for (let o = -720; o <= 840; o += 30) if (Math.abs(o - mine) >= MIN_GAP) pool.push(o);
        return pool.length ? pool[h % pool.length] : DEFAULT_OFF;
    }

    function currentOff() {
        const v = readOff();
        return v === null ? fallbackOff() : v;
    }

    function pickOff(avoid) {
        const mine = myOffset();
        let pool = [];
        for (let o = -720; o <= 840; o += 30) {
            if (Math.abs(o - mine) >= MIN_GAP && o !== avoid) pool.push(o);
        }
        if (!pool.length) {
            for (let o = -720; o <= 840; o += 30) if (o !== avoid) pool.push(o);
        }
        return pool.length ? pool[Math.floor(Math.random() * pool.length)] : DEFAULT_OFF;
    }

    function writeOff(v) {
        const n = Number(v);
        if (!isFinite(n) || Math.abs(n) > 840) return;
        try {
            const k = offKey();
            if (k) localStorage.setItem(k, String(n));
        } catch (e) { }
        try {
            if (typeof settings !== 'undefined' && settings) {
                settings.partnerOffset = n;
                if (typeof saveData === 'function') saveData();
                else if (typeof window.saveData === 'function') window.saveData();
            }
        } catch (e) { }
    }

    /* 把任意一个时刻换算到他那边 */
    function shifted(ts) {
        const d = (ts instanceof Date) ? new Date(ts.getTime()) : new Date(ts == null ? Date.now() : Number(ts));
        return new Date(d.getTime() + d.getTimezoneOffset() * 60000 + currentOff() * 60000);
    }

    /* ---------- 面板 ---------- */
    let mask = null;
    let timer = null;

    function bodyHTML() {
        const now = shifted(Date.now());
        return `
            <div class="tg-face">
                <div class="tg-who">他那边</div>
                <div class="tg-clock">${hhmm(now)}</div>
                <div class="tg-date">${dayText(now)}</div>
            </div>
            <div class="tg-shift" id="tg-shift">${moodText(now.getHours())}</div>
            <button class="tg-reroll" id="tg-reroll"><i class="fas fa-arrows-rotate"></i>换一个时间</button>`;
    }

    function paint() {
        if (!mask) return;
        const body = mask.querySelector('#tg-body');
        if (body) body.innerHTML = bodyHTML();
    }

    /* 换一次就存一次，下次进来还是这个点 */
    function reroll() {
        writeOff(pickOff(currentOff()));
        paint();
    }

    function open() {
        if (mask) return;
        mask = document.createElement('div');
        mask.className = 'tg-mask';
        mask.innerHTML = `
            <div class="tg-card">
                <div class="tg-head">
                    <div>
                        <b>时差</b>
                        <span>${esc(partnerName())} · 那边几点</span>
                    </div>
                    <button class="tg-x" id="tg-x"><i class="fas fa-xmark"></i></button>
                </div>
                <div id="tg-body"></div>
            </div>`;
        document.body.appendChild(mask);
        paint();

        mask.addEventListener('click', (e) => {
            if (e.target === mask || e.target.closest('#tg-x')) { close(); return; }
            if (e.target.closest('#tg-reroll')) { reroll(); return; }
        });

        timer = setInterval(paint, 1000 * 10);
    }

    function close() {
        if (mask && mask.parentNode) mask.remove();
        mask = null;
        if (timer) { clearInterval(timer); timer = null; }
    }

    /* 全站共用的一只表：他的手机、时差都读这里 */
    window.PartnerClock = {
        off: currentOff,
        date: shifted,
        hm(ts) { return hhmm(shifted(ts)); },
        dayText(ts) { return dayText(shifted(ts)); },
        set(v) { writeOff(v); paint(); }
    };

    window.TimeGap = {
        open, close,
        get off() { return currentOff(); },
        set off(v) { writeOff(v); paint(); }
    };
})();
