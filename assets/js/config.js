/* ============================================================
 * config.js — 资源地址配置（路线 A · GitHub Pages 多仓库版）
 *
 * 资料清单 assets/data/materials.js 中，每条资料带 repo 字段
 * （bank-01 ~ bank-05），表示该文件存放在哪个资源仓库的根目录下，
 * path 为该仓库内的相对路径；不带 repo 时按单仓库布局从本站
 * static/download/ 读取（兼容旧版单仓库部署）。
 *
 * 关键点：GitHub Pages 项目站点的访问路径由「仓库名」决定，
 * 而不是本地文件夹名。本地文件夹叫 bank-01，推送到 GitHub 仓库
 * Chinese 后，线上地址是 https://<用户>.github.io/Chinese/，
 * 所以线上必须用仓库名拼地址。对应关系见下方 PAGES_REPO_NAME。
 *
 * 地址一律用相对路径 ../<目录>/：
 *   - 本地把多仓库根目录（bank-index / bank-01 ~ bank-05）用
 *     python -m http.server 起服务时，按本地文件夹名取同级目录；
 *   - 线上 https://<用户>.github.io/bank-index 与资源仓库同域同源，
 *     按 GitHub 仓库名取同级目录，fetch / iframe / download 均不跨域。
 *
 * 仓库改名时只需改 PAGES_REPO_NAME 一行；若改用自定义域名或 CDN，
 * 也可以直接给 window.ZK_REPO_BASE 赋完整地址（必须以 / 结尾）。
 * ============================================================ */
(function (global) {
    'use strict';

    // 本地文件夹（清单里的 repo 字段） → GitHub 仓库名（决定 Pages 路径）
    var PAGES_REPO_NAME = {
        'bank-01': 'Chinese',   // 英语课件 · 教用Word
        'bank-02': 'math',      // 英语课件 · 教用PPT
        'bank-03': 'English',   // 英语听力
        'bank-04': 'science',   // 英语试题
        'bank-05': 'history'    // 科学 / 语文 / 其他 / 根目录综合资料
    };

    function isLocalHost() {
        var h = location.hostname || '';
        return location.protocol === 'file:' || h === '' || h === 'localhost' ||
            h === '127.0.0.1' || h === '[::1]';
    }

    function buildBase() {
        var local = isLocalHost();
        var map = {};
        Object.keys(PAGES_REPO_NAME).forEach(function (repo) {
            map[repo] = '../' + (local ? repo : PAGES_REPO_NAME[repo]) + '/';
        });
        return map;
    }

    global.ZK_PAGES_REPO_NAME = PAGES_REPO_NAME;
    global.ZK_REPO_BASE = global.ZK_REPO_BASE || buildBase();

    // 统一解析资料地址：路径按段编码，避免中文、空格、全角空格、+ 等字符 404
    global.zkMaterialHref = function (it) {
        var path = (it && (it.path || it.name)) || '';
        var enc = String(path).split('/').map(encodeURIComponent).join('/');
        var repo = it && it.repo;
        var base = repo && global.ZK_REPO_BASE ? global.ZK_REPO_BASE[repo] : '';
        if (base) return String(base).replace(/\/+$/, '') + '/' + enc;
        return 'static/download/' + enc;
    };
})(window);
