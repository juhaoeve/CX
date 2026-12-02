/**
 * time-gap.js —— 主页「时差」
 *
 * 只有一块表：他那边几点几分、几号星期几、这个点大概在做什么。
 * 时间每次打开随机（跟本地至少差 2 小时），不满意可以「换一个时间」。
 */
(function () {
    'use strict';

    const WEEKS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const DEFAULT_OFF = 60;

    function partnerName() {
        try { return (typeof settings !== 'undefined' && settings.partnerName) || '他'; }
        catch (e) { return '他'; }
    }

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[c]);
    }

    function myOffset() {
        return -new Date().getTimezoneOffset();
    }

    function at(offMin) {
        const now = new Date();
        const utc = now.getTime() + now.getTimezoneOffset() * 60000;
        return new Date(utc + offMin * 60000);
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

    /* 他那边的时间每次打开随机，跟本地至少差 2 小时 */
    function randomOff() {
        const mine = myOffset();
        const pool = [];
        for (let o = -720; o <= 840; o += 30) {
            if (Math.abs(o - mine) >= 120) pool.push(o);
        }
        return pool.length ? pool[Math.floor(Math.random() * pool.length)] : DEFAULT_OFF;
    }

    /* ---------- 面板 ---------- */
    let mask = null;
    let timer = null;
    let off = DEFAULT_OFF;

    function bodyHTML() {
        const now = at(off);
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

    function reroll() {
        off = randomOff();
        paint();
    }

    function open() {
        if (mask) return;
        off = randomOff();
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

    window.TimeGap = {
        open, close,
        get off() { return off; },
        set off(v) { off = Number(v) || 0; paint(); }
    };
})();
