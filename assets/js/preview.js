/* ============================================================
 * preview.js — 复习资料在线预览
 * 支持：PDF / 图片 / 音频 / Word(.docx) / PPT(.pptx 精简模式) / 纯文本
 * 依赖：ui-feedback.js（zkToast）、icons.js（图标 sprite）
 * 性能：解析库（JSZip / docx-preview，合计约 170 KB）仅在首次预览
 *       Word / PPT 时按需加载，不进入首屏关键路径。
 * 用法：
 *   zkPreview.canPreview(item)             → 是否支持在线预览
 *   zkPreview.open(item, list, {onDownload}) → 打开预览，list 用于上一份/下一份
 * ============================================================ */
(function (global) {
    'use strict';

    var doc = document;

    var KIND_BY_EXT = {
        pdf: 'pdf',
        jpg: 'image', jpeg: 'image', png: 'image', webp: 'image', gif: 'image', bmp: 'image', svg: 'image',
        mp3: 'audio', wav: 'audio', m4a: 'audio', ogg: 'audio', aac: 'audio', flac: 'audio',
        docx: 'docx',
        pptx: 'pptx',
        txt: 'text', md: 'text', csv: 'text', json: 'text', log: 'text'
    };
    var R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    // docx-preview 选项：忽略固定页宽/页高，让文档自适应容器宽度（移动端友好）
    var DOCX_OPTS = {
        className: 'docx',
        inWrapper: true,
        ignoreWidth: true,
        ignoreHeight: true,
        ignoreFonts: false,
        breakPages: false,
        ignoreLastRenderedPageBreak: true,
        experimental: false,
        trimXmlDeclaration: true,
        useBase64URL: true,
        renderHeaders: false,
        renderFooters: false,
        renderFootnotes: true,
        renderEndnotes: true,
        renderComments: false,
        debug: false
    };

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function icon(name) {
        return '<svg class="ui-icon" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
    }
    function materialPath(it) { return (it && (it.path || it.name)) || ''; }
    function materialHref(it) {
        // 统一由 config.js 解析：带 repo 的资料指向 ../<仓库名>/，否则回落 static/download/
        if (typeof global.zkMaterialHref === 'function') return global.zkMaterialHref(it);
        return 'static/download/' + materialPath(it).split('/').map(encodeURIComponent).join('/');
    }
    function extOf(it) {
        var m = /\.([a-z0-9]+)$/i.exec((it && (it.name || it.path)) || '');
        return m ? m[1].toLowerCase() : '';
    }
    function kindOf(it) { return KIND_BY_EXT[extOf(it)] || 'none'; }
    function canPreview(it) { return kindOf(it) !== 'none'; }
    function chipKey(it) {
        var k = kindOf(it);
        return k === 'none' ? 'other' : k;
    }
    function extLabel(it) {
        var e = extOf(it);
        return (e || 'FILE').toUpperCase().slice(0, 4);
    }
    function formatSize(bytes) {
        if (!bytes) return '';
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1048576) return Math.round(bytes / 1024) + ' KB';
        return (bytes / 1048576).toFixed(1) + ' MB';
    }
    function dirText(it) {
        return it && it.dir ? String(it.dir).split('/').join(' · ') : '';
    }

    /* ---------- 状态 ---------- */
    var st = {
        mask: null, badgeEl: null, titleEl: null, metaEl: null, bodyEl: null,
        prevBtn: null, nextBtn: null, openBtn: null, dlBtn: null, closeBtn: null, zoomBar: null,
        list: [], index: -1, token: 0, objUrls: [], abort: null, onDownload: null,
        pushed: false, lastFocus: null
    };

    /* ---------- 按需加载解析库 ---------- */
    var libPromises = {};
    function loadScript(src) {
        return new Promise(function (resolve, reject) {
            var s = doc.createElement('script');
            s.src = src;
            s.async = true;
            s.onload = function () { resolve(); };
            s.onerror = function () { if (s.parentNode) s.parentNode.removeChild(s); reject(new Error('LIB_LOAD')); };
            (doc.head || doc.documentElement).appendChild(s);
        });
    }
    function ensureZipLib() {
        if (global.JSZip) return Promise.resolve();
        if (!libPromises.zip) {
            libPromises.zip = loadScript('assets/vendor/docx-preview/jszip.min.js').then(function () {
                if (!global.JSZip) throw new Error('LIB_LOAD');
            }).catch(function (e) { delete libPromises.zip; throw e; });
        }
        return libPromises.zip;
    }
    function ensureDocxLib() {
        if (global.docx && global.docx.renderAsync && global.JSZip) return Promise.resolve();
        if (!libPromises.docx) {
            libPromises.docx = ensureZipLib().then(function () {
                if (global.docx && global.docx.renderAsync) return null;
                return loadScript('assets/vendor/docx-preview/docx-preview.min.js');
            }).then(function () {
                if (!global.docx || !global.docx.renderAsync) throw new Error('LIB_LOAD');
            }).catch(function (e) { delete libPromises.docx; throw e; });
        }
        return libPromises.docx;
    }

    /* ---------- 网络 ---------- */
    function probe(href) {
        if (!global.fetch) return Promise.resolve();
        return fetch(href, { method: 'HEAD', cache: 'no-store' }).then(function (r) {
            if (r.status === 405 || r.status === 501) return; // 服务端不支持 HEAD，交给真实请求判断
            var ct = r.headers.get('content-type') || '';
            if (!r.ok) throw new Error('HTTP ' + r.status);
            if (/text\/html/i.test(ct)) throw new Error('返回网页而非文件');
        });
    }
    function fetchWithProgress(href, token, onProgress) {
        // no-cache：每次向服务器校验（命中 304 时复用本地缓存），避免重复预览大文件时
        // 每次都完整重新下载（原先 no-store 会绕过所有缓存）。
        var opts = { cache: 'no-cache' };
        if (typeof AbortController !== 'undefined') {
            st.abort = new AbortController();
            opts.signal = st.abort.signal;
        }
        return fetch(href, opts).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            var ct = r.headers.get('content-type') || '';
            if (/text\/html/i.test(ct)) throw new Error('返回网页而非文件');
            var total = parseInt(r.headers.get('content-length') || '0', 10) || 0;
            if (!r.body || !r.body.getReader) {
                return r.blob().then(function (b) {
                    if (onProgress) onProgress(b.size, b.size || total);
                    return b;
                });
            }
            var reader = r.body.getReader();
            var chunks = [];
            var loaded = 0;
            function pump() {
                return reader.read().then(function (res) {
                    if (token !== st.token) {
                        try { reader.cancel(); } catch (e) { /* ignore */ }
                        throw new Error('已取消');
                    }
                    if (res.done) return new Blob(chunks, { type: ct || 'application/octet-stream' });
                    chunks.push(res.value);
                    loaded += res.value.length;
                    if (onProgress) onProgress(loaded, total);
                    return pump();
                });
            }
            return pump();
        });
    }

    /* ---------- 加载 / 失败视图 ---------- */
    function showLoading(text, it) {
        var big = it && it.size > 12 * 1048576;
        st.bodyEl.className = 'pv-body';
        st.bodyEl.innerHTML =
            '<div class="pv-loading">' +
                '<span class="pv-spinner" aria-hidden="true"></span>' +
                '<b class="pv-loading-text">' + esc(text) + '</b>' +
                '<small class="pv-loading-sub">' + (big ? '文件较大（' + esc(formatSize(it.size)) + '），加载可能需要一些时间' : '') + '</small>' +
                '<div class="pv-progress"><i></i></div>' +
            '</div>';
        return st.bodyEl.querySelector('.pv-loading');
    }
    function setLoadingText(text) {
        var el = st.bodyEl.querySelector('.pv-loading-text');
        if (el) el.textContent = text;
    }
    function updateProgress(loaded, total) {
        var bar = st.bodyEl.querySelector('.pv-progress');
        if (!bar) return;
        var fill = bar.querySelector('i');
        var sub = st.bodyEl.querySelector('.pv-loading-sub');
        if (total > 0) {
            var pct = Math.max(0, Math.min(100, Math.round(loaded / total * 100)));
            bar.classList.remove('indeterminate');
            fill.style.width = pct + '%';
            if (sub) sub.textContent = '正在加载 ' + pct + '%（' + formatSize(loaded) + ' / ' + formatSize(total) + '）';
        } else {
            bar.classList.add('indeterminate');
            if (sub) sub.textContent = '已加载 ' + formatSize(loaded);
        }
    }
    function friendlyError(err, kind) {
        var msg = (err && err.message) || '';
        if (/LIB_LOAD/.test(msg)) return '预览组件加载失败，请检查网络连接后点击「重试」。';
        if (/HTTP 404/.test(msg)) return '服务器上找不到该文件（HTTP 404），可能尚未随站点一起部署。';
        if (/返回网页/.test(msg)) return '服务器返回的是网页而不是文件，资源路径可能不正确。';
        if (/HTTP 5\d\d/.test(msg)) return '服务器暂时不可用（' + msg + '），请稍后重试。';
        if (/HTTP /.test(msg)) return '文件请求失败（' + msg + '）。';
        if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return '网络连接失败，请检查网络后重试。';
        if (/已取消/.test(msg)) return '加载已取消。';
        if (kind === 'docx') return 'Word 文档解析失败，可能已损坏、被加密或包含不受支持的格式；可下载后用 Word / WPS 打开。';
        if (kind === 'pptx') return 'PPT 解析失败，可能已损坏、被加密或包含不受支持的格式；可下载后用 PowerPoint / WPS 打开。';
        if (kind === 'pdf') return 'PDF 无法打开，可能文件已损坏；可下载后查看。';
        if (kind === 'image') return '图片加载失败，可能文件已损坏；可下载后查看。';
        if (kind === 'audio') return '音频无法播放，可能文件不存在或浏览器不支持该编码；可下载后播放。';
        return msg || '未知错误';
    }
    function showFail(err, it, kind) {
        st.bodyEl.className = 'pv-body';
        st.bodyEl.innerHTML =
            '<div class="pv-fail">' +
                '<span class="pv-fail-icon">' + icon('warning') + '</span>' +
                '<b>无法预览该文件</b>' +
                '<p>' + esc(friendlyError(err, kind)) + '</p>' +
                '<div class="pv-fail-acts">' +
                    '<button type="button" class="pv-btn" data-act="retry">' + icon('refresh') + '<span>重试</span></button>' +
                    '<button type="button" class="pv-btn primary" data-act="download">' + icon('download') + '<span>下载文件</span></button>' +
                '</div>' +
            '</div>';
        var retry = st.bodyEl.querySelector('[data-act="retry"]');
        var dl = st.bodyEl.querySelector('[data-act="download"]');
        if (retry) retry.addEventListener('click', function () { showAt(st.index); });
        if (dl) dl.addEventListener('click', function () { downloadCurrent(); });
    }
    function showUnsupported(it) {
        st.bodyEl.className = 'pv-body';
        var ext = extOf(it).toUpperCase() || '该';
        st.bodyEl.innerHTML =
            '<div class="pv-fail">' +
                '<span class="pv-fail-icon pv-fail-icon-info">' + icon('file') + '</span>' +
                '<b>' + esc(ext) + ' 格式暂不支持在线预览</b>' +
                '<p>字体文件、压缩包等格式需要下载后在本地打开。<br>支持在线预览的格式：PDF、Word(.docx)、PPT(.pptx)、图片、音频、纯文本。</p>' +
                '<div class="pv-fail-acts">' +
                    '<button type="button" class="pv-btn primary" data-act="download">' + icon('download') + '<span>下载文件</span></button>' +
                '</div>' +
            '</div>';
        var dl = st.bodyEl.querySelector('[data-act="download"]');
        if (dl) dl.addEventListener('click', function () { downloadCurrent(); });
    }

    /* ---------- 各格式渲染 ---------- */
    function renderKind(it, kind, href, token) {
        var body = st.bodyEl;
        body.className = 'pv-body pv-body-' + kind;

        if (kind === 'none') { showUnsupported(it); return; }

        if (kind === 'pdf') {
            showLoading('正在打开 PDF…', it);
            probe(href).then(function () {
                if (token !== st.token) return;
                body.innerHTML = '';
                body.className = 'pv-body pv-body-pdf';
                if (global.matchMedia && global.matchMedia('(max-width: 720px)').matches) {
                    var note = doc.createElement('div');
                    note.className = 'pv-note';
                    note.textContent = '若下方未显示 PDF，请点右上角「新窗口」打开，或下载后查看。';
                    body.appendChild(note);
                }
                var frame = doc.createElement('iframe');
                frame.className = 'pv-pdf';
                frame.title = (it.name || 'PDF') + ' 预览';
                frame.src = href + '#view=FitH&navpanes=0';
                body.appendChild(frame);
            }).catch(function (e) {
                if (token === st.token) showFail(e, it, kind);
            });
            return;
        }

        if (kind === 'image') {
            body.innerHTML = '<div class="pv-image"><span class="pv-spinner pv-img-spinner" aria-hidden="true"></span><img class="pv-img" alt="' + esc(it.name || '') + '"></div>' +
                '<div class="pv-zoombar">' +
                    '<button type="button" class="pv-btn icon" data-zoom="out" title="缩小" aria-label="缩小">' + icon('zoom-out') + '</button>' +
                    '<button type="button" class="pv-btn" data-zoom="fit" title="适应窗口">适应窗口</button>' +
                    '<button type="button" class="pv-btn icon" data-zoom="in" title="放大" aria-label="放大">' + icon('zoom-in') + '</button>' +
                '</div>';
            var img = body.querySelector('.pv-img');
            var imgSpinner = body.querySelector('.pv-img-spinner');
            img.addEventListener('load', function () {
                if (token !== st.token) return;
                if (imgSpinner && imgSpinner.parentNode) imgSpinner.parentNode.removeChild(imgSpinner);
                body.classList.remove('pv-body-loading');
            });
            img.addEventListener('error', function () {
                if (token === st.token) showFail(new Error('图片加载失败'), it, kind);
            });
            img.src = href;
            return;
        }

        if (kind === 'audio') {
            body.innerHTML =
                '<div class="pv-audio">' +
                    '<div class="pv-audio-art">' + icon('music') + '</div>' +
                    '<div class="pv-audio-name">' + esc(it.name || '') + '</div>' +
                    '<audio controls preload="metadata" src="' + esc(href) + '"></audio>' +
                    '<p class="pv-tip">可直接播放；也可点右上角「下载」保存到本地。</p>' +
                '</div>';
            var audio = body.querySelector('audio');
            audio.addEventListener('error', function () {
                if (token === st.token) showFail(new Error('音频无法播放'), it, kind);
            });
            return;
        }

        if (kind === 'text') {
            showLoading('正在读取文本…', it);
            fetchWithProgress(href, token, null).then(function (blob) {
                if (token !== st.token) return;
                return blob.text();
            }).then(function (text) {
                if (token !== st.token || typeof text !== 'string') return;
                if (text.length > 300000) text = text.slice(0, 300000) + '\n\n……（内容过长，仅预览前 300000 个字符，完整内容请下载查看）';
                body.className = 'pv-body pv-body-text';
                body.innerHTML = '<div class="pv-text"><pre>' + esc(text) + '</pre></div>';
                body.scrollTop = 0;
            }).catch(function (e) {
                if (token === st.token) showFail(e, it, kind);
            });
            return;
        }

        if (kind === 'docx') {
            var loading = showLoading('正在加载 Word 文档…', it);
            var holder = null;
            ensureDocxLib().then(function () {
                if (token !== st.token) return null;
                return fetchWithProgress(href, token, updateProgress);
            }).then(function (blob) {
                if (!blob || token !== st.token) return null;
                setLoadingText('正在排版渲染…');
                var bar = loading && loading.querySelector('.pv-progress');
                if (bar) bar.classList.add('indeterminate');
                holder = doc.createElement('div');
                holder.className = 'pv-doc';
                body.innerHTML = '';
                body.className = 'pv-body pv-body-docx';
                body.appendChild(holder);
                return global.docx.renderAsync(blob, holder, null, DOCX_OPTS);
            }).then(function () {
                if (!holder || token !== st.token) return;
                if (!holder.textContent.trim() && !holder.querySelector('img')) {
                    throw new Error('EMPTY_DOC');
                }
                body.scrollTop = 0;
            }).catch(function (e) {
                if (token !== st.token) return;
                if (e && e.message === 'EMPTY_DOC') {
                    showFail(new Error('文档内容为空或格式不受支持'), it, kind);
                } else {
                    showFail(e, it, kind);
                }
            });
            return;
        }

        if (kind === 'pptx') {
            var pptLoading = showLoading('正在加载 PPT 演示文稿…', it);
            ensureZipLib().then(function () {
                if (token !== st.token) return null;
                return fetchWithProgress(href, token, updateProgress);
            }).then(function (blob) {
                if (!blob || token !== st.token) return null;
                setLoadingText('正在解析幻灯片…');
                var bar = pptLoading && pptLoading.querySelector('.pv-progress');
                if (bar) bar.classList.add('indeterminate');
                return parsePptx(blob, token, function (done, total) {
                    if (token === st.token) setLoadingText('正在解析幻灯片 ' + done + ' / ' + total + '…');
                });
            }).then(function (parsed) {
                if (!parsed || token !== st.token) return null;
                return buildPptxDom(parsed, token);
            }).then(function (host) {
                if (!host || token !== st.token) return;
                body.innerHTML = '';
                body.className = 'pv-body pv-body-pptx';
                body.appendChild(host);
                body.scrollTop = 0;
            }).catch(function (e) {
                if (token === st.token) showFail(e, it, kind);
            });
            return;
        }
    }

    /* ---------- 图片缩放 ---------- */
    function zoomImage(factor) {
        var img = st.bodyEl.querySelector('.pv-img');
        var wrap = st.bodyEl.querySelector('.pv-image');
        if (!img || !wrap || !img.naturalWidth) return;
        if (!factor) {
            img.style.width = '';
            wrap.classList.remove('zoomed');
            return;
        }
        var cur = img.getBoundingClientRect().width || img.naturalWidth;
        var next = Math.max(80, Math.min(cur * factor, img.naturalWidth * 3));
        img.style.width = next + 'px';
        wrap.classList.add('zoomed');
    }

    /* ---------- PPTX 精简解析 ---------- */
    function byLocalName(root, name) {
        // 优先用命名空间无关查询（浏览器原生 C 实现），比逐个遍历 getElementsByTagName('*') 快得多；
        // PPTX 解析时会对每个形状反复查找子节点，旧实现大文件下呈 O(n²)。
        if (root.getElementsByTagNameNS) {
            return Array.prototype.slice.call(root.getElementsByTagNameNS('*', name));
        }
        var all = root.getElementsByTagName('*');
        var out = [];
        for (var i = 0; i < all.length; i++) {
            if (all[i].localName === name) out.push(all[i]);
        }
        return out;
    }
    function joinText(el) {
        var out = '';
        (function walk(node) {
            var ch = node.childNodes;
            for (var i = 0; i < ch.length; i++) {
                var c = ch[i];
                if (c.nodeType !== 1) continue;
                var ln = c.localName;
                if (ln === 't') out += c.textContent;
                else if (ln === 'br') out += '\n';
                else if (ln === 'rPr' || ln === 'pPr' || ln === 'endParaRPr') continue;
                else walk(c);
            }
        })(el);
        return out.replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
    }
    function parseRels(xml) {
        var map = {};
        var rdoc = new DOMParser().parseFromString(xml, 'application/xml');
        var rels = byLocalName(rdoc, 'Relationship');
        for (var i = 0; i < rels.length; i++) {
            var id = rels[i].getAttribute('Id');
            var target = rels[i].getAttribute('Target');
            if (id && target) map[id] = target;
        }
        return map;
    }
    function resolvePart(baseDir, target) {
        var t = String(target || '');
        if (!t || /^[a-z]+:/i.test(t)) return '';
        var parts = (t.charAt(0) === '/' ? t.slice(1) : baseDir + '/' + t).split('/');
        var out = [];
        for (var i = 0; i < parts.length; i++) {
            var seg = parts[i];
            if (!seg || seg === '.') continue;
            if (seg === '..') out.pop();
            else out.push(seg);
        }
        return out.join('/');
    }
    function parseSlide(zip, n) {
        var slidePath = 'ppt/slides/slide' + n + '.xml';
        var relsPath = 'ppt/slides/_rels/slide' + n + '.xml.rels';
        var slideFile = zip.file(slidePath);
        if (!slideFile) return Promise.resolve({ n: n, blocks: [] });
        var relsPromise = zip.file(relsPath) ? zip.file(relsPath).async('string').then(parseRels) : Promise.resolve({});
        return Promise.all([slideFile.async('string'), relsPromise]).then(function (res) {
            var sdoc = new DOMParser().parseFromString(res[0], 'application/xml');
            var rels = res[1];
            var all = sdoc.getElementsByTagName('*');
            var blocks = [];
            for (var i = 0; i < all.length; i++) {
                var el = all[i];
                var ln = el.localName;
                if (ln === 'pic') {
                    var blip = byLocalName(el, 'blip')[0];
                    if (!blip) continue;
                    var rid = blip.getAttributeNS(R_NS, 'embed') || blip.getAttribute('r:embed');
                    var target = rid && rels[rid];
                    if (!target) continue;
                    var part = resolvePart('ppt/slides', target);
                    if (part && zip.file(part)) blocks.push({ type: 'img', path: part });
                } else if (ln === 'graphicFrame') {
                    var rows = [];
                    var trs = byLocalName(el, 'tr');
                    for (var r = 0; r < trs.length; r++) {
                        var cells = byLocalName(trs[r], 'tc');
                        var row = [];
                        for (var c = 0; c < cells.length; c++) {
                            var txt = joinText(cells[c]);
                            if (txt) row.push(txt);
                        }
                        if (row.length) rows.push(row.join(' | '));
                    }
                    if (rows.length) blocks.push({ type: 'text', lines: rows });
                } else if (ln === 'sp') {
                    var lines = [];
                    var ps = byLocalName(el, 'p');
                    for (var p = 0; p < ps.length; p++) {
                        var line = joinText(ps[p]);
                        if (line) lines.push(line);
                    }
                    if (lines.length) blocks.push({ type: 'text', lines: lines });
                }
            }
            return { n: n, blocks: blocks };
        });
    }
    function parsePptx(blob, token, onProgress) {
        return global.JSZip.loadAsync(blob).then(function (zip) {
            var files = [];
            zip.forEach(function (path, f) {
                var m = /^ppt\/slides\/slide(\d+)\.xml$/.exec(path);
                if (m && !f.dir) files.push({ path: path, n: parseInt(m[1], 10) });
            });
            files.sort(function (a, b) { return a.n - b.n; });
            if (!files.length) throw new Error('PPT_EMPTY');
            var slides = [];
            var chain = Promise.resolve();
            files.forEach(function (f, idx) {
                chain = chain.then(function () {
                    if (token !== st.token) throw new Error('已取消');
                    if (onProgress) onProgress(idx + 1, files.length);
                    return parseSlide(zip, f.n).then(function (s) { slides.push(s); });
                });
            });
            return chain.then(function () { return { slides: slides, zip: zip }; });
        });
    }
    function buildPptxDom(parsed, token) {
        var host = doc.createElement('div');
        host.className = 'pv-pptx';
        var note = doc.createElement('div');
        note.className = 'pv-note';
        note.textContent = 'PPT 在线预览为精简模式：按页展示文字与图片；版式、动画、图表等请下载后用 PowerPoint / WPS 查看。';
        host.appendChild(note);
        var total = parsed.slides.length;
        var chain = Promise.resolve();
        parsed.slides.forEach(function (s, idx) {
            chain = chain.then(function () {
                if (token !== st.token) throw new Error('已取消');
                var sec = doc.createElement('section');
                sec.className = 'pptx-slide';
                var head = doc.createElement('div');
                head.className = 'pptx-slide-head';
                head.innerHTML = '<span>第 ' + (idx + 1) + ' 页</span><span>共 ' + total + ' 页</span>';
                sec.appendChild(head);
                var bodyEl = doc.createElement('div');
                bodyEl.className = 'pptx-slide-body';
                var jobs = [];
                s.blocks.forEach(function (b) {
                    if (b.type === 'img') {
                        var pic = doc.createElement('div');
                        pic.className = 'pptx-pic';
                        var img = doc.createElement('img');
                        img.alt = '';
                        img.loading = 'lazy';
                        pic.appendChild(img);
                        bodyEl.appendChild(pic);
                        jobs.push(parsed.zip.file(b.path).async('blob').then(function (blob) {
                            if (token !== st.token) return;
                            var url = URL.createObjectURL(blob);
                            st.objUrls.push(url);
                            img.src = url;
                        }));
                    } else {
                        var p = doc.createElement('p');
                        p.textContent = b.lines.join('\n');
                        bodyEl.appendChild(p);
                    }
                });
                if (!s.blocks.length) {
                    var empty = doc.createElement('p');
                    empty.className = 'pptx-empty';
                    empty.textContent = '（本页无文字与图片内容，可能为纯图形或图表）';
                    bodyEl.appendChild(empty);
                }
                sec.appendChild(bodyEl);
                host.appendChild(sec);
                return Promise.all(jobs);
            });
        });
        return chain.then(function () { return host; });
    }

    /* ---------- 打开 / 关闭 / 切换 ---------- */
    function revokeUrls() {
        st.objUrls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) { /* ignore */ } });
        st.objUrls = [];
    }
    function cancelPending() {
        if (st.abort) { try { st.abort.abort(); } catch (e) { /* ignore */ } st.abort = null; }
        revokeUrls();
    }
    function clearBody() {
        if (!st.bodyEl) return;
        var media = st.bodyEl.querySelectorAll('audio,video');
        for (var i = 0; i < media.length; i++) { try { media[i].pause(); } catch (e) { /* ignore */ } }
        st.bodyEl.innerHTML = '';
        st.bodyEl.className = 'pv-body';
    }
    function downloadCurrent() {
        var it = st.list[st.index];
        if (!it) return;
        if (typeof st.onDownload === 'function') { st.onDownload(it); return; }
        var a = doc.createElement('a');
        a.href = materialHref(it);
        a.setAttribute('download', it.name || materialPath(it));
        a.style.display = 'none';
        doc.body.appendChild(a);
        a.click();
        doc.body.removeChild(a);
    }
    function showAt(i) {
        if (i < 0 || i >= st.list.length) return;
        st.index = i;
        var it = st.list[i];
        var kind = kindOf(it);
        var href = materialHref(it);

        cancelPending();
        st.token++;
        var token = st.token;
        clearBody();

        st.titleEl.textContent = it.name || materialPath(it);
        st.titleEl.title = materialPath(it);
        st.badgeEl.textContent = extLabel(it);
        st.badgeEl.className = 'pv-badge dl-chip-' + chipKey(it);
        var metaCtx = [];
        if (it.group) metaCtx.push(it.group);
        if (dirText(it)) metaCtx.push(dirText(it));
        var metaHtml = '';
        if (metaCtx.length) metaHtml += '<span class="pv-meta-ctx">' + esc(metaCtx.join(' · ')) + '</span>';
        if (it.size) metaHtml += '<span>' + esc(formatSize(it.size)) + '</span>';
        metaHtml += '<span>' + (i + 1) + ' / ' + st.list.length + '</span>';
        st.metaEl.innerHTML = metaHtml;
        st.metaEl.title = metaCtx.join(' · ');
        st.prevBtn.disabled = i <= 0;
        st.nextBtn.disabled = i >= st.list.length - 1;
        st.zoomBar.hidden = kind !== 'image';
        var canNewTab = kind === 'pdf' || kind === 'image' || kind === 'audio' || kind === 'text';
        st.openBtn.hidden = !canNewTab;
        if (canNewTab) st.openBtn.href = href;

        renderKind(it, kind, href, token);
    }
    function trapFocus(e) {
        var mask = st.mask;
        if (!mask) return;
        var nodes = mask.querySelectorAll('a[href], button:not([disabled]), iframe, audio[controls], [tabindex]:not([tabindex="-1"])');
        var list = [];
        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            if (el.hidden || !el.getClientRects().length) continue; // 跳过隐藏元素（如非图片格式的缩放条）
            list.push(el);
        }
        if (!list.length) return;
        var first = list[0], last = list[list.length - 1];
        var active = doc.activeElement;
        if (e.shiftKey) {
            if (active === first || !mask.contains(active)) { e.preventDefault(); last.focus(); }
        } else if (active === last || !mask.contains(active)) {
            e.preventDefault(); first.focus();
        }
    }
    function onKeyDown(e) {
        if (e.key === 'Escape') {
            e.preventDefault();
            close();
            return;
        }
        if (e.key === 'Tab') { trapFocus(e); return; }
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        var t = e.target;
        var tag = t && t.tagName ? String(t.tagName).toUpperCase() : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'AUDIO' || tag === 'VIDEO' || (t && t.isContentEditable)) return;
        if (st.list.length < 2) return;
        if (e.key === 'ArrowLeft' && st.index > 0) { e.preventDefault(); showAt(st.index - 1); }
        if (e.key === 'ArrowRight' && st.index < st.list.length - 1) { e.preventDefault(); showAt(st.index + 1); }
    }
    function buildShell() {
        if (st.mask) return;
        var mask = doc.createElement('div');
        mask.className = 'pv-mask';
        mask.id = 'pvMask';
        mask.innerHTML =
            '<div class="pv-shell" role="dialog" aria-modal="true" aria-labelledby="pvTitle">' +
                '<header class="pv-head">' +
                    '<span class="pv-badge" id="pvBadge"></span>' +
                    '<div class="pv-info">' +
                        '<h3 class="pv-title" id="pvTitle"></h3>' +
                        '<div class="pv-meta" id="pvMeta"></div>' +
                    '</div>' +
                    '<div class="pv-actions">' +
                        '<span class="pv-zoom" id="pvZoom" hidden>' +
                            '<button type="button" class="pv-btn icon" data-zoom="out" title="缩小" aria-label="缩小">' + icon('zoom-out') + '</button>' +
                            '<button type="button" class="pv-btn" data-zoom="fit" title="适应窗口">适应</button>' +
                            '<button type="button" class="pv-btn icon" data-zoom="in" title="放大" aria-label="放大">' + icon('zoom-in') + '</button>' +
                        '</span>' +
                        '<button type="button" class="pv-btn icon" id="pvPrev" title="上一份（←）" aria-label="上一份">' + icon('chevron-left') + '</button>' +
                        '<button type="button" class="pv-btn icon" id="pvNext" title="下一份（→）" aria-label="下一份">' + icon('chevron-right') + '</button>' +
                        '<a class="pv-btn" id="pvOpen" target="_blank" rel="noopener" title="在新窗口打开">' + icon('jump') + '<span class="pv-btn-text">新窗口</span></a>' +
                        '<button type="button" class="pv-btn primary" id="pvDl" title="下载到本地">' + icon('download') + '<span>下载</span></button>' +
                        '<button type="button" class="pv-btn icon pv-close" id="pvClose" title="关闭（Esc）" aria-label="关闭">' + icon('close') + '</button>' +
                    '</div>' +
                '</header>' +
                '<div class="pv-body" id="pvBody"></div>' +
            '</div>';
        doc.body.appendChild(mask);
        st.mask = mask;
        st.badgeEl = mask.querySelector('#pvBadge');
        st.titleEl = mask.querySelector('#pvTitle');
        st.metaEl = mask.querySelector('#pvMeta');
        st.bodyEl = mask.querySelector('#pvBody');
        st.prevBtn = mask.querySelector('#pvPrev');
        st.nextBtn = mask.querySelector('#pvNext');
        st.openBtn = mask.querySelector('#pvOpen');
        st.dlBtn = mask.querySelector('#pvDl');
        st.closeBtn = mask.querySelector('#pvClose');
        st.zoomBar = mask.querySelector('#pvZoom');

        mask.addEventListener('click', function (e) {
            if (e.target === mask) { close(); return; }
            var zb = e.target.closest ? e.target.closest('[data-zoom]') : null;
            if (zb) {
                var act = zb.getAttribute('data-zoom');
                if (act === 'fit') zoomImage(0);
                else if (act === 'in') zoomImage(1.35);
                else zoomImage(1 / 1.35);
            }
        });
        st.closeBtn.addEventListener('click', function () { close(); });
        st.prevBtn.addEventListener('click', function () { showAt(st.index - 1); });
        st.nextBtn.addEventListener('click', function () { showAt(st.index + 1); });
        st.dlBtn.addEventListener('click', function () { downloadCurrent(); });
        st.bodyEl.addEventListener('click', function (e) {
            var t = e.target;
            if (!t || !t.classList || !t.classList.contains('pv-img')) return;
            var wrap = st.bodyEl.querySelector('.pv-image');
            zoomImage(wrap && wrap.classList.contains('zoomed') ? 0 : 1.8);
        });
        if (!global.__zkPreviewPopBound) {
            global.__zkPreviewPopBound = true;
            global.addEventListener('popstate', function () {
                if (st.mask && st.mask.classList.contains('show')) close(true);
            });
        }
    }

    function open(it, list, opts) {
        if (!it) return;
        opts = opts || {};
        buildShell();
        st.onDownload = opts.onDownload || null;
        st.list = (Array.isArray(list) && list.length) ? list : [it];
        st.index = -1;
        for (var i = 0; i < st.list.length; i++) {
            if (materialPath(st.list[i]) === materialPath(it)) { st.index = i; break; }
        }
        if (st.index < 0) { st.list = [it]; st.index = 0; }
        if (!st.mask.classList.contains('show')) {
            st.lastFocus = doc.activeElement;
            st.mask.classList.add('show');
            doc.body.classList.add('pv-open');
            if (!(global.history && global.history.state && global.history.state.zkPreview)) {
                try { global.history.pushState({ zkPreview: true }, ''); st.pushed = true; } catch (e) { /* ignore */ }
            }
        }
        doc.addEventListener('keydown', onKeyDown);
        showAt(st.index);
        setTimeout(function () { if (st.closeBtn) st.closeBtn.focus(); }, 40);
    }

    function close(fromPop) {
        if (!st.mask || !st.mask.classList.contains('show')) return;
        st.token++;
        cancelPending();
        clearBody();
        doc.removeEventListener('keydown', onKeyDown);
        st.mask.classList.remove('show');
        doc.body.classList.remove('pv-open');
        if (!fromPop && st.pushed && global.history && global.history.state && global.history.state.zkPreview) {
            st.pushed = false;
            try { global.history.back(); } catch (e) { /* ignore */ }
        }
        st.pushed = false;
        if (st.lastFocus && typeof st.lastFocus.focus === 'function') {
            try { st.lastFocus.focus(); } catch (e) { /* ignore */ }
        }
        st.lastFocus = null;
    }

    global.zkPreview = {
        open: open,
        close: close,
        kindOf: kindOf,
        canPreview: canPreview,
        chipClass: function (it) { return 'dl-chip-' + chipKey(it); },
        extLabel: extLabel
    };
})(window);
