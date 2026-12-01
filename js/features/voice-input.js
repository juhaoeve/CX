/* 语音输入：点麦克风说话，识别成文字填进输入框 */
(function () {
    'use strict';

    var btn = null, rec = null, listening = false, finalText = '';

    function input() { return document.getElementById('message-input'); }

    function notify(t) {
        try {
            if (typeof showNotification === 'function') showNotification(t, 'info', 2400);
            else if (window.showNotification) window.showNotification(t, 'info', 2400);
        } catch (e) { }
    }

    function setBtn(on) {
        listening = on;
        if (!btn) return;
        btn.classList.toggle('is-rec', on);
        btn.title = on ? '正在听…（点一下停止）' : '语音输入';
    }

    function write(text) {
        var inp = input();
        if (!inp) return;
        inp.value = (finalText ? finalText : '') + text;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        try { inp.focus(); } catch (e) { }
    }

    function stop() {
        if (rec) { try { rec.stop(); } catch (e) { } }
        setBtn(false);
    }

    function start() {
        var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) { notify('这个浏览器不支持语音输入，换成 Chrome 试试'); return; }
        if (listening) { stop(); return; }

        finalText = (input() && input().value) ? input().value : '';
        if (finalText && !/\s$/.test(finalText)) finalText += ' ';

        rec = new SR();
        rec.lang = 'zh-CN';
        rec.continuous = false;
        rec.interimResults = true;

        rec.onstart = function () { setBtn(true); };

        rec.onresult = function (e) {
            var text = '';
            for (var i = e.resultIndex; i < e.results.length; i++) {
                text += e.results[i][0].transcript;
            }
            write(text);
        };

        rec.onerror = function (e) {
            setBtn(false);
            var map = {
                'not-allowed': '没有麦克风权限，去浏览器设置里允许一下',
                'service-not-allowed': '麦克风被禁止使用了',
                'no-speech': '没听清，再说一次',
                'audio-capture': '没找到麦克风'
            };
            notify(map[e.error] || '语音识别出错了');
        };

        rec.onend = function () { setBtn(false); };

        try {
            rec.start();
        } catch (e) {
            setBtn(false);
            notify('语音启动失败，再点一次试试');
        }
    }

    function bind() {
        btn = document.getElementById('voice-btn');
        if (!btn || btn.dataset.bound === '1') return;
        btn.dataset.bound = '1';
        btn.addEventListener('click', function (e) {
            e.preventDefault();
            start();
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bind);
    } else {
        bind();
    }

    setInterval(bind, 2500);

    window.VoiceInput = { start: start, stop: stop };
})();
