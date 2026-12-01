/**
 * work-view.js —— 主页「对方状态」组件
 *
 * 主页在喝水/吃饭那块下面多一个小按钮：对方状态 · 今天上了几小时班。
 * 点开是两张条形分布图（最近 7 天）：工作时长 + 睡眠时长，柱子颜色各自可换。
 * 纯本地模拟：按名字 + 日期做哈希，同一天的数据每次打开都一样。
 */
(function () {
    'use strict';

    const DEFAULT_COLOR = '#c9a27a';
    const DEFAULT_SLEEP_COLOR = '#8fa98f';
    const SWATCHES = ['#c9a27a', '#8fa98f', '#8a9fd1', '#d18a9a', '#b9a36f', '#7d8794', '#a98ac9'];
    const WEEK_LABEL = ['日', '一', '二', '三', '四', '五', '六'];

    function partnerName() {
        try { return (typeof settings !== 'undefined' && settings.partnerName) || '对方'; }
        catch (e) { return '对方'; }
    }

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[c]);
    }

    function confKey() {
        try { return getStorageKey('workView'); } catch (e) { return 'workView'; }
    }

    function loadConf() {
        try { return JSON.parse(localStorage.getItem(confKey()) || '{}') || {}; } catch (e) { return {}; }
    }

    function saveConf(c) {
        try { localStorage.setItem(confKey(), JSON.stringify(c || {})); } catch (e) { }
    }

    function pickColor(key, fallback) {
        const c = loadConf()[key];
        return /^#[0-9a-fA-F]{6}$/.test(String(c || '')) ? c : fallback;
    }

    function color() {
        return pickColor('color', DEFAULT_COLOR);
    }

    function sleepColor() {
        return pickColor('sleepColor', DEFAULT_SLEEP_COLOR);
    }

    /* ---------- 数据 ---------- */
    function hash(str) {
        let h = 2166136261;
        for (let i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return Math.abs(h);
    }

    function seedOf(day, salt) {
        return partnerName() + '|' + salt + '|' + day.getFullYear() + '-' + (day.getMonth() + 1) + '-' + day.getDate();
    }

    function dayHours(day) {
        const h = hash(seedOf(day, 'work'));
        const wd = day.getDay();
        let base = 6.4 + (h % 240) / 100;            // 6.4 ~ 8.79
        if (wd === 0) base = 2.2 + (h % 160) / 100;  // 周日
        else if (wd === 6) base = 4.2 + (h % 180) / 100;
        if (h % 11 === 0) base = Math.max(0, base - 2.6); // 偶尔请假
        return Math.round(base * 10) / 10;
    }

    function daySleep(day) {
        const h = hash(seedOf(day, 'sleep'));
        const wd = day.getDay();
        let base = 7.0 + (h % 170) / 100;            // 7.0 ~ 8.69
        if (wd === 0 || wd === 6) base += 0.5;       // 周末补觉
        if (h % 13 === 0) base = 4.6 + (h % 90) / 100; // 偶尔熬夜
        return Math.round(base * 10) / 10;
    }

    function progressOf(start, end) {
        const d = new Date();
        const cur = d.getHours() + d.getMinutes() / 60;
        if (cur <= start) return 0;
        if (cur >= end) return 1;
        return (cur - start) / (end - start);
    }

    function todayProgress() {
        return progressOf(8.5, 20.5);
    }

    function days() {
        const out = [];
        const now = new Date();
        const wp = todayProgress();
        for (let i = 6; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
            const isToday = i === 0;
            const full = dayHours(d);
            const sleepFull = daySleep(d);
            out.push({
                date: d,
                label: WEEK_LABEL[d.getDay()],
                full: full,
                hours: isToday ? Math.round(full * wp * 10) / 10 : full,
                sleep: sleepFull,      // 今天记的是昨晚到今早那一觉，已经睡完了
                isToday: isToday
            });
        }
        return out;
    }

    function todayHours() {
        const list = days();
        return list[list.length - 1].hours;
    }

    function todaySleep() {
        const list = days();
        return list[list.length - 1].sleep;
    }

    /* ---------- 组件 ---------- */
    let widget = null;

    function build() {
        if (document.getElementById('hs-work-btn')) return true;
        const care = document.getElementById('hs-care-widget');
        if (!care) return false;

        widget = document.createElement('button');
        widget.className = 'hs-work-btn';
        widget.id = 'hs-work-btn';
        widget.title = '看对方的作息分布';
        widget.innerHTML = `
            <i class="fas fa-briefcase"></i>
            <span>对方状态</span>
            <em><b id="hs-work-hours">0</b>h</em>`;
        care.insertAdjacentElement('afterend', widget);
        widget.addEventListener('click', open);
        return true;
    }

    function refreshWidget() {
        const h = document.getElementById('hs-work-hours');
        if (h) h.textContent = String(todayHours()).replace(/\.0$/, '');
    }

    /* ---------- 分布图 ---------- */
    let mask = null;

    function chartHTML(list, key, col) {
        const vals = list.map(d => key === 'sleep' ? d.sleep : d.full);
        const max = Math.max(1, ...vals);
        const min = Math.min(...vals);
        // 从略低于最低值的地方起算，柱子之间才有区别（否则全是满格）
        const floor = Math.max(0, Math.floor((min - 2) * 10) / 10);
        const span = Math.max(0.6, max - floor);
        const live = list.map(d => key === 'sleep' ? d.sleep : d.hours);
        const total = live.reduce((s, v) => s + v, 0);
        const avg = total / list.length;
        const bars = list.map((d, i) => {
            const pct = Math.min(100, Math.max(4, Math.round(((live[i] - floor) / span) * 100)));
            return `
                <div class="wv-col${d.isToday ? ' is-today' : ''}">
                    <span class="wv-val">${String(live[i]).replace(/\.0$/, '')}</span>
                    <div class="wv-bar-wrap">
                        <div class="wv-bar" style="height:${pct}%;background:${col};opacity:${d.isToday ? 1 : 0.55}"></div>
                    </div>
                    <span class="wv-day">${d.label}</span>
                </div>`;
        }).join('');
        return `
            <div class="wv-chart wv-chart-sm">${bars}</div>
            <div class="wv-foot">本周 <b>${Math.round(total * 10) / 10}</b> 小时 · 日均 <b>${Math.round(avg * 10) / 10}</b> 小时</div>`;
    }

    function sectionHTML(icon, name, todayVal, chart) {
        return `
            <div class="wv-sec">
                <div class="wv-sec-head">
                    <span class="wv-sec-name"><i class="fas ${icon}"></i>${name}</span>
                    <span class="wv-sec-today"><b>${String(todayVal).replace(/\.0$/, '')}</b>h 今天</span>
                </div>
                ${chart}
            </div>`;
    }

    function swatchRow(label, key, cur) {
        return `
            <div class="wv-crow">
                <span class="wv-ctip">${label}</span>
                <div class="wv-swatches" data-for="${key}">
                    ${SWATCHES.map(c => `<button class="wv-sw${c.toLowerCase() === cur.toLowerCase() ? ' on' : ''}" data-key="${key}" data-c="${c}" style="background:${c}"></button>`).join('')}
                    <label class="wv-custom" title="自定义颜色">
                        <input type="color" class="wv-color" data-key="${key}" value="${cur}">
                        <i class="fas fa-palette"></i>
                    </label>
                </div>
            </div>`;
    }

    function paint() {
        if (!mask) return;
        const list = days();
        const wc = color(), sc = sleepColor();
        const body = mask.querySelector('#wv-body');
        if (body) {
            body.innerHTML =
                sectionHTML('fa-briefcase', '工作时长', todayHours(), chartHTML(list, 'work', wc)) +
                sectionHTML('fa-moon', '睡眠时长', todaySleep(), chartHTML(list, 'sleep', sc));
        }
        const rows = mask.querySelector('.wv-colors');
        if (rows) {
            rows.innerHTML =
                swatchRow('工作', 'color', wc) +
                swatchRow('睡眠', 'sleepColor', sc);
        }
    }

    function open() {
        if (mask) { paint(); return; }
        mask = document.createElement('div');
        mask.className = 'wv-mask';
        mask.innerHTML = `
            <div class="wv-card">
                <div class="wv-head">
                    <div>
                        <b>对方状态</b>
                        <span>${esc(partnerName())} · 最近 7 天</span>
                    </div>
                    <button class="wv-x" id="wv-x"><i class="fas fa-xmark"></i></button>
                </div>
                <div id="wv-body"></div>
                <div class="wv-colors"></div>
            </div>`;
        document.body.appendChild(mask);
        paint();

        mask.addEventListener('click', (e) => {
            if (e.target === mask) { close(); return; }
            if (e.target.closest('#wv-x')) { close(); return; }
            const sw = e.target.closest('.wv-sw');
            if (sw) {
                const c = loadConf();
                c[sw.dataset.key] = sw.dataset.c;
                saveConf(c);
                paint();
                return;
            }
        });
        mask.addEventListener('input', (e) => {
            const t = e.target;
            if (t && t.classList && t.classList.contains('wv-color')) {
                const c = loadConf();
                c[t.dataset.key] = t.value;
                saveConf(c);
                paint();
            }
        });
    }

    function close() {
        if (mask && mask.parentNode) mask.remove();
        mask = null;
    }

    /* ---------- 启动 ---------- */
    function ensure() {
        if (!build()) return;
        refreshWidget();
    }

    function start() {
        let tries = 0;
        const t = setInterval(() => {
            ensure();
            if (++tries > 40 || document.getElementById('hs-work-btn')) {
                if (document.getElementById('hs-work-btn')) clearInterval(t);
            }
        }, 600);
        setTimeout(ensure, 0);
        setInterval(refreshWidget, 60 * 1000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }

    window.WorkView = { open: open, close: close, hours: todayHours, sleep: todaySleep, days: days };
})();
