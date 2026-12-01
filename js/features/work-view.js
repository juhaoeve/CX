/**
 * work-view.js —— 主页「对方状态」组件
 *
 * 主页在喝水/吃饭那块下面一个小按钮：对方状态 · 今天上了几小时班。
 * 点开是两张条形分布图：工作时长 + 睡眠时长，柱子颜色各自可换。
 * 像日历一样按周左右翻：本周 / 上周 / 下周……一律从今天往回算，
 * 还没到的日子留空、不显示数字、也不进合计。
 * 纯本地模拟：按名字 + 日期做哈希。
 */
(function () {
    'use strict';

    const DEFAULT_COLOR = '#c9a27a';
    const DEFAULT_SLEEP_COLOR = '#8fa98f';
    const SWATCHES = ['#c9a27a', '#8fa98f', '#8a9fd1', '#d18a9a', '#b9a36f', '#7d8794', '#a98ac9'];
    const WEEK_LABEL = ['日', '一', '二', '三', '四', '五', '六'];
    const PAGE_MIN = -8;
    const PAGE_MAX = 3;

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

    function midnight(d) {
        return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }

    function shift(d, n) {
        return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
    }

    function mondayOf(d) {
        const wd = (d.getDay() + 6) % 7; // 周一 = 0
        return shift(midnight(d), -wd);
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

    /**
     * page = 0 本周（周一起算），-1 上周，1 下周……
     * 今天之后的日子 work/sleep 给 null：还没有发生，不显示也不统计。
     * 当天的数值是整天定稿的，只在当晚 24:00 翻篇，白天不会一直长。
     */
    function daysFor(page) {
        const today = midnight(new Date());
        const start = shift(mondayOf(today), 7 * page);
        const out = [];
        for (let i = 0; i < 7; i++) {
            const d = shift(start, i);
            const off = Math.round((d - today) / 86400000);
            const isFuture = off > 0;
            const isToday = off === 0;
            let work = null, sleep = null;
            if (!isFuture) {
                work = dayHours(d);
                sleep = daySleep(d);   // 记的是昨晚到今早那一觉，已经睡完了
            }
            out.push({
                date: d, off: off, isToday: isToday, isFuture: isFuture,
                label: WEEK_LABEL[d.getDay()], work: work, sleep: sleep
            });
        }
        return out;
    }

    function todayHours() {
        const t = daysFor(0).find(d => d.isToday);
        return t && t.work != null ? t.work : 0;
    }

    function todaySleep() {
        const t = daysFor(0).find(d => d.isToday);
        return t && t.sleep != null ? t.sleep : 0;
    }

    function rangeText(list) {
        const a = list[0].date, b = list[6].date;
        const f = d => (d.getMonth() + 1) + '.' + d.getDate();
        return f(a) + ' – ' + f(b);
    }

    function pageTip(page) {
        if (page === 0) return '本周';
        if (page === -1) return '上周';
        if (page === 1) return '下周';
        return page < 0 ? Math.abs(page) + ' 周前' : page + ' 周后';
    }

    function fmt(n) {
        return String(n).replace(/\.0$/, '');
    }

    /* ---------- 组件 ---------- */
    let widget = null;

    function build() {
        if (document.getElementById('hs-work-btn')) return true;
        const duo = document.getElementById('hs-duo');
        const care = document.getElementById('hs-care-widget');
        if (!duo && !care) return false;

        widget = document.createElement('button');
        widget.className = 'hs-square';
        widget.id = 'hs-work-btn';
        widget.title = '看对方的作息分布';
        widget.innerHTML = `
            <span class="hs-sq-top"><i class="fas fa-briefcase"></i><em>对方状态</em></span>
            <span class="hs-sq-big"><b id="hs-work-hours">0</b><i>h</i></span>
            <span class="hs-sq-sub"><span id="hs-work-sub">今天 · 工作</span><i class="fas fa-chevron-right"></i></span>`;
        if (duo) duo.appendChild(widget);
        else care.insertAdjacentElement('afterend', widget);
        widget.addEventListener('click', open);
        return true;
    }

    function refreshWidget() {
        const h = document.getElementById('hs-work-hours');
        if (h) h.textContent = fmt(todayHours());
    }

    /* ---------- 分布图 ---------- */
    let mask = null;
    let page = 0;

    function chartHTML(list, key, col) {
        const vals = list.map(d => d[key]).filter(v => v != null);
        const max = vals.length ? Math.max(1, ...vals) : 1;
        const min = vals.length ? Math.min(...vals) : 0;
        // 从略低于最低值的地方起算，柱子之间才有区别（否则全是满格）
        const floor = Math.max(0, Math.floor((min - 2) * 10) / 10);
        const span = Math.max(0.6, max - floor);
        const total = vals.reduce((s, v) => s + v, 0);
        const avg = vals.length ? total / vals.length : 0;

        const bars = list.map(d => {
            const v = d[key];
            const label = `<span class="wv-day">${d.label}</span>`;
            if (v == null) {
                return `
                <div class="wv-col is-future">
                    <span class="wv-val">—</span>
                    <div class="wv-bar-wrap"><div class="wv-slot"></div></div>
                    ${label}
                </div>`;
            }
            const pct = Math.min(100, Math.max(4, Math.round(((v - floor) / span) * 100)));
            return `
                <div class="wv-col${d.isToday ? ' is-today' : ''}">
                    <span class="wv-val">${fmt(v)}</span>
                    <div class="wv-bar-wrap">
                        <div class="wv-bar" style="height:${pct}%;background:${col};opacity:${d.isToday ? 1 : 0.55}"></div>
                    </div>
                    ${label}
                </div>`;
        }).join('');

        const scope = page === 0 ? '本周到现在' : '当周';
        const foot = vals.length
            ? `${scope} <b>${Math.round(total * 10) / 10}</b> 小时 · 日均 <b>${Math.round(avg * 10) / 10}</b> 小时`
            : '这一周还没到，先不算';
        return `
            <div class="wv-chart wv-chart-sm">${bars}</div>
            <div class="wv-foot">${foot}</div>`;
    }

    function headValue(list, key) {
        const t = list.find(d => d.isToday);
        if (t && t[key] != null) return { val: t[key], label: '今天' };
        const vals = list.map(d => d[key]).filter(v => v != null);
        if (!vals.length) return { val: null, label: '还没到' };
        const avg = vals.reduce((s, v) => s + v, 0) / vals.length;
        return { val: Math.round(avg * 10) / 10, label: '日均' };
    }

    function sectionHTML(icon, name, head, chart) {
        const v = head.val == null ? '—' : (fmt(head.val) + '<i>h</i>');
        return `
            <div class="wv-sec">
                <div class="wv-sec-head">
                    <span class="wv-sec-name"><i class="fas ${icon}"></i>${name}</span>
                    <span class="wv-sec-today"><b>${v}</b> ${head.label}</span>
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
        const list = daysFor(page);
        const wc = color(), sc = sleepColor();

        const rg = mask.querySelector('#wv-range');
        if (rg) rg.textContent = rangeText(list);
        const tip = mask.querySelector('#wv-tip');
        if (tip) tip.textContent = pageTip(page);
        const back = mask.querySelector('#wv-back');
        if (back) back.classList.toggle('show', page !== 0);
        const prev = mask.querySelector('#wv-prev');
        const next = mask.querySelector('#wv-next');
        if (prev) prev.disabled = page <= PAGE_MIN;
        if (next) next.disabled = page >= PAGE_MAX;

        const body = mask.querySelector('#wv-body');
        if (body) {
            const hasFuture = list.some(d => d.isFuture);
            body.innerHTML =
                sectionHTML('fa-briefcase', '工作时长', headValue(list, 'work'), chartHTML(list, 'work', wc)) +
                sectionHTML('fa-moon', '睡眠时长', headValue(list, 'sleep'), chartHTML(list, 'sleep', sc)) +
                (hasFuture ? `<div class="wv-hint">还没到的日子先空着，过完再算</div>` : '');
        }
        const rows = mask.querySelector('.wv-colors');
        if (rows) {
            rows.innerHTML =
                swatchRow('工作', 'color', wc) +
                swatchRow('睡眠', 'sleepColor', sc);
        }
    }

    function go(delta) {
        const np = Math.max(PAGE_MIN, Math.min(PAGE_MAX, page + delta));
        if (np === page) return;
        page = np;
        paint();
    }

    function backToday() {
        if (page === 0) return;
        page = 0;
        paint();
    }

    function open() {
        if (mask) { paint(); return; }
        page = 0;
        mask = document.createElement('div');
        mask.className = 'wv-mask';
        mask.innerHTML = `
            <div class="wv-card">
                <div class="wv-head">
                    <div>
                        <b>对方状态</b>
                        <span>${esc(partnerName())} · 作息分布</span>
                    </div>
                    <button class="wv-x" id="wv-x"><i class="fas fa-xmark"></i></button>
                </div>
                <div class="wv-pager">
                    <button class="wv-nav" id="wv-prev" title="往前"><i class="fas fa-chevron-left"></i></button>
                    <div class="wv-range-box">
                        <b id="wv-range">—</b>
                        <span id="wv-tip">本周</span>
                    </div>
                    <button class="wv-nav" id="wv-next" title="往后"><i class="fas fa-chevron-right"></i></button>
                </div>
                <button class="wv-back" id="wv-back">回到今天</button>
                <div id="wv-body"></div>
                <div class="wv-colors"></div>
            </div>`;
        document.body.appendChild(mask);
        paint();

        mask.addEventListener('click', (e) => {
            if (e.target === mask) { close(); return; }
            if (e.target.closest('#wv-x')) { close(); return; }
            if (e.target.closest('#wv-prev')) { go(-1); return; }
            if (e.target.closest('#wv-next')) { go(1); return; }
            if (e.target.closest('#wv-back')) { backToday(); return; }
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

        // 左右滑，跟日历一样
        let sx = 0, sy = 0, tracking = false;
        mask.addEventListener('touchstart', (e) => {
            if (!e.touches || !e.touches.length) return;
            sx = e.touches[0].clientX;
            sy = e.touches[0].clientY;
            tracking = true;
        }, { passive: true });
        mask.addEventListener('touchend', (e) => {
            if (!tracking) return;
            tracking = false;
            const t = e.changedTouches && e.changedTouches[0];
            if (!t) return;
            const dx = t.clientX - sx, dy = t.clientY - sy;
            if (Math.abs(dx) < 42 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
            go(dx < 0 ? 1 : -1);
        }, { passive: true });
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
        scheduleMidnight();
    }

    // 当晚 24:00 翻篇：换掉今天这一格，重新算新的一天
    let midTimer = null;
    function scheduleMidnight() {
        if (midTimer) clearTimeout(midTimer);
        const now = new Date();
        const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
        midTimer = setTimeout(() => {
            refreshWidget();
            if (mask) paint();
            scheduleMidnight();
        }, Math.max(2000, next.getTime() - now.getTime()));
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }

    window.WorkView = {
        open: open, close: close, hours: todayHours, sleep: todaySleep,
        days: daysFor, page: () => page
    };
})();
