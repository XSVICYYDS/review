/* ============================================================
 * modules.js — 侧边导航架构 / 学习 / 资料 / 功能 / 我的 模块
 * 设计：独立于 app.js，通过全局桥梁调用原有刷题与统计逻辑，
 *       避免触碰已验证的核心功能，保证原功能 100% 保留。
 * ============================================================ */
(function (global) {
    'use strict';

    var $ = function (id) { return document.getElementById(id); };
    var toast = function (m, k) { return global.zkToast ? global.zkToast(m, k) : console.log(m); };
    // 富文本笔记白名单清洗：仅保留排版标签与纯文本，剥离外链图片、style 与 on* 事件属性
    var NOTE_ALLOWED = { B: 1, STRONG: 1, I: 1, EM: 1, U: 1, S: 1, BR: 1, P: 1, DIV: 1, UL: 1, OL: 1, LI: 1, H3: 1 };
    function sanitizeNoteHtml(html) {
        var doc = document.implementation.createHTMLDocument('');
        doc.body.innerHTML = String(html || '');
        function clean(node) {
            var out = '';
            node.childNodes.forEach(function (ch) {
                if (ch.nodeType === 3) {
                    out += ch.nodeValue.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                } else if (ch.nodeType === 1) {
                    var tag = ch.tagName.toUpperCase();
                    var inner = clean(ch);
                    out += NOTE_ALLOWED[tag] ? (tag === 'BR' ? '<br>' : '<' + tag.toLowerCase() + '>' + inner + '</' + tag.toLowerCase() + '>') : inner;
                }
            });
            return out;
        }
        return clean(doc.body);
    }
    // 六维能力图谱：五门学科 + 综合维度（满足六边形结构）
    var SUBJECTS = ['语文', '数学', '英语', '科学', '社政', '综合'];
    // 学科筛选状态：切换子菜单保持记忆；刷新重置（不加 localStorage）
    var subjectState = { preview: 'all', review: 'all', quiz: 'all', test: 'all' };

    /* ---------- 1. 侧边栏与视图切换 ---------- */
    var currentView = 'preview';
    var toolHooks = {}; // 扩展工具视图的显示 / 隐藏钩子：{ id: { show, hide } }
    var sidebar = $('sidebar');
    var fab = $('sidebarFab');

    function isMobile() { return window.innerWidth < 768; }
    function setCollapsed(collapsed) {
        document.body.classList.toggle('sidebar-collapsed', !!collapsed);
        var toggle = $('sidebarToggle');
        if (toggle) {
            toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
            toggle.title = collapsed ? '展开侧边栏' : '收起侧边栏';
        }
        if (fab) fab.hidden = !collapsed;
        // 移动端：侧栏作为抽屉展开时显示遮罩，阻止误触底层内容
        var mask = $('sidebarMask');
        if (mask) {
            var drawerOpen = isMobile() && !collapsed;
            mask.hidden = !drawerOpen;
            document.body.classList.toggle('drawer-open', drawerOpen);
        }
    }
    setCollapsed(isMobile()); // 桌面默认展开，手机默认收起为悬浮球 / 底部 Tab

    $('sidebarToggle').addEventListener('click', function () {
        setCollapsed(!document.body.classList.contains('sidebar-collapsed'));
    });
    if (fab) fab.addEventListener('click', function () { setCollapsed(false); });
    var sidebarMaskEl = $('sidebarMask');
    if (sidebarMaskEl) sidebarMaskEl.addEventListener('click', function () { setCollapsed(true); });
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && isMobile() && !document.body.classList.contains('sidebar-collapsed')) setCollapsed(true);
    });

    // 学习内容区（搜索区 / 知识点列表 / 图例 / 批注栏）的唯一显隐出口。
    // switchView 与 app.js 的 qbToggleMode 都调用这里，避免两处各自写 inline style 互相覆盖。
    function syncContentView(showContent) {
        showContent = !!showContent;
        var searchSection = document.querySelector('.search-section');
        var contentArea = $('contentArea');
        var legendBar = document.querySelector('.legend-bar');
        if (searchSection) searchSection.style.display = showContent ? '' : 'none';
        if (contentArea) contentArea.style.display = showContent ? '' : 'none';
        if (legendBar) legendBar.style.display = showContent ? '' : 'none';
        // R-01：批注工具栏默认隐藏、按需唤出；切离内容视图时收起为悬浮球，
        // 回到内容视图不再自动展开（避免常驻遮挡正文），并同步 aria-hidden。
        var annBar = $('annotationToolbar'), annFab = $('annotationFab');
        if (!showContent && annBar && !annBar.hidden) {
            annBar.hidden = true;
            annBar.setAttribute('aria-hidden', 'true');
            annBar.dataset.autoHiddenByView = '1';
            document.body.classList.remove('annotation-bar-open');
            if (annFab) annFab.hidden = false;
        } else if (annBar) {
            annBar.setAttribute('aria-hidden', annBar.hidden ? 'true' : 'false');
        }
    }
    global.zkSyncContentView = syncContentView;

    function switchView(view) {
        if (!view) return;
        var prevView = currentView;
        if (prevView !== view && toolHooks[prevView] && typeof toolHooks[prevView].hide === 'function') {
            try { toolHooks[prevView].hide(); } catch (e) { /* 工具隐藏钩子异常不应阻断视图切换 */ }
        }
        currentView = view;
        document.querySelectorAll('.mod-view').forEach(function (el) {
            el.classList.remove('active');
        });
        // 刷题视图直接激活原 quizPanel（保留原逻辑与 DOM，不复制不迁移）
        var quizPanel = $('quizPanel');
        if (quizPanel) quizPanel.classList.toggle('active', view === 'quiz');
        document.body.classList.toggle('quiz-active', view === 'quiz');
        document.body.setAttribute('data-view', view);
        document.querySelectorAll('.mod-view').forEach(function (el) {
            if (el.id !== 'quizPanel' && el.getAttribute('data-view') === view) el.classList.add('active');
        });
        // 高亮菜单
        var mapping = {
            preview: 'learn', review: 'learn', quiz: 'learn', test: 'learn',
            calculator: 'tools', whiteboard: 'tools', notes: 'tools',
            material: 'material', mine: 'mine', score: 'mine'
        };
        document.querySelectorAll('.side-primary').forEach(function (b) {
            b.classList.toggle('active', b.getAttribute('data-menu') === mapping[view]);
        });
        document.querySelectorAll('.side-sub').forEach(function (b) {
            b.classList.toggle('active', b.getAttribute('data-view') === view);
        });
        document.querySelectorAll('.quick-action').forEach(function (b) {
            b.classList.toggle('active', b.getAttribute('data-quick') === view);
        });
        // 底部 Tab（移动端）高亮同步：工具类视图归到「功能」
        var tabKey = ({ preview: 'preview', review: 'preview', test: 'preview', quiz: 'quiz', material: 'material',
            calculator: 'calculator', whiteboard: 'calculator', notes: 'calculator', geoboard: 'calculator',
            mine: 'mine', score: 'mine' })[view] || '';
        document.querySelectorAll('.btab').forEach(function (b) {
            var on = b.getAttribute('data-tab-view') === tabKey;
            b.classList.toggle('active', on);
            if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
        });
        // 学科筛选条：仅学习四个子菜单显示，恢复各自记忆状态
        var bar = $('subjectFilterBar');
        var learnViews = ['preview', 'review', 'quiz', 'test'];
        bar.classList.toggle('active', learnViews.indexOf(view) >= 0);
        if (learnViews.indexOf(view) >= 0) {
            bar.setAttribute('data-view-scope', view);
            setSubjectActive(subjectState[view] || 'all', false);
            applySubjectFilter(view);
        }
        // 刷题视图：复用原有 quizPanel 的 active 类切换（由 .quiz-panel.active 控制显示）
        if (view === 'quiz') {
            if (quizPanel) quizPanel.style.display = '';
            if (typeof global.qbToggleMode === 'function') {
                global.qbToggleMode({ forceActive: true, skipScroll: true });
            }
            // 进入刷题后再次套用当前学科筛选，防止 qbToggleMode 内部重建重置下拉框
            applySubjectFilter('quiz');
        } else {
            if (quizPanel) {
                // 离开刷题时只移除 active 类，由 CSS 默认规则隐藏面板。
                // 不能写 inline display:none：它会覆盖 qbToggleMode / qbJumpToNo
                // 通过 active 类重新显示面板的逻辑，导致题号跳转后刷题区仍为空白。
                quizPanel.classList.remove('active');
                quizPanel.style.display = '';
            }
            // 同步右上角按钮状态：离开刷题后恢复显示「刷题」，避免停留在「返回复习」
            var navBtn = $('quizNavBtn');
            var navLabel = $('quizNavLabel');
            if (navBtn) navBtn.classList.remove('active');
            if (navLabel) navLabel.textContent = '刷题';
        }
        // 内容区（知识点列表 / 搜索 / 图例 / 批注）在「预习」与「复习」两个学习视图都显示：
        // 预习与复习共用同一份知识库，只是排序与侧重不同，搜索与批注不应只在复习页可用。
        var showContent = (view === 'review' || view === 'preview');
        if (showContent && typeof global.zkEnsureContent === 'function') global.zkEnsureContent();
        syncContentView(showContent);

        // 刷题 / 测试依赖延迟加载的题库：触发加载，就绪后按当前视图重建列表与配置
        if (view === 'quiz' || view === 'test') {
            if (typeof global.zkLoadQuestions === 'function') {
                global.zkLoadQuestions().then(function () {
                    if (currentView !== view) return; // 用户已切走则不再改动界面
                    applySubjectFilter(view);
                    if (view === 'test') renderTestConfig();
                });
            }
        }
        if (view === 'material') renderDownloads();
        if (view === 'quiz') updateQuizSummary();
        if (view === 'mine') renderMine();
        if (view === 'score') renderScore();
        if (view === 'preview' || view === 'review') renderKnowledgeList(view);
        if (view === 'calculator') initCalculator();
        if (view === 'notes') initNotes();
        // 切换视图回到页面顶部：避免从刷题页滚动位置切到工具视图时顶部栏被卷出视口
        if (prevView !== view) window.scrollTo(0, 0);
        if (toolHooks[view] && typeof toolHooks[view].show === 'function') {
            try { toolHooks[view].show(); } catch (e) { toast('工具初始化失败：' + (e && e.message ? e.message : e), 'error'); }
        }
        // 移动端点击二级菜单后自动收起侧边栏
        if (window.innerWidth < 768) setCollapsed(true);
    }
    global.zkSwitchView = switchView;

    // 顶部常用组件快捷方式
    document.querySelectorAll('.quick-action').forEach(function (btn) {
        btn.addEventListener('click', function () {
            var target = btn.getAttribute('data-quick');
            if (target) switchView(target);
        });
    });

    // 移动端底部 Tab 栏
    document.querySelectorAll('.btab').forEach(function (btn) {
        btn.addEventListener('click', function () {
            var target = btn.getAttribute('data-tab-view');
            if (target) switchView(target);
        });
    });

    // 移动端刷题摘要：镜像学习统计，并把「统计与设置」做成展开开关
    function updateQuizSummary() {
        var map = [['statToday', 'qmsToday'], ['statAccuracy', 'qmsAcc'], ['statWrong', 'qmsWrong']];
        map.forEach(function (pair) {
            var src = $(pair[0]), dst = $(pair[1]);
            if (src && dst) dst.textContent = src.textContent;
        });
    }
    global.zkUpdateQuizSummary = updateQuizSummary;
    var dashToggle = $('quizDashToggle');
    if (dashToggle) {
        dashToggle.addEventListener('click', function () {
            var panel = $('quizPanel');
            if (!panel) return;
            var open = panel.classList.toggle('dash-open');
            dashToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
            dashToggle.textContent = open ? '收起设置' : '统计与设置';
        });
    }

    document.querySelectorAll('.side-primary').forEach(function (btn) {
        btn.addEventListener('click', function () {
            var menu = btn.getAttribute('data-menu');
            document.querySelectorAll('.side-group').forEach(function (g) {
                var primary = g.querySelector('.side-primary');
                g.classList.toggle('expanded', primary === btn && primary.querySelector('.side-chevron') !== null);
                var sub = g.querySelector('.side-submenu');
                if (sub) sub.classList.toggle('open', primary === btn);
            });
            if (menu === 'learn') switchView('preview');
            else if (menu === 'material') switchView('material');
            else if (menu === 'tools') switchView('calculator');
            else if (menu === 'mine') switchView('mine');
        });
    });
    document.querySelectorAll('.side-sub').forEach(function (btn) {
        btn.addEventListener('click', function () { switchView(btn.getAttribute('data-view')); });
    });

    /* ---------- 2. 学科筛选器 ---------- */
    function setSubjectActive(subject, persist) {
        document.querySelectorAll('.subject-chip').forEach(function (chip) {
            chip.classList.toggle('active', chip.getAttribute('data-subject') === subject);
        });
        if (persist && subjectState[currentView] !== undefined) subjectState[currentView] = subject;
    }
    $('subjectChips').addEventListener('click', function (e) {
        var chip = e.target.closest('.subject-chip');
        if (!chip) return;
        setSubjectActive(chip.getAttribute('data-subject'), true);
        applySubjectFilter(currentView);
    });

    // 统一学科字典：与题库板块（化学/物理/生物/地球与宇宙/综合）及知识点分类同源
    var CAT_SUBJECT = { chem: '化学', metal: '化学', phys: '物理', bio: '生物', notes: '综合', motivation: '综合', writing: '综合' };
    var Q_SUBJECT = { '化学': '化学', '物理': '物理', '生物': '生物', '地球与宇宙': '地球与宇宙', '地理': '地球与宇宙', '综合': '综合' };
    function subjectOfItem(item) {
        return CAT_SUBJECT[item.s || item.cat] || '综合';
    }
    // 学科筛选/组卷题库口径：对齐浙江中考科学的细分板块
    function subjectOfQuestionBank(q) {
        return Q_SUBJECT[q.s || ''] || '综合';
    }
    // 能力雷达与测试明细口径：六维（语文/数学/英语/科学/社政/综合），题库整体归「科学」
    function subjectOfQuestion(q) {
        var s = q.s || '';
        if (s === '物理' || s === '化学' || s === '生物' || s === '地球与宇宙' || s === '地理' || s === '综合') return '科学';
        return '科学';
    }
    function applySubjectFilter(view) {
        var subject = subjectState[view] || 'all';
        var countEl = $('subjectFilterCount');
        if (view === 'quiz') {
            // 题库尚未就绪：不按筛选处理，交给 qbBuildList/qbRender 渲染「加载中 / 加载失败」
            if (!(global.zkQuestions || []).length) {
                if (typeof global.qbBuildList === 'function') global.qbBuildList();
                if (countEl) countEl.textContent = (window.__zkQState === 'error') ? '题库加载失败' : '题库加载中…';
                return;
            }
            // 学科筛选与题库板块下拉框共用同一套字典，直接对齐选项值
            var sel = $('quizSection');
            var values = [];
            if (sel) for (var oi = 0; oi < sel.options.length; oi++) values.push(sel.options[oi].value);
            var chosen = (subject !== 'all' && values.indexOf(subject) >= 0) ? subject : 'all';
            if (sel) {
                sel.value = chosen;
                // 同步多选组件状态（若有），避免 select.value 与勾选框不一致
                if (typeof global.zkSetMultiSelect === 'function') global.zkSetMultiSelect('quizSection', chosen);
                if (typeof global.qbBuildList === 'function') global.qbBuildList();
            }
            var qs = (global.zkQuestions || []).filter(function (q) { return chosen === 'all' || q.s === chosen; });
            if (countEl) countEl.textContent = '共 ' + qs.length + ' 题' + (chosen === 'all' ? '（全部学科）' : '（' + chosen + '）');
            return;
        }
        if (view === 'test') {
            if (countEl) countEl.textContent = subject === 'all' ? '全部学科' : subject;
            renderTestConfig();
            return;
        }
        var items = (global.zkData || []);
        var filtered = subject === 'all' ? items : items.filter(function (it) { return subjectOfItem(it) === subject; });
        if (view === 'preview' || view === 'review') renderKnowledgeList(view, filtered);
        if (countEl) countEl.textContent = '共 ' + filtered.length + ' 条' + (subject === 'all' ? '知识点' : '（' + subject + '）');
    }

    /* ---------- 3. 学习：预习 / 复习 知识列表 ---------- */
    var LIST_PAGE = 60;
    var listCache = {}; // view -> { key, host, items, shown }
    function tableSnippet(it) {
        var t = it.table;
        if (!t || !Array.isArray(t.headers)) return '';
        var heads = t.headers.slice(0, 4).map(function (h) { return String(h); });
        var rows = Array.isArray(t.rows) ? t.rows.length : 0;
        var first = (t.rows && t.rows[0] && Array.isArray(t.rows[0]))
            ? t.rows[0].slice(0, 2).map(function (c) { return String(c); }) : [];
        var parts = [];
        if (heads.length) parts.push('表头：' + heads.join(' / '));
        if (first.length) parts.push('首行：' + first.join(' / '));
        parts.push('共 ' + rows + ' 行');
        return parts.join(' · ');
    }
    function cardHtml(it) {
        var isTable = !!(it.table && Array.isArray(it.table.headers));
        var snippet = isTable ? tableSnippet(it) : String(it.body || '').replace(/<[^>]+>/g, '').slice(0, 90);
        return '<article class="mod-card" data-kid="' + escapeHtml(String(it.id)) + '" role="button" tabindex="0" title="点击查看详情">' +
            '<h3>' + escapeHtml(it.title || '未命名') + '</h3>' +
            '<p>' + escapeHtml(snippet) + (isTable ? '' : '…') + '</p>' +
            '<div class="mod-card-meta">' + escapeHtml(subjectOfItem(it)) + ' · ' + escapeHtml(it.type || '') +
            '<span class="mod-card-more">查看详情 →</span></div></article>';
    }
    function paintList(view) {
        var c = listCache[view];
        if (!c || c.empty) return;
        c.host.innerHTML = c.items.slice(0, c.shown).map(cardHtml).join('') +
            (c.shown < c.items.length
                ? '<div class="mod-load-more-wrap"><button class="mod-btn primary" data-load-more="1" type="button">加载更多（剩余 ' + (c.items.length - c.shown) + ' 条）</button></div>'
                : '<div class="mod-load-end">已显示全部 ' + c.items.length + ' 条</div>');
    }
    function bindListEvents(view, host) {
        if (host.dataset.bound) return;
        host.onclick = function (e) {
            var btn = e.target.closest('[data-load-more]');
            if (btn) {
                var c = listCache[view];
                if (c && !c.empty) { c.shown = Math.min(c.items.length, c.shown + LIST_PAGE); paintList(view); }
                return;
            }
            var card = e.target.closest('[data-kid]');
            if (card) openKnowledgeDetail(card.getAttribute('data-kid'));
        };
        host.onkeydown = function (e) {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            var card = e.target.closest ? e.target.closest('[data-kid]') : null;
            if (card) { e.preventDefault(); openKnowledgeDetail(card.getAttribute('data-kid')); }
        };
        host.dataset.bound = '1';
    }
    function renderKnowledgeList(view, items) {
        var host = $(view === 'preview' ? 'previewList' : 'reviewList');
        if (!host) return;
        bindListEvents(view, host); // 事件委托只绑定一次
        var subject = subjectState[view] || 'all';
        if (!items) {
            items = (global.zkData || []).filter(function (it) { return subject === 'all' || subjectOfItem(it) === subject; });
        }
        var cacheKey = subject + '|' + items.length;
        var cached = listCache[view];
        // 视图往返时若学科与数据未变，直接复用已构建的 DOM，避免每次重建 60 张卡片
        if (cached && cached.key === cacheKey && !cached.empty && cached.host === host && host.children.length) return;
        if (!items.length) {
            host.innerHTML = '<div class="mod-empty"><b>' + escapeHtml(subject === 'all' ? '暂无内容' : subject + ' 学科暂无内容') + '</b>' +
                '<p>可切换到「全部」或「科学」查看现有知识点。</p></div>';
            listCache[view] = { key: cacheKey, empty: true };
            return;
        }
        listCache[view] = { key: cacheKey, host: host, items: items, shown: Math.min(items.length, LIST_PAGE) };
        paintList(view);
    }

    // 知识点按 id 索引：详情弹窗打开时 O(1) 查找，避免每次遍历全部知识点
    var knowledgeIndex = null, knowledgeIndexRef = null;
    function findKnowledgeById(id) {
        var list = global.zkData || [];
        if (!knowledgeIndex || knowledgeIndexRef !== list) {
            knowledgeIndex = {};
            list.forEach(function (x) { knowledgeIndex[String(x.id)] = x; });
            knowledgeIndexRef = list;
        }
        return knowledgeIndex[String(id)] || null;
    }
    // 知识点完整详情：复用 app.js 的 renderItem，与复习正文区保持同一套渲染与公式处理
    function openKnowledgeDetail(id) {
        var item = findKnowledgeById(id);
        if (!item) { toast('未找到对应知识点', 'warn'); return; }
        var html = (typeof global.renderItem === 'function')
            ? global.renderItem(item, '')
            : '<article class="content-item"><div class="item-body">' +
              escapeHtml(String(item.body || '').replace(/<[^>]+>/g, '')) + '</div></article>';
        var closePanel = global.zkPanel(item.title, html, { tip: '按 Esc 或点击空白处关闭 · 图片可点击放大' });
        requestAnimationFrame(function () {
            var host = document.querySelector('.zk-panel-body');
            if (!host) return;
            // 弹窗内的推荐习题不在 contentArea 内，原有事件委托不生效，
            // 这里显式处理：关闭弹窗 → 切到刷题视图 → 定位到目标题号。
            host.addEventListener('click', function (e) {
                var rec = e.target.closest('.qb-rec-item');
                if (!rec) return;
                var gno = rec.getAttribute('data-gno');
                closePanel();
                if (typeof global.qbJumpToNo === 'function' && gno) {
                    switchView('quiz');
                    global.qbJumpToNo(gno);
                }
            });
            host.addEventListener('keydown', function (e) {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                var rec = e.target.closest ? e.target.closest('.qb-rec-item') : null;
                if (rec) { e.preventDefault(); rec.click(); }
            });
            if (typeof global.qbPlainToLatex === 'function') {
                host.querySelectorAll('.formula').forEach(function (span) {
                    var raw = (span.textContent || '').trim();
                    if (raw) span.innerHTML = '$' + global.qbPlainToLatex(raw) + '$';
                });
            }
            if (typeof global.qbRenderMathInContainer === 'function') global.qbRenderMathInContainer(host);
        });
    }
    function escapeHtml(s) {
        return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    /* ---------- 4. 学习：测试（真实作答 → 真实成绩） ---------- */
    var testState = null; // { picked: [], marks: { idx: {correct, chosen} }, submitted: bool, paper: null }

    // ===== 智能组卷 =====
    // 题型标准分值：以 3 分（填空）与 4 分（选择）互质配对作为精确调节项，
    // 保证 100 / 120 / 160 分都能恰好凑满。
    var PAPER_TYPE_SCORE = {
        '选择题': 4, '填空题': 3, '实验探究题': 6,
        '作图题': 4, '解答题': 8, '综合题': 10, '压轴题': 12
    };
    var PAPER_TYPE_WEIGHT = {
        '选择题': .38, '填空题': .24, '实验探究题': .20,
        '解答题': .10, '作图题': .03, '综合题': .04, '压轴题': .01
    };
    // 按目标分算出各题型的题数，使总分精确等于目标分
    function paperQuota(total) {
        var types = Object.keys(PAPER_TYPE_SCORE);
        var fixedTypes = ['实验探究题', '作图题', '解答题', '综合题', '压轴题'];
        var n = {};
        fixedTypes.forEach(function (t) {
            var base = Math.floor(total * PAPER_TYPE_WEIGHT[t] / PAPER_TYPE_SCORE[t]);
            n[t] = (t === '综合题' || t === '压轴题') ? Math.max(0, base) : Math.max(1, base);
        });
        var fixedSum = fixedTypes.reduce(function (a, t) { return a + n[t] * PAPER_TYPE_SCORE[t]; }, 0);
        var rem = total - fixedSum;
        if (rem < 0) {
            var over = -rem;
            ['综合题', '压轴题', '解答题', '实验探究题', '作图题'].forEach(function (t) {
                while (over >= PAPER_TYPE_SCORE[t] && n[t] > 0) { n[t]--; over -= PAPER_TYPE_SCORE[t]; }
            });
            rem = total - fixedTypes.reduce(function (a, t) { return a + n[t] * PAPER_TYPE_SCORE[t]; }, 0);
        }
        // 3a(填空) + 4b(选择) 精确凑 rem，取与权重偏差最小的解
        var targetFill = total * PAPER_TYPE_WEIGHT['填空题'] / 3;
        var targetSel = total * PAPER_TYPE_WEIGHT['选择题'] / 4;
        var best = null, bestCost = Infinity;
        for (var a = 0; a <= Math.ceil(rem / 3); a++) {
            var left = rem - 3 * a;
            if (left < 0 || left % 4 !== 0) continue;
            var b = left / 4;
            var cost = Math.pow(a - targetFill, 2) + Math.pow(b - targetSel, 2);
            if (cost < bestCost) { bestCost = cost; best = { fill: a, sel: b }; }
        }
        if (!best) return null;
        n['填空题'] = best.fill;
        n['选择题'] = best.sel;
        var sum = types.reduce(function (a, t) { return a + n[t] * PAPER_TYPE_SCORE[t]; }, 0);
        return { quota: n, total: sum, count: types.reduce(function (a, t) { return a + n[t]; }, 0) };
    }

    function shuffle(arr) {
        var a = arr.slice();
        for (var i = a.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
        }
        return a;
    }
    function difficultyRank(d) { return d === '易' ? 0 : (d === '中' ? 1 : 2); }
    // 按难度倾向从题型池中抽题：均衡=打乱全取前 N；偏基础/偏提高=按难度分层
    function pickByBias(pool, count, bias) {
        if (pool.length <= count) return shuffle(pool);
        if (bias === 'balanced') {
            // 均衡：易 50% / 中 35% / 难 15%
            var want = { '易': Math.round(count * .5), '中': Math.round(count * .35), '难': 0 };
            want['难'] = count - want['易'] - want['中'];
            var picked = [];
            Object.keys(want).forEach(function (d) {
                var sub = shuffle(pool.filter(function (q) { return q.d === d; }));
                picked = picked.concat(sub.slice(0, Math.max(0, want[d])));
            });
            // 若某难度不足，用剩余题目补齐
            if (picked.length < count) {
                var used = {}; picked.forEach(function (q) { used[q.id] = 1; });
                var rest = shuffle(pool.filter(function (q) { return !used[q.id]; }));
                picked = picked.concat(rest.slice(0, count - picked.length));
            }
            return shuffle(picked).slice(0, count);
        }
        var sorted = pool.slice().sort(function (x, y) {
            var dx = difficultyRank(x.d), dy = difficultyRank(y.d);
            if (dx === dy) return Math.random() - .5;
            return bias === 'easy' ? dx - dy : dy - dx;
        });
        return sorted.slice(0, count);
    }

    function generatePaper() {
        var total = parseInt(($('paperTotal') || {}).value, 10) || 160;
        var bias = ($('paperBias') || {}).value || 'balanced';
        var bp = paperQuota(total);
        if (!bp) { toast('组卷失败：分值配置异常', 'warn'); return; }
        var pool = testPool();
        if (!pool.length) {
            if (window.__zkQState === 'error') {
                toast('题库加载失败，请先点击「重新加载题库」', 'warn');
            } else if (window.__zkQState !== 'ready') {
                toast('题库正在加载，请稍候再试', 'info');
                if (typeof global.zkLoadQuestions === 'function') global.zkLoadQuestions();
            } else {
                toast('当前学科暂无可组卷题目，请切换到「科学」或「全部学科」', 'warn');
            }
            return;
        }
        var byType = {};
        Object.keys(PAPER_TYPE_SCORE).forEach(function (t) {
            byType[t] = pool.filter(function (q) { return q.ty === t; });
        });
        var picked = [];
        var actual = {};
        Object.keys(bp.quota).forEach(function (t) {
            var need = bp.quota[t];
            if (!need) { actual[t] = 0; return; }
            var got = pickByBias(byType[t], need, bias);
            actual[t] = got.length;
            picked = picked.concat(got);
        });
        // 若某题型数量不足导致总分缩水，提示并按实际组卷（不伪造分值）
        var realTotal = Object.keys(actual).reduce(function (a, t) {
            return a + actual[t] * PAPER_TYPE_SCORE[t];
        }, 0);
        picked = shuffle(picked);
        testState = {
            picked: picked, marks: {}, submitted: false,
            paper: { total: total, realTotal: realTotal, points: PAPER_TYPE_SCORE, quota: bp.quota, actual: actual }
        };
        renderTestQuestions();
        // 试卷蓝图
        var blueprint = $('paperBlueprint');
        if (blueprint) {
            blueprint.hidden = false;
            var items = Object.keys(bp.quota).filter(function (t) { return bp.quota[t] > 0; }).map(function (t) {
                return '<span class="paper-bp-item">' + escapeHtml(t) + ' <b>' + actual[t] + ' 题 × ' + PAPER_TYPE_SCORE[t] + ' 分</b></span>';
            }).join('');
            var shortfall = realTotal < total;
            blueprint.innerHTML = '<h4><svg class="ui-icon" aria-hidden="true"><use href="#i-grid"></use></svg> ' + total + ' 分标准卷 · 共 ' + picked.length + ' 题</h4>' +
                '<div class="paper-bp-items">' + items + '</div>' +
                '<div class="paper-bp-total">按题型标准分值计分，满分 ' + total + ' 分' +
                (shortfall ? ' · <span style="color:#b45309">该题型的题量不足，实际卷面满分 ' + realTotal + ' 分</span>' : '') + '</div>';
        }
        var ptip = $('paperTip');
        if (ptip) ptip.textContent = '已生成 ' + picked.length + ' 题';
        var area = $('testArea');
        if (area) area.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function testPool() {
        var subject = subjectState.test || 'all';
        var bank = global.zkQuestions || [];
        if (subject === 'all') return bank.slice();
        return bank.filter(function (x) { return subjectOfQuestionBank(x) === subject; });
    }
    function renderTestConfig() {
        var pool = testPool();
        var subject = subjectState.test || 'all';
        var tip = $('testTip');
        var qState = window.__zkQState || (pool.length ? 'ready' : 'idle');
        if (tip) {
            if (!pool.length && qState === 'error') {
                tip.innerHTML = '题库加载失败（' + escapeHtml(window.__zkQError || '资源不可访问') + '）' +
                    ' <button type="button" class="mod-btn tiny" onclick="zkRetryQuestions()">重新加载题库</button>';
                tip.className = 'test-tip warn';
            } else if (!pool.length && qState !== 'ready') {
                tip.textContent = '题库加载中…';
                tip.className = 'test-tip';
            } else {
                tip.textContent = pool.length
                    ? '当前学科可测 ' + pool.length + ' 题'
                    : '「' + subject + '」暂无题库内容，请切换到「科学」或「全部学科」';
                tip.className = 'test-tip' + (pool.length ? '' : ' warn');
            }
        }
        var startBtn = $('testStartBtn');
        if (startBtn) startBtn.disabled = !pool.length;
    }

    // 题库加载状态回调：让测试页 / 刷题页在加载中、失败、就绪三种状态下都有明确反馈
    global.zkOnQuestionsLoading = function () {
        if (currentView === 'test') renderTestConfig();
        else if (currentView === 'quiz' && typeof global.qbRender === 'function') global.qbRender();
    };
    global.zkOnQuestionsError = function () {
        if (currentView === 'test') renderTestConfig();
        var countEl = $('subjectFilterCount');
        if (currentView === 'quiz' && countEl) countEl.textContent = '题库加载失败';
    };
    global.zkOnQuestionsReady = function () {
        if (currentView === 'quiz') applySubjectFilter('quiz');
        else if (currentView === 'test') renderTestConfig();
    };

    function testQuestionHtml(q, i) {
        var opts = Array.isArray(q.o) ? q.o : [];
        var key = q.c ? String(q.c).trim().toUpperCase() : '';
        var body = '';
        if (opts.length) {
            body += '<div class="test-q-options">' + opts.map(function (o) {
                return '<button class="test-opt" type="button" data-opt="' + escapeHtml(o.key) + '" data-idx="' + i + '">' +
                    '<b>' + escapeHtml(o.key) + '</b><span>' + escapeHtml(o.text) + '</span></button>';
            }).join('') + '</div>';
        }
        // 有标准选项答案时点选项即判分；否则（填空/解答/实验题）用自评
        if (!opts.length || !key) {
            body += '<div class="test-q-self"><span>自评本题：</span>' +
                '<button class="mod-btn tiny" type="button" data-self="1" data-idx="' + i + '">答对</button>' +
                '<button class="mod-btn tiny" type="button" data-self="0" data-idx="' + i + '">答错</button></div>';
        }
        var pts = (testState.paper && testState.paper.points[q.ty]) || 0;
        return '<article class="test-q" data-idx="' + i + '" data-no="' + escapeHtml(q.gno) + '">' +
            '<div class="test-q-head">' +
                '<span class="test-q-no">第 ' + (i + 1) + ' 题</span>' +
                '<span class="test-q-tag">#' + escapeHtml(q.gno) + ' · ' + escapeHtml(q.ty || '') + ' · ' + escapeHtml(q.d || '') + '</span>' +
                (pts ? '<span class="test-q-points">' + pts + ' 分</span>' : '') +
                '<span class="test-q-mark" id="testMark' + i + '"></span>' +
            '</div>' +
            '<div class="test-q-stem">' + escapeHtml(String(q.st || '')) + '</div>' + body +
            '<div class="test-q-actions"><button class="mod-btn tiny" type="button" data-action="answer" data-idx="' + i + '">查看答案与解析</button></div>' +
            '<div class="test-q-answer" id="testAns' + i + '" hidden>' +
                '<div class="test-ans-line"><b>参考答案：</b>' + escapeHtml(key || '见解析') + '</div>' +
                '<div class="test-ans-line">' + escapeHtml(String(q.a || '暂无解析')) + '</div>' +
            '</div></article>';
    }

    function renderTestQuestions() {
        var area = $('testArea');
        if (!area || !testState) return;
        var picked = testState.picked;
        area.innerHTML =
            '<div class="test-summary" id="testSummary" hidden></div>' +
            '<div class="test-toolbar">' +
                '<span class="test-progress" id="testProgress">已作答 0 / ' + picked.length + '</span>' +
                '<button class="mod-btn primary" id="testSubmit" type="button">提交测试</button>' +
                '<button class="mod-btn" id="testRestart" type="button">重新抽题</button>' +
            '</div>' +
            '<div class="test-questions">' + picked.map(testQuestionHtml).join('') + '</div>';
        updateTestProgress();
    }

    function markTestQuestion(i, correct, chosen) {
        if (!testState || testState.submitted) return;
        testState.marks[i] = { correct: !!correct, chosen: chosen || '' };
        var q = testState.picked[i];
        var mark = $('testMark' + i);
        if (mark) {
            mark.textContent = correct ? '✓ 答对' : '✗ 答错';
            mark.className = 'test-q-mark ' + (correct ? 'right' : 'wrong');
        }
        // 选项着色：正确答案绿色，误选红色
        var card = document.querySelector('.test-q[data-idx="' + i + '"]');
        if (card && q && q.c) {
            card.querySelectorAll('.test-opt').forEach(function (b) {
                var k = b.getAttribute('data-opt');
                b.classList.toggle('right', k === String(q.c).trim().toUpperCase());
                b.classList.toggle('wrong', k === chosen && k !== String(q.c).trim().toUpperCase());
                b.classList.toggle('chosen', k === chosen);
            });
        }
        // 已判定后直接展开答案解析，方便复盘
        var ans = $('testAns' + i);
        if (ans) ans.hidden = false;
        updateTestProgress();
    }

    function updateTestProgress() {
        var el = $('testProgress');
        if (!el || !testState) return;
        var done = Object.keys(testState.marks).length;
        el.textContent = '已作答 ' + done + ' / ' + testState.picked.length;
        el.classList.toggle('done', done === testState.picked.length);
    }

    // 模式切换：自由抽题 / 智能组卷
    document.querySelectorAll('.test-mode').forEach(function (tab) {
        tab.addEventListener('click', function () {
            document.querySelectorAll('.test-mode').forEach(function (t) { t.classList.remove('active'); });
            tab.classList.add('active');
            var isPaper = tab.getAttribute('data-testmode') === 'paper';
            var freeCfg = $('testFreeConfig'), paperCfg = $('testPaperConfig'), bp = $('paperBlueprint');
            if (freeCfg) freeCfg.hidden = isPaper;
            if (paperCfg) paperCfg.hidden = !isPaper;
            if (bp) bp.hidden = true;
            if (!isPaper) renderTestConfig();
        });
    });
    var paperStartBtn = $('paperStartBtn');
    if (paperStartBtn) paperStartBtn.addEventListener('click', generatePaper);

    $('testStartBtn').addEventListener('click', function () {
        var pool = testPool();
        if (!pool.length) {
            if (window.__zkQState === 'error') {
                toast('题库加载失败，请先点击「重新加载题库」', 'warn');
            } else if (window.__zkQState !== 'ready') {
                toast('题库正在加载，请稍候再试', 'info');
                if (typeof global.zkLoadQuestions === 'function') global.zkLoadQuestions();
            } else {
                toast('当前学科暂无可测题目，请切换到「科学」或「全部学科」', 'warn');
            }
            return;
        }
        var want = Math.max(1, Math.min(50, parseInt($('testCount').value, 10) || 10));
        var count = Math.min(want, pool.length);
        var picked = pool.slice().sort(function () { return Math.random() - .5; }).slice(0, count);
        testState = { picked: picked, marks: {}, submitted: false, paper: null };
        var bp = $('paperBlueprint'); if (bp) bp.hidden = true;
        renderTestQuestions();
        var area = $('testArea');
        if (area) area.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (want > pool.length) toast('题量超过可用题目，本次共抽取 ' + count + ' 题', 'info');
    });

    // 事件委托：选项判分 / 自评 / 查看答案
    $('testArea').addEventListener('click', function (e) {
        if (!testState) return;
        var opt = e.target.closest('[data-opt]');
        if (opt) {
            var i = +opt.getAttribute('data-idx');
            var q = testState.picked[i];
            var chosen = opt.getAttribute('data-opt');
            var key = q && q.c ? String(q.c).trim().toUpperCase() : '';
            if (!key) { toast('该题无标准选项答案，请对照答案后自评', 'info'); return; }
            markTestQuestion(i, chosen === key, chosen);
            return;
        }
        var self = e.target.closest('[data-self]');
        if (self) {
            markTestQuestion(+self.getAttribute('data-idx'), self.getAttribute('data-self') === '1', '');
            return;
        }
        var ansBtn = e.target.closest('[data-action="answer"]');
        if (ansBtn) {
            var el = $('testAns' + ansBtn.getAttribute('data-idx'));
            if (el) el.hidden = !el.hidden;
            return;
        }
        if (e.target.closest('#testSubmit')) { submitTest(); return; }
        if (e.target.closest('#testRestart')) {
            testState = null;
            $('testArea').innerHTML = '';
            toast('已清空本次测试，可重新抽题', 'info');
        }
    });

    function submitTest() {
        if (!testState) return;
        if (testState.submitted) { toast('本次测试已提交，可点「重新抽题」开始新一轮', 'info'); return; }
        var picked = testState.picked, marks = testState.marks;
        var answered = 0, correct = 0, detail = {};
        picked.forEach(function (q, i) {
            var m = marks[i];
            if (!m) return;
            answered += 1;
            var s = subjectOfQuestion(q);
            if (!detail[s]) detail[s] = { correct: 0, total: 0 };
            detail[s].total += 1;
            if (m.correct) { detail[s].correct += 1; correct += 1; }
        });
        if (!answered) { toast('请先作答（选择选项或自评对错）后再提交', 'warn'); return; }

        var skipped = picked.length - answered;
        var pct = Math.round(correct / answered * 100);
        // 组卷模式：按题型标准分值计算卷面得分
        var scoreEarned = 0, scoreFull = 0;
        if (testState.paper) {
            var pts = testState.paper.points;
            picked.forEach(function (q, i) {
                var p = pts[q.ty] || 0;
                scoreFull += p;
                if (marks[i] && marks[i].correct) scoreEarned += p;
            });
        }
        var entry = {
            date: new Date().toISOString().slice(0, 10),
            total: answered,
            correct: correct,
            drawn: picked.length,
            subjects: Object.keys(detail),
            detail: detail,
            paper: testState.paper ? { total: testState.paper.total, earned: scoreEarned, full: scoreFull } : null
        };
        var hist = readTestHistory();
        hist.push(entry);
        if (hist.length > 300) hist = hist.slice(-300);
        writeTestHistory(hist);

        testState.submitted = true;
        var isPaper = !!testState.paper;
        var summary = $('testSummary');
        if (summary) {
            summary.hidden = false;
            var mainHtml = isPaper
                ? '<div class="test-score-main"><b>' + scoreEarned + '<span>/' + scoreFull + '</span></b><em>卷面分</em></div>' +
                  '<div class="test-score-meta">标准卷 · 正确率 ' + pct + '% · 共 ' + picked.length + ' 题' +
                    (skipped ? ' · ' + skipped + ' 题未作答未计入' : '') + '</div>'
                : '<div class="test-score-main"><b>' + correct + '<span>/' + answered + '</span></b><em>' + pct + ' 分</em></div>' +
                  '<div class="test-score-meta">正确率 ' + pct + '% · 本次抽取 ' + picked.length + ' 题' +
                    (skipped ? ' · ' + skipped + ' 题未作答未计入' : '') + '</div>';
            summary.innerHTML = mainHtml +
                '<div class="test-score-actions"><button class="mod-btn primary" type="button" data-goto-score="1">查看六维能力图谱</button></div>';
            summary.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        toast(isPaper
            ? ('组卷成绩：' + scoreEarned + '/' + scoreFull + ' 分（正确率 ' + pct + '%）')
            : ('测试已记录：' + correct + '/' + answered + ' 正确（' + pct + ' 分）'), 'success', 3600);
    }
    // 成绩条 → 能力图谱
    document.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('[data-goto-score]');
        if (b) switchView('score');
    });

    /* ---------- 5. 资料下载 ---------- */
    var DOWNLOADS = [
        ['中考科学必刷1000题.docx', '必刷题库'],
        ['中考科学压轴题100题.docx', '压轴专项'],
        ['中考科学模拟卷第01套.docx', '模拟卷'],
        ['中考科学模拟卷第02套.docx', '模拟卷'],
        ['中考科学模拟卷第03套.docx', '模拟卷'],
        ['中考科学模拟卷第04套.docx', '模拟卷'],
        ['中考科学模拟卷第05套.docx', '模拟卷'],
        ['中考科学模拟卷第06套.docx', '模拟卷'],
        ['中考科学模拟卷第07套.docx', '模拟卷'],
        ['中考科学模拟卷第08套.docx', '模拟卷'],
        ['中考科学模拟卷第09套.docx', '模拟卷'],
        ['中考科学模拟卷第10套.docx', '模拟卷'],
        ['易错易混淆专项突破100题.docx', '易错专项'],
        ['热学专项突破100题.docx', '热学专项'],
        ['电学专项突破100题.docx', '电学专项'],
        ['光学专项突破100题.docx', '光学专项'],
        ['力学专项突破100题.docx', '力学专项'],
        ['地球与宇宙专项突破100题.docx', '地球与宇宙'],
        ['九年级物理电学综合题（修正版）.docx', '综合题'],
        ['九年级期中复习资料_化学_功和能_金属.docx', '期中复习'],
        ['科学笔记整理.pdf', '笔记'],
        ['作文(1).pdf', '作文'],
        ['作文徐慎.pdf', '作文'],
        ['作文仿写三篇.docx', '作文'],
        ['努力自有千钧重_优化版.docx', '励志']
    ];
    var MATERIAL_GROUPS = ['综合题库', '专项突破', '英语专项', '英语试卷', '英语听力', '英语课件',
        '语文资料', '科学资源', '同步讲义', '试卷与笔记', '作文与励志', '其他资料'];
    var materialGroup = 'all';
    var materialQuery = '';

    /* 资料下载：某些本地预览环境只提供网页资源，不提供 docx/pdf 二进制文件。
     * 统一走这里：先确认文件可访问再触发下载；失败时给出可操作的提示，而不是
     * 让浏览器下载面板只显示「无法下载 - 没有文件」。 */
    function triggerDownload(href, name) {
        var a = document.createElement('a');
        a.href = href;
        a.setAttribute('download', name);
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    }
    function materialPath(it) {
        return it.path || it.name;
    }
    // 子目录里的资料用「路径分段编码」，避免中文/空格/括号在部分服务器上 404
    // 多仓库布局下由 config.js 的 zkMaterialHref 统一解析到 ../<仓库名>/，单仓库回落 static/download/
    function materialHref(it) {
        if (typeof global.zkMaterialHref === 'function') return global.zkMaterialHref(it);
        return 'static/download/' + materialPath(it).split('/').map(encodeURIComponent).join('/');
    }
    // 子目录资料在列表里显示一行「所属目录」，避免同名文件（听力.mp3 等）无法区分
    var MATERIAL_DIR_PREFIX = ['英语/试题', '英语/听力/试卷音频', '英语/听力/单词音频', '英语/听力/作业本',
        '英语/词汇', '英语/课件/教用PPT', '英语/课件/教用Word', '语文', '科学/课件', '科学/图片',
        '科学/知识小测', '其他/字体包'];
    function dirContext(it) {
        var d = it.dir || '';
        if (!d) return '';
        for (var i = 0; i < MATERIAL_DIR_PREFIX.length; i++) {
            var p = MATERIAL_DIR_PREFIX[i];
            if (d === p) return '';
            if (d.indexOf(p + '/') === 0) return d.slice(p.length + 1).split('/').join(' · ');
        }
        return d.split('/').join(' · ');
    }
    function localFilePath(it) {
        if (location.protocol !== 'file:') return '';
        var dir = decodeURIComponent(location.pathname || '').replace(/\/[^/]*$/, '');
        // 兼容 ../<仓库名>/ 形式的相对地址，归一化后给出本机绝对路径
        var rel = decodeURIComponent(materialHref(it));
        var parts = (dir + '/' + rel).split('/'), out = [];
        parts.forEach(function (p) {
            if (p === '..') out.pop();
            else if (p !== '.' && p !== '') out.push(p);
        });
        return '/' + out.join('/');
    }
    function downloadFallback(it, reason) {
        var name = it.name || materialPath(it);
        var local = localFilePath(it);
        var msg = '当前预览环境没有提供这个文件（' + (reason || '资源不可访问') + '）。';
        if (local) msg += '\n本地位置：' + local + '\n可在资源管理器中打开，或部署到 GitHub Pages 后下载。';
        else if (it.repo) msg += '\n请确认资源仓库 ' + it.repo + ' 已发布，且 review 能访问 ../' + it.repo + '/ 目录。';
        else msg += '\n请确认 static/download/' + materialPath(it) + ' 已随站点一起部署。';
        if (typeof global.zkChoose === 'function') {
            var opts = [{ label: '知道了', value: 'close' }];
            if (local) opts.unshift({ label: '复制本地路径', value: 'copy', primary: true });
            global.zkChoose('无法下载：' + name, msg, opts).then(function (v) {
                if (v === 'copy' && navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(local).then(function () {
                        if (global.zkToast) global.zkToast('本地路径已复制', 'success');
                    }, function () {
                        if (global.zkToast) global.zkToast('复制失败，请手动选择路径文字', 'warn');
                    });
                }
            });
        } else if (global.zkToast) {
            global.zkToast(msg, 'warn', 6000);
        }
    }
    function zkDownload(it) {
        var href = materialHref(it);
        var name = it.name || materialPath(it);
        if (location.protocol === 'file:' || !window.fetch) {
            triggerDownload(href, name);
            return;
        }
        fetch(href, { method: 'HEAD', cache: 'no-store' }).then(function (r) {
            var ct = r.headers.get('content-type') || '';
            if (!r.ok) throw new Error('HTTP ' + r.status);
            if (/text\/html/i.test(ct)) throw new Error('返回网页而非文件');
            triggerDownload(href, name);
        }).catch(function (e) {
            downloadFallback(it, e && e.message ? e.message : '网络错误');
        });
    }

    var materialByPath = {};
    var currentMaterialList = []; // 当前筛选结果：供预览弹层「上一份 / 下一份」按当前列表切换
    var materialListRef = null;
    function allMaterials() {
        // 清单由 tools/build_materials_manifest.py 递归扫描 static/download 自动生成
        if (Array.isArray(global.ZK_MATERIALS) && global.ZK_MATERIALS.length) {
            // 清单数组未变化时复用索引，避免每次搜索/筛选都重建 407 条映射
            if (global.ZK_MATERIALS !== materialListRef) {
                materialListRef = global.ZK_MATERIALS;
                materialByPath = {};
                global.ZK_MATERIALS.forEach(function (it) { materialByPath[it.path || it.name] = it; });
            }
            return global.ZK_MATERIALS;
        }
        return DOWNLOADS.map(function (d) { return { name: d[0], path: d[0], group: '其他资料', category: d[1], size: 0 }; });
    }
    // 资料搜索索引缓存：名称/分类/目录的规范化文本与资料对象一一对应，只计算一次
    var materialSearchCache = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;
    function materialSearchText(it) {
        if (materialSearchCache) {
            var cached = materialSearchCache.get(it);
            if (cached !== undefined) return cached;
        }
        var text = normalizeName(it.name) + ' ' + normalizeName(it.category) + ' ' + normalizeName(it.dir);
        if (materialSearchCache) materialSearchCache.set(it, text);
        return text;
    }
    function formatSize(bytes) {
        if (!bytes) return '';
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1048576) return (bytes / 1024).toFixed(0) + ' KB';
        return (bytes / 1048576).toFixed(1) + ' MB';
    }
    function normalizeName(s) {
        return String(s || '').replace(/\u3000/g, ' ').toLowerCase();
    }
    function renderDownloads() {
        var host = $('downloadList');
        if (!host) return;
        // 事件只绑定一次；列表重建后仍有效
        if (!host.dataset.downloadBound) {
            host.dataset.downloadBound = '1';
            host.addEventListener('click', function (e) {
                var card = e.target.closest && e.target.closest('.download-item');
                if (!card) return;
                var it = materialByPath[card.getAttribute('data-path')];
                if (!it) return;
                var actEl = e.target.closest('[data-act]');
                var act = actEl ? actEl.getAttribute('data-act') : 'preview';
                if (act === 'download') {
                    e.preventDefault();
                    zkDownload(it);
                    return;
                }
                // 点击资料名 / 「预览」按钮：支持预览的格式打开在线预览
                if (global.zkPreview && global.zkPreview.canPreview(it)) {
                    e.preventDefault();
                    global.zkPreview.open(it, currentMaterialList, { onDownload: zkDownload });
                    return;
                }
                // 不支持预览的格式（字体、压缩包）：点下载按钮走原生下载，点卡片其余区域触发统一下载逻辑
                if (actEl && actEl.tagName === 'A') return;
                e.preventDefault();
                zkDownload(it);
            });
        }
        var list = allMaterials();

        // 搜索框只绑定一次（防抖：避免每次按键都重建 407 张卡片）
        var search = $('materialSearch');
        if (search && !search.dataset.ready) {
            search.dataset.ready = '1';
            var searchTimer = null;
            search.addEventListener('input', function () {
                var val = this.value;
                clearTimeout(searchTimer);
                searchTimer = setTimeout(function () {
                    materialQuery = normalizeName(val).trim();
                    renderDownloads();
                }, 120);
            });
        }
        // 分类标签
        var counts = {};
        list.forEach(function (it) { counts[it.group] = (counts[it.group] || 0) + 1; });
        var groups = MATERIAL_GROUPS.filter(function (g) { return counts[g]; });
        var tabs = $('materialTabs');
        if (tabs) {
            // 仅在分类/数量/当前选中项变化时重建标签，搜索输入不再重写标签 DOM
            var tabSig = materialGroup + '|' + list.length + '|' +
                groups.map(function (g) { return g + ':' + counts[g]; }).join(',');
            if (tabs.dataset.sig !== tabSig) {
                tabs.dataset.sig = tabSig;
                tabs.innerHTML = [{ key: 'all', label: '全部' }].concat(groups.map(function (g) {
                    return { key: g, label: g };
                })).map(function (g) {
                    var n = g.key === 'all' ? list.length : counts[g.key];
                    return '<button type="button" class="download-tab' + (materialGroup === g.key ? ' active' : '') +
                        '" data-group="' + escapeHtml(g.key) + '" role="tab" aria-selected="' + (materialGroup === g.key) + '">' +
                        escapeHtml(g.label) + '<small>' + n + '</small></button>';
                }).join('');
            }
            if (!tabs.dataset.bound) {
                tabs.dataset.bound = '1';
                tabs.onclick = function (e) {
                    var b = e.target.closest('.download-tab');
                    if (!b) return;
                    materialGroup = b.getAttribute('data-group');
                    renderDownloads();
                };
            }
        }

        var kws = materialQuery.split(/\s+/).filter(Boolean);
        var filtered = list.filter(function (it) {
            if (materialGroup !== 'all' && it.group !== materialGroup) return false;
            var text = materialSearchText(it);
            return kws.every(function (k) { return text.indexOf(k) >= 0; });
        });
        currentMaterialList = filtered;

        var totalBytes = filtered.reduce(function (sum, it) { return sum + (it.size || 0); }, 0);
        var countEl = $('downloadCount');
        if (countEl) {
            countEl.textContent = '共 ' + filtered.length + ' 份' + (totalBytes ? ' · ' + formatSize(totalBytes) : '');
        }

        // 按细分类别分组展示，保持清单顺序
        var byCat = {}, order = [];
        filtered.forEach(function (it) {
            var cat = it.category || it.group || '其他';
            if (!byCat[cat]) { byCat[cat] = []; order.push(cat); }
            byCat[cat].push(it);
        });
        if (!filtered.length) {
            host.innerHTML = '<div class="mod-empty"><b>未找到匹配资料</b><p>换个关键词，或切换到「全部」分类试试。</p></div>';
            return;
        }
        host.innerHTML = order.map(function (cat) {
            return '<div class="download-group"><h3>' + escapeHtml(cat) + '<small>' + byCat[cat].length + ' 份</small></h3>' +
                '<div class="download-items">' + byCat[cat].map(function (it) {
                    // 卡片结构：类型徽标 + 名称/目录/大小 + 「预览」「下载」按钮
                    // 下载按钮保留真实 href + download 属性，脚本失效时仍可直接下载
                    var path = materialPath(it);
                    var ctx = dirContext(it);
                    var pv = global.zkPreview;
                    var canPv = pv ? pv.canPreview(it) : false;
                    var chipCls = pv ? pv.chipClass(it) : 'dl-chip-other';
                    var chipText = pv ? pv.extLabel(it) : 'FILE';
                    return '<div class="download-item" data-path="' + escapeHtml(path) + '">' +
                        '<span class="dl-chip ' + chipCls + '" aria-hidden="true">' + escapeHtml(chipText) + '</span>' +
                        '<button type="button" class="dl-open" data-act="preview" title="' +
                        (canPv ? '点击在线预览：' : '点击下载：') + escapeHtml(path) + '">' +
                        '<span class="dl-name">' + escapeHtml(it.name) + '</span>' +
                        '<span class="dl-sub">' +
                        (ctx ? '<span class="dl-ctx">' + escapeHtml(ctx) + '</span>' : '') +
                        '<span class="dl-size">' + escapeHtml(formatSize(it.size) || it.group) + '</span>' +
                        '</span></button>' +
                        '<div class="dl-acts">' +
                        (canPv ? '<button type="button" class="dl-act dl-act-prev" data-act="preview" title="在线预览">预览</button>' : '') +
                        '<a class="dl-act dl-act-get" data-act="download" href="' + materialHref(it) + '" download="' + escapeHtml(it.name) + '" title="下载到本地">下载</a>' +
                        '</div></div>';
                }).join('') + '</div></div>';
        }).join('');
    }

    /* ---------- 6. 计算器 ---------- */
    var calcState = { expr: '', display: '0', memory: '', history: [] };
    var CALC_KEYS = [
        ['C', 'op'], ['(', 'op'], [')', 'op'], ['⌫', 'op'], ['÷', 'op'],
        ['7', ''], ['8', ''], ['9', ''], ['×', 'op'], ['sin', 'fn'],
        ['4', ''], ['5', ''], ['6', ''], ['−', 'op'], ['cos', 'fn'],
        ['1', ''], ['2', ''], ['3', ''], ['+', 'op'], ['tan', 'fn'],
        ['0', ''], ['.', ''], ['√', 'fn'], ['x²', 'fn'], ['=', 'eq']
    ];
    function initCalculator() {
        var keys = $('calcKeys');
        if (keys.dataset.ready) return;
        keys.dataset.ready = '1';
        keys.innerHTML = CALC_KEYS.map(function (k) {
            return '<button class="' + k[1] + '" data-k="' + escapeHtml(k[0]) + '" type="button">' + escapeHtml(k[0]) + '</button>';
        }).join('');
        keys.addEventListener('click', function (e) {
            var b = e.target.closest('button[data-k]');
            if (b) calcInput(b.getAttribute('data-k'));
        });
        $('calcClearHistory').addEventListener('click', function () {
            calcState.history = []; renderCalcHistory();
        });
        renderCalc();
    }
    function calcInput(k) {
        var s = calcState;
        if (k === 'C') { s.expr = ''; s.display = '0'; s.memory = ''; }
        else if (k === '⌫') { s.expr = s.expr.slice(0, -1); s.display = s.expr || '0'; }
        else if (k === '=') {
            var result = safeEval(s.expr);
            if (result.error) { s.display = '错误'; toast(result.error, 'error'); }
            else {
                s.display = String(result.value);
                s.history.unshift(s.expr + ' = ' + s.display);
                s.history = s.history.slice(0, 30);
                renderCalcHistory();
                s.memory = s.expr + ' = ' + s.display;
                s.expr = s.display; // 支持连续运算
            }
        } else if (k === '√' || k === 'x²' || k === 'sin' || k === 'cos' || k === 'tan') {
            var last = extractLastNumber(s.expr);
            var val = parseFloat(last.value);
            var fn = k === '√' ? Math.sqrt : k === 'x²' ? function (x) { return x * x; } :
                k === 'sin' ? Math.sin : k === 'cos' ? Math.cos : Math.tan;
            var r = fn(val);
            s.expr = s.expr.slice(0, last.start) + formatNumber(r);
            s.display = s.expr;
        } else {
            var op = k === '×' ? '*' : k === '÷' ? '/' : k === '−' ? '-' : k;
            s.expr += op; s.display = s.expr;
        }
        renderCalc();
    }
    function extractLastNumber(expr) {
        var m = /(\d+\.?\d*)$/.exec(expr);
        if (!m) return { value: '0', start: expr.length };
        return { value: m[1], start: m.index };
    }
    function formatNumber(n) {
        if (!isFinite(n)) return '0';
        return String(Number(n.toFixed(10)));
    }
    function safeEval(expr) {
        try {
            if (!expr) return { value: 0 };
            if (!/^[\d+\-*/().\s]+$/.test(expr)) return { error: '表达式包含非法字符' };
            var v = Function('"use strict";return (' + expr + ')')();
            if (typeof v !== 'number' || !isFinite(v)) return { error: '计算结果无效' };
            return { value: Number(v.toFixed(10)) };
        } catch (e) { return { error: '表达式格式错误' }; }
    }
    function renderCalc() {
        $('calcDisplay').textContent = calcState.display;
        $('calcMemory').textContent = calcState.memory;
    }
    function renderCalcHistory() {
        var host = $('calcHistory');
        host.innerHTML = calcState.history.map(function (h) { return '<div class="calc-history-item">' + escapeHtml(h) + '</div>'; }).join('') || '<div class="calc-history-item">暂无记录</div>';
    }

    /* ---------- 7. 我的：入口整合 + 统计 ---------- */
    // go 类型：view=切换视图 / focus=切视图并定位高亮 / wrong=进入错题重做 / backup=备份面板
    var MINE_ENTRIES = [
        { label: '每日刷题', icon: 'edit', go: 'view', view: 'quiz', desc: '进入刷题训练' },
        { label: '今日目标', icon: 'target', go: 'focus', view: 'quiz', el: 'quizDailyGoal', desc: 'goal' },
        { label: '答题正确率', icon: 'check', go: 'view', view: 'score', desc: '正确率与能力图谱' },
        { label: '连续打卡', icon: 'calendar', go: 'focus', view: 'quiz', el: 'statStreak', desc: 'streak' },
        { label: '累计答题', icon: 'list', go: 'focus', view: 'quiz', el: 'statTotal', desc: 'total' },
        { label: '错题待复习', icon: 'star', go: 'wrong', desc: 'wrong' },
        { label: '学习数据导入导出', icon: 'download', go: 'backup', desc: 'JSON 备份与恢复' },
        { label: '错题重做', icon: 'shuffle', go: 'wrong', desc: '只做错过的题' },
        { label: '测试成绩查询', icon: 'target', go: 'view', view: 'score', desc: '近 30 天测试' }
    ];
    // 读取最新答题进度（app.js 通过 getter 暴露，导入恢复后依然有效）
    function progress() {
        return global.zkProgress || global.qbProgress || null;
    }
    // 本地日期键：与 app.js 的 qbToday() 保持一致。原先用 toISOString() 取 UTC 日期，
    // 在 UTC+8 的 00:00–08:00 会取到前一天，导致「今日答题」与每日目标统计对不上。
    function localDateKey() {
        var d = new Date();
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
    function qbStats() {
        var p = progress();
        if (!p) return { today: 0, streak: 0, total: 0, wrong: 0, accuracy: '—', goal: 20 };
        var today = localDateKey();
        var ids = (p.dailyLog && p.dailyLog[today] && p.dailyLog[today].ids) || [];
        var graded = ids.filter(function (id) { return p.done[id] && typeof p.done[id].correct === 'boolean'; });
        var right = graded.filter(function (id) { return p.done[id].correct === true; });
        return {
            today: ids.length,
            streak: typeof global.qbStreakDays === 'function' ? global.qbStreakDays() : 0,
            total: Object.keys(p.done || {}).length,
            wrong: (p.wrong || []).length,
            goal: Math.max(1, parseInt(p.dailyGoal, 10) || 20),
            accuracy: graded.length ? Math.round(right.length / graded.length * 100) + '%' : '—'
        };
    }
    function renderMine() {
        var s = qbStats();
        $('mineStats').innerHTML = [
            ['今日答题', s.today + '/' + s.goal], ['答题正确率', s.accuracy], ['连续打卡', s.streak],
            ['累计答题', s.total], ['错题待复习', s.wrong]
        ].map(function (x) { return '<div class="mine-stat-card"><b>' + escapeHtml(x[1]) + '</b><span>' + escapeHtml(x[0]) + '</span></div>'; }).join('');

        $('mineEntries').innerHTML = MINE_ENTRIES.map(function (e, idx) {
            // desc 为占位符时替换成实时数值，让入口本身携带信息
            var desc = e.desc;
            if (desc === 'goal') desc = '今日 ' + s.today + ' / ' + s.goal + ' 题';
            else if (desc === 'streak') desc = s.streak ? '已连续 ' + s.streak + ' 天' : '今天开始打卡';
            else if (desc === 'total') desc = '累计 ' + s.total + ' 题';
            else if (desc === 'wrong') desc = s.wrong ? s.wrong + ' 题待复习' : '暂无错题';
            return '<button class="mine-entry" data-idx="' + idx + '" type="button">' +
                '<svg class="ui-icon" aria-hidden="true"><use href="#i-' + e.icon + '"></use></svg>' +
                '<span class="mine-entry-text"><b>' + escapeHtml(e.label) + '</b><small>' + escapeHtml(desc) + '</small></span>' +
                '<svg class="ui-icon mine-entry-arrow" aria-hidden="true"><use href="#i-chevron-right"></use></svg></button>';
        }).join('');
        bindMineEntries();
    }

    function focusHighlight(id) {
        var el = $(id);
        if (!el) return;
        // 数值本身是内联 span，高亮其外层卡片更醒目
        var box = el.closest('.stat-card') || el;
        box.scrollIntoView({ behavior: 'smooth', block: 'center' });
        box.classList.remove('zk-focus-pulse');
        void box.offsetWidth; // 强制重排，便于重复触发动画
        box.classList.add('zk-focus-pulse');
        setTimeout(function () { box.classList.remove('zk-focus-pulse'); }, 2000);
    }

    function enterWrongMode() {
        var p = progress();
        if (p && !(p.wrong || []).length) { toast('暂无错题，先去刷题积累吧', 'info'); return; }
        switchView('quiz');
        var wrongBtn = document.querySelector('.quiz-mode[data-mode="wrong"]');
        if (wrongBtn) wrongBtn.click();
        else toast('未找到错题模式入口', 'warn');
    }

    function openBackupDialog() {
        if (typeof global.zkChoose !== 'function') { toast('当前环境不支持该操作', 'warn'); return; }
        global.zkChoose('学习数据备份', '可把答题进度、错题、笔记与测试记录导出为 JSON 文件保存，或从备份文件恢复。', [
            { label: '导出备份', value: 'export', primary: true },
            { label: '导入恢复', value: 'import' },
            { label: '取消', value: null }
        ]).then(function (v) {
            if (v === 'export') {
                var exp = $('exportProgressBtn');
                if (exp) { exp.click(); toast('已生成备份文件，请查看浏览器下载', 'success'); }
            } else if (v === 'import') {
                var imp = $('importProgressBtn');
                if (imp) imp.click();
            }
        });
    }

    function bindMineEntries() {
        document.querySelectorAll('.mine-entry').forEach(function (b) {
            b.onclick = function () {
                var entry = MINE_ENTRIES[+b.getAttribute('data-idx')];
                if (!entry) return;
                if (entry.go === 'backup') { openBackupDialog(); return; }
                if (entry.go === 'wrong') { enterWrongMode(); return; }
                switchView(entry.view);
                if (entry.go === 'focus' && entry.el) setTimeout(function () { focusHighlight(entry.el); }, 60);
            };
        });
    }

    /* ---------- 8. 成绩雷达图 + 短板推荐 ---------- */
    var TEST_HISTORY_KEY = 'zk_test_history_v1';
    function readTestHistory() {
        try { return JSON.parse(localStorage.getItem(TEST_HISTORY_KEY)) || []; } catch (e) { return []; }
    }
    function writeTestHistory(h) {
        try { localStorage.setItem(TEST_HISTORY_KEY, JSON.stringify(h)); }
        catch (e) { toast('测试历史保存失败', 'warn'); }
    }
    // 近 30 天实际练习正确率（刷题进度），作为测试无数据维度的真实兜底来源
    function practiceStats() {
        var p = progress();
        if (!p || !p.dailyLog) return { total: 0, correct: 0, acc: 0 };
        var cutoff = Date.now() - 30 * 86400000;
        var total = 0, correct = 0;
        Object.keys(p.dailyLog).forEach(function (day) {
            var t = new Date(day + 'T00:00:00').getTime();
            if (!(t >= cutoff)) return;
            var ids = (p.dailyLog[day] && p.dailyLog[day].ids) || [];
            ids.forEach(function (id) {
                var d = p.done && p.done[id];
                if (d && typeof d.correct === 'boolean') { total += 1; if (d.correct) correct += 1; }
            });
        });
        return { total: total, correct: correct, acc: total ? (correct / total) * 100 : 0 };
    }
    /**
     * 能力评分：正确率 70% + 完成量 30%
     * measured=true 表示来自测试实测；false 表示该维度无测试数据，用近 30 天练习正确率作参考值。
     */
    function abilityScores() {
        var hist = readTestHistory();
        var cutoff = Date.now() - 30 * 86400000;
        var recent = hist.filter(function (h) { return new Date(h.date).getTime() >= cutoff; });
        var agg = {};
        SUBJECTS.forEach(function (s) { agg[s] = { correct: 0, total: 0, count: 0 }; });
        recent.forEach(function (h) {
            var detail = h.detail;
            if (detail && typeof detail === 'object') {
                Object.keys(detail).forEach(function (s) {
                    if (!agg[s]) return;
                    agg[s].correct += detail[s].correct || 0;
                    agg[s].total += detail[s].total || 0;
                    agg[s].count += 1;
                });
            } else {
                // 兼容旧版本记录（无 detail 字段）
                var list = (h.subjects && h.subjects.length) ? h.subjects : ['综合'];
                list.forEach(function (s) {
                    if (!agg[s]) return;
                    agg[s].correct += h.correct || 0;
                    agg[s].total += h.total || 0;
                    agg[s].count += 1;
                });
            }
        });
        var practice = practiceStats();
        var out = {};
        SUBJECTS.forEach(function (s) {
            var a = agg[s];
            if (a.total > 0) {
                var accuracy = (a.correct / a.total) * 100;
                var volume = Math.min(100, a.count * 20); // 每月 5 次测试即完成量满分
                out[s] = { score: Math.round(accuracy * 0.7 + volume * 0.3), measured: true, samples: a.total };
            } else if (practice.total > 0) {
                out[s] = { score: Math.round(practice.acc), measured: false, samples: practice.total };
            } else {
                out[s] = { score: 0, measured: false, samples: 0 };
            }
        });
        return out;
    }
    function renderScore() {
        var scores = abilityScores();
        var hasAny = SUBJECTS.some(function (s) { return scores[s].samples > 0; });
        $('radarWrap').innerHTML = buildRadar(scores);
        $('radarLegend').innerHTML = SUBJECTS.map(function (s) {
            var v = scores[s];
            var tag = v.measured ? '测试' : (v.samples ? '参考' : '待测');
            return '<span class="radar-legend-item' + (v.measured ? '' : ' muted') + '">' + escapeHtml(s) +
                ' <b>' + (v.samples ? v.score : '—') + '</b><em>' + tag + '</em></span>';
        }).join('');

        var host = $('weakRecommend');
        if (!hasAny) {
            host.innerHTML = '<div class="reco-empty">暂无学习数据。完成一次刷题或「测试」后，系统会根据真实正确率自动生成能力图谱与短板建议。</div>';
            var wrap = $('radarWrap');
            if (wrap) wrap.innerHTML = buildRadar(scores) + '<div class="radar-empty-tip">暂无数据 · 完成一次「测试」后生成评分</div>';
            return;
        }
        // 短板维度（<60）生成针对性推荐，每维度至少 3 条
        var weak = SUBJECTS.filter(function (s) { return scores[s].samples > 0 && scores[s].score < 60; });
        if (!weak.length) {
            host.innerHTML = '<div class="reco-empty">当前无能力短板维度，各学科表现良好，继续保持。</div>';
            return;
        }
        host.innerHTML = weak.map(function (s) {
            var recs = RECOMMENDATIONS[s] || [];
            var v = scores[s];
            return '<div class="weak-group"><h4>' + escapeHtml(s) + ' · ' + v.score + ' 分（短板' + (v.measured ? '' : ' · 参考值') + '）</h4><ul>' +
                recs.map(function (r) {
                    var href = r.file ? recFileHref(r.file) : (r.hash || '#');
                    return '<li><a href="' + escapeHtml(href) + '" target="_blank" rel="noopener">' + escapeHtml(r.title) + '</a></li>';
                }).join('') +
                '</ul></div>';
        }).join('');
    }
    function buildRadar(scores) {
        var cx = 230, cy = 210, R = 160, n = 6;
        var angles = [];
        for (var i = 0; i < n; i++) angles.push((-Math.PI / 2) + i * (2 * Math.PI / n));
        function pt(r, a) { return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }
        function poly(r) { return angles.map(function (a) { return pt(r, a).map(function (v) { return v.toFixed(1); }).join(','); }).join(' '); }
        var svg = '<svg viewBox="0 0 460 420" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="六维能力雷达图">';
        [0.25, 0.5, 0.75, 1].forEach(function (f) {
            svg += '<polygon points="' + poly(R * f) + '" fill="none" stroke="#e2e8f0" stroke-width="1"/>';
        });
        angles.forEach(function (a) {
            var p = pt(R, a);
            svg += '<line x1="' + cx + '" y1="' + cy + '" x2="' + p[0].toFixed(1) + '" y2="' + p[1].toFixed(1) + '" stroke="#e2e8f0"/>';
        });
        var dataPts = angles.map(function (a, i) {
            var v = scores[SUBJECTS[i]];
            var s = v && v.samples ? v.score : 0;
            return pt(R * Math.max(4, Math.min(100, s)) / 100, a);
        });
        svg += '<polygon points="' + dataPts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '" fill="rgba(99,102,241,.25)" stroke="#4f46e5" stroke-width="2"/>';
        dataPts.forEach(function (p) { svg += '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="4" fill="#4f46e5"/>'; });
        angles.forEach(function (a, i) {
            var lp = pt(R + 26, a);
            var v = scores[SUBJECTS[i]];
            var label = SUBJECTS[i] + (v && v.samples ? ' ' + v.score : '');
            svg += '<text x="' + lp[0].toFixed(1) + '" y="' + lp[1].toFixed(1) + '" text-anchor="middle" dominant-baseline="middle" font-size="13" fill="#475569">' + label + '</text>';
        });
        return svg + '</svg>';
    }
    // 推荐资料：按路径在清单中定位实际所在仓库，再交给统一解析器生成地址
    function recFileHref(path) {
        var hit = null;
        var list = Array.isArray(global.ZK_MATERIALS) ? global.ZK_MATERIALS : [];
        for (var i = 0; i < list.length; i++) {
            if ((list[i].path || list[i].name) === path) { hit = list[i]; break; }
        }
        return materialHref(hit || { path: path });
    }
    var RECOMMENDATIONS = {
        '语文': [
            { title: '中考语文基础知识梳理', file: '努力自有千钧重_优化版.docx' },
            { title: '作文仿写三篇', file: '作文仿写三篇.docx' },
            { title: '作文素材与范文', file: '作文(1).pdf' }
        ],
        '数学': [
            { title: '数学错题重做（进入刷题筛选）', hash: '#math' },
            { title: '函数与几何专项练习', hash: '#math' },
            { title: '限时计算能力训练', hash: '#math' }
        ],
        '英语': [
            { title: '英语词汇每日积累', hash: '#english' },
            { title: '阅读理解专项训练', hash: '#english' },
            { title: '语法填空易错点整理', hash: '#english' }
        ],
        '科学': [
            { title: '中考科学必刷1000题', file: '中考科学必刷1000题.docx' },
            { title: '易错易混淆专项突破100题', file: '易错易混淆专项突破100题.docx' },
            { title: '科学笔记整理', file: '科学笔记整理.pdf' }
        ],
        '社政': [
            { title: '社政核心概念梳理', hash: '#social' },
            { title: '材料分析题答题规范', hash: '#social' },
            { title: '时政热点专题训练', hash: '#social' }
        ],
        '综合': [
            { title: '中考科学必刷1000题', file: '中考科学必刷1000题.docx' },
            { title: '中考科学模拟卷第01套', file: '中考科学模拟卷第01套.docx' },
            { title: '错题易混专项突破', file: '易错易混淆专项突破100题.docx' }
        ]
    };

    /* ---------- 9. 在线白板（模块内 Canvas） ---------- */
    (function initMiniWhiteboard() {
        var canvas = $('miniWbCanvas');
        if (!canvas) return;
        var ctx = canvas.getContext('2d');
        var drawing = false, tool = 'pen', color = '#1e293b', width = 3, last = null;
        $('miniWbToolbar').addEventListener('click', function (e) {
            var b = e.target.closest('[data-wb-tool]');
            if (b) {
                tool = b.getAttribute('data-wb-tool');
                canvas.style.cursor = tool === 'eraser' ? 'cell' : 'crosshair';
            }
        });
        $('miniWbColor').addEventListener('input', function (e) { color = e.target.value; });
        $('miniWbWidth').addEventListener('input', function (e) { width = parseInt(e.target.value, 10) || 3; });
        $('miniWbClear').addEventListener('click', function () {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            toast('白板已清空', 'success');
        });
        $('miniWbExport').addEventListener('click', function () {
            try {
                var a = document.createElement('a');
                a.download = '白板-' + new Date().toISOString().slice(0, 10) + '.png';
                a.href = canvas.toDataURL('image/png');
                a.click();
                toast('白板已导出为图片', 'success');
            } catch (e) { toast('导出失败', 'error'); }
        });
        function pos(e) {
            var r = canvas.getBoundingClientRect();
            return { x: (e.clientX - r.left) * canvas.width / r.width, y: (e.clientY - r.top) * canvas.height / r.height };
        }
        canvas.addEventListener('pointerdown', function (e) {
            drawing = true; last = pos(e); canvas.setPointerCapture(e.pointerId);
        });
        canvas.addEventListener('pointermove', function (e) {
            if (!drawing) return;
            var p = pos(e);
            ctx.beginPath();
            ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y);
            ctx.strokeStyle = tool === 'eraser' ? '#ffffff' : color;
            ctx.lineWidth = tool === 'eraser' ? width * 6 : width;
            ctx.lineCap = 'round'; ctx.lineJoin = 'round';
            ctx.stroke();
            last = p;
        });
        ['pointerup', 'pointercancel'].forEach(function (ev) { canvas.addEventListener(ev, function () { drawing = false; last = null; }); });
    })();

    /* ---------- 10. 快速笔记（Obsidian 模式：富文本/标签/搜索/持久化） ---------- */
    var NOTES_KEY = 'zk_notes_v1';
    var notes = [], currentNoteId = null, noteTagFilter = 'all', editingTags = [];
    function loadNotes() {
        try { notes = JSON.parse(localStorage.getItem(NOTES_KEY)) || []; }
        catch (e) { notes = []; }
    }
    function saveNotes() {
        try { localStorage.setItem(NOTES_KEY, JSON.stringify(notes)); return true; }
        catch (e) { toast('笔记存储空间不足', 'warn'); return false; }
    }
    function initNotes() {
        var editor = $('noteEditor');
        if (editor.dataset.ready) return;
        editor.dataset.ready = '1';
        loadNotes();
        $('noteNewBtn').addEventListener('click', function () { createNote(); });
        $('noteSaveBtn').addEventListener('click', function () { saveCurrentNote(); });
        $('noteDeleteBtn').addEventListener('click', function () { deleteCurrentNote(); });
        $('noteSearch').addEventListener('input', renderNoteList);
        // 粘贴富文本时做白名单清洗，防止外链图片、内联样式与事件属性进入笔记
        editor.addEventListener('paste', function (e) {
            var html = e.clipboardData && e.clipboardData.getData('text/html');
            if (!html) return; // 纯文本粘贴交给浏览器默认行为
            e.preventDefault();
            var clean = sanitizeNoteHtml(html);
            if (document.queryCommandSupported && document.queryCommandSupported('insertHTML')) {
                document.execCommand('insertHTML', false, clean);
            } else {
                document.execCommand('insertText', false, clean.replace(/<[^>]+>/g, ''));
            }
        });
        document.querySelector('.note-editor-toolbar').addEventListener('click', function (e) {
            var b = e.target.closest('[data-note-cmd]');
            if (!b) return;
            var cmd = b.getAttribute('data-note-cmd');
            if (cmd === 'formatBlock') document.execCommand('formatBlock', false, 'h3');
            else document.execCommand(cmd, false, null);
            editor.focus();
        });
        $('noteTagInput').addEventListener('keydown', function (e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                var t = this.value.trim();
                if (t && editingTags.indexOf(t) < 0) { editingTags.push(t); renderNoteTagPreview(); }
                this.value = '';
            }
        });
        renderNoteList();
    }
    function createNote() {
        currentNoteId = 'n' + Date.now().toString(36);
        editingTags = [];
        $('noteTitle').value = '';
        $('noteEditor').innerHTML = '';
        renderNoteTagPreview();
        $('noteTitle').focus();
    }
    function saveCurrentNote() {
        // 未显式新建时仅生成 ID，不调用 createNote()（否则会清空用户已填写的内容）
        if (!currentNoteId) { currentNoteId = 'n' + Date.now().toString(36); editingTags = []; }
        var n = notes.find(function (x) { return x.id === currentNoteId; });
        var title = $('noteTitle').value.trim() || '未命名笔记';
        if (!n) { n = { id: currentNoteId }; notes.unshift(n); }
        n.title = title;
        n.content = sanitizeNoteHtml($('noteEditor').innerHTML);
        n.tags = editingTags.slice();
        n.updated = Date.now();
        if (saveNotes()) { renderNoteList(); toast('笔记已保存', 'success'); }
    }
    function deleteCurrentNote() {
        if (!currentNoteId) return;
        global.zkConfirm('确定删除当前笔记吗？此操作不可恢复。', '删除笔记', true).then(function (ok) {
            if (!ok) return;
            notes = notes.filter(function (x) { return x.id !== currentNoteId; });
            saveNotes(); createNote(); renderNoteList(); toast('笔记已删除', 'success');
        });
    }
    function openNote(id) {
        var n = notes.find(function (x) { return x.id === id; });
        if (!n) return;
        currentNoteId = n.id; editingTags = (n.tags || []).slice();
        $('noteTitle').value = n.title || '';
        $('noteEditor').innerHTML = sanitizeNoteHtml(n.content || '');
        renderNoteTagPreview();
    }
    function renderNoteList() {
        var kw = ($('noteSearch').value || '').trim().toLowerCase();
        var filtered = notes.filter(function (n) {
            var text = (n.title + ' ' + stripHtml(n.content) + ' ' + (n.tags || []).join(' ')).toLowerCase();
            if (noteTagFilter !== 'all' && (n.tags || []).indexOf(noteTagFilter) < 0) return false;
            return !kw || text.indexOf(kw) >= 0;
        });
        $('noteList').innerHTML = filtered.length ? filtered.map(function (n) {
            return '<div class="note-list-item' + (n.id === currentNoteId ? ' active' : '') + '" data-id="' + escapeHtml(n.id) + '">' +
                '<b>' + escapeHtml(n.title || '未命名') + '</b><small>' + new Date(n.updated || Date.now()).toLocaleString('zh-CN') + '</small></div>';
        }).join('') : '<div class="mod-empty" style="padding:16px">暂无笔记</div>';
        $('noteList').onclick = function (e) {
            var it = e.target.closest('.note-list-item');
            if (it) openNote(it.getAttribute('data-id'));
        };
        // 标签集合
        var tags = [];
        notes.forEach(function (n) { (n.tags || []).forEach(function (t) { if (tags.indexOf(t) < 0) tags.push(t); }); });
        $('noteTags').innerHTML = '<span class="note-tag' + (noteTagFilter === 'all' ? ' active' : '') + '" data-tag="all">全部</span>' +
            tags.map(function (t) { return '<span class="note-tag' + (noteTagFilter === t ? ' active' : '') + '" data-tag="' + escapeHtml(t) + '">' + escapeHtml(t) + '</span>'; }).join('');
        $('noteTags').onclick = function (e) {
            var t = e.target.closest('.note-tag');
            if (t) { noteTagFilter = t.getAttribute('data-tag'); renderNoteList(); }
        };
    }
    function renderNoteTagPreview() {
        $('noteTagPreview').innerHTML = editingTags.map(function (t) { return '<span class="note-tag-chip">' + escapeHtml(t) + '</span>'; }).join('');
    }
    function stripHtml(s) { return String(s || '').replace(/<[^>]+>/g, ' '); }

    /* ---------- 11. 功能插槽（标准化扩展点） ---------- */
    global.zkRegisterTool = function (tool) {
        // tool: { id, label, icon, desc, html, init, onShow, onHide, viewClass }
        var host = $('toolSlotHost');
        if (!host || !tool || !tool.id) return false;
        if ($('view-' + tool.id)) return true; // 幂等：重复注册直接忽略
        var btn = document.createElement('button');
        btn.className = 'side-sub';
        btn.setAttribute('type', 'button');
        btn.setAttribute('data-view', tool.id);
        btn.innerHTML = '<svg class="ui-icon" aria-hidden="true"><use href="#i-' + (tool.icon || 'grid') + '"></use></svg><span class="side-label">' + escapeHtml(tool.label || tool.id) + '</span>';
        btn.addEventListener('click', function () { switchView(tool.id); });
        host.appendChild(btn);
        var view = document.createElement('section');
        view.className = 'mod-view' + (tool.viewClass ? ' ' + tool.viewClass : '');
        view.id = 'view-' + tool.id;
        view.setAttribute('data-view', tool.id);
        view.innerHTML = (tool.head === false ? '' : '<div class="mod-head"><h2>' + escapeHtml(tool.label || tool.id) + '</h2><p>' + escapeHtml(tool.desc || '由扩展插槽注入的工具') + '</p></div>') + (tool.html || '');
        $('viewShell').appendChild(view);
        toolHooks[tool.id] = {
            show: typeof tool.onShow === 'function' ? tool.onShow : (typeof tool.init === 'function' ? tool.init : null),
            hide: typeof tool.onHide === 'function' ? tool.onHide : null
        };
        if (typeof tool.init === 'function') tool.init();
        return true;
    };

    /* ---------- 初始视图 ---------- */
    switchView('preview');
})(window);
