/**
 * partner-profile.js —— 主页「他的档案」
 *
 * 一张纸：左边是年龄 / 生日 / 身份 / 爱人这些条目（点一下改），可以自己加条目；
 * 右边一张长方形照片；整张纸的背景也能换成自己的图。
 * 文字存 localStorage，照片和纸存 IndexedDB（localforage），照片多大都塞得下。
 * 姓名改完会同步到顶栏和聊天里的称呼。
 */
(function () {
    'use strict';

    const DEFAULT_FIELDS = [
        { k: '年龄', v: '' },
        { k: '生日', v: '' },
        { k: '身份', v: '' },
        { k: '爱人', v: '' }
    ];

    let data = null;
    let mask = null;
    let editField = null;   // null | 'name' | 'add' | 数字（条目下标）
    let delMode = false;    // 减号模式：点哪条删哪条

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[c]);
    }

    /* 档案是每人一张：换梦角就该换他那一份，各自存各自的键 */
    const PFX = () => (window.APP_PREFIX || 'CHAT_APP_V3_');

    function sidNow() {
        try { return SESSION_ID || ''; } catch (e) { return ''; }
    }

    function storeKey() {
        return PFX() + sidNow() + '_partnerProfile';
    }

    function partnerName() { return (window.cxPartnerName ? window.cxPartnerName('梦角') : (typeof settings !== 'undefined' && settings.partnerName || '梦角')); }

    function load() {
        let raw = {};
        try { raw = JSON.parse(localStorage.getItem(storeKey()) || '{}') || {}; } catch (e) { raw = {}; }

        let fields;
        if (Array.isArray(raw.fields)) {
            // 空数组也是合法状态：四条默认条目被删光了
            fields = raw.fields.map(f => ({
                k: String((f && f.k) || '').slice(0, 12),
                v: String((f && f.v) || ''),
                custom: f && f.custom ? 1 : 0
            }));
        } else {
            // 老存档：age / birthday / role / lover
            fields = DEFAULT_FIELDS.map(f => {
                const map = { 年龄: 'age', 生日: 'birthday', 身份: 'role', 爱人: 'lover' };
                const old = raw[map[f.k]];
                return { k: f.k, v: old != null ? String(old) : '', custom: 0 };
            });
        }

        data = {
            name: raw.name != null ? String(raw.name) : '',
            photo: '',
            bg: '',
            fields,
            _legacy: {
                photo: typeof raw.photo === 'string' ? raw.photo : '',
                bg: typeof raw.bg === 'string' ? raw.bg : ''
            }
        };
        return data;
    }

    /* 只存文字，图另放 IndexedDB，localStorage 不会撑爆 */
    function save() {
        try {
            localStorage.setItem(storeKey(), JSON.stringify({ name: data.name, fields: data.fields }));
            return true;
        } catch (e) {
            showNotification('这次没存下，过会儿再试', 'warning', 2200);
            return false;
        }
    }

    function lfKey(name) {
        return PFX() + sidNow() + '_' + name;
    }

    function lf() {
        try { return typeof localforage !== 'undefined' ? localforage : null; } catch (e) { return null; }
    }

    function readImgs() {
        const store = lf();
        if (!store) return Promise.resolve();
        return (async function () {
            const pair = await Promise.all([
                store.getItem(lfKey('partnerPhoto')).catch(() => ''),
                store.getItem(lfKey('partnerPaper')).catch(() => '')
            ]);
            data.photo = pair[0] || '';
            data.bg = pair[1] || '';
        })();
    }

    function writeImg(name, src) {
        const store = lf();
        if (!store) return Promise.reject(new Error('no-store'));
        return store.setItem(lfKey(name), src);
    }

    function displayName() {
        return data.name || partnerName();
    }

    /* ---------- 图片 ---------- */
    function readAsDataURL(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = e => resolve(e.target.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    }

    /* 长方形照片：按 3:4 居中裁切，太大就再压一档 */
    function compressPhoto(file) {
        return readAsDataURL(file).then(src => new Promise(resolve => {
            const img = new Image();
            img.onload = () => {
                const steps = [[360, 480, 0.84], [300, 400, 0.74], [240, 320, 0.64]];
                let out = src;
                for (let i = 0; i < steps.length; i++) {
                    const [w, h, q] = steps[i];
                    const canvas = document.createElement('canvas');
                    canvas.width = w;
                    canvas.height = h;
                    const ctx = canvas.getContext('2d');
                    ctx.fillStyle = '#fbf6ea';
                    ctx.fillRect(0, 0, w, h);
                    const scale = Math.max(w / img.width, h / img.height);
                    const dw = img.width * scale, dh = img.height * scale;
                    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
                    try { out = canvas.toDataURL('image/jpeg', q); }
                    catch (e) { out = src; break; }
                    if (out.length < 420000) break;
                }
                resolve(out);
            };
            img.onerror = () => resolve(src);
            img.src = src;
        }));
    }

    /* 纸的背景：长边压到 720，太大再降一档 */
    function compressBg(file) {
        return readAsDataURL(file).then(src => new Promise(resolve => {
            const img = new Image();
            img.onload = () => {
                const steps = [720, 600, 480];
                let out = src;
                for (let i = 0; i < steps.length; i++) {
                    const max = steps[i];
                    const scale = Math.min(1, max / Math.max(img.width, img.height));
                    const w = Math.round(img.width * scale);
                    const h = Math.round(img.height * scale);
                    const canvas = document.createElement('canvas');
                    canvas.width = w;
                    canvas.height = h;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, w, h);
                    try { out = canvas.toDataURL('image/jpeg', 0.72 - i * 0.08); }
                    catch (e) { out = src; break; }
                    if (out.length < 700000) break;
                }
                resolve(out);
            };
            img.onerror = () => resolve(src);
            img.src = src;
        }));
    }

    /* ---------- 渲染 ---------- */
    function rowHTML(f, i) {
        const editing = editField === i;
        if (editing) {
            return `<div class="pf-row is-editing">
                <span class="pf-k">${esc(f.k)}</span>
                <div class="pf-edit">
                    <input class="pf-input" id="pf-input" value="${esc(f.v)}" placeholder="还没填" maxlength="40">
                    <button class="pf-ok" data-ok="1">存</button>
                </div>
            </div>`;
        }
        const show = f.v ? esc(f.v) : '<em>还没填</em>';
        return `<div class="pf-row${delMode ? ' is-pick' : ''}" data-idx="${i}">
            <span class="pf-k">${esc(f.k || '未命名')}</span>
            <span class="pf-v">${show}</span>
            ${delMode ? '<span class="pf-pick"><i class="fas fa-minus"></i></span>' : ''}
        </div>`;
    }

    function bodyHTML() {
        const nameEditing = editField === 'name';
        const nameBlock = nameEditing
            ? `<div class="pf-name-edit">
                   <input class="pf-input pf-input-lg" id="pf-input" value="${esc(displayName())}" placeholder="姓名" maxlength="16">
                   <div class="pf-name-btns">
                       <button class="pf-cancel" data-cancel="1">取消</button>
                       <button class="pf-ok-wide" data-ok="1">保存</button>
                   </div>
               </div>`
            : `<button class="pf-name" id="pf-name-btn">${esc(displayName())}<i class="fas fa-pen"></i></button>`;

        const rows = data.fields.map(rowHTML).join('');

        const addBlock = editField === 'add'
            ? `<div class="pf-new">
                   <input class="pf-input" id="pf-new-k" placeholder="名称，比如 身高" maxlength="12">
                   <input class="pf-input" id="pf-new-v" placeholder="内容，比如 185" maxlength="40">
                   <div class="pf-new-btns">
                       <button class="pf-cancel" data-cancel="1">取消</button>
                       <button class="pf-ok" data-new-ok="1">加上</button>
                   </div>
               </div>`
            : `<button class="pf-add" id="pf-add"><i class="fas fa-plus"></i>加一条</button>`;

        return `<div class="pf-cols">
            <div class="pf-left">
                ${nameBlock}
                <div class="pf-rows">${rows}</div>
                <div class="pf-foot">
                    <button class="pf-minus${delMode ? ' is-on' : ''}" id="pf-minus" title="${delMode ? '退出删除' : '删条目'}"><i class="fas fa-minus"></i></button>
                    ${addBlock}
                </div>
            </div>
            <div class="pf-right">
                <button class="pf-photo" id="pf-photo">
                    <img id="pf-photo-img" alt="">
                    <span class="pf-photo-empty" id="pf-photo-empty"><i class="fas fa-image"></i></span>
                </button>
                <button class="pf-bg" id="pf-bg"><i class="fas fa-layer-group"></i>换纸</button>
            </div>
        </div>`;
    }

    function applyPhoto() {
        const img = document.getElementById('pf-photo-img');
        const empty = document.getElementById('pf-photo-empty');
        if (!img || !empty) return;
        if (data.photo) {
            img.src = data.photo;
            img.style.display = 'block';
            empty.style.display = 'none';
        } else {
            img.removeAttribute('src');
            img.style.display = 'none';
            empty.style.display = 'flex';
        }
    }

    function applyBg() {
        const card = mask && mask.querySelector('.pf-card');
        if (!card) return;
        if (data.bg) {
            card.classList.add('has-bg');
            card.style.backgroundImage = `url("${data.bg}")`;
        } else {
            card.classList.remove('has-bg');
            card.style.backgroundImage = '';
        }
    }

    function render() {
        if (!mask) return;
        const body = mask.querySelector('#pf-body');
        if (body) body.innerHTML = bodyHTML();
        applyPhoto();
        applyBg();

        const box = mask.querySelector('#pf-input');
        if (box) {
            box.focus();
            try { box.setSelectionRange(box.value.length, box.value.length); } catch (e) { }
        }
        const k = mask.querySelector('#pf-new-k');
        if (k) k.focus();
    }

    function commitName(val) {
        const v = String(val == null ? '' : val).trim();
        if (!v) { showNotification('名字不能空着', 'warning', 1800); return; }
        data.name = v;
        try { if (typeof settings !== 'undefined') settings.partnerName = v; } catch (e) { }
        try { if (typeof throttledSaveData === 'function') throttledSaveData(); } catch (e) { }
        try { if (typeof updateUI === 'function') updateUI(); } catch (e) { }
        save();
        editField = null;
        render();
        showNotification('改好了', 'success', 1500);
    }

    function commitField(idx, val) {
        const f = data.fields[idx];
        if (!f) { editField = null; render(); return; }
        f.v = String(val == null ? '' : val).trim();
        save();
        editField = null;
        render();
        showNotification('改好了', 'success', 1500);
    }

    function addField(k, v) {
        const key = String(k || '').trim();
        const val = String(v || '').trim();
        if (!key) { showNotification('先给这条起个名字', 'warning', 1800); return; }
        if (data.fields.some(f => f.k === key)) {
            showNotification('已经有这一条了', 'warning', 1800);
            return;
        }
        data.fields.push({ k: key.slice(0, 12), v: val.slice(0, 40), custom: 1 });
        save();
        editField = null;
        render();
        showNotification('加上了', 'success', 1500);
    }

    function removeField(idx) {
        const f = data.fields[idx];
        if (!f) return;
        data.fields.splice(idx, 1);
        save();
        editField = null;
        render();
        showNotification('删掉了', 'success', 1400);
    }

    /* ---------- 外壳 ---------- */
    function build() {
        if (mask) return mask;
        mask = document.createElement('div');
        mask.className = 'pf-mask';
        mask.innerHTML = `
            <div class="pf-card">
                <div class="pf-head">
                    <div><b>他的档案</b><span>写着他的一页纸</span></div>
                    <div class="cx-head-act">
                        <button class="cx-dots-btn" data-owner-dots="1" title="换一个梦角"><i class="fas fa-ellipsis"></i></button>
                        <button class="pf-x" id="pf-x"><i class="fas fa-xmark"></i></button>
                    </div>
                </div>
                <div id="pf-body"></div>
                <input type="file" accept="image/*" id="pf-file" style="display:none">
                <input type="file" accept="image/*" id="pf-bgfile" style="display:none">
            </div>`;
        document.body.appendChild(mask);

        mask.addEventListener('click', (e) => {
            if (e.target === mask) { close(); return; }
            if (e.target.closest('#pf-x')) { close(); return; }

            if (e.target.closest('[data-ok]')) {
                const input = mask.querySelector('#pf-input');
                const val = input ? input.value : '';
                if (editField === 'name') commitName(val);
                else if (typeof editField === 'number') commitField(editField, val);
                return;
            }
            if (e.target.closest('[data-new-ok]')) {
                const k = mask.querySelector('#pf-new-k');
                const v = mask.querySelector('#pf-new-v');
                addField(k ? k.value : '', v ? v.value : '');
                return;
            }
            if (e.target.closest('[data-cancel]')) { editField = null; render(); return; }

            if (e.target.closest('#pf-minus')) {
                editField = null;
                delMode = !delMode;
                render();
                showNotification(delMode ? '点哪条就删哪条' : '不改了', 'info', 1600);
                return;
            }

            const row = e.target.closest('.pf-row');
            if (row && delMode && !row.classList.contains('is-editing')) {
                removeField(Number(row.dataset.idx));
                return;
            }
            if (row && !row.classList.contains('is-editing')) {
                delMode = false;
                editField = Number(row.dataset.idx);
                render();
                return;
            }
            if (e.target.closest('#pf-name-btn')) { delMode = false; editField = 'name'; render(); return; }
            if (e.target.closest('#pf-add')) { delMode = false; editField = 'add'; render(); return; }
            if (e.target.closest('#pf-photo')) {
                const input = document.getElementById('pf-file');
                input.value = '';
                input.click();
                return;
            }
            if (e.target.closest('#pf-bg')) {
                const input = document.getElementById('pf-bgfile');
                input.value = '';
                input.click();
            }
        });

        mask.addEventListener('keydown', (e) => {
            const editing = mask.querySelector('#pf-input, #pf-new-k, #pf-new-v');
            if (e.key === 'Enter' && editing && !e.isComposing) {
                e.preventDefault();
                if (editField === 'add') {
                    const k = mask.querySelector('#pf-new-k');
                    const v = mask.querySelector('#pf-new-v');
                    addField(k ? k.value : '', v ? v.value : '');
                } else {
                    const input = mask.querySelector('#pf-input');
                    const val = input ? input.value : '';
                    if (editField === 'name') commitName(val);
                    else if (typeof editField === 'number') commitField(editField, val);
                }
            } else if (e.key === 'Escape') {
                if (editField !== null) { editField = null; render(); }
                else close();
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            if (!mask || !mask.classList.contains('is-on')) return;
            if (mask.contains(e.target)) return;   // 正在输入框里，交给上面的处理
            close();
        });

        const photoInput = mask.querySelector('#pf-file');
        photoInput.addEventListener('change', async (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            if (!/^image\//.test(file.type)) {
                showNotification('请选择图片文件', 'warning', 2000);
                return;
            }
            try {
                const src = await compressPhoto(file);
                data.photo = src;
                applyPhoto();
                writeImg('partnerPhoto', src)
                    .then(() => showNotification('照片换好了', 'success', 1600))
                    .catch(() => showNotification('这张图没存下，换一张试试', 'warning', 2200));
            } catch (err) {
                showNotification('这张图片读不出来', 'warning', 2200);
            }
        });

        const bgInput = mask.querySelector('#pf-bgfile');
        bgInput.addEventListener('change', async (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            if (!/^image\//.test(file.type)) {
                showNotification('请选择图片文件', 'warning', 2000);
                return;
            }
            try {
                const src = await compressBg(file);
                data.bg = src;
                applyBg();
                writeImg('partnerPaper', src)
                    .then(() => showNotification('纸换了', 'success', 1600))
                    .catch(() => showNotification('这张图没存下，换一张试试', 'warning', 2200));
            } catch (err) {
                showNotification('这张图片读不出来', 'warning', 2200);
            }
        });

        return mask;
    }

    function open() {
        load();
        editField = null;
        delMode = false;
        build();
        mask.classList.add('is-on');
        render();

        readImgs().then(() => {
            const lg = data._legacy || {};
            const jobs = [];
            if (lg.photo && !data.photo) { data.photo = lg.photo; jobs.push(writeImg('partnerPhoto', lg.photo)); }
            if (lg.bg && !data.bg) { data.bg = lg.bg; jobs.push(writeImg('partnerPaper', lg.bg)); }
            applyPhoto();
            applyBg();
            data._legacy = {};
            if (jobs.length) {
                // 老存档的图搬进 IndexedDB 后，localStorage 里那份就删掉
                Promise.all(jobs).then(() => save()).catch(() => { });
            }
        });
    }

    function close() {
        if (!mask) return;
        editField = null;
        delMode = false;
        mask.classList.remove('is-on');
    }

    window.PartnerProfile = { open: open, close: close };
})();
