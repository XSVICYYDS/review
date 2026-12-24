/* ============================================================
 * geoboard-register.js — 通过 zkRegisterTool 挂载「几何画板」
 * 零侵入：首屏只加载本注册脚本（约 1 KB），样式与主模块在首次打开视图时按需加载，
 * 不增加首屏请求数与传输量。
 * ============================================================ */
(function () {
    'use strict';
    var cssLoaded = false;
    var modPromise = null;

    function loadCss() {
        if (cssLoaded) return;
        cssLoaded = true;
        var link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = new URL('assets/css/geoboard.css', document.baseURI).href;
        document.head.appendChild(link);
    }

    function ensureModule() {
        if (!modPromise) {
            var url = new URL('assets/js/geoboard/geoboard.js', document.baseURI).href;
            modPromise = import(/* webpackIgnore: true */ url);
        }
        return modPromise;
    }

    function boot() {
        var host = document.getElementById('gbHost');
        if (!host) return;
        if (host.dataset.mounted === '1') {
            // 再次进入时触发一次尺寸刷新（视图隐藏期间容器尺寸为 0）
            window.dispatchEvent(new Event('resize'));
            return;
        }
        host.dataset.mounted = '1';
        loadCss();
        ensureModule().then(function (mod) {
            var loading = host.querySelector('.gb-loading');
            if (loading) loading.remove();
            mod.mount(host, {
                toast: window.zkToast,
                confirm: window.zkConfirm,
                panel: window.zkPanel,
                inkCore: window.InkCore
            });
            // 视图刚显示时容器尺寸可能尚未稳定，补一次尺寸同步
            setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 60);
        }).catch(function (err) {
            host.innerHTML = '<div class="gb-loading">几何画板加载失败：' + (err && err.message ? err.message : '请刷新重试') + '</div>';
            if (window.zkToast) window.zkToast('几何画板加载失败，请刷新重试', 'error');
        });
    }

    if (typeof window.zkRegisterTool === 'function') {
        window.zkRegisterTool({
            id: 'geoboard',
            label: '几何画板',
            icon: 'grid',
            desc: '点线圆与约束构造、拖拽联动、动画轨道、函数图像、图片标定与推演批注',
            head: false,
            viewClass: 'view-geoboard',
            html: '<div id="gbHost" class="gb-host"><div class="gb-loading">正在加载几何画板…</div></div>',
            onShow: boot
        });
    }
})();
