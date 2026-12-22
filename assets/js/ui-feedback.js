/* ===== 中考复习：统一交互反馈（Toast / 确认框 / 安全存储） =====
 * 供 index.html 与 whiteboard.html 共用；不依赖任何框架。
 */
(function (global) {
    'use strict';

    var toastTimer = null;

    function toast(message, kind, duration) {
        kind = kind || 'info';
        duration = duration || 2600;
        var box = document.getElementById('zkToast');
        if (!box) {
            box = document.createElement('div');
            box.id = 'zkToast';
            box.className = 'zk-toast';
            box.setAttribute('role', 'status');
            box.setAttribute('aria-live', 'polite');
            document.body.appendChild(box);
        }
        box.className = 'zk-toast zk-toast-' + kind + ' show';
        box.textContent = message;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { box.classList.remove('show'); }, duration);
    }

    var storageWarned = false;
    function setItem(key, value) {
        try { localStorage.setItem(key, value); return true; }
        catch (e) {
            if (!storageWarned) {
                storageWarned = true;
                toast('本地存储空间不足，本次进度可能无法保存，建议清理浏览器存储。', 'warn', 6000);
            }
            return false;
        }
    }

    var confirmResolve = null;
    function confirmBox(message, title, danger) {
        return new Promise(function (resolve) {
            var mask = document.getElementById('zkConfirmMask');
            if (!mask) {
                mask = document.createElement('div');
                mask.id = 'zkConfirmMask';
                mask.className = 'zk-modal-mask';
                mask.innerHTML = '<div class="zk-modal" role="alertdialog" aria-modal="true">' +
                    '<div class="zk-modal-title"></div><div class="zk-modal-body"></div>' +
                    '<div class="zk-modal-actions">' +
                    '<button type="button" class="zk-modal-btn" data-act="cancel">取消</button>' +
                    '<button type="button" class="zk-modal-btn danger" data-act="ok">确定</button>' +
                    '</div></div>';
                document.body.appendChild(mask);
                mask.addEventListener('click', function (e) {
                    var act = e.target && e.target.dataset ? e.target.dataset.act : null;
                    if (e.target === mask || act === 'cancel' || act === 'ok') close(act === 'ok');
                });
                document.addEventListener('keydown', function (e) {
                    if (mask.classList.contains('show') && e.key === 'Escape') close(false);
                });
            }
            function close(result) {
                mask.classList.remove('show');
                if (confirmResolve) {
                    var r = confirmResolve;
                    confirmResolve = null;
                    r(result);
                }
            }
            // 并发调用保护：若上一个确认框尚未关闭，先按「取消」结束，避免其 Promise 永远挂起
            if (confirmResolve) {
                var prev = confirmResolve;
                confirmResolve = null;
                prev(false);
            }
            confirmResolve = resolve;
            mask.querySelector('.zk-modal-title').textContent = title || '请确认';
            mask.querySelector('.zk-modal-body').textContent = message || '';
            var okBtn = mask.querySelector('[data-act="ok"]');
            okBtn.classList.toggle('danger', !!danger);
            requestAnimationFrame(function () { mask.classList.add('show'); okBtn.focus(); });
        });
    }

    /* 多选项弹窗：返回 Promise，resolve 用户所选 value（关闭/取消为 null）
     * options: [{ label, value, primary }] */
    function chooseBox(title, message, options) {
        return new Promise(function (resolve) {
            var mask = document.createElement('div');
            mask.className = 'zk-modal-mask';
            mask.innerHTML = '<div class="zk-modal" role="dialog" aria-modal="true">' +
                '<div class="zk-modal-title"></div><div class="zk-modal-body"></div>' +
                '<div class="zk-modal-actions"></div></div>';
            document.body.appendChild(mask);
            mask.querySelector('.zk-modal-title').textContent = title || '请选择';
            mask.querySelector('.zk-modal-body').textContent = message || '';
            var actions = mask.querySelector('.zk-modal-actions');
            var settled = false;
            function onKey(e) { if (e.key === 'Escape') close(null); }
            function close(value) {
                if (settled) return;
                settled = true;
                document.removeEventListener('keydown', onKey);
                mask.classList.remove('show');
                setTimeout(function () { if (mask.parentNode) mask.parentNode.removeChild(mask); }, 220);
                resolve(value);
            }
            (options || []).forEach(function (o) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'zk-modal-btn' + (o.primary ? ' primary' : '');
                b.textContent = o.label;
                b.addEventListener('click', function () { close(o.value); });
                actions.appendChild(b);
            });
            mask.addEventListener('click', function (e) { if (e.target === mask) close(null); });
            document.addEventListener('keydown', onKey);
            requestAnimationFrame(function () {
                mask.classList.add('show');
                if (actions.firstChild) actions.firstChild.focus();
            });
        });
    }

    /* 富文本内容弹窗：用于知识点详情等较长内容的查看
     * html 可为 HTML 字符串或 DOM 节点；返回 close 函数 */
    function panel(title, html, opts) {
        opts = opts || {};
        var mask = document.createElement('div');
        mask.className = 'zk-panel-mask';
        mask.innerHTML = '<div class="zk-panel" role="dialog" aria-modal="true">' +
            '<div class="zk-panel-head"><h3 class="zk-panel-title"></h3>' +
            '<button type="button" class="zk-panel-close" aria-label="关闭">×</button></div>' +
            '<div class="zk-panel-body"></div>' +
            '<div class="zk-panel-foot"><span class="zk-panel-tip"></span>' +
            '<button type="button" class="zk-modal-btn primary" data-act="close">关闭</button></div></div>';
        document.body.appendChild(mask);
        mask.setAttribute('aria-label', title || '详情');
        mask.querySelector('.zk-panel-title').textContent = title || '详情';
        var body = mask.querySelector('.zk-panel-body');
        if (typeof html === 'string') body.innerHTML = html;
        else if (html && html.nodeType) body.appendChild(html);
        mask.querySelector('.zk-panel-tip').textContent = opts.tip || '';

        function onKey(e) { if (e.key === 'Escape') close(); }
        var panelClosed = false;
        function close() {
            if (panelClosed) return;
            panelClosed = true;
            document.removeEventListener('keydown', onKey);
            mask.classList.remove('show');
            setTimeout(function () { if (mask.parentNode) mask.parentNode.removeChild(mask); }, 220);
        }
        mask.querySelector('.zk-panel-close').addEventListener('click', close);
        mask.querySelector('[data-act="close"]').addEventListener('click', close);
        mask.addEventListener('click', function (e) { if (e.target === mask) close(); });
        document.addEventListener('keydown', onKey);
        requestAnimationFrame(function () {
            mask.classList.add('show');
            mask.querySelector('.zk-panel-close').focus();
        });
        return close;
    }

    global.zkToast = toast;
    global.zkSetItem = setItem;
    global.zkConfirm = confirmBox;
    global.zkChoose = chooseBox;
    global.zkPanel = panel;
})(window);
