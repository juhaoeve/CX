/**
 * home.js —— 主页（手机主屏）
 * 顶部：双方头像 + 在一起的天数（可点击设置起始日）
 * 下方：聊天 / 信箱 / 朋友圈 / 日历 / 纪念日 / 占卜 / 收藏
 *
 * 设计原则：不重写已有功能，直接触发项目原有的隐藏入口按钮，
 * 这样保持与原站逻辑完全一致。
 */
(function () {
    'use strict';

    const STORE_KEY = 'home_togetherDate';

    const APPS = [
        { key: 'chat', icon: 'fa-comment-dots', label: '聊天', action: () => openChatList() },
        { key: 'envelope', icon: 'fa-envelope-open-text', label: '信箱', action: () => triggerLegacy('envelope-function') },
        { key: 'moments', icon: 'fa-camera-retro', label: '朋友圈', action: () => openMoments() },
        { key: 'music', icon: 'fa-music', label: '音乐', action: () => openMusicRoom() },
        { key: 'novel', icon: 'fa-book-open-reader', label: '小说', action: () => openNovelRoom() },
        { key: 'game', icon: 'fa-gamepad', label: '游戏', action: () => openGameRoom() },
        { key: 'calendar', icon: 'fa-calendar-days', label: '日历', action: () => triggerLegacy('mood-function') },
        { key: 'anniversary', icon: 'fa-heart', label: '纪念日', action: () => triggerLegacy('anniversary-function') },
        { key: 'fortune', icon: 'fa-star-and-crescent', label: '占卜', action: () => triggerLegacy('fortune-lenormand-function') },
        { key: 'favorites', icon: 'fa-bookmark', label: '收藏', action: () => openFavorites() }
    ];

    const QUOTES = [
        '把日子过成信，一封一封寄给你。',
        '所有的等待，最后都会有回音。',
        '今天也想把最好的天气留给你。',
        '人间忽晚，山河已秋，还好你在。',
        '我们有的不多，但有彼此的全部。',
        '想说很多话，最后只剩一句：在。',
        '世界很吵，你在就很安静。',
        '愿我们的故事，长到写不完。'
    ];

    let togetherDate = '';
    let icons = {};
    let iconTarget = null;
    let screen = null;
    let dateModal = null;
    let iconModal = null;
    let built = false;

    function pad(n) { return String(n).padStart(2, '0'); }

    function esc(str) {
        return String(str == null ? '' : str).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[c]);
    }

    function storageKey() {
        try {
            return getStorageKey(STORE_KEY);
        } catch (e) {
            return (window.APP_PREFIX || 'CHAT_APP_V3_') + STORE_KEY;
        }
    }

    async function loadDate() {
        try {
            const v = await localforage.getItem(storageKey());
            if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) togetherDate = v;
        } catch (e) {
            console.warn('[home] 读取起始日失败', e);
        }
    }

    async function saveDate(v) {
        togetherDate = v;
        try {
            await localforage.setItem(storageKey(), v);
        } catch (e) {
            console.warn('[home] 保存起始日失败', e);
        }
    }

    /* ---------------- 自定义图标 ---------------- */
    function iconsKey() {
        try {
            return getStorageKey('homeIcons');
        } catch (e) {
            return (window.APP_PREFIX || 'CHAT_APP_V3_') + 'homeIcons';
        }
    }

    function loadIcons() {
        try {
            const raw = localStorage.getItem(iconsKey());
            icons = raw ? JSON.parse(raw) : {};
            if (!icons || typeof icons !== 'object') icons = {};
        } catch (e) {
            icons = {};
        }
    }

    function saveIcons() {
        try {
            localStorage.setItem(iconsKey(), JSON.stringify(icons));
            return true;
        } catch (e) {
            console.warn('[home] 保存图标失败', e);
            showNotification('图标没存下，换张小一点的图片试试', 'warning', 2600);
            return false;
        }
    }

    function compressToIcon(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    const size = 200;
                    const canvas = document.createElement('canvas');
                    canvas.width = size;
                    canvas.height = size;
                    const ctx = canvas.getContext('2d');
                    const side = Math.min(img.width, img.height);
                    const sx = (img.width - side) / 2;
                    const sy = (img.height - side) / 2;
                    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
                    try {
                        resolve(canvas.toDataURL('image/jpeg', 0.86));
                    } catch (err) {
                        resolve(e.target.result);
                    }
                };
                img.onerror = () => resolve(e.target.result);
                img.src = e.target.result;
            };
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    }

    function todayStr() {
        const d = new Date();
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }

    function daysTogether() {
        if (!togetherDate) return 1;
        const start = new Date(togetherDate + 'T00:00:00');
        if (isNaN(start.getTime())) return 1;
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const diff = Math.floor((today - start) / 86400000);
        return diff >= 0 ? diff + 1 : 0;
    }

    function prettyDate(str) {
        if (!str) return '';
        const [y, m, d] = str.split('-');
        return `${y}.${m}.${d}`;
    }

    /* ---------------- 结构 ---------------- */
    function build() {
        if (built) return;

        screen = document.createElement('div');
        screen.id = 'home-screen';
        screen.className = 'hs-hidden';
        screen.innerHTML = `
            <div class="hs-inner">
                <div class="hs-statusbar">
                    <span id="hs-clock">--:--</span>
                    <span class="hs-sb-mid">传 讯</span>
                    <span id="hs-date-label"></span>
                </div>

                <div class="hs-hero">
                    <div class="hs-couple">
                        <div class="hs-avatar hs-avatar-me" id="hs-avatar-me"><i class="fas fa-user"></i></div>
                        <div class="hs-heart"><i class="fas fa-heart"></i></div>
                        <div class="hs-avatar hs-avatar-ta" id="hs-avatar-ta"><i class="fas fa-user"></i></div>
                    </div>

                    <div class="hs-names">
                        <b id="hs-name-me">我</b><i>×</i><b id="hs-name-ta">梦角</b>
                    </div>

                    <button class="hs-days" id="hs-days-btn" title="点击设置在一起的第一天">
                        <span class="hs-days-label">在一起的第</span>
                        <span class="hs-days-num" id="hs-days-num">1</span>
                        <span class="hs-days-label">天</span>
                    </button>
                    <div class="hs-days-sub" id="hs-days-sub"></div>
                    <div class="hs-days-tip" id="hs-days-tip" style="display:none">点击上方数字，设置你们开始的那一天</div>
                </div>

                <div class="hs-grid" id="hs-grid"></div>
                <div class="hs-grid-tip">长按图标可以换一张图</div>

                <div class="hs-quote" id="hs-quote"></div>
            </div>`;
        document.body.appendChild(screen);

        renderGrid();
        bind();
        built = true;
    }

    function renderGrid() {
        const grid = document.getElementById('hs-grid');
        if (!grid) return;
        grid.innerHTML = APPS.map(app => {
            const custom = icons[app.key];
            const inner = custom
                ? `<img src="${esc(custom)}" alt="">`
                : `<i class="fas ${app.icon}"></i>`;
            return `
            <button class="hs-app" data-app="${app.key}">
                <span class="hs-app-icon${custom ? ' hs-app-icon-custom' : ''}">${inner}</span>
                <span class="hs-app-label">${app.label}</span>
            </button>`;
        }).join('');
    }

    function renderHero() {
        const meAvatar = settings.myAvatar || '';
        const taAvatar = settings.partnerAvatar || '';

        const meBox = document.getElementById('hs-avatar-me');
        const taBox = document.getElementById('hs-avatar-ta');
        if (meBox) meBox.innerHTML = meAvatar ? `<img src="${esc(meAvatar)}" alt="">` : '<i class="fas fa-user"></i>';
        if (taBox) taBox.innerHTML = taAvatar ? `<img src="${esc(taAvatar)}" alt="">` : '<i class="fas fa-user"></i>';

        const nameMe = document.getElementById('hs-name-me');
        const nameTa = document.getElementById('hs-name-ta');
        if (nameMe) nameMe.textContent = settings.myName || '我';
        if (nameTa) nameTa.textContent = settings.partnerName || '梦角';

        const num = document.getElementById('hs-days-num');
        if (num) num.textContent = daysTogether();

        const sub = document.getElementById('hs-days-sub');
        if (sub) sub.textContent = togetherDate ? `始于 ${prettyDate(togetherDate)}` : '还未设置起始日';

        const tip = document.getElementById('hs-days-tip');
        if (tip) tip.style.display = togetherDate ? 'none' : 'block';

        const quote = document.getElementById('hs-quote');
        if (quote) quote.textContent = QUOTES[Math.floor(Math.random() * QUOTES.length)];
    }

    function tickClock() {
        const now = new Date();
        const clock = document.getElementById('hs-clock');
        const dateLabel = document.getElementById('hs-date-label');
        if (clock) clock.textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
        if (dateLabel) {
            const w = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][now.getDay()];
            dateLabel.textContent = `${now.getMonth() + 1}月${now.getDate()}日 ${w}`;
        }
    }

    /* ---------------- 入口动作 ---------------- */
    function triggerLegacy(id) {
        const el = document.getElementById(id);
        if (el && typeof el.click === 'function') {
            el.click();
        } else {
            showNotification('这个功能入口还没接上，稍后再试', 'warning', 2600);
            console.warn('[home] 未找到入口:', id);
        }
    }

    function openFavorites() {
        triggerLegacy('stats-function');
        setTimeout(() => {
            if (typeof window.switchStatsTab === 'function') window.switchStatsTab('favorites');
        }, 140);
    }

    function openMoments() {
        if (typeof window.openMoments === 'function') {
            window.openMoments();
        } else {
            showNotification('朋友圈模块未加载', 'warning', 2400);
        }
    }

    function enterChat() {
        hide();
    }

    function openMusicRoom() {
        if (typeof window.openMusicRoom === 'function') {
            window.openMusicRoom();
        } else {
            showNotification('音乐模块未加载', 'warning', 2400);
        }
    }

    function openNovelRoom() {
        if (typeof window.openNovelRoom === 'function') {
            window.openNovelRoom();
        } else {
            showNotification('小说模块未加载', 'warning', 2400);
        }
    }

    function openGameRoom() {
        if (typeof window.openGameRoom === 'function') {
            window.openGameRoom();
        } else {
            showNotification('游戏模块未加载', 'warning', 2400);
        }
    }

    function openChatList() {
        if (typeof window.openChatList === 'function') {
            window.openChatList();
        } else {
            enterChat();
        }
    }

    /* ---------------- 日期设置 ---------------- */
    function buildDateModal() {
        if (dateModal) return dateModal;
        dateModal = document.createElement('div');
        dateModal.className = 'hs-modal hs-hidden';
        dateModal.id = 'hs-date-modal';
        dateModal.innerHTML = `
            <div class="hs-modal-card">
                <div class="hs-modal-title">在一起的第一天</div>
                <div class="hs-modal-desc">选一个开始的日子，主页会替你们数着。</div>
                <input type="date" class="hs-date-input" id="hs-date-input">
                <div class="hs-modal-actions">
                    <button class="hs-btn" id="hs-date-cancel">取消</button>
                    <button class="hs-btn hs-btn-primary" id="hs-date-save">保存</button>
                </div>
            </div>`;
        document.body.appendChild(dateModal);

        dateModal.addEventListener('click', (e) => {
            if (e.target === dateModal) closeDateModal();
        });
        document.getElementById('hs-date-cancel').addEventListener('click', closeDateModal);
        document.getElementById('hs-date-save').addEventListener('click', async () => {
            const val = document.getElementById('hs-date-input').value;
            if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) {
                showNotification('请选择一个有效日期', 'warning', 2200);
                return;
            }
            await saveDate(val);
            renderHero();
            closeDateModal();
            showNotification('已保存，重新数起', 'success', 2000);
        });
        return dateModal;
    }

    function openDateModal() {
        buildDateModal();
        const input = document.getElementById('hs-date-input');
        if (input) input.value = togetherDate || todayStr();
        dateModal.classList.remove('hs-hidden');
    }

    function closeDateModal() {
        if (dateModal) dateModal.classList.add('hs-hidden');
    }

    /* ---------------- 图标设置 ---------------- */
    function buildIconModal() {
        if (iconModal) return iconModal;
        iconModal = document.createElement('div');
        iconModal.className = 'hs-modal hs-hidden';
        iconModal.id = 'hs-icon-modal';
        iconModal.innerHTML = `
            <div class="hs-modal-card">
                <div class="hs-modal-title" id="hs-icon-title">更换图标</div>
                <div class="hs-modal-desc">选一张图片做这个入口的图标，只存在这台设备的浏览器里。</div>
                <div class="hs-icon-preview"><span class="hs-app-icon" id="hs-icon-preview"></span></div>
                <input type="file" accept="image/*" id="hs-icon-file" style="display:none">
                <div class="hs-modal-actions">
                    <button class="hs-btn" id="hs-icon-reset">恢复默认</button>
                    <button class="hs-btn hs-btn-primary" id="hs-icon-pick">选择图片</button>
                </div>
                <button class="hs-icon-cancel" id="hs-icon-cancel">取消</button>
            </div>`;
        document.body.appendChild(iconModal);

        iconModal.addEventListener('click', (e) => { if (e.target === iconModal) closeIconModal(); });
        document.getElementById('hs-icon-cancel').addEventListener('click', closeIconModal);

        document.getElementById('hs-icon-pick').addEventListener('click', () => {
            const input = document.getElementById('hs-icon-file');
            input.value = '';
            input.click();
        });

        document.getElementById('hs-icon-file').addEventListener('change', async (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file || !iconTarget) return;
            if (!/^image\//.test(file.type)) {
                showNotification('请选择图片文件', 'warning', 2200);
                return;
            }
            try {
                const data = await compressToIcon(file);
                icons[iconTarget] = data;
                if (saveIcons()) {
                    renderGrid();
                    closeIconModal();
                    showNotification('图标换好了', 'success', 1800);
                }
            } catch (err) {
                console.warn('[home] 处理图片失败', err);
                showNotification('这张图片读不出来，换一张试试', 'warning', 2400);
            }
        });

        document.getElementById('hs-icon-reset').addEventListener('click', () => {
            if (!iconTarget) return;
            delete icons[iconTarget];
            saveIcons();
            renderGrid();
            closeIconModal();
            showNotification('已恢复默认图标', 'success', 1800);
        });

        return iconModal;
    }

    function openIconModal(key) {
        const app = APPS.find(a => a.key === key);
        if (!app) return;
        iconTarget = key;
        buildIconModal();
        const title = document.getElementById('hs-icon-title');
        if (title) title.textContent = '更换图标 · ' + app.label;
        const box = document.getElementById('hs-icon-preview');
        if (box) {
            const custom = icons[key];
            box.className = 'hs-app-icon' + (custom ? ' hs-app-icon-custom' : '');
            box.innerHTML = custom ? `<img src="${esc(custom)}" alt="">` : `<i class="fas ${app.icon}"></i>`;
        }
        const reset = document.getElementById('hs-icon-reset');
        if (reset) reset.style.opacity = icons[key] ? '1' : '.45';
        iconModal.classList.remove('hs-hidden');
    }

    function closeIconModal() {
        if (iconModal) iconModal.classList.add('hs-hidden');
    }

    /* ---------------- 事件 ---------------- */
    let pressTimer = null;
    let pressStart = null;
    let pressApp = null;
    let longPressFired = false;

    function cancelPress() {
        if (pressTimer) clearTimeout(pressTimer);
        pressTimer = null;
        pressStart = null;
    }

    function bind() {
        const grid = document.getElementById('hs-grid');
        grid.addEventListener('click', (e) => {
            if (longPressFired) { longPressFired = false; return; }
            const btn = e.target.closest('[data-app]');
            if (!btn) return;
            const app = APPS.find(a => a.key === btn.dataset.app);
            if (app) {
                try { app.action(); } catch (err) { console.error('[home] 打开失败', err); }
            }
        });

        // 长按 / 右键 → 换图标
        grid.addEventListener('pointerdown', (e) => {
            const btn = e.target.closest('[data-app]');
            if (!btn) return;
            cancelPress();
            pressApp = btn.dataset.app;
            pressStart = { x: e.clientX, y: e.clientY };
            longPressFired = false;
            pressTimer = setTimeout(() => {
                longPressFired = true;
                if (pressApp) openIconModal(pressApp);
            }, 550);
        });

        grid.addEventListener('pointermove', (e) => {
            if (!pressStart) return;
            if (Math.abs(e.clientX - pressStart.x) > 10 || Math.abs(e.clientY - pressStart.y) > 10) cancelPress();
        });

        ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => {
            grid.addEventListener(ev, cancelPress);
        });

        grid.addEventListener('contextmenu', (e) => {
            const btn = e.target.closest('[data-app]');
            if (!btn) return;
            e.preventDefault();
            openIconModal(btn.dataset.app);
        });

        const daysBtn = document.getElementById('hs-days-btn');
        if (daysBtn) daysBtn.addEventListener('click', openDateModal);

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                closeDateModal();
                closeIconModal();
            }
        });

        // 头部“主页”按钮
        ensureHeaderButton();
    }

    function ensureHeaderButton() {
        if (document.getElementById('home-btn')) return;
        const actions = document.querySelector('.header-actions');
        if (!actions) return;
        const btn = document.createElement('button');
        btn.id = 'home-btn';
        btn.className = 'action-btn';
        btn.title = '主页';
        btn.innerHTML = '<i class="fas fa-house"></i>';
        btn.addEventListener('click', () => show());
        actions.insertBefore(btn, actions.firstChild);
    }

    /* ---------------- 对外 ---------------- */
    function show() {
        if (!screen) return;
        loadIcons();
        renderGrid();
        renderHero();
        tickClock();
        screen.classList.remove('hs-hidden');
    }

    function hide() {
        if (!screen) return;
        screen.classList.add('hs-hidden');
    }

    async function initHomeScreen() {
        await loadDate();
        loadIcons();
        build();
        renderHero();
        tickClock();
        setInterval(tickClock, 30000);

        // 立即挂出主页：欢迎屏 / 开屏声明层级更高，会自然盖住它
        show();
    }

    window.initHomeScreen = initHomeScreen;
    window.showHome = show;
    window.hideHome = hide;
    window.HomeScreen = {
        show,
        hide,
        refresh: renderHero,
        // 切换会话后：起始日等是按会话存的，必须重新读
        refreshSession: async () => {
            togetherDate = '';
            await loadDate();
            loadIcons();
            renderGrid();
            renderHero();
            tickClock();
        },
        bindHeaderButton: ensureHeaderButton
    };
})();
