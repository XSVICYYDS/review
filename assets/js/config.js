/* ============================================================
 * config.js — 资源地址配置（路线 A · GitHub Pages 多仓库版）
 *
 * 资料清单 assets/data/materials.js 中，每条资料带 repo 字段，
 * 取值为资源仓库名：Chinese / math / English / science / history，
 * 表示该文件存放在哪个仓库的根目录下；path 为该仓库内的相对路径。
 * 不带 repo 时按单仓库布局从本站 static/download/ 读取（兼容旧版）。
 *
 * 本地文件夹名与 GitHub 仓库名完全一致：
 *   前端入口 review；资源仓库 Chinese / math / English / science / history。
 * 线上地址 https://<用户>.github.io/<repo>/；本地在 bank-pages 根目录
 * 起服务时访问 http://127.0.0.1:8766/review/index.html。
 * 两种环境的资源基地址都是 ../<repo>/（同域同源，fetch / iframe /
 * download 均不跨域）。
 *
 * 仓库改名时同步修改下方 REPOS 列表；若改用自定义域名或 CDN，
 * 也可以直接给 window.ZK_REPO_BASE 赋完整地址（必须以 / 结尾）。
 * ============================================================ */
(function (global) {
    'use strict';

    var REPOS = ['Chinese', 'math', 'English', 'science', 'history'];

    function buildBase() {
        var map = {};
        REPOS.forEach(function (repo) {
            map[repo] = '../' + repo + '/';
        });
        return map;
    }

    global.ZK_REPOS = REPOS;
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
