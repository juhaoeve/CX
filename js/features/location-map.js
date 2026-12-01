/**
 * location-map.js —— 查定位后的地图页
 *
 * 纯本地绘制的示意地图（SVG）：街区块、绿地、一条河，
 * 上面标「我」和「TA」两个点、连线和直线距离。
 */
(function () {
    'use strict';

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[c]);
    }

    function myName() {
        try { return (typeof settings !== 'undefined' && settings.myName) || '我'; } catch (e) { return '我'; }
    }

    function partnerName() {
        try { return (typeof settings !== 'undefined' && settings.partnerName) || '对方'; } catch (e) { return '对方'; }
    }

    function rnd(a, b) { return a + Math.random() * (b - a); }
    function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

    const PLACES_ME = ['学校图书馆三楼', '宿舍楼下便利店', '教学楼 A 座', '食堂二楼', '操场看台', '校外奶茶店'];
    const PLACES_TA = ['老校区东门', '图书馆自习区', '宿舍楼天台', '中心公园', '地铁站出口', '咖啡馆靠窗位'];

    function fmtDistance(px) {
        const m = Math.round(px * 7);
        if (m < 1000) return '约 ' + Math.round(m / 10) * 10 + ' 米';
        return '约 ' + (m / 1000).toFixed(1) + ' 公里';
    }

    function buildSvg() {
        // 两个点：先定我的，再按一个不重叠的范围放 TA
        const me = { x: rnd(72, 118), y: rnd(96, 168) };
        let ta;
        for (let i = 0; i < 20; i++) {
            ta = { x: rnd(52, 246), y: rnd(72, 212) };
            const d = Math.hypot(ta.x - me.x, ta.y - me.y);
            if (d > 70 && d < 165) break;
        }
        const dist = Math.hypot(ta.x - me.x, ta.y - me.y);
        const mx = (me.x + ta.x) / 2, my = (me.y + ta.y) / 2;

        return {
            dist: fmtDistance(dist),
            html: `
        <svg viewBox="0 0 300 300" class="locmap-svg" preserveAspectRatio="xMidYMid slice">
            <rect x="0" y="0" width="300" height="300" fill="#f5f2ec"/>

            <!-- 绿地 -->
            <rect x="14" y="18" width="92" height="66" rx="14" fill="#e8efe1"/>
            <rect x="198" y="196" width="88" height="82" rx="16" fill="#e8efe1"/>
            <circle cx="262" cy="52" r="26" fill="#eef2e8"/>

            <!-- 河 -->
            <path d="M-12 214 C 52 194, 92 244, 152 228 S 244 188, 312 204"
                  fill="none" stroke="#dde8f1" stroke-width="20" stroke-linecap="round"/>

            <!-- 次要道路 -->
            <g stroke="#ffffff" stroke-width="9" stroke-linecap="round">
                <line x1="-10" y1="132" x2="310" y2="132"/>
                <line x1="-10" y1="252" x2="310" y2="252"/>
                <line x1="126" y1="-10" x2="126" y2="310"/>
                <line x1="216" y1="-10" x2="216" y2="310"/>
                <line x1="40" y1="-10" x2="40" y2="310"/>
                <line x1="-10" y1="66" x2="310" y2="66"/>
            </g>
            <!-- 主干道 -->
            <g stroke="#ffffff" stroke-width="15" stroke-linecap="round">
                <line x1="-10" y1="176" x2="310" y2="176"/>
                <line x1="168" y1="-10" x2="168" y2="310"/>
            </g>
            <g stroke="#eee8de" stroke-width="1.2" opacity=".9">
                <line x1="-10" y1="176" x2="310" y2="176"/>
                <line x1="168" y1="-10" x2="168" y2="310"/>
            </g>

            <!-- 楼块 -->
            <g fill="#eae4da">
                <rect x="182" y="80" width="30" height="24" rx="4"/>
                <rect x="182" y="112" width="22" height="18" rx="4"/>
                <rect x="52" y="190" width="26" height="20" rx="4"/>
                <rect x="86" y="190" width="20" height="20" rx="4"/>
                <rect x="230" y="140" width="28" height="22" rx="4"/>
                <rect x="120" y="86" width="18" height="16" rx="3"/>
            </g>

            <!-- 连线 -->
            <line x1="${me.x.toFixed(1)}" y1="${me.y.toFixed(1)}"
                  x2="${ta.x.toFixed(1)}" y2="${ta.y.toFixed(1)}"
                  stroke="var(--accent-color)" stroke-width="1.6"
                  stroke-dasharray="4 5" opacity=".65"/>
            <circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="2.4" fill="var(--accent-color)" opacity=".8"/>

            <!-- 我 -->
            <g>
                <circle cx="${me.x.toFixed(1)}" cy="${me.y.toFixed(1)}" r="13" fill="rgba(74,144,226,0.16)"/>
                <circle cx="${me.x.toFixed(1)}" cy="${me.y.toFixed(1)}" r="6" fill="#4a90e2" stroke="#ffffff" stroke-width="2.4"/>
            </g>

            <!-- TA -->
            <g>
                <circle cx="${ta.x.toFixed(1)}" cy="${ta.y.toFixed(1)}" r="13" fill="rgba(226,110,140,0.16)"/>
                <circle cx="${ta.x.toFixed(1)}" cy="${ta.y.toFixed(1)}" r="6" fill="#e26e8c" stroke="#ffffff" stroke-width="2.4"/>
            </g>
        </svg>`
        };
    }

    let mask = null;

    function close() {
        if (mask && mask.parentNode) mask.remove();
        mask = null;
    }

    function show(opts) {
        opts = opts || {};
        close();
        const map = buildSvg();
        const my = myName();
        const ta = partnerName();
        const myPlace = opts.myPlace || pick(PLACES_ME);
        const taPlace = opts.taPlace || pick(PLACES_TA);

        mask = document.createElement('div');
        mask.className = 'locmap-mask';
        mask.innerHTML = `
            <div class="locmap-sheet" role="dialog" aria-label="位置共享">
                <div class="locmap-head">
                    <div>
                        <div class="locmap-title">位置共享</div>
                        <div class="locmap-sub">${esc(ta)} 同意了这次定位 · ${opts.agoText || '刚刚'}</div>
                    </div>
                    <button class="locmap-close" type="button" aria-label="关闭">
                        <i class="fas fa-xmark"></i>
                    </button>
                </div>
                <div class="locmap-canvas">
                    ${map.html}
                    <div class="locmap-scale"><span></span>200 m</div>
                    <div class="locmap-badge">直线距离 ${esc(map.dist)}</div>
                </div>
                <div class="locmap-rows">
                    <div class="locmap-row">
                        <span class="locmap-dot me"></span>
                        <div class="locmap-row-main">
                            <div class="locmap-row-name">${esc(my)}</div>
                            <div class="locmap-row-place">${esc(myPlace)}</div>
                        </div>
                        <div class="locmap-row-time">刚刚</div>
                    </div>
                    <div class="locmap-row">
                        <span class="locmap-dot ta"></span>
                        <div class="locmap-row-main">
                            <div class="locmap-row-name">${esc(ta)}</div>
                            <div class="locmap-row-place">${esc(taPlace)}</div>
                        </div>
                        <div class="locmap-row-time">${opts.taAgo || '2 分钟前'}</div>
                    </div>
                </div>
                <button class="locmap-btn" type="button">关闭</button>
            </div>`;
        document.body.appendChild(mask);

        mask.addEventListener('click', (e) => {
            if (e.target === mask) close();
        });
        const btn = mask.querySelector('.locmap-close');
        const btn2 = mask.querySelector('.locmap-btn');
        if (btn) btn.addEventListener('click', close);
        if (btn2) btn2.addEventListener('click', close);

        return mask;
    }

    window.LocMap = { show, close };
})();
