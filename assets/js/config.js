/* ============================================================
 * config.js — 资源地址配置（路线 A · GitHub Pages 多仓库版）
 *
 * 资料清单 assets/data/materials.js 中，每条资料可带 repo 字段
 * （bank-01 ~ bank-05），表示该文件存放在哪个资源仓库的根目录下，
 * path 为该仓库内的相对路径；不带 repo 时按单仓库布局从本站
 * static/download/ 读取（兼容旧版单仓库部署）。
 *
 * 默认使用相对地址 ../<repo>/：
 *   - 本地把多仓库根目录（bank-index / bank-01 ~ bank-05）用
 *     python -m http.server 起服务时成立；
 *   - GitHub Pages 上 https://<用户>.github.io/bank-index/ 与
 *     https://<用户>.github.io/bank-01/ 同域同源，同样成立，
 *     且 fetch / iframe / download 均不涉及跨域。
 *
 * 如仓库改名、改用自定义域名或 CDN，只需在这里改写基地址
 * （必须以 / 结尾），其余代码无需改动。
 * ============================================================ */
(function (global) {
    'use strict';

    global.ZK_REPO_BASE = global.ZK_REPO_BASE || {
        'bank-01': '../bank-01/',
        'bank-02': '../bank-02/',
        'bank-03': '../bank-03/',
        'bank-04': '../bank-04/',
        'bank-05': '../bank-05/'
    };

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
