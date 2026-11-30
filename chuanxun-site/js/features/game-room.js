/**
 * game-room.js —— 游戏（和梦角一起玩）
 *
 * 结构：
 *   大厅 —— 三个独立入口：五子棋 / 井字棋 / 一起画画
 *   选人 —— 点任意游戏后，先选这次要一起玩的梦角（取聊天列表里的角色）
 *   牌桌 —— 具体游戏，顶栏返回键回到大厅
 *
 * 全部纯前端，不联网。
 */
(function () {
    'use strict';

    const PFX = () => window.APP_PREFIX || 'CHAT_APP_V3_';
    const LS_LAST = 'gameRoomLastPartner';

    let sheet = null;
    let built = false;
    let view = 'lobby';
    let partner = null;          // { id, name, avatar }
    let pendingGame = null;      // 等待选人的游戏

    const GAMES = {
        gomoku: { name: '五子棋', icon: 'fa-th', desc: '十五路棋盘，先连成五子的人赢' },
        ttt: { name: '井字棋', icon: 'fa-hashtag', desc: '三格连线，一局只要几步' },
        draw: { name: '一起画画', icon: 'fa-palette', desc: '一块画布，一人轮着添几笔' }
    };

    /* ============================================================
       通用
       ============================================================ */
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[c]);
    }

    function taName() {
        if (partner && partner.name) return partner.name;
        try {
            if (typeof settings !== 'undefined' && settings.partnerName) return settings.partnerName;
        } catch (e) { }
        return '梦角';
    }

    function pickLibLine(fallbackList, chance) {
        const p = (chance == null ? 0.5 : chance);
        try {
            if (typeof window.pickCardLine === 'function' && Math.random() < p) {
                const t = window.pickCardLine(40, null);
                if (t) return t;
            }
            if (typeof customReplies !== 'undefined' && Array.isArray(customReplies) && customReplies.length) {
                if (Math.random() < p) {
                    const pool = customReplies.filter(x => typeof x === 'string' && x.trim());
                    if (pool.length) return pool[Math.floor(Math.random() * pool.length)].slice(0, 40);
                }
            }
        } catch (e) { }
        return fallbackList[Math.floor(Math.random() * fallbackList.length)];
    }

    function loadLastPartner() {
        try {
            const raw = localStorage.getItem(LS_LAST);
            if (!raw) return null;
            const o = JSON.parse(raw);
            if (o && o.name) return o;
        } catch (e) { }
        return null;
    }

    function saveLastPartner(p) {
        try { localStorage.setItem(LS_LAST, JSON.stringify(p)); } catch (e) { }
    }

    /* ============================================================
       结构
       ============================================================ */
    function build() {
        if (sheet) return sheet;

        sheet = document.createElement('div');
        sheet.id = 'game-sheet';
        sheet.className = 'rs-hidden';
        sheet.innerHTML = `
            <div class="rs-panel">
                <div class="mm-header">
                    <button class="mm-close" id="gm-back" title="返回大厅" aria-label="返回大厅" style="visibility:hidden"><i class="fas fa-chevron-left"></i></button>
                    <div class="mm-title" id="gm-title">游 戏</div>
                    <button class="mm-close" id="gm-close"><i class="fas fa-times"></i></button>
                </div>

                <!-- 大厅 -->
                <div class="gm-view" id="gm-view-lobby">
                    <div class="gm-lobby" id="gm-lobby"></div>
                    <div class="gm-lobby-tip">选一个玩法，再选今晚陪你的人</div>
                </div>

                <!-- 选人 -->
                <div class="gm-view" id="gm-view-picker" style="display:none;">
                    <div class="gm-pick-head" id="gm-pick-head">和谁一起玩</div>
                    <div class="gm-pick-list" id="gm-pick-list"></div>
                </div>

                <!-- 五子棋 -->
                <div class="gm-view gm-body" id="gm-view-gomoku" style="display:none;">
                    <div class="gm-opp" id="gk-opp"></div>
                    <div class="gm-status" id="gk-status">你先手</div>
                    <div class="gk-board" id="gk-board"></div>
                    <div class="gm-actions">
                        <button class="rs-go rs-go-ghost" id="gk-reset">重开一局</button>
                    </div>
                </div>

                <!-- 井字棋 -->
                <div class="gm-view gm-body" id="gm-view-ttt" style="display:none;">
                    <div class="gm-opp" id="tt-opp"></div>
                    <div class="gm-status" id="gm-ttt-status">该你落子了</div>
                    <div class="gm-ttt" id="gm-ttt-board"></div>
                    <div class="gm-actions">
                        <button class="rs-go rs-go-ghost" id="gm-ttt-reset">重开一局</button>
                    </div>
                </div>

                <!-- 一起画画 -->
                <div class="gm-view gm-body" id="gm-view-draw" style="display:none;">
                    <div class="gm-opp" id="dr-opp"></div>
                    <div class="gm-status" id="gm-draw-status">轮到你画 · 第 1 轮</div>
                    <div class="gm-canvas-wrap" id="gm-canvas-wrap">
                        <canvas id="gm-canvas"></canvas>
                    </div>
                    <div class="gm-draw-tools">
                        <button class="gm-tool" id="gm-clear">清空</button>
                        <button class="gm-tool" id="gm-size">细笔</button>
                        <button class="rs-go" id="gm-done">我画好了</button>
                    </div>
                    <div class="gm-talks" id="gm-talks"></div>
                </div>
            </div>`;
        document.body.appendChild(sheet);

        renderLobby();
        bindBase();
        initGomoku();
        initTtt();
        initDraw();
        built = true;
        return sheet;
    }

    function renderLobby() {
        const box = document.getElementById('gm-lobby');
        if (!box) return;
        box.innerHTML = Object.keys(GAMES).map(key => {
            const g = GAMES[key];
            return `<button class="gm-game-card" data-game="${key}">
                <span class="gm-game-icon"><i class="fas ${g.icon}"></i></span>
                <span class="gm-game-main">
                    <b>${g.name}</b>
                    <em>${g.desc}</em>
                </span>
                <i class="fas fa-chevron-right gm-game-arrow"></i>
            </button>`;
        }).join('');
    }

    function bindBase() {
        document.getElementById('gm-close').addEventListener('click', close);
        document.getElementById('gm-back').addEventListener('click', () => {
            if (view !== 'lobby') showView('lobby');
        });
        sheet.addEventListener('click', (e) => { if (e.target === sheet) close(); });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && sheet && !sheet.classList.contains('rs-hidden')) {
                if (view === 'lobby') close();
                else showView('lobby');
            }
        });

        document.getElementById('gm-lobby').addEventListener('click', (e) => {
            const card = e.target.closest('[data-game]');
            if (!card) return;
            chooseGame(card.dataset.game);
        });

        document.getElementById('gm-pick-list').addEventListener('click', (e) => {
            const item = e.target.closest('[data-pick]');
            if (!item) return;
            const p = JSON.parse(item.dataset.pick);
            startGame(pendingGame, p);
        });
    }

    const VIEWS = ['lobby', 'picker', 'gomoku', 'ttt', 'draw'];

    function showView(name) {
        view = name;
        VIEWS.forEach(k => {
            const el = document.getElementById('gm-view-' + k);
            if (el) el.style.display = k === name ? 'flex' : 'none';
        });
        const back = document.getElementById('gm-back');
        const title = document.getElementById('gm-title');
        if (back) back.style.visibility = name === 'lobby' ? 'hidden' : 'visible';

        if (name === 'lobby') title.textContent = '游 戏';
        else if (name === 'picker') title.textContent = '选 人';
        else title.textContent = (GAMES[name] || {}).name || '游 戏';

        if (name === 'draw') setTimeout(sizeCanvas, 60);
    }

    /* ---------------- 选人 ---------------- */
    async function chooseGame(game) {
        pendingGame = game;
        const head = document.getElementById('gm-pick-head');
        if (head) head.textContent = '和谁一起玩 · ' + (GAMES[game] ? GAMES[game].name : '');
        showView('picker');
        const list = document.getElementById('gm-pick-list');
        list.innerHTML = '<div class="rs-empty">正在看看有谁在……</div>';

        const people = await collectPartners();
        if (!people.length) {
            list.innerHTML = '<div class="rs-empty">还没有梦角，先去聊天列表建一个吧</div>';
            return;
        }
        list.innerHTML = people.map(p => {
            const av = p.avatar ? `<img src="${esc(p.avatar)}" alt="">` : `<i class="fas fa-user"></i>`;
            return `<button class="gm-pick-item" data-pick='${esc(JSON.stringify({ id: p.id, name: p.name, avatar: p.avatar || '' }))}'>
                <span class="gm-pick-av">${av}</span>
                <span class="gm-pick-name">${esc(p.name)}${p.mine ? '<em class="gm-pick-badge">当前</em>' : ''}</span>
                <i class="fas fa-chevron-right gm-pick-arrow"></i>
            </button>`;
        }).join('');
    }

    async function collectPartners() {
        const out = [];
        try {
            const list = (await localforage.getItem(PFX() + 'sessionList')) || [];
            for (const s of list) {
                let name = s.name || '梦角';
                let avatar = '';
                try {
                    const st = await localforage.getItem(PFX() + s.id + '_chatSettings');
                    if (st && st.partnerName) name = st.partnerName;
                    avatar = (await localforage.getItem(PFX() + s.id + '_partnerAvatar')) || '';
                } catch (e) { }
                out.push({ id: s.id, name, avatar, mine: s.id === SESSION_ID });
            }
        } catch (e) {
            console.warn('[game] 读取会话失败', e);
        }

        if (!out.length) {
            try {
                out.push({
                    id: SESSION_ID || '',
                    name: (typeof settings !== 'undefined' && settings.partnerName) || '梦角',
                    avatar: (typeof settings !== 'undefined' && settings.partnerAvatar) || '',
                    mine: true
                });
            } catch (e) { }
        }

        out.sort((a, b) => (b.mine ? 1 : 0) - (a.mine ? 1 : 0));
        return out;
    }

    function startGame(game, p) {
        partner = { id: p.id, name: p.name, avatar: p.avatar };
        saveLastPartner(partner);
        renderOpponent();
        if (game === 'gomoku') { resetGomoku(); showView('gomoku'); }
        else if (game === 'ttt') { resetTtt(); showView('ttt'); }
        else if (game === 'draw') { showView('draw'); startArt(); }
    }

    function renderOpponent() {
        const av = partner && partner.avatar
            ? `<img src="${esc(partner.avatar)}" alt="">`
            : `<i class="fas fa-user"></i>`;
        ['gk-opp', 'tt-opp', 'dr-opp'].forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            el.innerHTML = `<span class="gm-opp-av">${av}</span>
                <span class="gm-opp-name">${esc(taName())}</span>
                <span class="gm-opp-tip">陪你玩</span>`;
        });
    }

    /* ============================================================
       一、五子棋
       ============================================================ */
    const GK = 15;
    const GK_DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

    let gkState = new Array(GK * GK).fill(0);   // 0 空 / 1 我 / 2 TA
    let gkOver = false;
    let gkBusy = false;
    let gkWin = [];

    function initGomoku() {
        const board = document.getElementById('gk-board');
        let html = '';
        for (let i = 0; i < GK * GK; i++) {
            html += `<button class="gk-cell" data-i="${i}"><span class="gk-stone"></span></button>`;
        }
        board.innerHTML = html;
        board.addEventListener('click', (e) => {
            const cell = e.target.closest('[data-i]');
            if (!cell) return;
            gkPlay(Number(cell.dataset.i));
        });
        document.getElementById('gk-reset').addEventListener('click', resetGomoku);
        gkRender();
    }

    function gkRender() {
        const board = document.getElementById('gk-board');
        if (!board) return;
        [...board.children].forEach((cell, i) => {
            const v = gkState[i];
            const stone = cell.firstElementChild;
            stone.className = 'gk-stone' + (v === 1 ? ' me' : v === 2 ? ' ta' : '');
            cell.classList.toggle('gk-win', gkWin.indexOf(i) > -1);
        });
    }

    function resetGomoku() {
        gkState = new Array(GK * GK).fill(0);
        gkOver = false;
        gkBusy = false;
        gkWin = [];
        gkRender();
        const st = document.getElementById('gk-status');
        if (st) st.innerHTML = '你先手，落子吧';
    }

    function gkCheck(idx, who) {
        const r = Math.floor(idx / GK), c = idx % GK;
        for (const [dr, dc] of GK_DIRS) {
            const line = [idx];
            for (const s of [1, -1]) {
                let rr = r + dr * s, cc = c + dc * s;
                while (rr >= 0 && rr < GK && cc >= 0 && cc < GK && gkState[rr * GK + cc] === who) {
                    line.push(rr * GK + cc);
                    rr += dr * s; cc += dc * s;
                }
            }
            if (line.length >= 5) return line.sort((a, b) => a - b).slice(0, 5);
        }
        return null;
    }

    function gkPlay(i) {
        if (gkOver || gkBusy) return;
        if (gkState[i]) return;
        gkState[i] = 1;
        gkRender();

        let line = gkCheck(i, 1);
        if (line) {
            gkWin = line;
            gkOver = true;
            gkRender();
            document.getElementById('gk-status').innerHTML =
                `<b>你连成五子了。</b>${esc(pickLibLine(['我看到了，认输。', '这局你算得比我远。', '再来一局，我先手。'], 0.4))}`;
            return;
        }
        if (gkState.every(v => v)) {
            gkOver = true;
            document.getElementById('gk-status').innerHTML = '<b>棋盘满了，和局。</b>';
            return;
        }

        gkBusy = true;
        document.getElementById('gk-status').textContent = taName() + '在算……';
        setTimeout(() => {
            const move = gkAiMove();
            if (move >= 0) {
                gkState[move] = 2;
                gkRender();
                line = gkCheck(move, 2);
                if (line) {
                    gkWin = line;
                    gkOver = true;
                    gkRender();
                    document.getElementById('gk-status').innerHTML =
                        `<b>${esc(taName())}连成五子。</b>${esc(pickLibLine(['这局我赢了，别不服。', '你刚才那步走神了。', '再来，我可不会让你。'], 0.4))}`;
                    gkBusy = false;
                    return;
                }
            }
            gkBusy = false;
            document.getElementById('gk-status').textContent = '该你落子了';
        }, 460);
    }

    function gkLineScore(r, c, dr, dc, who) {
        let count = 1, open = 0;
        let rr = r + dr, cc = c + dc;
        while (rr >= 0 && rr < GK && cc >= 0 && cc < GK && gkState[rr * GK + cc] === who) { count++; rr += dr; cc += dc; }
        if (rr >= 0 && rr < GK && cc >= 0 && cc < GK && gkState[rr * GK + cc] === 0) open++;
        rr = r - dr; cc = c - dc;
        while (rr >= 0 && rr < GK && cc >= 0 && cc < GK && gkState[rr * GK + cc] === who) { count++; rr -= dr; cc -= dc; }
        if (rr >= 0 && rr < GK && cc >= 0 && cc < GK && gkState[rr * GK + cc] === 0) open++;

        if (count >= 5) return 10000000;
        if (count === 4) return open === 2 ? 1000000 : (open === 1 ? 120000 : 0);
        if (count === 3) return open === 2 ? 200000 : (open === 1 ? 4000 : 0);
        if (count === 2) return open === 2 ? 3000 : (open === 1 ? 200 : 0);
        return open === 2 ? 120 : (open === 1 ? 20 : 0);
    }

    function gkScoreAt(idx, who) {
        const r = Math.floor(idx / GK), c = idx % GK;
        let s = 0;
        for (const [dr, dc] of GK_DIRS) s += gkLineScore(r, c, dr, dc, who);
        return s;
    }

    function gkAiMove() {
        const empty = [];
        for (let i = 0; i < GK * GK; i++) if (!gkState[i]) empty.push(i);
        if (!empty.length) return -1;

        const hasStone = gkState.some(v => v);
        let cands = empty;
        if (hasStone) {
            cands = empty.filter(i => {
                const r = Math.floor(i / GK), c = i % GK;
                for (let dr = -2; dr <= 2; dr++) {
                    for (let dc = -2; dc <= 2; dc++) {
                        const rr = r + dr, cc = c + dc;
                        if (rr >= 0 && rr < GK && cc >= 0 && cc < GK && gkState[rr * GK + cc]) return true;
                    }
                }
                return false;
            });
            if (!cands.length) cands = empty;
        } else {
            cands = [Math.floor(GK * GK / 2)];
        }

        let best = -1, bestScore = -1;
        for (const i of cands) {
            const s = gkScoreAt(i, 2) * 1.15 + gkScoreAt(i, 1) + Math.random() * 6;
            if (s > bestScore) { bestScore = s; best = i; }
        }
        return best;
    }

    /* ============================================================
       二、井字棋
       ============================================================ */
    const TTT_WINS = [
        [0, 1, 2], [3, 4, 5], [6, 7, 8],
        [0, 3, 6], [1, 4, 7], [2, 5, 8],
        [0, 4, 8], [2, 4, 6]
    ];
    const TTT_WIN_LINES = [
        '这局是我的。',
        '差一点点，下次让你先走。',
        '你走神了？',
        '再来一局，我不信你会一直输。'
    ];
    const TTT_LOSE_LINES = [
        '你赢了……好吧，我认输。',
        '厉害，我记住了。',
        '这步我没算到。',
        '再来一局，我不会再让你了。'
    ];
    const TTT_DRAW_LINES = [
        '平局。我们好像很默契。',
        '谁也没赢，那就再来一局。',
        '棋盘都满了，还挺难分。'
    ];

    let tttBoard = ['', '', '', '', '', '', '', '', ''];
    let tttOver = false;
    let tttBusy = false;

    function initTtt() {
        const board = document.getElementById('gm-ttt-board');
        board.innerHTML = tttBoard.map((v, i) =>
            `<button class="gm-cell" data-i="${i}"></button>`).join('');
        board.addEventListener('click', (e) => {
            const cell = e.target.closest('[data-i]');
            if (!cell) return;
            tttPlay(Number(cell.dataset.i));
        });
        document.getElementById('gm-ttt-reset').addEventListener('click', resetTtt);
        renderTtt();
    }

    function renderTtt() {
        const board = document.getElementById('gm-ttt-board');
        if (!board) return;
        [...board.children].forEach((el, i) => {
            const v = tttBoard[i];
            el.textContent = v === 'me' ? '我' : (v === 'ta' ? 'Ta' : '');
            el.className = 'gm-cell' + (v ? ' filled ' + v : '');
        });
    }

    function tttWinner(b) {
        for (const line of TTT_WINS) {
            const [a, c, d] = line;
            if (b[a] && b[a] === b[c] && b[a] === b[d]) return { who: b[a], line };
        }
        return null;
    }

    function tttPlay(i) {
        if (tttOver || tttBusy) return;
        if (tttBoard[i]) return;
        tttBoard[i] = 'me';
        renderTtt();
        settleTtt();
        if (tttOver) return;

        tttBusy = true;
        document.getElementById('gm-ttt-status').textContent = taName() + '在想…';
        setTimeout(() => {
            const move = tttAiMove();
            if (move >= 0) tttBoard[move] = 'ta';
            renderTtt();
            tttBusy = false;
            settleTtt();
        }, 420);
    }

    function settleTtt() {
        const res = tttWinner(tttBoard);
        const status = document.getElementById('gm-ttt-status');
        if (res) {
            tttOver = true;
            if (res.who === 'me') {
                status.innerHTML = `<b>你赢了。</b>${esc(pickLibLine(TTT_LOSE_LINES, 0.4))}`;
            } else {
                status.innerHTML = `<b>${esc(taName())}赢了。</b>${esc(pickLibLine(TTT_WIN_LINES, 0.4))}`;
            }
            return;
        }
        if (tttBoard.every(v => v)) {
            tttOver = true;
            status.innerHTML = `<b>平局。</b>${esc(pickLibLine(TTT_DRAW_LINES, 0.4))}`;
            return;
        }
        status.textContent = '该你落子了';
    }

    function tttAiMove() {
        const empty = [];
        tttBoard.forEach((v, i) => { if (!v) empty.push(i); });
        if (!empty.length) return -1;

        const tryFinish = (who) => {
            for (const i of empty) {
                const copy = tttBoard.slice();
                copy[i] = who;
                if (tttWinner(copy)) return i;
            }
            return -1;
        };

        let m = tryFinish('ta');
        if (m >= 0) return m;
        m = tryFinish('me');
        if (m >= 0) return m;
        if (!tttBoard[4]) return 4;
        const corners = [0, 2, 6, 8].filter(i => !tttBoard[i]);
        if (corners.length) return corners[Math.floor(Math.random() * corners.length)];
        return empty[Math.floor(Math.random() * empty.length)];
    }

    function resetTtt() {
        tttBoard = ['', '', '', '', '', '', '', '', ''];
        tttOver = false;
        tttBusy = false;
        renderTtt();
        const st = document.getElementById('gm-ttt-status');
        if (st) st.textContent = '该你落子了';
    }

    /* ============================================================
       三、一起画画
       一块画布：我画完一轮，TA 自己添几笔（画什么它自己决定），轮着来
       ============================================================ */
    let canvas = null;
    let ctx = null;
    let drawing = false;
    let brush = 3;
    let strokeCount = 0;
    let artTurn = 'me';       // 'me' | 'ta'
    let artRound = 1;
    let artBusy = false;      // TA 正在画
    let artAnim = null;       // 用于中途取消

    /* ---------- 图案生成（0~1 归一化坐标，全部在 0.5 附近） ---------- */
    function sample(fn, n, t0, t1) {
        const pts = [];
        for (let i = 0; i <= n; i++) {
            pts.push(fn(t0 + (t1 - t0) * (i / n)));
        }
        return pts;
    }

    function shapeHeart() {
        return [sample(t => {
            const x = 16 * Math.pow(Math.sin(t), 3);
            const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
            return [0.5 + x / 36, 0.5 + y / 36];
        }, 60, 0, Math.PI * 2)];
    }

    function shapeStar() {
        const pts = [];
        for (let i = 0; i <= 10; i++) {
            const a = -Math.PI / 2 + i * Math.PI / 5;
            const r = i % 2 === 0 ? 0.42 : 0.18;
            pts.push([0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)]);
        }
        return [pts];
    }

    function shapeFlower() {
        return [sample(t => {
            const r = 0.34 * Math.cos(5 * t) + 0.12;
            return [0.5 + r * Math.cos(t), 0.5 + r * Math.sin(t)];
        }, 90, 0, Math.PI * 2)];
    }

    function shapeSun() {
        const paths = [sample(t => [0.5 + 0.2 * Math.cos(t), 0.5 + 0.2 * Math.sin(t)], 40, 0, Math.PI * 2)];
        for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4;
            paths.push([
                [0.5 + 0.28 * Math.cos(a), 0.5 + 0.28 * Math.sin(a)],
                [0.5 + 0.42 * Math.cos(a), 0.5 + 0.42 * Math.sin(a)]
            ]);
        }
        return paths;
    }

    function shapeSmiley() {
        const paths = [sample(t => [0.5 + 0.32 * Math.cos(t), 0.5 + 0.32 * Math.sin(t)], 44, 0, Math.PI * 2)];
        paths.push([[0.39, 0.4], [0.4, 0.45]]);
        paths.push([[0.61, 0.4], [0.6, 0.45]]);
        paths.push(sample(t => [0.5 + 0.16 * Math.cos(t), 0.52 + 0.14 * Math.sin(t)], 14, 0.4, Math.PI - 0.4));
        return paths;
    }

    function shapeWave() {
        return [sample(t => [0.12 + 0.76 * (t / (Math.PI * 4)), 0.5 + 0.13 * Math.sin(t)], 60, 0, Math.PI * 4)];
    }

    function shapeHouse() {
        return [
            [[0.3, 0.55], [0.3, 0.82], [0.7, 0.82], [0.7, 0.55], [0.3, 0.55]],
            [[0.24, 0.57], [0.5, 0.3], [0.76, 0.57]],
            [[0.46, 0.82], [0.46, 0.66], [0.56, 0.66], [0.56, 0.82]]
        ];
    }

    function shapeCat() {
        const paths = [sample(t => [0.5 + 0.26 * Math.cos(t), 0.55 + 0.24 * Math.sin(t)], 40, 0, Math.PI * 2)];
        paths.push([[0.31, 0.42], [0.33, 0.22], [0.46, 0.35]]);
        paths.push([[0.69, 0.42], [0.67, 0.22], [0.54, 0.35]]);
        paths.push([[0.4, 0.5], [0.42, 0.51]]);
        paths.push([[0.6, 0.5], [0.58, 0.51]]);
        paths.push([[0.5, 0.58], [0.5, 0.63]]);
        paths.push([[0.5, 0.63], [0.44, 0.67]]);
        paths.push([[0.5, 0.63], [0.56, 0.67]]);
        [-0.03, 0.02].forEach(dy => {
            paths.push([[0.24, 0.6 + dy], [0.36, 0.62 + dy]]);
            paths.push([[0.76, 0.6 + dy], [0.64, 0.62 + dy]]);
        });
        return paths;
    }

    function shapeTree() {
        return [
            [[0.5, 0.82], [0.5, 0.55]],
            [[0.5, 0.67], [0.4, 0.58]],
            [[0.5, 0.62], [0.6, 0.54]],
            sample(t => [0.5 + 0.24 * Math.cos(t), 0.4 + 0.22 * Math.sin(t)], 40, 0, Math.PI * 2)
        ];
    }

    function shapeSpiral() {
        return [sample(t => {
            const r = 0.03 + 0.3 * (t / (Math.PI * 4));
            return [0.5 + r * Math.cos(t), 0.5 + r * Math.sin(t)];
        }, 80, 0, Math.PI * 4)];
    }

    function shapeCloud() {
        return [[0.38, 0.56, 0.13], [0.52, 0.48, 0.17], [0.66, 0.56, 0.13]]
            .map(([x, y, r]) => sample(t => [x + r * Math.cos(t), y + r * Math.sin(t)], 26, 0, Math.PI * 2));
    }

    const SHAPES = [
        { name: '心', make: shapeHeart },
        { name: '星星', make: shapeStar },
        { name: '花', make: shapeFlower },
        { name: '太阳', make: shapeSun },
        { name: '笑脸', make: shapeSmiley },
        { name: '波浪', make: shapeWave },
        { name: '房子', make: shapeHouse },
        { name: '猫脸', make: shapeCat },
        { name: '树', make: shapeTree },
        { name: '螺旋', make: shapeSpiral },
        { name: '云', make: shapeCloud }
    ];

    function cssVar(name, dflt) {
        const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
        return v || dflt;
    }

    function myInk() { return cssVar('--accent-color', '#b08d6e'); }
    function taInk() { return cssVar('--partner-ink', '#7f8fa6'); }

    function pxScale() {
        if (!canvas) return 1;
        const w = canvas.getBoundingClientRect().width || 320;
        return canvas.width / w;
    }

    function initDraw() {
        canvas = document.getElementById('gm-canvas');
        ctx = canvas.getContext('2d');
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        const pos = (e) => {
            const r = canvas.getBoundingClientRect();
            return {
                x: (e.clientX - r.left) * (canvas.width / r.width),
                y: (e.clientY - r.top) * (canvas.height / r.height)
            };
        };

        canvas.addEventListener('pointerdown', (e) => {
            if (artTurn !== 'me' || artBusy) return;
            drawing = true;
            strokeCount++;
            try { canvas.setPointerCapture(e.pointerId); } catch (err) { }
            const p = pos(e);
            ctx.strokeStyle = myInk();
            ctx.lineWidth = Math.max(1.2, brush * pxScale());
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
        });
        canvas.addEventListener('pointermove', (e) => {
            if (!drawing || artTurn !== 'me' || artBusy) return;
            const p = pos(e);
            ctx.strokeStyle = myInk();
            ctx.lineWidth = Math.max(1.2, brush * pxScale());
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
        });
        const stop = () => { drawing = false; };
        canvas.addEventListener('pointerup', stop);
        canvas.addEventListener('pointerleave', stop);
        canvas.addEventListener('pointercancel', stop);

        document.getElementById('gm-clear').addEventListener('click', clearAll);
        document.getElementById('gm-size').addEventListener('click', (e) => {
            brush = brush === 3 ? 7 : 3;
            e.currentTarget.textContent = brush === 3 ? '细笔' : '粗笔';
        });
        document.getElementById('gm-done').addEventListener('click', endMyTurn);
    }

    function sizeCanvas() {
        if (!canvas) return;
        const wrap = document.getElementById('gm-canvas-wrap');
        if (!wrap) return;
        const w = wrap.clientWidth || 320;
        const h = wrap.clientHeight || 240;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        canvas.style.width = w + 'px';
        canvas.style.height = h + 'px';
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
    }

    function clearCanvas() {
        if (!ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        strokeCount = 0;
    }

    function cancelAnim() {
        if (artAnim) { try { artAnim(); } catch (e) { } artAnim = null; }
    }

    function clearAll() {
        cancelAnim();
        clearCanvas();
        artBusy = false;
        artTurn = 'me';
        updateArtStatus();
    }

    function updateArtStatus() {
        const st = document.getElementById('gm-draw-status');
        if (st) {
            st.innerHTML = artTurn === 'me'
                ? `轮到你画 · 第 ${artRound} 轮`
                : `<b>${esc(taName())}</b> 正在画 · 第 ${artRound} 轮`;
        }
        const done = document.getElementById('gm-done');
        if (done) done.disabled = artBusy;
    }

    function pushBubble(text) {
        const talks = document.getElementById('gm-talks');
        if (!talks || !text) return;
        const div = document.createElement('div');
        div.className = 'gm-bubble gm-bubble-ta';
        div.textContent = text;
        talks.appendChild(div);
        talks.scrollTop = talks.scrollHeight;
    }

    function startArt() {
        cancelAnim();
        artRound = 1;
        artTurn = 'me';
        artBusy = false;
        clearCanvas();
        sizeCanvas();
        updateArtStatus();
        const talks = document.getElementById('gm-talks');
        if (talks) talks.innerHTML = `<div class="gm-bubble gm-bubble-ta">一起画吧，我先看着你。</div>`;
    }

    function endMyTurn() {
        if (artTurn !== 'me' || artBusy) return;
        if (strokeCount < 1) {
            showNotification('先添几笔，再交给 TA', 'warning', 2000);
            return;
        }
        artTurn = 'ta';
        artBusy = true;
        updateArtStatus();
        setTimeout(() => { if (artTurn === 'ta' && artBusy) partnerDraw(); }, 420 + Math.random() * 380);
    }

    function partnerDraw() {
        if (!ctx || !canvas) return;
        const shape = SHAPES[Math.floor(Math.random() * SHAPES.length)];
        const paths = shape.make();
        const w = canvas.width, h = canvas.height;
        const size = Math.min(w, h) * (0.56 + Math.random() * 0.2);
        const cx = w * (0.34 + Math.random() * 0.32);
        const cy = h * (0.36 + Math.random() * 0.26);

        const seq = [];
        paths.forEach(path => {
            path.forEach((pt, i) => {
                seq.push({
                    x: cx + (pt[0] - 0.5) * size,
                    y: cy + (pt[1] - 0.5) * size,
                    brk: i === 0
                });
            });
        });
        if (!seq.length) { finishPartner(''); return; }

        if (Math.random() < 0.5) pushBubble(pickLibLine(['我加几笔。', '轮到我了。', '看着，我画给你。'], 0.35));

        ctx.strokeStyle = taInk();
        ctx.lineWidth = Math.max(1.4, 2.2 * pxScale());
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        let i = 0;
        let raf = 0;
        const dur = 1700 + Math.random() * 1600 + seq.length * 2;
        const t0 = performance.now();
        const frame = (now) => {
            const p = Math.min(1, (now - t0) / dur);
            const target = Math.floor(p * seq.length);
            while (i < target) {
                const it = seq[i];
                if (it.brk) { ctx.beginPath(); ctx.moveTo(it.x, it.y); }
                else { ctx.lineTo(it.x, it.y); ctx.stroke(); }
                i++;
            }
            if (p < 1) raf = requestAnimationFrame(frame);
            else { artAnim = null; finishPartner(shape.name); }
        };
        artAnim = () => cancelAnimationFrame(raf);
        raf = requestAnimationFrame(frame);
    }

    function finishPartner(shapeName) {
        artBusy = false;
        artTurn = 'me';
        artRound++;
        updateArtStatus();
        if (shapeName) {
            pushBubble(pickLibLine([`我画了个${shapeName}。`, `看，${shapeName}。`, `${shapeName}，像不像？`], 0.45));
        } else {
            pushBubble(pickLibLine(['轮到你了。'], 0.3));
        }
    }

    /* ============================================================
       开关
       ============================================================ */
    function open() {
        build();
        sheet.classList.remove('rs-hidden');
        showView('lobby');
        const last = loadLastPartner();
        if (last) partner = last;
    }

    function close() {
        if (sheet) sheet.classList.add('rs-hidden');
    }

    window.openGameRoom = open;
    window.closeGameRoom = close;
    window.GameRoom = { open, close };
})();
