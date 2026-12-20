/* ============================================================
 * icons.js — 统一矢量图标系统
 * 目标：UI 控件图标全部使用内联 SVG，消除对 emoji 字体/变体选择符的依赖。
 * 用法：<svg class="ui-icon"><use href="#i-name"></use></svg>
 * 或在 JS 中：iconSvg('name', 'extra-class')
 * ============================================================ */
(function (global) {
    'use strict';

    // 每个条目为 SVG symbol 的内部内容（viewBox 统一 0 0 24 24）。
    // 采用 currentColor，颜色由 CSS 控制，深浅主题自适应。
    var SYMBOLS = {
        'book': '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v18H6.5A2.5 2.5 0 0 0 4 22.5z"/><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>',
        'edit': '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
        'palette': '<path d="M12 3a9 9 0 1 0 0 18h1.5a2.5 2.5 0 0 0 0-5H12a2 2 0 0 1 0-4h6a3 3 0 0 0 3-3 6 6 0 0 0-9-6z"/><circle cx="7.5" cy="11.5" r="1"/><circle cx="10" cy="7.5" r="1"/><circle cx="15" cy="7.5" r="1"/>',
        'search': '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
        'flask': '<path d="M9 3h6M10 3v7L4.5 19a2 2 0 0 0 1.7 3h11.6a2 2 0 0 0 1.7-3L14 10V3"/><path d="M7.5 15h9"/>',
        'close': '<path d="M18 6L6 18M6 6l12 12"/>',
        'target': '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
        'list': '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>',
        'shuffle': '<path d="M16 3h5v5"/><path d="M4 20L21 3"/><path d="M21 16v5h-5"/><path d="M15 15l6 6"/><path d="M4 4l5 5"/>',
        'star': '<path style="fill:currentColor;stroke:none" d="M12 2.5l2.9 6 6.6.9-4.8 4.7 1.1 6.6-5.8-3.1-5.8 3.1 1.1-6.6L2.5 9.4l6.6-.9z"/>',
        'eye': '<path d="M1.5 12S5 5 12 5s10.5 7 10.5 7-3.5 7-10.5 7S1.5 12 1.5 12z"/><circle cx="12" cy="12" r="3"/>',
        'eye-off': '<path d="M3 3l18 18"/><path d="M10.6 5.2A10.7 10.7 0 0 1 12 5c7 0 10.5 7 10.5 7a17 17 0 0 1-2.2 3.2M6.2 6.7A17 17 0 0 0 1.5 12S5 19 12 19a10.6 10.6 0 0 0 4-.7"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
        'warning': '<path d="M12 3l10 18H2z"/><path d="M12 9v5M12 17.5h.01"/>',
        'swap': '<path d="M4 7h16M14 3l4 4-4 4"/><path d="M20 17H4M10 13l-4 4 4 4"/>',
        'image': '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 16l-5-5-9 9"/>',
        'arrow-up': '<path d="M12 19V5M5 12l7-7 7 7"/>',
        'minus': '<path d="M5 12h14"/>',
        'pen': '<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
        'circle': '<circle cx="12" cy="12" r="8"/>',
        'square': '<rect x="4" y="5" width="16" height="14" rx="1"/>',
        'highlighter': '<path d="M13 3l8 8-7 7-8-8z"/><path d="M6 18l-2 3h11"/>',
        'eraser': '<path d="M8 20l-5-5a2 2 0 0 1 0-3l9-9a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3l-8 8z"/><path d="M9 9l7 7M6 20h15"/>',
        'grid': '<path d="M3 3h18v18H3z"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
        'select': '<path d="M4 3l7 17 2.2-6.8L20 11z"/>',
        'laser': '<path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/><circle cx="12" cy="12" r="3"/>',
        'undo': '<path d="M3 8h11a5 5 0 0 1 0 10H8"/><path d="M7 4L3 8l4 4"/>',
        'redo': '<path d="M21 8H10a5 5 0 0 0 0 10h6"/><path d="M17 4l4 4-4 4"/>',
        'trash': '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/><path d="M10 11v6M14 11v6"/>',
        'note': '<path d="M5 3h14v18H5z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
        'function': '<text x="12" y="17" text-anchor="middle" font-size="12" font-family="serif" font-style="italic" style="fill:currentColor;stroke:none">ƒ(x)</text>',
        'upload': '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
        'download': '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
        'arrow-left': '<path d="M20 12H4M11 19l-7-7 7-7"/>',
        'arrow-right': '<path d="M4 12h16M13 5l7 7-7 7"/>',
        'check': '<path d="M4 12l5 5L20 6"/>',
        'jump': '<path d="M5 19L19 5M9 5h10v10"/>',
        'calendar': '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
        'chevron-down': '<path d="M5 9l7 7 7-7"/>',
        'chevron-up': '<path d="M5 15l7-7 7 7"/>',
        'chevron-left': '<path d="M15 18l-6-6 6-6"/>',
        'chevron-right': '<path d="M9 18l6-6-6-6"/>',
        'lightbulb': '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 11c.6.5 1 1.2 1 2h5c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
        'music': '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
        'file': '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',
        'zoom-in': '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M8 11h6M11 8v6"/>',
        'zoom-out': '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M8 11h6"/>',
        'refresh': '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>'
    };

    // 生成 symbol 定义（注入一次）
    function buildSprite() {
        var defs = '';
        for (var name in SYMBOLS) {
            if (Object.prototype.hasOwnProperty.call(SYMBOLS, name)) {
                defs += '<symbol id="i-' + name + '" viewBox="0 0 24 24">' + SYMBOLS[name] + '</symbol>';
            }
        }
        return '<svg xmlns="http://www.w3.org/2000/svg" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true">' + defs + '</svg>';
    }

    // 生成单个图标的 HTML 片段
    function iconSvg(name, cls, title) {
        var extra = cls ? ' ' + cls : '';
        var t = title ? '<title>' + String(title).replace(/[&<>"]/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
        }) + '</title>' : '';
        return '<svg class="ui-icon' + extra + '" aria-hidden="true">' + t + '<use href="#i-' + name + '"></use></svg>';
    }

    // 注入 sprite 到 body
    function install() {
        if (document.getElementById('__icon_sprite')) return;
        var wrap = document.createElement('div');
        wrap.id = '__icon_sprite';
        wrap.innerHTML = buildSprite();
        (document.body || document.documentElement).insertBefore(wrap, (document.body || document.documentElement).firstChild);
    }

    global.Icons = { symbols: SYMBOLS, buildSprite: buildSprite, iconSvg: iconSvg, install: install };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', install);
    } else {
        install();
    }
})(window);
