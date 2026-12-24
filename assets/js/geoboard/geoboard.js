/* ============================================================
 * geoboard/geoboard.js — 几何画板主模块
 * 三层画布：SVG（几何对象/测量/网格）+ Canvas（手写笔迹）+ HTML 浮层（批注气泡）
 * 能力：约束构造、手动拖拽、逐对象动画轨道、函数图像、图片底图与物理标定、
 *       受力矢量、手写/锚定/参数化批注、撤销重做、场景存取与导出。
 * ============================================================ */
import * as M from './math.js';
import { Scene, uid } from './model.js';

const STORE_KEY = 'zk_geoboard_scenes_v1';
const IDB_NAME = 'zk-geoboard';
const IDB_STORE = 'assets';

const TOOL_GROUPS = [
    {
        name: '基础',
        tools: [
            { id: 'select', label: '选择', icon: '↖', tip: '选择 / 拖动对象（空白处拖动平移）' },
            { id: 'point', label: '点', icon: '•', tip: '点击画布创建自由点' },
            { id: 'segment', label: '线段', icon: '╱', tip: '依次点击两个点创建线段' },
            { id: 'line', label: '直线', icon: '∞', tip: '依次点击两个点创建直线' },
            { id: 'ray', label: '射线', icon: '→', tip: '依次点击两个点创建射线' },
            { id: 'circle', label: '圆', icon: '○', tip: '先点圆心，再点圆上一点' },
            { id: 'polygon', label: '多边形', icon: '△', tip: '依次点击顶点，双击或回车闭合' }
        ]
    },
    {
        name: '曲线与构造',
        tools: [
            { id: 'func', label: '函数', icon: 'ƒ', tip: '输入函数表达式绘制图像' },
            { id: 'midpoint', label: '中点', icon: '◇', tip: '点击两个点生成中点' },
            { id: 'perp', label: '垂线', icon: '⊥', tip: '先点一个点，再点一条线生成垂线' },
            { id: 'parallel', label: '平行线', icon: '∥', tip: '先点一个点，再点一条线生成平行线' },
            { id: 'intersect', label: '交点', icon: '✕', tip: '依次点击两条线/圆生成交点' },
            { id: 'vector', label: '矢量', icon: '↗', tip: '先点起点，再点终点绘制矢量' }
        ]
    },
    {
        name: '测量与批注',
        tools: [
            { id: 'measure-length', label: '长度', icon: '📏', tip: '点击两点测量距离' },
            { id: 'measure-angle', label: '角度', icon: '∡', tip: '依次点击三点测量夹角（第二点为顶点）' },
            { id: 'measure-area', label: '面积', icon: '▦', tip: '点击多边形测量面积' },
            { id: 'text', label: '文本', icon: 'T', tip: '点击画布添加文本' },
            { id: 'ink', label: '手写', icon: '✎', tip: '按住拖动手写批注' },
            { id: 'eraser', label: '橡皮', icon: '⌫', tip: '点击笔迹或批注删除' }
        ]
    },
    {
        name: '素材',
        tools: [
            { id: 'image', label: '图片', icon: '🖼', tip: '上传题图 / 照片作为底图' },
            { id: 'calibrate', label: '标定', icon: '📐', tip: '在底图上点击两点并输入实际距离' },
            { id: 'pan', label: '平移', icon: '✥', tip: '拖动平移画布' }
        ]
    }
];

const TEMPLATES = {
    triangle: {
        title: '三角形内角和',
        make() {
            const s = new Scene({ title: '三角形内角和' });
            const A = s.addObject({ type: 'point', x: -2.5, y: -1.6, label: 'A' });
            const B = s.addObject({ type: 'point', x: 2.8, y: -1.6, label: 'B' });
            const C = s.addObject({ type: 'point', x: 0.4, y: 2.2, label: 'C' });
            s.addObject({ type: 'segment', a: A.id, b: B.id, color: '#4f46e5' });
            s.addObject({ type: 'segment', a: B.id, b: C.id, color: '#4f46e5' });
            s.addObject({ type: 'segment', a: C.id, b: A.id, color: '#4f46e5' });
            s.addObject({ type: 'measure', kind: 'angle', refs: [B.id, A.id, C.id], digits: 1 });
            s.addObject({ type: 'measure', kind: 'angle', refs: [A.id, B.id, C.id], digits: 1 });
            s.addObject({ type: 'measure', kind: 'angle', refs: [A.id, C.id, B.id], digits: 1 });
            return s;
        }
    },
    midsegment: {
        title: '中点与中位线',
        make() {
            const s = new Scene({ title: '中点与中位线' });
            const A = s.addObject({ type: 'point', x: -3.2, y: -1.8, label: 'A' });
            const B = s.addObject({ type: 'point', x: 3.2, y: -1.8, label: 'B' });
            const C = s.addObject({ type: 'point', x: 0.2, y: 2.6, label: 'C' });
            s.addObject({ type: 'segment', a: A.id, b: B.id });
            s.addObject({ type: 'segment', a: B.id, b: C.id });
            s.addObject({ type: 'segment', a: C.id, b: A.id });
            const D = s.addObject({ type: 'point', role: 'dependent', def: { kind: 'midpoint', a: A.id, b: B.id }, label: 'D', color: '#dc2626' });
            const E = s.addObject({ type: 'point', role: 'dependent', def: { kind: 'midpoint', a: A.id, b: C.id }, label: 'E', color: '#dc2626' });
            s.addObject({ type: 'segment', a: D.id, b: E.id, color: '#dc2626' });
            s.addObject({ type: 'measure', kind: 'length', refs: [D.id, E.id] });
            s.addObject({ type: 'measure', kind: 'length', refs: [B.id, C.id] });
            return s;
        }
    },
    circle: {
        title: '圆心角与圆周运动',
        make() {
            const s = new Scene({ title: '圆心角与圆周运动' });
            const O = s.addObject({ type: 'point', x: 0, y: 0, label: 'O' });
            const A = s.addObject({ type: 'point', x: 2.4, y: 0, label: 'A' });
            const C = s.addObject({ type: 'circle', center: O.id, through: A.id, color: '#4f46e5' });
            const B = s.addObject({ type: 'point', role: 'dependent', def: { kind: 'onCircle', circle: C.id, angle: 1.05 }, label: 'B', color: '#dc2626' });
            s.addObject({ type: 'segment', a: O.id, b: B.id, color: '#dc2626' });
            s.addObject({ type: 'segment', a: A.id, b: B.id, color: '#059669' });
            s.addObject({ type: 'measure', kind: 'angle', refs: [A.id, O.id, B.id], digits: 1 });
            s.addObject({ type: 'measure', kind: 'length', refs: [A.id, B.id] });
            s.addTrack({ target: B.id, mode: 'orbit', center: O.id, radius: 2.4, period: 6, loop: 'cycle' });
            return s;
        }
    },
    parabola: {
        title: '抛物线参数动画',
        make() {
            const s = new Scene({ title: '抛物线参数动画' });
            const f = s.addObject({ type: 'func', expr: 'a*x^2+b*x+c', params: { a: 0.35, b: 0, c: -1.2 }, color: '#7c3aed' });
            const P = s.addObject({ type: 'point', role: 'dependent', def: { kind: 'onFunc', func: f.id, x: 1.5 }, label: 'P', color: '#dc2626' });
            s.addObject({ type: 'segment', a: P.id, b: P.id });
            s.addTrack({ target: P.id, mode: 'alongFunc', func: f.id, from: -2.6, to: 2.6, period: 5, loop: 'pingpong' });
            return s;
        }
    },
    forces: {
        title: '斜面受力分解',
        make() {
            const s = new Scene({ title: '斜面受力分解' });
            const A = s.addObject({ type: 'point', x: -4.2, y: -2.4, label: 'A' });
            const B = s.addObject({ type: 'point', x: 4.2, y: -1.4, label: 'B' });
            const ramp = s.addObject({ type: 'segment', a: A.id, b: B.id, color: '#475569' });
            const cart = s.addObject({ type: 'point', role: 'dependent', def: { kind: 'onLine', line: ramp.id, t: 0.35 }, label: 'M', color: '#dc2626' });
            s.addObject({ type: 'vector', origin: cart.id, dx: 0, dy: -2.2, label: 'G', color: '#dc2626' });
            s.addObject({ type: 'vector', origin: cart.id, dx: -0.52, dy: 2.1, label: 'N', color: '#059669' });
            s.addObject({ type: 'vector', origin: cart.id, dx: -1.3, dy: 0.16, label: 'f', color: '#d97706' });
            s.addTrack({ target: cart.id, mode: 'alongSegment', line: ramp.id, from: 0.12, to: 0.88, period: 5, loop: 'pingpong' });
            return s;
        }
    },
    reflection: {
        title: '光的反射（入射角自动扫描）',
        make() {
            const s = new Scene({ title: '光的反射' });
            const A = s.addObject({ type: 'point', x: -4, y: -2, label: 'A' });
            const B = s.addObject({ type: 'point', x: 4, y: -2, label: 'B' });
            const mirror = s.addObject({ type: 'segment', a: A.id, b: B.id, color: '#475569' });
            const O = s.addObject({ type: 'point', role: 'dependent', def: { kind: 'onLine', line: mirror.id, t: 0.5 }, label: 'O', color: '#4f46e5' });
            const C = s.addObject({ type: 'point', role: 'dependent', def: { kind: 'onLine', line: mirror.id, t: 0.5 }, label: 'N', color: '#64748b', visible: true });
            const P = s.addObject({ type: 'point', x: -1.8, y: 1.6, label: 'P', color: '#dc2626' });
            const Q = s.addObject({ type: 'point', role: 'dependent', def: { kind: 'reflect', p: P.id, line: mirror.id }, label: 'Q', color: '#059669' });
            s.addObject({ type: 'segment', a: P.id, b: O.id, color: '#dc2626' });
            s.addObject({ type: 'segment', a: O.id, b: Q.id, color: '#059669' });
            s.addObject({ type: 'segment', a: C.id, b: P.id, color: '#94a3b8' });
            s.addObject({ type: 'measure', kind: 'angle', refs: [P.id, O.id, C.id], digits: 1 });
            s.addObject({ type: 'measure', kind: 'angle', refs: [C.id, O.id, Q.id], digits: 1 });
            s.addTrack({ target: P.id, mode: 'orbit', center: O.id, radius: 2.3, period: 7, loop: 'pingpong', arc: { from: 1.15, to: 2.0 } });
            return s;
        }
    },
    pendulum: {
        title: '单摆摆动',
        make() {
            const s = new Scene({ title: '单摆摆动' });
            const O = s.addObject({ type: 'point', x: 0, y: 3, label: 'O' });
            const B = s.addObject({ type: 'point', x: 1.6, y: 0.4, label: 'B', color: '#dc2626' });
            s.addObject({ type: 'segment', a: O.id, b: B.id, color: '#334155' });
            s.addObject({ type: 'circle', center: O.id, through: B.id, color: '#cbd5e1' });
            s.addObject({ type: 'measure', kind: 'length', refs: [O.id, B.id] });
            s.addTrack({ target: B.id, mode: 'swing', pivot: O.id, length: 3, amplitude: 35, period: 3.2, loop: 'cycle' });
            return s;
        }
    },
    bisector: {
        title: '垂直平分线',
        make() {
            const s = new Scene({ title: '垂直平分线' });
            const A = s.addObject({ type: 'point', x: -3, y: 0, label: 'A' });
            const B = s.addObject({ type: 'point', x: 3, y: 0, label: 'B' });
            const seg = s.addObject({ type: 'segment', a: A.id, b: B.id });
            const Mid = s.addObject({ type: 'point', role: 'dependent', def: { kind: 'midpoint', a: A.id, b: B.id }, label: 'M', color: '#dc2626' });
            const perp = s.addObject({ type: 'line', def: { kind: 'perp', p: Mid.id, line: seg.id }, color: '#4f46e5' });
            const P = s.addObject({ type: 'point', role: 'dependent', def: { kind: 'onLine', line: perp.id, t: 1.8 }, label: 'P', color: '#059669' });
            s.addObject({ type: 'segment', a: P.id, b: A.id, color: '#059669' });
            s.addObject({ type: 'segment', a: P.id, b: B.id, color: '#059669' });
            s.addObject({ type: 'measure', kind: 'length', refs: [P.id, A.id] });
            s.addObject({ type: 'measure', kind: 'length', refs: [P.id, B.id] });
            s.addTrack({ target: P.id, mode: 'alongLine', line: perp.id, from: -2, to: 2.4, period: 5, loop: 'pingpong' });
            return s;
        }
    }
};

function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* ---------- IndexedDB（图片二进制） ---------- */
function idbOpen() {
    return new Promise(function (resolve, reject) {
        if (!window.indexedDB) return reject(new Error('IndexedDB 不可用'));
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = function () { if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE); };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error || new Error('IndexedDB 打开失败')); };
    });
}
async function idbPut(key, blob) {
    const db = await idbOpen();
    return new Promise(function (resolve, reject) {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(blob, key);
        tx.oncomplete = function () { db.close(); resolve(true); };
        tx.onerror = function () { db.close(); reject(tx.error); };
    });
}
async function idbGet(key) {
    const db = await idbOpen();
    return new Promise(function (resolve, reject) {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = function () { db.close(); resolve(req.result || null); };
        req.onerror = function () { db.close(); reject(req.error); };
    });
}
async function idbDel(key) {
    const db = await idbOpen();
    return new Promise(function (resolve) {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(key);
        tx.oncomplete = function () { db.close(); resolve(true); };
        tx.onerror = function () { db.close(); resolve(false); };
    });
}

/* ============================================================ */
export function mount(root, api) {
    api = api || {};
    const toast = typeof api.toast === 'function' ? api.toast : function (m) { console.log(m); };
    const confirmBox = typeof api.confirm === 'function' ? api.confirm : function (m) { return Promise.resolve(window.confirm(m)); };

    let scene = new Scene();
    let tool = 'select';
    let selection = null;
    let hoverId = null;
    let pending = [];           // 多步工具的已选对象
    let cursorWorld = null;     // 当前指针世界坐标（预览线用）
    let drag = null;
    const pointers = new Map();
    let undoStack = [];
    let redoStack = [];
    let anim = { playing: false, elapsed: 0, speed: 1, lastTs: 0, raf: 0 };
    let saveTimer = 0;
    let propsDirty = true;
    const imgCache = new Map(); // blobKey -> {url, img}
    let stageW = 800, stageH = 520, dpr = 1;
    let modalResolve = null;
    let modalMode = 'text';

    /* ---------- DOM ---------- */
    root.innerHTML = [
        '<div class="gb-root" id="gbRoot" tabindex="-1">',
        '  <div class="gb-topbar">',
        '    <input class="gb-title" id="gbTitle" type="text" maxlength="40" value="未命名场景" aria-label="场景标题">',
        '    <select class="gb-select" id="gbTemplate" aria-label="教学模板"><option value="">教学模板…</option></select>',
        '    <div class="gb-top-actions">',
        '      <button type="button" class="gb-tbtn" data-act="undo" title="撤销 (Ctrl+Z)" aria-label="撤销">↶</button>',
        '      <button type="button" class="gb-tbtn" data-act="redo" title="重做 (Ctrl+Y)" aria-label="重做">↷</button>',
        '      <button type="button" class="gb-tbtn" data-act="save" title="保存到场景库">保存</button>',
        '      <button type="button" class="gb-tbtn" data-act="scenes" title="打开场景库">场景库</button>',
        '      <button type="button" class="gb-tbtn" data-act="param" title="添加参数化批注（实时测量文本）">参数批注</button>',
        '      <button type="button" class="gb-tbtn" data-act="export" title="导出 PNG / SVG / JSON">导出</button>',
        '      <button type="button" class="gb-tbtn" data-act="full" title="全屏演示">全屏</button>',
        '      <button type="button" class="gb-tbtn gb-only-mobile" data-act="props" title="属性面板">属性</button>',
        '    </div>',
        '    <label class="gb-check"><input type="checkbox" id="gbGrid" checked> 网格</label>',
        '    <label class="gb-check"><input type="checkbox" id="gbSnap"> 吸附</label>',
        '    <div class="gb-export-menu" id="gbExportMenu" hidden>',
        '      <button type="button" data-export="png">导出 PNG 图片</button>',
        '      <button type="button" data-export="svg">导出 SVG 矢量</button>',
        '      <button type="button" data-export="json">导出场景 JSON</button>',
        '      <button type="button" data-export="import">导入场景 JSON</button>',
        '    </div>',
        '  </div>',
        '  <div class="gb-main">',
        '    <aside class="gb-tools" id="gbTools" aria-label="绘图工具"></aside>',
        '    <div class="gb-stage">',
        '      <div class="gb-canvas" id="gbCanvas" tabindex="0" role="application" aria-label="几何画板画布">',
        '        <svg class="gb-svg" id="gbSvg" xmlns="http://www.w3.org/2000/svg"></svg>',
        '        <canvas class="gb-ink" id="gbInk"></canvas>',
        '        <div class="gb-overlay" id="gbOverlay"></div>',
        '        <div class="gb-hint" id="gbHint"></div>',
        '      </div>',
        '      <div class="gb-timeline" id="gbTimeline">',
        '        <div class="gb-tl-bar">',
        '          <button type="button" class="gb-tbtn primary" id="gbPlay" aria-label="播放">▶ 播放</button>',
        '          <button type="button" class="gb-tbtn" id="gbStep" title="单步前进 0.1 秒">单步</button>',
        '          <input type="range" id="gbTime" min="0" max="100" value="0" aria-label="时间轴进度">',
        '          <span class="gb-time-label" id="gbTimeLabel">0.0s</span>',
        '          <select id="gbSpeed" class="gb-select" aria-label="播放速度">',
        '            <option value="0.25">0.25×</option><option value="0.5">0.5×</option>',
        '            <option value="1" selected>1×</option><option value="2">2×</option><option value="4">4×</option>',
        '          </select>',
        '          <button type="button" class="gb-tbtn" id="gbResetTime" title="回到起点">归零</button>',
        '        </div>',
        '        <div class="gb-tl-lanes" id="gbLanes"></div>',
        '      </div>',
        '    </div>',
        '    <aside class="gb-props" id="gbProps" aria-label="属性面板"></aside>',
        '  </div>',
        '  <input type="file" id="gbImageFile" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden>',
        '  <input type="file" id="gbSceneFile" accept="application/json,.json" hidden>',
        '  <div class="gb-modal" id="gbModal" hidden>',
        '    <div class="gb-modal-card" role="dialog" aria-modal="true" aria-labelledby="gbModalTitle">',
        '      <h3 id="gbModalTitle">输入</h3>',
        '      <p id="gbModalDesc"></p>',
        '      <input type="text" id="gbModalInput" autocomplete="off">',
        '      <div class="gb-modal-list" id="gbModalList"></div>',
        '      <div class="gb-modal-actions">',
        '        <button type="button" class="gb-tbtn" id="gbModalCancel">取消</button>',
        '        <button type="button" class="gb-tbtn primary" id="gbModalOk">确定</button>',
        '      </div>',
        '    </div>',
        '  </div>',
        '</div>'
    ].join('\n');

    const $ = function (id) { return root.querySelector('#' + id); };
    const gbRoot = $('gbRoot');
    const canvasEl = $('gbCanvas');
    const svgEl = $('gbSvg');
    const inkEl = $('gbInk');
    const overlayEl = $('gbOverlay');
    const hintEl = $('gbHint');
    const toolsEl = $('gbTools');
    const propsEl = $('gbProps');
    const lanesEl = $('gbLanes');
    const titleEl = $('gbTitle');
    const modalEl = $('gbModal');
    const modalInput = $('gbModalInput');

    /* ---------- 工具渲染 ---------- */
    toolsEl.innerHTML = TOOL_GROUPS.map(function (g) {
        return '<div class="gb-tool-group"><div class="gb-tool-group-name">' + esc(g.name) + '</div><div class="gb-tool-grid">' +
            g.tools.map(function (t) {
                return '<button type="button" class="gb-tool" data-tool="' + t.id + '" title="' + esc(t.tip) + '" aria-label="' + esc(t.label) + '"><span class="gb-tool-icon">' + t.icon + '</span><span class="gb-tool-name">' + esc(t.label) + '</span></button>';
            }).join('') + '</div></div>';
    }).join('');
    toolsEl.addEventListener('click', function (e) {
        const b = e.target.closest('[data-tool]');
        if (!b) return;
        setTool(b.getAttribute('data-tool'));
    });

    Object.keys(TEMPLATES).forEach(function (k) {
        const opt = document.createElement('option');
        opt.value = k; opt.textContent = TEMPLATES[k].title;
        $('gbTemplate').appendChild(opt);
    });

    /* ---------- 坐标变换 ---------- */
    function toScreen(p) {
        const v = scene.viewport;
        return { x: p.x * v.scale + v.tx, y: v.ty - p.y * v.scale };
    }
    function toWorld(sx, sy) {
        const v = scene.viewport;
        return { x: (sx - v.tx) / v.scale, y: (v.ty - sy) / v.scale };
    }
    function snap(p) {
        const v = scene.viewport;
        if (!v.snap) return p;
        const g = v.grid || 1;
        return { x: Math.round(p.x / g) * g, y: Math.round(p.y / g) * g };
    }
    function eventLocal(e) {
        const r = canvasEl.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    function scaleInfo() {
        const c = scene.calibration;
        if (!c.enabled || !c.p1 || !c.p2) return null;
        const d = Math.hypot(c.p2[0] - c.p1[0], c.p2[1] - c.p1[1]);
        if (d < 1e-6) return null;
        return { perWorld: c.realDistance / d, unit: c.unit || 'm' };
    }
    function unitLen(worldDist) {
        const s = scaleInfo();
        return s ? worldDist * s.perWorld : worldDist;
    }
    function fmtLen(worldDist) {
        const s = scaleInfo();
        return M.fmt(s ? worldDist * s.perWorld : worldDist, 2) + (s ? ' ' + s.unit : '');
    }
    function fmtArea(worldArea) {
        const s = scaleInfo();
        return s ? M.fmt(worldArea * s.perWorld * s.perWorld, 2) + ' ' + s.unit + '²' : M.fmt(worldArea, 2);
    }

    /* ---------- 尺寸 ---------- */
    function resize() {
        const r = canvasEl.getBoundingClientRect();
        stageW = Math.max(200, r.width);
        stageH = Math.max(200, r.height);
        dpr = Math.min(2, window.devicePixelRatio || 1);
        svgEl.setAttribute('viewBox', '0 0 ' + stageW + ' ' + stageH);
        svgEl.setAttribute('width', stageW);
        svgEl.setAttribute('height', stageH);
        inkEl.width = Math.round(stageW * dpr);
        inkEl.height = Math.round(stageH * dpr);
        inkEl.style.width = stageW + 'px';
        inkEl.style.height = stageH + 'px';
        render();
    }
    if (window.ResizeObserver) {
        new ResizeObserver(function () { resize(); }).observe(canvasEl);
    } else {
        window.addEventListener('resize', resize);
    }

    /* ---------- 提示 ---------- */
    let hintTimer = 0;
    function setHint(text, sticky) {
        hintEl.textContent = text || '';
        hintEl.classList.toggle('show', !!text);
        if (hintTimer) clearTimeout(hintTimer);
        if (text && !sticky) hintTimer = setTimeout(function () { hintEl.classList.remove('show'); }, 2600);
    }
    function toolHint(id) {
        const g = TOOL_GROUPS.reduce(function (acc, grp) { return acc.concat(grp.tools); }, []);
        const t = g.find(function (x) { return x.id === id; });
        return t ? t.tip : '';
    }

    /* ---------- 撤销 / 重做 ---------- */
    function snapshot() { return JSON.stringify(scene.toJSON()); }
    function pushUndo() {
        undoStack.push(snapshot());
        if (undoStack.length > 40) undoStack.shift();
        redoStack.length = 0;
    }
    function restore(json) {
        try {
            scene = Scene.fromJSON(JSON.parse(json));
            if (selection && !scene.byId(selection)) selection = null;
            titleEl.value = scene.title || '未命名场景';
            pending = [];
            syncControls();
            renderAll();
            scheduleSave();
        } catch (e) { toast('场景恢复失败', 'error'); }
    }
    function undo() {
        if (!undoStack.length) { toast('没有可撤销的操作', 'info', 1200); return; }
        redoStack.push(snapshot());
        restore(undoStack.pop());
    }
    function redo() {
        if (!redoStack.length) { toast('没有可重做的操作', 'info', 1200); return; }
        undoStack.push(snapshot());
        restore(redoStack.pop());
    }

    /* ---------- 渲染：SVG ---------- */
    function measureLabel(m) {
        const refs = (m.refs || []).map(function (id) { return scene.pos(id); });
        const objs = (m.refs || []).map(function (id) { return scene.byId(id); });
        if (m.kind === 'length' && refs[0] && refs[1]) {
            return (objs[0].label || '') + (objs[1].label || '') + ' = ' + fmtLen(M.dist(refs[0], refs[1]));
        }
        if (m.kind === 'angle' && refs[0] && refs[1] && refs[2]) {
            return '∠' + (objs[0].label || '') + (objs[1].label || '') + (objs[2].label || '') + ' = ' + M.fmt(M.deg(M.angleAt(refs[0], refs[1], refs[2])), m.digits == null ? 1 : m.digits) + '°';
        }
        if (m.kind === 'area' && refs.length >= 3) {
            return 'S = ' + fmtArea(M.polygonArea(refs));
        }
        return '';
    }

    function measureAnchor(m) {
        const refs = (m.refs || []).map(function (id) { return scene.pos(id); }).filter(Boolean);
        if (!refs.length) return null;
        if (m.kind === 'angle' && refs[1]) {
            const u = M.norm(M.sub(refs[0], refs[1])), v = M.norm(M.sub(refs[2], refs[1]));
            const bis = M.norm(M.add(u, v));
            const r = 0.9;
            return { x: refs[1].x + bis.x * r, y: refs[1].y + bis.y * r };
        }
        let sx = 0, sy = 0;
        refs.forEach(function (p) { sx += p.x; sy += p.y; });
        return { x: sx / refs.length, y: sy / refs.length };
    }

    function arrowPath(p0, p1, size) {
        const d = M.sub(p1, p0);
        const l = M.len(d);
        if (l < 1e-6) return '';
        const u = { x: d.x / l, y: d.y / l };
        const n = M.perp(u);
        const base = { x: p1.x - u.x * size, y: p1.y - u.y * size };
        const left = { x: base.x + n.x * size * 0.45, y: base.y + n.y * size * 0.45 };
        const right = { x: base.x - n.x * size * 0.45, y: base.y - n.y * size * 0.45 };
        return [p0, p1, left, right];
    }

    function renderSvg() {
        scene.solve();
        const v = scene.viewport;
        const W = stageW, H = stageH;
        let s = '';
        // 网格
        if (v.showGrid) {
            let step = (v.grid || 1) * v.scale;
            while (step > 0 && step < 12) step *= 5;
            if (step >= 12) {
                const x0 = ((v.tx % step) + step) % step;
                const y0 = ((v.ty % step) + step) % step;
                s += '<g class="gb-grid">';
                for (let x = x0; x < W; x += step) s += '<line x1="' + x.toFixed(1) + '" y1="0" x2="' + x.toFixed(1) + '" y2="' + H + '"/>';
                for (let y = y0; y < H; y += step) s += '<line x1="0" y1="' + y.toFixed(1) + '" x2="' + W + '" y2="' + y.toFixed(1) + '"/>';
                s += '</g>';
            }
        }
        // 坐标轴
        if (v.showGrid) {
            const o = toScreen({ x: 0, y: 0 });
            s += '<g class="gb-axes">';
            if (o.y >= 0 && o.y <= H) s += '<line x1="0" y1="' + o.y.toFixed(1) + '" x2="' + W + '" y2="' + o.y.toFixed(1) + '"/>';
            if (o.x >= 0 && o.x <= W) s += '<line x1="' + o.x.toFixed(1) + '" y1="0" x2="' + o.x.toFixed(1) + '" y2="' + H + '"/>';
            s += '</g>';
        }
        // 图片底图
        scene.images.forEach(function (im) {
            const entry = imgCache.get(im.blobKey);
            if (!entry || !entry.url) return;
            const tl = toScreen({ x: im.x, y: im.y + im.h });
            s += '<image href="' + entry.url + '" x="' + tl.x.toFixed(1) + '" y="' + tl.y.toFixed(1) +
                '" width="' + (im.w * v.scale).toFixed(1) + '" height="' + (im.h * v.scale).toFixed(1) +
                '" opacity="' + (im.opacity == null ? 0.7 : im.opacity) + '" preserveAspectRatio="none" pointer-events="none"/>';
        });
        // 标定线
        const cal = scene.calibration;
        if (cal.enabled && cal.p1 && cal.p2) {
            const a = toScreen({ x: cal.p1[0], y: cal.p1[1] });
            const b = toScreen({ x: cal.p2[0], y: cal.p2[1] });
            s += '<g class="gb-cal"><line x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '"/>' +
                '<text x="' + ((a.x + b.x) / 2).toFixed(1) + '" y="' + ((a.y + b.y) / 2 - 8).toFixed(1) + '">' + esc(M.fmt(cal.realDistance, 2) + ' ' + (cal.unit || 'm')) + '</text></g>';
        }
        // 对象
        scene.objects.forEach(function (o) {
            if (!o.visible) return;
            const selected = o.id === selection;
            const hovered = o.id === hoverId;
            const cls = 'gb-obj' + (selected ? ' sel' : '') + (hovered ? ' hov' : '');
            const col = o.color || '#4f46e5';
            if (o.type === 'point') {
                const p = scene.pos(o.id);
                if (!p) return;
                const sp = toScreen(p);
                const r = selected ? 6.5 : (hovered ? 5.8 : 4.6);
                const isDep = !!o.def || o.role === 'dependent';
                const fill = o.role === 'locked' ? '#64748b' : (isDep ? '#ffffff' : col);
                s += '<g class="' + cls + '" data-oid="' + esc(o.id) + '">' +
                    '<circle class="gb-pt-hit" cx="' + sp.x.toFixed(1) + '" cy="' + sp.y.toFixed(1) + '" r="14" fill="transparent"/>' +
                    '<circle cx="' + sp.x.toFixed(1) + '" cy="' + sp.y.toFixed(1) + '" r="' + r + '" fill="' + fill + '" stroke="' + col + '" stroke-width="2"/>';
                if (o.label) s += '<text class="gb-label" x="' + (sp.x + 9).toFixed(1) + '" y="' + (sp.y - 9).toFixed(1) + '">' + esc(o.label) + '</text>';
                s += '</g>';
            } else if (o.type === 'segment' || o.type === 'line' || o.type === 'ray') {
                const g = scene.lineGeom(o.id);
                if (!g) return;
                const a = toScreen(g.a), b = toScreen(g.b);
                const w = selected ? 4 : 2.4;
                s += '<line class="' + cls + '" data-oid="' + esc(o.id) + '" x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '" stroke="' + col + '" stroke-width="' + w + '" stroke-linecap="round"/>';
            } else if (o.type === 'circle') {
                const c = scene.circleGeom(o.id);
                if (!c) return;
                const cp = toScreen(c.c);
                s += '<circle class="' + cls + '" data-oid="' + esc(o.id) + '" cx="' + cp.x.toFixed(1) + '" cy="' + cp.y.toFixed(1) + '" r="' + (c.r * v.scale).toFixed(1) + '" fill="none" stroke="' + col + '" stroke-width="' + (selected ? 4 : 2.4) + '"/>';
            } else if (o.type === 'polygon') {
                const pts = (o.pts || []).map(function (id) { return scene.pos(id); }).filter(Boolean);
                if (pts.length < 2) return;
                const sp = pts.map(toScreen).map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
                s += '<polygon class="' + cls + '" data-oid="' + esc(o.id) + '" points="' + sp + '" fill="' + col + '" fill-opacity="' + (selected ? 0.16 : 0.08) + '" stroke="' + col + '" stroke-width="' + (selected ? 4 : 2.4) + '"/>';
            } else if (o.type === 'vector') {
                const org = scene.pos(o.origin);
                if (!org) return;
                const tip = { x: org.x + (Number(o.dx) || 0), y: org.y + (Number(o.dy) || 0) };
                const a = toScreen(org), b = toScreen(tip);
                const pts = arrowPath(a, b, 11);
                const poly = pts.slice(1).map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
                const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
                const ang = Math.atan2(tip.y - org.y, tip.x - org.x);
                const mag = M.len({ x: tip.x - org.x, y: tip.y - org.y });
                const magText = scaleInfo() ? ' ' + M.fmt(unitLen(mag), 2) + ' ' + (o.unit || scaleInfo().unit) : '';
                s += '<g class="' + cls + '" data-oid="' + esc(o.id) + '">' +
                    '<line x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '" stroke="' + col + '" stroke-width="' + (selected ? 3.6 : 2.6) + '"/>' +
                    '<polygon points="' + poly + '" fill="' + col + '"/>' +
                    (o.label ? '<text class="gb-label" x="' + (mid.x + 10).toFixed(1) + '" y="' + (mid.y - 8).toFixed(1) + '" fill="' + col + '">' + esc(o.label) + (o.showMag ? esc(magText) : '') + '</text>' : '') +
                    '<circle cx="' + b.x.toFixed(1) + '" cy="' + b.y.toFixed(1) + '" r="7" fill="transparent"/>' +
                    '</g>';
            } else if (o.type === 'func') {
                const fn = M.compileExpr(o.expr, ['a', 'b', 'c', 'k']);
                if (!fn) return;
                const xmin = toWorld(0, H).x, xmax = toWorld(W, 0).x;
                const steps = 240;
                let d = '', started = false, prevY = null;
                for (let i = 0; i <= steps; i++) {
                    const x = xmin + (xmax - xmin) * i / steps;
                    const y = fn(Object.assign({ x: x }, o.params || {}));
                    if (!isFinite(y)) { started = false; continue; }
                    const sp = toScreen({ x: x, y: y });
                    if (sp.y < -2000 || sp.y > H + 2000) { started = false; continue; }
                    if (prevY !== null && Math.abs(sp.y - prevY) > H * 3) started = false;
                    d += (started ? 'L' : 'M') + sp.x.toFixed(1) + ' ' + sp.y.toFixed(1);
                    started = true; prevY = sp.y;
                }
                s += '<path class="' + cls + '" data-oid="' + esc(o.id) + '" d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + (selected ? 4 : 2.6) + '"/>';
            } else if (o.type === 'text') {
                const sp = toScreen({ x: o.x, y: o.y });
                s += '<text class="gb-text ' + cls + '" data-oid="' + esc(o.id) + '" x="' + sp.x.toFixed(1) + '" y="' + sp.y.toFixed(1) + '" fill="' + col + '">' + esc(o.text || '') + '</text>';
            } else if (o.type === 'measure') {
                const txt = measureLabel(o);
                const anc = measureAnchor(o);
                if (!txt || !anc) return;
                const sp = toScreen(anc);
                const tw = txt.length * 8.2 + 12;
                s += '<g class="gb-measure ' + cls + '" data-oid="' + esc(o.id) + '">' +
                    '<rect x="' + (sp.x - tw / 2).toFixed(1) + '" y="' + (sp.y - 20).toFixed(1) + '" width="' + tw.toFixed(1) + '" height="22" rx="6"/>' +
                    '<text x="' + sp.x.toFixed(1) + '" y="' + (sp.y - 5).toFixed(1) + '">' + esc(txt) + '</text></g>';
            }
        });
        // 预览线（多步工具）
        if (pending.length && cursorWorld) {
            const lastId = pending[pending.length - 1];
            const last = typeof lastId === 'string' && scene.byId(lastId) && scene.byId(lastId).type === 'point' ? scene.pos(lastId) : lastId;
            if (last && typeof last.x === 'number') {
                const a = toScreen(last), b = toScreen(cursorWorld);
                s += '<line class="gb-preview" x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '"/>';
            }
        }
        svgEl.innerHTML = s;
    }

    /* ---------- 渲染：手写层 ---------- */
    function renderInk() {
        const ctx = inkEl.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, inkEl.width, inkEl.height);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const v = scene.viewport;
        scene.annotations.ink.forEach(function (st) {
            const pts = st.points || [];
            if (!pts.length) return;
            ctx.strokeStyle = st.color || '#dc2626';
            ctx.lineWidth = Math.max(1, (st.width || 3) * v.scale);
            ctx.lineCap = 'round'; ctx.lineJoin = 'round';
            ctx.beginPath();
            const p0 = toScreen({ x: pts[0][0], y: pts[0][1] });
            ctx.moveTo(p0.x, p0.y);
            if (pts.length === 1) { ctx.lineTo(p0.x + 0.1, p0.y + 0.1); }
            for (let i = 1; i < pts.length - 1; i++) {
                const a = toScreen({ x: pts[i][0], y: pts[i][1] });
                const b = toScreen({ x: pts[i + 1][0], y: pts[i + 1][1] });
                ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
            }
            if (pts.length > 1) {
                const last = toScreen({ x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] });
                ctx.lineTo(last.x, last.y);
            }
            ctx.stroke();
        });
    }

    /* ---------- 参数化批注求值 ---------- */
    function refPoint(ref) {
        const k = String(ref || '').trim();
        if (!k) return null;
        const direct = scene.pos(k);
        if (direct) return direct;
        const o = scene.objects.find(function (x) { return x.type === 'point' && x.label === k; });
        return o ? scene.pos(o.id) : null;
    }
    function evalParametric(text) {
        return String(text || '').replace(/\{\{\s*([^}]+)\s*\}\}/g, function (m, expr) {
            try {
                const t = expr.trim();
                let mm = t.match(/^len\(\s*([^,]+)\s*,\s*([^)]+)\s*\)$/i);
                if (mm) { const a = refPoint(mm[1]), b = refPoint(mm[2]); return a && b ? fmtLen(M.dist(a, b)) : '?'; }
                mm = t.match(/^angle\(\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^)]+)\s*\)$/i);
                if (mm) { const a = refPoint(mm[1]), b = refPoint(mm[2]), c = refPoint(mm[3]); return a && b && c ? M.fmt(M.deg(M.angleAt(a, b, c)), 1) + '°' : '?'; }
                mm = t.match(/^area\(\s*([^)]+)\)$/i);
                if (mm) {
                    const pts = mm[1].split(',').map(function (x) { return refPoint(x); }).filter(Boolean);
                    return pts.length >= 3 ? fmtArea(M.polygonArea(pts)) : '?';
                }
                mm = t.match(/^coords\(\s*([^)]+)\)$/i);
                if (mm) { const p = refPoint(mm[1]); return p ? '(' + M.fmt(p.x, 2) + ', ' + M.fmt(p.y, 2) + ')' : '?'; }
            } catch (e) { /* ignore */ }
            return m;
        });
    }

    /* ---------- 渲染：HTML 浮层 ---------- */
    function renderOverlay() {
        let h = '';
        scene.annotations.anchored.forEach(function (a) {
            const p = scene.pos(a.target);
            if (!p) return;
            const sp = toScreen(p);
            h += '<div class="gb-bubble anchored" data-ann="' + esc(a.id) + '" style="left:' + (sp.x + (a.dx || 14)).toFixed(1) + 'px;top:' + (sp.y + (a.dy || -30)).toFixed(1) + 'px">' + esc(a.text || '') + '</div>';
        });
        scene.annotations.parametric.forEach(function (a) {
            const sp = toScreen({ x: a.x, y: a.y });
            h += '<div class="gb-bubble param" data-ann="' + esc(a.id) + '" style="left:' + sp.x.toFixed(1) + 'px;top:' + sp.y.toFixed(1) + 'px">' + esc(evalParametric(a.text)) + '</div>';
        });
        overlayEl.innerHTML = h;
    }

    function render() {
        renderSvg();
        renderInk();
        renderOverlay();
    }
    function renderAll() {
        render();
        renderProps();
        renderLanes();
        syncControls();
    }
    function requestRender() {
        if (window.__gbRaf) return;
        window.__gbRaf = requestAnimationFrame(function () { window.__gbRaf = 0; render(); });
    }

    /* ---------- 命中测试 ---------- */
    function hitTest(sx, sy, opts) {
        opts = opts || {};
        const v = scene.viewport;
        const tol = Math.max(10, 14 / v.scale);
        // 1) 点
        let best = null, bestD = tol;
        scene.points().forEach(function (p) {
            if (!p.visible) return;
            const pp = scene.pos(p.id);
            if (!pp) return;
            const sp = toScreen(pp);
            const d = Math.hypot(sp.x - sx, sp.y - sy);
            if (d <= bestD) { bestD = d; best = { type: 'point', id: p.id }; }
        });
        if (best && !opts.types) return best;
        if (opts.pointsOnly) return null;
        // 2) 矢量端点 / 其他对象
        for (let i = scene.objects.length - 1; i >= 0; i--) {
            const o = scene.objects[i];
            if (!o.visible) continue;
            if (opts.types && opts.types.indexOf(o.type) < 0) continue;
            if (o.type === 'vector') {
                const org = scene.pos(o.origin);
                if (!org) continue;
                const tip = { x: org.x + (Number(o.dx) || 0), y: org.y + (Number(o.dy) || 0) };
                const st = toScreen(tip);
                if (Math.hypot(st.x - sx, st.y - sy) <= tol) return { type: 'vector', id: o.id, sub: 'tip' };
            } else if (o.type === 'segment' || o.type === 'line' || o.type === 'ray') {
                const g = scene.lineGeom(o.id);
                if (!g) continue;
                const a = toScreen(g.a), b = toScreen(g.b);
                if (o.type === 'segment') {
                    if (M.distToSegment({ x: sx, y: sy }, a, b) <= tol) return { type: 'object', id: o.id };
                } else {
                    // 直线/射线：点到无限直线距离
                    const d = M.distToSegment({ x: sx, y: sy }, a, { x: a.x + (b.x - a.x) * 1000, y: a.y + (b.y - a.y) * 1000 });
                    if (d <= tol) return { type: 'object', id: o.id };
                }
            } else if (o.type === 'circle') {
                const c = scene.circleGeom(o.id);
                if (!c) continue;
                const cp = toScreen(c.c);
                const r = c.r * v.scale;
                if (Math.abs(Math.hypot(cp.x - sx, cp.y - sy) - r) <= tol) return { type: 'object', id: o.id };
            } else if (o.type === 'polygon') {
                const pts = (o.pts || []).map(function (id) { return scene.pos(id); }).filter(Boolean).map(toScreen);
                for (let k = 0; k < pts.length; k++) {
                    const a = pts[k], b = pts[(k + 1) % pts.length];
                    if (M.distToSegment({ x: sx, y: sy }, a, b) <= tol) return { type: 'object', id: o.id };
                }
            } else if (o.type === 'func') {
                // 函数曲线：按屏幕 x 采样比较 y
                const fn = M.compileExpr(o.expr, ['a', 'b', 'c', 'k']);
                if (!fn) continue;
                const w = toWorld(sx, sy);
                const yv = fn(Object.assign({ x: w.x }, o.params || {}));
                if (isFinite(yv)) {
                    const sp = toScreen({ x: w.x, y: yv });
                    if (Math.abs(sp.y - sy) <= tol) return { type: 'object', id: o.id };
                }
            } else if (o.type === 'measure' || o.type === 'text') {
                const anc = o.type === 'measure' ? measureAnchor(o) : { x: o.x, y: o.y };
                if (!anc) continue;
                const sp = toScreen(anc);
                if (Math.abs(sp.x - sx) <= 70 && Math.abs(sp.y - (o.type === 'measure' ? sp.y - 10 : sp.y)) <= 16) return { type: 'object', id: o.id };
            }
        }
        return null;
    }

    /* ---------- 工具切换 ---------- */
    function setTool(id) {
        tool = id;
        pending = [];
        drag = null;
        toolsEl.querySelectorAll('.gb-tool').forEach(function (b) {
            b.classList.toggle('active', b.getAttribute('data-tool') === id);
        });
        canvasEl.classList.toggle('mode-ink', id === 'ink');
        canvasEl.classList.toggle('mode-pan', id === 'pan');
        setHint(toolHint(id) || '', true);
    }

    /* ---------- 选择与属性面板 ---------- */
    function select(id) {
        selection = id;
        renderProps();
        requestRender();
    }

    function trackOf(pointId) {
        return scene.tracks.find(function (t) { return t.target === pointId; });
    }

    function pointOptions(excludeId) {
        return scene.points().filter(function (p) { return p.id !== excludeId; })
            .map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.label || p.id) + '</option>'; }).join('');
    }
    function lineOptions() {
        return scene.objects.filter(function (o) { return o.type === 'segment' || o.type === 'line' || o.type === 'ray'; })
            .map(function (o) { return '<option value="' + esc(o.id) + '">' + esc(o.label || o.id) + '</option>'; }).join('');
    }
    function funcOptions() {
        return scene.objects.filter(function (o) { return o.type === 'func'; })
            .map(function (o) { return '<option value="' + esc(o.id) + '">y = ' + esc(o.expr) + '</option>'; }).join('');
    }

    function renderProps() {
        const o = selection ? scene.byId(selection) : null;
        if (!o) {
            propsEl.innerHTML = [
                '<div class="gb-props-empty">',
                '<b>属性面板</b>',
                '<p>在画布上选中一个对象后，可在这里修改标签、颜色、运动角色与动画轨道。</p>',
                '<ul class="gb-tips">',
                '<li>选择工具下拖动空白处平移，滚轮 / 双指缩放</li>',
                '<li>拖拽自由点即可实时联动所有从属对象</li>',
                '<li>为点添加轨道后，可在底部时间轴播放动画</li>',
                '<li>Ctrl+Z 撤销，Delete 删除选中对象</li>',
                '</ul>',
                scene.calibration.enabled ? '<p class="gb-cal-info">当前标定：1 单位 = ' + esc(M.fmt(scene.calibration.realDistance, 2) + ' ' + (scene.calibration.unit || 'm')) + '</p>' : '',
                '</div>'
            ].join('');
            return;
        }
        const typeNames = { point: '点', segment: '线段', line: '直线', ray: '射线', circle: '圆', polygon: '多边形', vector: '矢量', func: '函数', text: '文本', measure: '测量' };
        let h = '<div class="gb-props-head"><b>' + esc(typeNames[o.type] || o.type) + '</b>' +
            '<span class="gb-props-actions">' +
            '<button type="button" class="gb-tbtn gb-only-mobile" data-prop-act="close" title="收起属性面板">收起</button>' +
            '<button type="button" class="gb-tbtn danger" data-prop-act="delete" title="删除对象">删除</button>' +
            '</span></div>';
        // 通用：标签 / 颜色 / 可见
        if (o.type === 'point' || o.type === 'segment' || o.type === 'line' || o.type === 'ray' || o.type === 'vector') {
            h += '<label class="gb-field"><span>标签</span><input type="text" data-prop="label" value="' + esc(o.label || '') + '" maxlength="12"></label>';
        }
        h += '<label class="gb-field"><span>颜色</span><input type="color" data-prop="color" value="' + esc(o.color || '#4f46e5') + '"></label>';
        h += '<label class="gb-field inline"><input type="checkbox" data-prop="visible"' + (o.visible ? ' checked' : '') + '><span>显示</span></label>';

        if (o.type === 'point') {
            const p = scene.pos(o.id);
            h += '<div class="gb-section"><div class="gb-section-title">运动角色</div>' +
                '<label class="gb-field"><span>角色</span><select data-prop="role">' +
                '<option value="free"' + (o.role === 'free' ? ' selected' : '') + '>自由点（可拖动）</option>' +
                '<option value="driven"' + (o.role === 'driven' ? ' selected' : '') + '>动点（绑定轨道）</option>' +
                '<option value="locked"' + (o.role === 'locked' ? ' selected' : '') + '>锁定（不可拖动）</option>' +
                '</select></label>';
            if (!o.def && p) {
                h += '<div class="gb-field-row"><label class="gb-field"><span>x</span><input type="number" step="0.1" data-prop="x" value="' + M.fmt(p.x, 2) + '"></label>' +
                    '<label class="gb-field"><span>y</span><input type="number" step="0.1" data-prop="y" value="' + M.fmt(p.y, 2) + '"></label></div>';
            } else {
                h += '<p class="gb-note">从属点：由约束自动计算，拖动它可调整所在位置参数。</p>';
            }
            if (scene.constraints.some(function (c) { return c.a === o.id || c.point === o.id || (c.members || []).indexOf(o.id) >= 0; })) {
                h += '<p class="gb-note">已绑定约束：拖动时自动保持几何关系。</p>';
            }
            h += '</div>';
            // 动画轨道
            const tr = trackOf(o.id);
            h += '<div class="gb-section"><div class="gb-section-title">动画轨道</div>';
            if (!tr) {
                h += '<label class="gb-field"><span>模式</span><select id="gbTrackMode">' +
                    '<option value="orbit">绕点圆周运动</option>' +
                    '<option value="alongSegment">沿线段往复</option>' +
                    '<option value="alongLine">沿直线往复</option>' +
                    '<option value="alongFunc">沿函数图像</option>' +
                    '<option value="param">参数方程 x(t), y(t)</option>' +
                    '<option value="swing">摆动（单摆）</option>' +
                    '</select></label>' +
                    '<button type="button" class="gb-tbtn primary" data-track-act="add">添加轨道</button>';
            } else {
                const modeNames = { orbit: '绕点圆周运动', alongSegment: '沿线段往复', alongLine: '沿直线往复', alongFunc: '沿函数图像', param: '参数方程', swing: '摆动（单摆）' };
                h += '<p class="gb-note">当前模式：' + esc(modeNames[tr.mode] || tr.mode) + '</p>';
                if (tr.mode === 'orbit') {
                    h += '<label class="gb-field"><span>圆心</span><select data-tf="center">' + pointOptions(o.id) + '</select></label>' +
                        '<label class="gb-field"><span>半径</span><input type="number" step="0.1" data-tf="radius" value="' + (tr.radius || 2) + '"></label>';
                } else if (tr.mode === 'alongSegment' || tr.mode === 'alongLine') {
                    h += '<label class="gb-field"><span>路径</span><select data-tf="line">' + lineOptions() + '</select></label>' +
                        '<label class="gb-field"><span>范围</span><input type="text" data-tf="range" value="' + ((tr.from == null ? 0.1 : tr.from) + ',' + (tr.to == null ? 0.9 : tr.to)) + '"></label>';
                } else if (tr.mode === 'alongFunc') {
                    h += '<label class="gb-field"><span>函数</span><select data-tf="func">' + funcOptions() + '</select></label>' +
                        '<label class="gb-field"><span>范围</span><input type="text" data-tf="range" value="' + ((tr.from == null ? -2 : tr.from) + ',' + (tr.to == null ? 2 : tr.to)) + '"></label>';
                } else if (tr.mode === 'param') {
                    h += '<label class="gb-field"><span>x(t)</span><input type="text" data-tf="exprX" value="' + esc(tr.exprX || '2*cos(t)') + '"></label>' +
                        '<label class="gb-field"><span>y(t)</span><input type="text" data-tf="exprY" value="' + esc(tr.exprY || '2*sin(t)') + '"></label>';
                } else if (tr.mode === 'swing') {
                    h += '<label class="gb-field"><span>悬点</span><select data-tf="pivot">' + pointOptions(o.id) + '</select></label>' +
                        '<label class="gb-field"><span>摆长</span><input type="number" step="0.1" data-tf="length" value="' + (tr.length || 3) + '"></label>' +
                        '<label class="gb-field"><span>摆角°</span><input type="number" step="1" data-tf="amplitude" value="' + (tr.amplitude || 30) + '"></label>';
                }
                h += '<div class="gb-field-row"><label class="gb-field"><span>周期 s</span><input type="number" step="0.1" min="0.2" data-tf="period" value="' + (tr.period || 6) + '"></label>' +
                    '<label class="gb-field"><span>相位</span><input type="number" step="0.1" data-tf="phase" value="' + (tr.phase || 0) + '"></label></div>' +
                    '<label class="gb-field"><span>循环</span><select data-tf="loop">' +
                    '<option value="pingpong"' + (tr.loop === 'pingpong' ? ' selected' : '') + '>往复</option>' +
                    '<option value="cycle"' + (tr.loop === 'cycle' ? ' selected' : '') + '>循环</option>' +
                    '<option value="once"' + (tr.loop === 'once' ? ' selected' : '') + '>单次</option>' +
                    '</select></label>' +
                    '<label class="gb-field inline"><input type="checkbox" data-tf="enabled"' + (tr.enabled ? ' checked' : '') + '><span>启用轨道</span></label>' +
                    '<button type="button" class="gb-tbtn danger" data-track-act="remove">移除轨道</button>';
            }
            h += '</div>';
        } else if (o.type === 'circle') {
            const c = scene.circleGeom(o.id);
            if (c) h += '<p class="gb-note">半径：' + esc(fmtLen(c.r)) + '</p>';
        } else if (o.type === 'vector') {
            const mag = Math.hypot(Number(o.dx) || 0, Number(o.dy) || 0);
            h += '<p class="gb-note">模长：' + esc(fmtLen(mag)) + '，方向：' + M.fmt(M.deg(Math.atan2(o.dy, o.dx)), 1) + '°</p>' +
                '<label class="gb-field inline"><input type="checkbox" data-prop="showMag"' + (o.showMag ? ' checked' : '') + '><span>显示模长</span></label>' +
                '<button type="button" class="gb-tbtn" data-prop-act="decompose">正交分解 Fx / Fy</button>';
        } else if (o.type === 'polygon') {
            const pts = (o.pts || []).map(function (id) { return scene.pos(id); }).filter(Boolean);
            if (pts.length >= 3) {
                let per = 0;
                for (let i = 0; i < pts.length; i++) per += M.dist(pts[i], pts[(i + 1) % pts.length]);
                h += '<p class="gb-note">面积：' + esc(fmtArea(M.polygonArea(pts))) + '，周长：' + esc(fmtLen(per)) + '</p>';
            }
        } else if (o.type === 'func') {
            h += '<label class="gb-field"><span>表达式</span><input type="text" data-prop="expr" value="' + esc(o.expr) + '" placeholder="如 a*x^2+b*x+c"></label>';
            const pr = o.params || {};
            h += '<div class="gb-field-row"><label class="gb-field"><span>a</span><input type="number" step="0.1" data-param="a" value="' + (pr.a == null ? 1 : pr.a) + '"></label>' +
                '<label class="gb-field"><span>b</span><input type="number" step="0.1" data-param="b" value="' + (pr.b == null ? 0 : pr.b) + '"></label>' +
                '<label class="gb-field"><span>c</span><input type="number" step="0.1" data-param="c" value="' + (pr.c == null ? 0 : pr.c) + '"></label></div>';
        } else if (o.type === 'text') {
            h += '<label class="gb-field"><span>内容</span><input type="text" data-prop="text" value="' + esc(o.text || '') + '"></label>';
        } else if (o.type === 'measure') {
            h += '<label class="gb-field"><span>小数位</span><input type="number" min="0" max="4" data-prop="digits" value="' + (o.digits == null ? 2 : o.digits) + '"></label>';
        }
        // 批注区（选中点时）
        if (o.type === 'point') {
            h += '<div class="gb-section"><div class="gb-section-title">批注</div>' +
                '<button type="button" class="gb-tbtn" data-prop-act="anchor">添加锚定批注</button></div>';
        }
        propsEl.innerHTML = h;
        // 轨道下拉框回填选中值
        const tr = o.type === 'point' ? trackOf(o.id) : null;
        if (tr) {
            const sel = function (k, v) { const el = propsEl.querySelector('[data-tf="' + k + '"]'); if (el) el.value = v; };
            if (tr.mode === 'orbit') { sel('center', tr.center || ''); }
            if (tr.mode === 'alongSegment' || tr.mode === 'alongLine') { sel('line', tr.line || ''); }
            if (tr.mode === 'alongFunc') { sel('func', tr.func || ''); }
            if (tr.mode === 'swing') { sel('pivot', tr.pivot || ''); }
        }
        // 函数对象：从属点下拉框默认值无需处理
    }

    /* ---------- 属性面板事件 ---------- */
    propsEl.addEventListener('change', function (e) {
        const el = e.target;
        if (!selection) return;
        const o = scene.byId(selection);
        if (!o) return;
        const prop = el.getAttribute('data-prop');
        const tf = el.getAttribute('data-tf');
        const prm = el.getAttribute('data-param');
        if (prop) {
            pushUndo();
            if (prop === 'visible') o.visible = el.checked;
            else if (prop === 'role') {
                o.role = el.value;
                if (o.role === 'locked' && !scene.constraints.some(function (c) { return c.type === 'fixed' && c.point === o.id; })) {
                    scene.constraints.push({ type: 'fixed', point: o.id });
                } else if (o.role !== 'locked') {
                    scene.constraints = scene.constraints.filter(function (c) { return !(c.type === 'fixed' && c.point === o.id); });
                }
                if (o.role === 'driven' && !trackOf(o.id)) {
                    // 切到动点时若没有轨道，自动补一条默认轨道
                    addTrackFor(o, 'orbit');
                }
            } else if (prop === 'x' || prop === 'y') {
                const v = Number(el.value);
                if (isFinite(v)) { o[prop] = v; scene.invalidate(); }
            } else if (prop === 'digits') {
                o.digits = Math.max(0, Math.min(4, Number(el.value) || 0));
            } else if (prop === 'expr') {
                if (M.compileExpr(el.value, ['a', 'b', 'c', 'k'])) o.expr = el.value;
                else { toast('函数表达式无法识别', 'warn'); renderProps(); return; }
            } else {
                o[prop] = el.type === 'checkbox' ? el.checked : el.value;
            }
            afterChange();
            return;
        }
        if (prm) {
            pushUndo();
            o.params = Object.assign({}, o.params || {});
            const v = Number(el.value);
            if (isFinite(v)) o.params[prm] = v;
            afterChange();
            return;
        }
        if (tf) {
            const tr = trackOf(o.id);
            if (!tr) return;
            pushUndo();
            if (tf === 'enabled') tr.enabled = el.checked;
            else if (tf === 'range') {
                const parts = el.value.split(/[,，]/).map(Number);
                if (parts.length === 2 && parts.every(isFinite)) { tr.from = parts[0]; tr.to = parts[1]; }
                else { toast('范围格式应为 起点,终点，例如 -2,2', 'warn'); }
            } else if (tf === 'period' || tf === 'phase' || tf === 'radius' || tf === 'length' || tf === 'amplitude') {
                const v = Number(el.value);
                if (isFinite(v)) {
                    if (tf === 'period') tr.period = Math.max(0.2, v);
                    else if (tf === 'amplitude') tr.amplitude = Math.max(1, Math.min(90, v));
                    else tr[tf] = v;
                }
            } else {
                tr[tf] = el.value;
            }
            afterChange();
        }
    });

    propsEl.addEventListener('click', function (e) {
        const b = e.target.closest('[data-prop-act],[data-track-act]');
        if (!b) return;
        const act = b.getAttribute('data-prop-act') || b.getAttribute('data-track-act');
        if (act === 'close') { gbRoot.classList.remove('props-open'); return; }
        const o = selection ? scene.byId(selection) : null;
        if (act === 'delete' && o) {
            pushUndo();
            scene.removeObject(o.id);
            selection = null;
            afterChange();
            return;
        }
        if (!o) return;
        if (act === 'anchor') {
            askText('添加锚定批注', '输入批注内容（会跟随 ' + (o.label || '该点') + ' 移动）', '例如：此处支持力最大').then(function (v) {
                if (!v) return;
                pushUndo();
                scene.annotations.anchored.push({ id: uid('an'), target: o.id, dx: 16, dy: -32, text: v });
                afterChange();
            });
            return;
        }
        if (act === 'decompose') {
            pushUndo();
            const ox = Number(o.dx) || 0, oy = Number(o.dy) || 0;
            const origin = o.origin;
            const base = o.label || 'F';
            scene.addObject({ type: 'vector', origin: origin, dx: ox, dy: 0, label: base + 'x', color: '#0891b2', showMag: true });
            scene.addObject({ type: 'vector', origin: origin, dx: 0, dy: oy, label: base + 'y', color: '#db2777', showMag: true });
            toast('已添加正交分量 ' + base + 'x / ' + base + 'y', 'success');
            afterChange();
            return;
        }
        if (act === 'add') {
            const modeEl = propsEl.querySelector('#gbTrackMode');
            addTrackFor(o, modeEl ? modeEl.value : 'orbit');
            return;
        }
        if (act === 'remove') {
            pushUndo();
            const tr = trackOf(o.id);
            if (tr) scene.removeTrack(tr.id);
            if (o.role === 'driven') o.role = 'free';
            afterChange();
            return;
        }
    });

    function addTrackFor(point, mode) {
        pushUndo();
        const others = scene.points().filter(function (p) { return p.id !== point.id; });
        const lines = scene.objects.filter(function (o) { return o.type === 'segment' || o.type === 'line' || o.type === 'ray'; });
        const funcs = scene.objects.filter(function (o) { return o.type === 'func'; });
        const track = { target: point.id, mode: mode, period: 6, loop: 'pingpong', phase: 0, enabled: true };
        if (mode === 'orbit') {
            if (!others.length) { toast('需要至少两个点才能设置圆心', 'warn'); return; }
            track.center = others[0].id;
            track.radius = M.round(M.dist(scene.pos(point.id) || { x: 0, y: 0 }, scene.pos(others[0].id) || { x: 0, y: 0 }), 2) || 2;
            track.loop = 'cycle';
        } else if (mode === 'alongSegment' || mode === 'alongLine') {
            if (!lines.length) { toast('请先绘制一条线段或直线', 'warn'); return; }
            track.line = lines[0].id; track.from = 0.1; track.to = 0.9;
        } else if (mode === 'alongFunc') {
            if (!funcs.length) { toast('请先绘制函数图像', 'warn'); return; }
            track.func = funcs[0].id; track.from = -2; track.to = 2;
        } else if (mode === 'param') {
            track.exprX = '2*cos(t)'; track.exprY = '2*sin(t)'; track.loop = 'cycle';
        } else if (mode === 'swing') {
            if (!others.length) { toast('需要至少两个点才能设置悬点', 'warn'); return; }
            track.pivot = others[0].id;
            track.length = M.round(M.dist(scene.pos(point.id) || { x: 0, y: 0 }, scene.pos(others[0].id) || { x: 0, y: 0 }), 2) || 3;
            track.amplitude = 30; track.loop = 'cycle';
        }
        point.role = 'driven';
        scene.addTrack(track);
        afterChange();
        toast('已为 ' + (point.label || '该点') + ' 添加动画轨道', 'success');
    }

    /* ---------- 时间轴 ---------- */
    function renderLanes() {
        if (!scene.tracks.length) {
            lanesEl.innerHTML = '<span class="gb-lane-empty">暂无动画轨道：选中一个点，在右侧属性面板添加轨道；或从「教学模板」载入示例。</span>';
            return;
        }
        const modeNames = { orbit: '绕点圆周', alongSegment: '沿线段', alongLine: '沿直线', alongFunc: '沿函数', param: '参数方程', swing: '单摆摆动' };
        lanesEl.innerHTML = scene.tracks.map(function (tr) {
            const o = scene.byId(tr.target);
            return '<div class="gb-lane' + (tr.enabled ? '' : ' off') + '">' +
                '<button type="button" class="gb-lane-toggle" data-lane-toggle="' + esc(tr.id) + '" title="启用/停用轨道">' + (tr.enabled ? '●' : '○') + '</button>' +
                '<span class="gb-lane-name">' + esc((o && o.label) || '?') + ' · ' + esc(modeNames[tr.mode] || tr.mode) + '</span>' +
                '<span class="gb-lane-meta">T=' + M.fmt(tr.period || 6, 1) + 's · ' + esc(tr.loop === 'pingpong' ? '往复' : tr.loop === 'once' ? '单次' : '循环') + '</span>' +
                '<button type="button" class="gb-lane-del" data-lane-del="' + esc(tr.id) + '" title="移除轨道">×</button>' +
                '</div>';
        }).join('');
    }
    lanesEl.addEventListener('click', function (e) {
        const tg = e.target.closest('[data-lane-toggle]');
        if (tg) {
            const tr = scene.tracks.find(function (t) { return t.id === tg.getAttribute('data-lane-toggle'); });
            if (tr) { pushUndo(); tr.enabled = !tr.enabled; afterChange(); }
            return;
        }
        const del = e.target.closest('[data-lane-del]');
        if (del) {
            pushUndo();
            const id = del.getAttribute('data-lane-del');
            const tr = scene.tracks.find(function (t) { return t.id === id; });
            scene.removeTrack(id);
            if (tr) { const p = scene.byId(tr.target); if (p && p.role === 'driven') p.role = 'free'; }
            afterChange();
        }
    });

    function loopProgress(local, loop) {
        if (loop === 'once') return M.clamp(local, 0, 1);
        if (loop === 'pingpong') {
            const p = ((local % 2) + 2) % 2;
            return p <= 1 ? p : 2 - p;
        }
        return ((local % 1) + 1) % 1;
    }

    function applyTracks() {
        let changed = false;
        scene.tracks.forEach(function (tr) {
            if (!tr.enabled) return;
            const o = scene.byId(tr.target);
            if (!o || o.type !== 'point') return;
            const period = Math.max(0.2, Number(tr.period) || 6);
            const local = anim.elapsed / period + (Number(tr.phase) || 0);
            const u = loopProgress(local, tr.loop);
            let pos = null;
            if (tr.mode === 'orbit') {
                const c = scene.pos(tr.center);
                if (!c) return;
                const r = Number(tr.radius) || 0;
                let ang = u * Math.PI * 2;
                if (tr.arc) ang = tr.arc.from + u * (tr.arc.to - tr.arc.from);
                pos = { x: c.x + r * Math.cos(ang), y: c.y + r * Math.sin(ang) };
            } else if (tr.mode === 'alongSegment' || tr.mode === 'alongLine') {
                const g = scene.lineGeom(tr.line);
                if (!g) return;
                const from = tr.from == null ? 0.1 : Number(tr.from), to = tr.to == null ? 0.9 : Number(tr.to);
                const k = from + (to - from) * u;
                if (tr.mode === 'alongSegment' || g.type === 'segment') {
                    pos = { x: g.a.x + (g.b.x - g.a.x) * k, y: g.a.y + (g.b.y - g.a.y) * k };
                } else {
                    const dir = M.norm(M.sub(g.b, g.a));
                    pos = { x: g.a.x + dir.x * k, y: g.a.y + dir.y * k };
                }
            } else if (tr.mode === 'alongFunc') {
                const fo = scene.byId(tr.func);
                if (!fo || fo.type !== 'func') return;
                const fn = M.compileExpr(fo.expr, ['a', 'b', 'c', 'k']);
                if (!fn) return;
                const from = tr.from == null ? -2 : Number(tr.from), to = tr.to == null ? 2 : Number(tr.to);
                const xv = from + (to - from) * u;
                const yv = fn(Object.assign({ x: xv }, fo.params || {}));
                if (!isFinite(yv)) return;
                pos = { x: xv, y: yv };
            } else if (tr.mode === 'param') {
                const fx = M.compileExpr(tr.exprX || '2*cos(t)'), fy = M.compileExpr(tr.exprY || '2*sin(t)');
                if (!fx || !fy) return;
                const t = u * Math.PI * 2;
                const xv = fx({ t: t }), yv = fy({ t: t });
                if (!isFinite(xv) || !isFinite(yv)) return;
                pos = { x: xv, y: yv };
            } else if (tr.mode === 'swing') {
                const c = scene.pos(tr.pivot);
                if (!c) return;
                const r = Number(tr.length) || 3;
                const amp = M.rad(Number(tr.amplitude) || 30);
                const theta = amp * Math.sin(u * Math.PI * 2);
                pos = { x: c.x + r * Math.sin(theta), y: c.y - r * Math.cos(theta) };
            }
            if (!pos) return;
            // 动点若是从属点（约束在线上/圆上/函数上），轨道驱动的是它的定义参数，
            // 这样既保持几何约束，又能被动画驱动。
            if (o.def && o.def.kind === 'onCircle') {
                const cg = scene.circleGeom(o.def.circle);
                if (!cg) return;
                o.def.angle = Math.atan2(pos.y - cg.c.y, pos.x - cg.c.x);
            } else if (o.def && o.def.kind === 'onLine') {
                const g = scene.lineGeom(o.def.line);
                if (!g) return;
                const ab = M.sub(g.b, g.a);
                o.def.t = g.type === 'segment' ? M.dot(M.sub(pos, g.a), ab) / Math.max(1e-9, M.dot(ab, ab)) : M.dot(M.sub(pos, g.a), M.norm(ab));
            } else if (o.def && o.def.kind === 'onFunc') {
                o.def.x = pos.x;
            } else {
                o.x = pos.x; o.y = pos.y;
            }
            changed = true;
        });
        if (changed) scene.invalidate();
    }

    function tick(ts) {
        if (!anim.playing) { anim.raf = 0; return; }
        if (!anim.lastTs) anim.lastTs = ts;
        const dt = Math.min(0.06, (ts - anim.lastTs) / 1000);
        anim.lastTs = ts;
        anim.elapsed += dt * anim.speed;
        applyTracks();
        scene.solve();
        render();
        updateTimeUI();
        anim.raf = requestAnimationFrame(tick);
    }
    function updateTimeUI() {
        const el = $('gbTime');
        if (el) el.value = String(Math.min(100, (anim.elapsed % 20) * 5));
        const lab = $('gbTimeLabel');
        if (lab) lab.textContent = anim.elapsed.toFixed(1) + 's';
    }
    function play() {
        if (!scene.tracks.some(function (t) { return t.enabled; })) { toast('还没有启用的动画轨道', 'info', 1600); return; }
        anim.playing = true;
        anim.lastTs = 0;
        $('gbPlay').textContent = '⏸ 暂停';
        if (!anim.raf) anim.raf = requestAnimationFrame(tick);
    }
    function pause() {
        anim.playing = false;
        $('gbPlay').textContent = '▶ 播放';
    }
    function togglePlay() { if (anim.playing) pause(); else play(); }
    function resetTime() { pause(); anim.elapsed = 0; updateTimeUI(); }

    /* ---------- 图片与标定 ---------- */
    function loadImageEntry(blobKey) {
        if (imgCache.has(blobKey)) return Promise.resolve(imgCache.get(blobKey));
        return idbGet(blobKey).then(function (blob) {
            if (!blob) return null;
            const url = URL.createObjectURL(blob);
            const img = new Image();
            img.src = url;
            const entry = { url: url, img: img };
            imgCache.set(blobKey, entry);
            return new Promise(function (resolve) { img.onload = function () { resolve(entry); }; img.onerror = function () { resolve(entry); }; });
        }).catch(function () { return null; });
    }

    function addImageFromFile(file) {
        if (!file) return;
        if (file.size > 15 * 1024 * 1024) { toast('图片超过 15 MB，请压缩后再上传', 'warn'); return; }
        const blobKey = 'gb_img_' + uid('i');
        const reader = new FileReader();
        reader.onload = function () {
            const img = new Image();
            img.onload = function () {
                // 限制最大边 ≤ 4096，超出等比压缩
                let w = img.naturalWidth, h = img.naturalHeight;
                const maxSide = 4096;
                let blobPromise = Promise.resolve(file);
                if (Math.max(w, h) > maxSide) {
                    const k = maxSide / Math.max(w, h);
                    const cv = document.createElement('canvas');
                    cv.width = Math.round(w * k); cv.height = Math.round(h * k);
                    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
                    blobPromise = new Promise(function (resolve) { cv.toBlob(function (b) { resolve(b || file); }, 'image/jpeg', 0.9); });
                }
                blobPromise.then(function (blob) {
                    return idbPut(blobKey, blob).catch(function () { /* 无 IndexedDB 时仅本次会话有效 */ });
                }).then(function () {
                    const center = toWorld(stageW / 2, stageH / 2);
                    const worldW = Math.min(8, (stageW * 0.7) / scene.viewport.scale);
                    const scale = worldW / w;
                    pushUndo();
                    scene.images.push({ id: uid('im'), blobKey: blobKey, x: center.x - (w * scale) / 2, y: center.y - (h * scale) / 2, w: w * scale, h: h * scale, opacity: 0.7, locked: false });
                    return loadImageEntry(blobKey).then(function () {
                        scene.viewport.scale = Math.min(scene.viewport.scale, stageH * 0.8 / (h * scale));
                        afterChange();
                        toast('图片已作为底图载入（仅保存在本机浏览器）', 'success', 3200);
                        setHint('提示：使用「标定」工具在底图上点击两点并输入实际距离，即可按真实单位测量', false);
                    });
                });
            };
            img.onerror = function () { toast('图片解析失败', 'error'); };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    }

    function reloadImages() {
        return Promise.all(scene.images.map(function (im) { return loadImageEntry(im.blobKey); })).then(function () { render(); });
    }

    /* ---------- 弹窗 ---------- */
    function openModal(mode, title, desc, def) {
        modalMode = mode;
        $('gbModalTitle').textContent = title || '';
        $('gbModalDesc').textContent = desc || '';
        $('gbModalDesc').style.display = desc ? '' : 'none';
        modalInput.style.display = mode === 'text' ? '' : 'none';
        modalInput.value = def || '';
        $('gbModalOk').style.display = mode === 'text' ? '' : 'none';
        $('gbModalCancel').textContent = mode === 'text' ? '取消' : '关闭';
        $('gbModalList').innerHTML = '';
        modalEl.hidden = false;
        setTimeout(function () { if (mode === 'text') modalInput.focus(); }, 30);
        return new Promise(function (resolve) { modalResolve = resolve; });
    }
    function closeModal(val) {
        modalEl.hidden = true;
        const r = modalResolve; modalResolve = null;
        if (r) r(val === undefined ? null : val);
    }
    function askText(title, desc, def) {
        return openModal('text', title, desc, def || '');
    }
    $('gbModalOk').addEventListener('click', function () { closeModal(modalInput.value); });
    $('gbModalCancel').addEventListener('click', function () { closeModal(null); });
    modalInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); closeModal(modalInput.value); } if (e.key === 'Escape') closeModal(null); });
    modalEl.addEventListener('click', function (e) { if (e.target === modalEl) closeModal(null); });

    /* ---------- 指针交互 ---------- */
    function createPointAt(world) {
        const p = snap(world);
        return scene.addObject({ type: 'point', x: p.x, y: p.y });
    }
    function pickPoint(sx, sy, world) {
        const hit = hitTest(sx, sy, { pointsOnly: true });
        if (hit && hit.type === 'point') return hit.id;
        return createPointAt(world).id;
    }
    function pointScreen(id) {
        const p = scene.pos(id);
        return p ? toScreen(p) : null;
    }

    function onPointerDown(e) {
        if (e.button === 2) return;
        const local = eventLocal(e);
        pointers.set(e.pointerId, local);
        canvasEl.focus({ preventScroll: true });
        if (pointers.size === 2) {
            // 双指：进入缩放平移手势，取消当前拖拽
            drag = null;
            startPinch();
            return;
        }
        if (pointers.size > 2) return;
        if (e.button === 1 || tool === 'pan') {
            drag = { kind: 'pan', sx: local.x, sy: local.y, tx: scene.viewport.tx, ty: scene.viewport.ty, moved: false };
            return;
        }
        const world = toWorld(local.x, local.y);
        cursorWorld = world;
        const hit = hitTest(local.x, local.y);

        if (tool === 'select') {
            if (hit && hit.type === 'point') {
                const o = scene.byId(hit.id);
                select(o.id);
                if (o.role !== 'locked') {
                    pushUndo();
                    const p = scene.pos(o.id);
                    drag = { kind: 'point', id: o.id, sx: local.x, sy: local.y, start: { x: p.x, y: p.y }, moved: false, free: !o.def };
                    // 拖拽自由点：若绑定了轨道则让渡控制权
                    const tr = trackOf(o.id);
                    if (tr && tr.enabled) { tr.enabled = false; toast('已手动接管 ' + (o.label || '该点') + '，轨道已暂停', 'info', 2200); renderLanes(); }
                }
            } else if (hit && hit.type === 'vector') {
                const o = scene.byId(hit.id);
                select(o.id);
                pushUndo();
                drag = { kind: 'vector', id: o.id, sx: local.x, sy: local.y, dx0: o.dx, dy0: o.dy, moved: false };
            } else if (hit) {
                select(hit.id);
                drag = { kind: 'pan', sx: local.x, sy: local.y, tx: scene.viewport.tx, ty: scene.viewport.ty, moved: false };
            } else {
                select(null);
                gbRoot.classList.remove('props-open');
                drag = { kind: 'pan', sx: local.x, sy: local.y, tx: scene.viewport.tx, ty: scene.viewport.ty, moved: false };
            }
            return;
        }

        if (tool === 'ink') {
            pushUndo();
            const color = '#dc2626';
            const stroke = { id: uid('st'), color: color, width: 3 / scene.viewport.scale, points: [[world.x, world.y, e.pressure || 0.5]] };
            scene.annotations.ink.push(stroke);
            drag = { kind: 'ink', stroke: stroke };
            requestRender();
            return;
        }
        if (tool === 'eraser') {
            eraseAt(local.x, local.y);
            return;
        }
        if (tool === 'point') {
            if (hit && hit.type === 'point') { select(hit.id); return; }
            pushUndo();
            const p = createPointAt(world);
            select(p.id);
            afterChange();
            return;
        }
        if (tool === 'func') {
            askText('绘制函数图像', '输入 y = f(x)，支持 x、a、b、c、k 与 sin/cos/sqrt/log 等函数', 'y = 0.35*x^2 - 1.2').then(function (v) {
                if (!v) return;
                let expr = String(v).trim().replace(/^y\s*=\s*/i, '');
                if (!M.compileExpr(expr, ['a', 'b', 'c', 'k'])) { toast('函数表达式无法识别', 'warn'); return; }
                pushUndo();
                const o = scene.addObject({ type: 'func', expr: expr, params: { a: 0.35, b: 0, c: -1.2 }, color: '#7c3aed' });
                select(o.id);
                afterChange();
            });
            return;
        }
        if (tool === 'text') {
            askText('添加文本', '输入要显示的文字', '').then(function (v) {
                if (!v) return;
                pushUndo();
                const o = scene.addObject({ type: 'text', x: world.x, y: world.y, text: v, color: '#1e293b' });
                select(o.id);
                afterChange();
            });
            return;
        }
        if (tool === 'image') {
            $('gbImageFile').click();
            return;
        }
        if (tool === 'calibrate') {
            pending.push(world);
            if (pending.length === 1) { setHint('已选第 1 点，请点击底图上的第 2 个标定点', true); return; }
            const p1 = pending[0], p2 = pending[1];
            pending = [];
            askText('物理标定', '这两点在真实世界中相距多少？（支持数字，单位可写在数值后，如 1 m / 20 cm）', '1 m').then(function (v) {
                if (!v) return;
                const m = String(v).trim().match(/^([0-9.]+)\s*([a-zA-Z\u4e00-\u9fa5]*)$/);
                if (!m) { toast('请输入如 1 m 或 20 cm 的格式', 'warn'); return; }
                pushUndo();
                scene.calibration = { enabled: true, p1: [p1.x, p1.y], p2: [p2.x, p2.y], realDistance: Number(m[1]) || 1, unit: m[2] || 'm' };
                afterChange();
                toast('标定完成：测量与矢量长度已换算为 ' + (m[2] || 'm'), 'success');
            });
            return;
        }
        if (tool === 'polygon') {
            // 点到已选首点 → 闭合
            if (pending.length >= 3) {
                const first = pointScreen(pending[0]);
                if (first && Math.hypot(first.x - local.x, first.y - local.y) <= 14) { finishPolygon(); return; }
            }
            pushUndo();
            pending.push(pickPoint(local.x, local.y, world));
            setHint('已选 ' + pending.length + ' 个顶点，双击或按回车闭合多边形', true);
            afterChange();
            return;
        }
        if (tool === 'vector') {
            if (!pending.length) {
                pushUndo();
                pending.push(pickPoint(local.x, local.y, world));
                setHint('已选起点，请点击终点位置', true);
                afterChange();
            } else {
                const org = scene.pos(pending[0]);
                const tip = snap(world);
                if (org) {
                    const v = scene.addObject({ type: 'vector', origin: pending[0], dx: M.round(tip.x - org.x, 3), dy: M.round(tip.y - org.y, 3), label: 'F', color: '#dc2626' });
                    selection = v.id;
                }
                pending = [];
                afterChange();
                setHint(toolHint('vector'), true);
            }
            return;
        }
        if (tool === 'midpoint' || tool === 'measure-length') {
            pushUndo();
            pending.push(pickPoint(local.x, local.y, world));
            if (pending.length === 2) {
                if (tool === 'midpoint') {
                    const m = scene.addObject({ type: 'point', role: 'dependent', def: { kind: 'midpoint', a: pending[0], b: pending[1] }, label: scene.nextPointLabel(), color: '#dc2626' });
                    selection = m.id;
                } else {
                    const m = scene.addObject({ type: 'measure', kind: 'length', refs: [pending[0], pending[1]], digits: 2 });
                    selection = m.id;
                }
                pending = [];
                setHint(toolHint(tool), true);
            } else {
                setHint('已选 1 个点，请点击第 2 个点', true);
            }
            afterChange();
            return;
        }
        if (tool === 'measure-angle') {
            pushUndo();
            pending.push(pickPoint(local.x, local.y, world));
            if (pending.length === 3) {
                const m = scene.addObject({ type: 'measure', kind: 'angle', refs: [pending[0], pending[1], pending[2]], digits: 1 });
                selection = m.id;
                pending = [];
                setHint(toolHint('measure-angle'), true);
            } else {
                setHint('已选 ' + pending.length + ' 个点（第 2 个点为顶点）', true);
            }
            afterChange();
            return;
        }
        if (tool === 'measure-area') {
            if (hit && hit.type === 'object' && scene.byId(hit.id).type === 'polygon') {
                pushUndo();
                const m = scene.addObject({ type: 'measure', kind: 'area', refs: scene.byId(hit.id).pts.slice(), digits: 2 });
                select(m.id);
                afterChange();
            } else {
                toast('请点击一个多边形', 'info', 1600);
            }
            return;
        }
        if (tool === 'segment' || tool === 'line' || tool === 'ray' || tool === 'circle') {
            pushUndo();
            pending.push(pickPoint(local.x, local.y, world));
            if (pending.length === 2) {
                let o;
                if (tool === 'circle') o = scene.addObject({ type: 'circle', center: pending[0], through: pending[1] });
                else o = scene.addObject({ type: tool, a: pending[0], b: pending[1] });
                select(o.id);
                pending = [];
                setHint(toolHint(tool), true);
            } else {
                setHint(tool === 'circle' ? '已选圆心，请点击圆上一点' : '已选第 1 个点，请点击第 2 个点', true);
            }
            afterChange();
            return;
        }
        if (tool === 'perp' || tool === 'parallel') {
            if (!pending.length) {
                pushUndo();
                pending.push(pickPoint(local.x, local.y, world));
                setHint('已选点，请点击一条线段 / 直线', true);
                afterChange();
            } else {
                const lh = hitTest(local.x, local.y, { types: ['segment', 'line', 'ray'] });
                if (!lh) { toast('请点击一条线段或直线', 'info', 1600); return; }
                const base = scene.byId(lh.id);
                pushUndo();
                const o = scene.addObject({ type: 'line', def: { kind: tool === 'perp' ? 'perp' : 'parallel', p: pending[0], line: base.id } });
                select(o.id);
                pending = [];
                afterChange();
                setHint(toolHint(tool), true);
            }
            return;
        }
        if (tool === 'intersect') {
            const ih = hitTest(local.x, local.y, { types: ['segment', 'line', 'ray', 'circle'] });
            if (!ih) { toast('请点击一条线或圆', 'info', 1600); return; }
            const obj = scene.byId(ih.id);
            pushUndo();
            pending.push(obj.id);
            if (pending.length === 2) {
                const pts = scene.intersections(pending[0], pending[1]);
                if (!pts.length) {
                    toast('这两个对象没有交点（或交点在线段延长线外）', 'warn');
                } else {
                    const p = scene.addObject({ type: 'point', role: 'dependent', def: { kind: 'intersect', o1: pending[0], o2: pending[1], branch: 0 }, label: scene.nextPointLabel(), color: '#d97706' });
                    select(p.id);
                    toast(pts.length > 1 ? '已生成第 1 个交点（共 ' + pts.length + ' 个）' : '已生成交点', 'success', 1800);
                }
                pending = [];
                afterChange();
            } else {
                setHint('已选第 1 个对象，请点击第 2 个线 / 圆', true);
            }
            return;
        }
    }

    function finishPolygon() {
        if (pending.length < 3) { toast('多边形至少需要 3 个顶点', 'warn'); pending = []; afterChange(); return; }
        pushUndo();
        const o = scene.addObject({ type: 'polygon', pts: pending.slice() });
        selection = o.id;
        pending = [];
        afterChange();
        setHint(toolHint('polygon'), true);
    }

    function eraseAt(sx, sy) {
        // 先删手写笔迹
        const v = scene.viewport;
        for (let i = scene.annotations.ink.length - 1; i >= 0; i--) {
            const st = scene.annotations.ink[i];
            for (let k = 0; k < st.points.length; k++) {
                const sp = toScreen({ x: st.points[k][0], y: st.points[k][1] });
                if (Math.hypot(sp.x - sx, sp.y - sy) <= 10) {
                    pushUndo();
                    scene.annotations.ink.splice(i, 1);
                    afterChange();
                    return;
                }
            }
        }
        // 再删批注气泡
        const bubble = overlayEl.querySelector('.gb-bubble');
        // 命中测试气泡：按元素坐标判断
        const bubbles = Array.from(overlayEl.querySelectorAll('.gb-bubble'));
        for (let i = 0; i < bubbles.length; i++) {
            const b = bubbles[i];
            const r = b.getBoundingClientRect();
            const cr = canvasEl.getBoundingClientRect();
            const x = e2sx(sx, cr), y = e2sy(sy, cr);
            if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
                const id = b.getAttribute('data-ann');
                pushUndo();
                scene.annotations.anchored = scene.annotations.anchored.filter(function (a) { return a.id !== id; });
                scene.annotations.parametric = scene.annotations.parametric.filter(function (a) { return a.id !== id; });
                afterChange();
                return;
            }
        }
        if (bubble) { /* noop */ }
        // 最后删除对象
        const hit = hitTest(sx, sy);
        if (hit) { pushUndo(); scene.removeObject(hit.id); if (selection === hit.id) selection = null; afterChange(); }
    }
    function e2sx(sx, cr) { return sx + cr.left; }
    function e2sy(sy, cr) { return sy + cr.top; }

    function onPointerMove(e) {
        const local = eventLocal(e);
        if (pointers.has(e.pointerId)) pointers.set(e.pointerId, local);
        if (drag && drag.kind === 'pinch') { updatePinch(); return; }
        cursorWorld = toWorld(local.x, local.y);
        if (!drag) {
            // 悬停高亮
            const hit = hitTest(local.x, local.y);
            const hid = hit ? hit.id : null;
            if (hid !== hoverId) { hoverId = hid; requestRender(); }
            if (pending.length && (tool === 'polygon' || tool === 'segment' || tool === 'line' || tool === 'ray' || tool === 'circle' || tool === 'measure-length' || tool === 'measure-angle' || tool === 'vector' || tool === 'perp' || tool === 'parallel')) requestRender();
            return;
        }
        if (drag.kind === 'pan') {
            const dx = local.x - drag.sx, dy = local.y - drag.sy;
            if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
            scene.viewport.tx = drag.tx + dx;
            scene.viewport.ty = drag.ty + dy;
            requestRender();
            return;
        }
        if (drag.kind === 'point') {
            const o = scene.byId(drag.id);
            if (!o) return;
            drag.moved = true;
            let w = snap(toWorld(local.x, local.y));
            if (o.def) {
                // 从属点：拖动调整定义参数
                const d = o.def;
                if (d.kind === 'onLine') {
                    const g = scene.lineGeom(d.line);
                    if (g) {
                        const ab = M.sub(g.b, g.a);
                        const l2 = Math.max(1e-9, M.dot(ab, ab));
                        d.t = g.type === 'segment' ? M.dot(M.sub(w, g.a), ab) / l2 : M.dot(M.sub(w, g.a), M.norm(ab));
                    }
                } else if (d.kind === 'onCircle') {
                    const c = scene.circleGeom(d.circle);
                    if (c) d.angle = Math.atan2(w.y - c.c.y, w.x - c.c.x);
                } else if (d.kind === 'onFunc') {
                    d.x = w.x;
                } else {
                    return; // 其他从属点不可拖
                }
                scene.invalidate();
            } else {
                if (o.role === 'locked') return;
                // 约束修正
                scene.invalidate();
                const fixed = scene.constrainDrag(o.id, w.x, w.y);
                o.x = fixed.x; o.y = fixed.y;
                scene.invalidate();
            }
            scene.solve();
            requestRender();
            updateReadouts();
            return;
        }
        if (drag.kind === 'vector') {
            const o = scene.byId(drag.id);
            if (!o) return;
            drag.moved = true;
            const org = scene.pos(o.origin);
            if (!org) return;
            const w = snap(toWorld(local.x, local.y));
            o.dx = M.round(w.x - org.x, 3);
            o.dy = M.round(w.y - org.y, 3);
            scene.solve();
            requestRender();
            updateReadouts();
            return;
        }
        if (drag.kind === 'ink') {
            const st = drag.stroke;
            const last = st.points[st.points.length - 1];
            const w = toWorld(local.x, local.y);
            const minWorld = 1.5 / scene.viewport.scale;
            if (!last || Math.hypot(w.x - last[0], w.y - last[1]) >= minWorld) {
                st.points.push([w.x, w.y, e.pressure || 0.5]);
                requestRender();
            }
            return;
        }
    }

    function onPointerUp(e) {
        pointers.delete(e.pointerId);
        if (drag && drag.kind === 'pinch') {
            if (pointers.size < 2) drag = null;
            return;
        }
        if (!drag) return;
        const d = drag;
        drag = null;
        if (d.kind === 'pan') {
            if (!d.moved && tool === 'select') { /* 空白点击已取消选择 */ }
            return;
        }
        if (d.kind === 'point' || d.kind === 'vector' || d.kind === 'ink') {
            if (d.moved || d.kind === 'ink') { scene.solve(); afterChange(); }
            else if (d.kind === 'point' && !d.moved) {
                // 仅点击未拖动：撤销刚压入的冗余快照
                if (undoStack.length && undoStack[undoStack.length - 1] === snapshot()) undoStack.pop();
            }
        }
    }

    /* ---------- 双指缩放 ---------- */
    let pinch = null;
    function startPinch() {
        const pts = Array.from(pointers.values());
        if (pts.length < 2) return;
        const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        pinch = { dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), mid: mid, scale: scene.viewport.scale, tx: scene.viewport.tx, ty: scene.viewport.ty };
        drag = { kind: 'pinch' };
    }
    function updatePinch() {
        const pts = Array.from(pointers.values());
        if (!pinch || pts.length < 2) return;
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        const k = M.clamp(dist / Math.max(1, pinch.dist), 0.2, 5);
        const newScale = M.clamp(pinch.scale * k, 8, 400);
        const worldAnchor = { x: (pinch.mid.x - pinch.tx) / pinch.scale, y: (pinch.ty - pinch.mid.y) / pinch.scale };
        scene.viewport.scale = newScale;
        scene.viewport.tx = mid.x - worldAnchor.x * newScale;
        scene.viewport.ty = mid.y + worldAnchor.y * newScale;
        requestRender();
    }

    canvasEl.addEventListener('pointerdown', onPointerDown);
    canvasEl.addEventListener('pointermove', onPointerMove);
    canvasEl.addEventListener('pointerup', onPointerUp);
    canvasEl.addEventListener('pointercancel', onPointerUp);
    canvasEl.addEventListener('pointerleave', function () { if (!drag) { hoverId = null; cursorWorld = null; requestRender(); } });
    canvasEl.addEventListener('dblclick', function (e) {
        if (tool === 'polygon' && pending.length >= 3) { e.preventDefault(); finishPolygon(); return; }
        // 双击批注气泡：编辑
        const b = e.target.closest('.gb-bubble');
        if (b) { editBubble(b.getAttribute('data-ann')); }
    });
    canvasEl.addEventListener('wheel', function (e) {
        e.preventDefault();
        const local = eventLocal(e);
        const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
        zoomAt(local.x, local.y, factor);
    }, { passive: false });
    function zoomAt(sx, sy, factor) {
        const v = scene.viewport;
        const anchor = toWorld(sx, sy);
        const ns = M.clamp(v.scale * factor, 8, 400);
        v.tx = sx - anchor.x * ns;
        v.ty = sy + anchor.y * ns;
        v.scale = ns;
        requestRender();
        syncControls();
    }
    overlayEl.addEventListener('click', function (e) {
        const b = e.target.closest('.gb-bubble');
        if (!b) return;
        if (tool === 'eraser') {
            const id = b.getAttribute('data-ann');
            pushUndo();
            scene.annotations.anchored = scene.annotations.anchored.filter(function (a) { return a.id !== id; });
            scene.annotations.parametric = scene.annotations.parametric.filter(function (a) { return a.id !== id; });
            afterChange();
        }
    });
    overlayEl.addEventListener('dblclick', function (e) {
        const b = e.target.closest('.gb-bubble');
        if (b) { e.stopPropagation(); editBubble(b.getAttribute('data-ann')); }
    });
    function addParametric() {
        const c = toWorld(stageW / 2, stageH / 2);
        askText('添加参数化批注', '用 {{len(A,B)}}、{{angle(A,B,C)}}、{{area(A,B,C)}}、{{coords(A)}} 嵌入实时测量，图形运动时数值自动刷新', 'AB = {{len(A,B)}}').then(function (v) {
            if (!v) return;
            pushUndo();
            scene.annotations.parametric.push({ id: uid('an'), x: c.x - 2, y: c.y + 1.2, text: v });
            afterChange();
        });
    }
    function editBubble(id) {
        let a = scene.annotations.anchored.find(function (x) { return x.id === id; }) || scene.annotations.parametric.find(function (x) { return x.id === id; });
        if (!a) return;
        const isParam = scene.annotations.parametric.indexOf(a) >= 0;
        askText(isParam ? '编辑参数化批注' : '编辑锚定批注', isParam ? '可用 {{len(A,B)}}、{{angle(A,B,C)}}、{{area(A,B,C)}}、{{coords(A)}} 嵌入实时测量' : '', a.text).then(function (v) {
            if (v == null) return;
            pushUndo();
            a.text = v;
            afterChange();
        });
    }

    /* ---------- 控件同步 ---------- */
    function syncControls() {
        $('gbGrid').checked = !!scene.viewport.showGrid;
        $('gbSnap').checked = !!scene.viewport.snap;
        if (titleEl.value !== (scene.title || '')) titleEl.value = scene.title || '未命名场景';
    }
    $('gbGrid').addEventListener('change', function () { scene.viewport.showGrid = this.checked; afterChange(); });
    $('gbSnap').addEventListener('change', function () { scene.viewport.snap = this.checked; afterChange(); });
    titleEl.addEventListener('change', function () { scene.title = titleEl.value.trim() || '未命名场景'; scheduleSave(); });

    $('gbPlay').addEventListener('click', togglePlay);
    $('gbStep').addEventListener('click', function () {
        anim.elapsed += 0.1;
        applyTracks(); scene.solve(); render(); updateTimeUI();
    });
    $('gbResetTime').addEventListener('click', resetTime);
    $('gbTime').addEventListener('input', function () {
        anim.elapsed = Number(this.value) / 5;
        applyTracks(); scene.solve(); render(); updateTimeUI();
    });
    $('gbSpeed').addEventListener('change', function () { anim.speed = Number(this.value) || 1; });

    gbRoot.addEventListener('click', function (e) {
        const act = e.target.closest('[data-act]');
        if (act) {
            const a = act.getAttribute('data-act');
            if (a === 'undo') undo();
            else if (a === 'redo') redo();
            else if (a === 'save') saveScene();
            else if (a === 'scenes') openSceneLibrary();
            else if (a === 'param') addParametric();
            else if (a === 'export') { const m = $('gbExportMenu'); m.hidden = !m.hidden; }
            else if (a === 'full') toggleFullscreen();
            else if (a === 'props') gbRoot.classList.toggle('props-open');
            return;
        }
        const ex = e.target.closest('[data-export]');
        if (ex) {
            const k = ex.getAttribute('data-export');
            $('gbExportMenu').hidden = true;
            if (k === 'png') exportPNG();
            else if (k === 'svg') exportSVG();
            else if (k === 'json') exportJSON();
            else if (k === 'import') $('gbSceneFile').click();
        }
    });
    document.addEventListener('click', function (e) {
        if (!root.contains(e.target)) return;
        const menu = $('gbExportMenu');
        if (menu && !menu.hidden && !e.target.closest('[data-act="export"]') && !e.target.closest('#gbExportMenu')) menu.hidden = true;
    });

    $('gbTemplate').addEventListener('change', function () {
        const key = this.value;
        this.value = '';
        if (!key || !TEMPLATES[key]) return;
        pushUndo();
        const s = TEMPLATES[key].make();
        s.viewport = Object.assign({}, scene.viewport, { showGrid: scene.viewport.showGrid, snap: scene.viewport.snap });
        scene = s;
        selection = null; pending = [];
        resetTime();
        renderAll();
        reloadImages();
        scheduleSave();
        toast('已载入模板：' + TEMPLATES[key].title, 'success', 2000);
    });

    $('gbImageFile').addEventListener('change', function () {
        const f = this.files && this.files[0];
        this.value = '';
        addImageFromFile(f);
    });
    $('gbSceneFile').addEventListener('change', function () {
        const f = this.files && this.files[0];
        this.value = '';
        if (f) importSceneFile(f);
    });

    /* ---------- 全屏 ---------- */
    function toggleFullscreen() {
        if (!document.fullscreenElement) {
            if (gbRoot.requestFullscreen) gbRoot.requestFullscreen().catch(function () { });
            gbRoot.classList.add('gb-fs');
        } else if (document.exitFullscreen) {
            document.exitFullscreen().catch(function () { });
        }
        setTimeout(resize, 120);
    }
    document.addEventListener('fullscreenchange', function () {
        gbRoot.classList.toggle('gb-fs', !!document.fullscreenElement);
        setTimeout(resize, 80);
    });

    /* ---------- 键盘 ---------- */
    gbRoot.addEventListener('keydown', function (e) {
        const tag = (e.target.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveScene(); return; }
        if (e.key === 'Delete' || e.key === 'Backspace') {
            if (selection) { e.preventDefault(); pushUndo(); scene.removeObject(selection); selection = null; afterChange(); }
            return;
        }
        if (e.key === 'Escape') { pending = []; selection = null; gbRoot.classList.remove('props-open'); setTool('select'); renderAll(); return; }
        if (e.key === 'Enter' && tool === 'polygon') { finishPolygon(); return; }
        if (e.key === ' ' && !e.ctrlKey && !e.metaKey) {
            // 空格播放/暂停（画布获得焦点时）
            if (e.target === canvasEl || e.target === gbRoot) { e.preventDefault(); togglePlay(); }
        }
    });

    /* ---------- 持久化 ---------- */
    function readStore() {
        try {
            const raw = localStorage.getItem(STORE_KEY);
            const data = raw ? JSON.parse(raw) : null;
            if (data && data.scenes && typeof data.scenes === 'object') return data;
        } catch (e) { /* ignore */ }
        return { currentId: '', scenes: {} };
    }
    function writeStore(data) {
        try { localStorage.setItem(STORE_KEY, JSON.stringify(data)); return true; }
        catch (e) { toast('保存失败：浏览器存储空间不足', 'warn'); return false; }
    }
    function saveScene(silent) {
        const data = readStore();
        const json = scene.toJSON();
        scene.id = scene.id || uid('scene');
        json.id = scene.id;
        data.scenes[scene.id] = json;
        data.currentId = scene.id;
        // 最多保留 20 个场景
        const ids = Object.keys(data.scenes);
        if (ids.length > 20) { ids.slice(0, ids.length - 20).forEach(function (id) { delete data.scenes[id]; }); }
        const ok = writeStore(data);
        if (ok && !silent) toast('场景已保存到本机场景库', 'success', 1800);
        return ok;
    }
    function scheduleSave() {
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(function () { saveTimer = 0; saveScene(true); }, 500);
    }
    function afterChange() {
        render();
        renderProps();
        renderLanes();
        syncControls();
        scheduleSave();
    }
    function updateReadouts() {
        // 动画/拖拽过程中刷新属性面板中的只读数值（不重建 DOM，避免输入框失焦）
        if (!selection) return;
        const o = scene.byId(selection);
        if (!o) return;
        const p = o.type === 'point' ? scene.pos(o.id) : null;
        if (p) {
            const xi = propsEl.querySelector('[data-prop="x"]'), yi = propsEl.querySelector('[data-prop="y"]');
            if (xi && document.activeElement !== xi) xi.value = M.fmt(p.x, 2);
            if (yi && document.activeElement !== yi) yi.value = M.fmt(p.y, 2);
        }
        const note = propsEl.querySelector('.gb-note');
        if (note && o.type === 'vector') {
            const mag = Math.hypot(Number(o.dx) || 0, Number(o.dy) || 0);
            note.textContent = '模长：' + fmtLen(mag) + '，方向：' + M.fmt(M.deg(Math.atan2(o.dy, o.dx)), 1) + '°';
        }
    }

    function openSceneLibrary() {
        const data = readStore();
        const ids = Object.keys(data.scenes);
        openModal('list', '场景库', ids.length ? '点击场景载入；删除仅影响本机保存。' : '还没有保存的场景，点击「保存」把当前场景存入本机。', '');
        $('gbModalCancel').textContent = '关闭';
        const list = $('gbModalList');
        if (!ids.length) { list.innerHTML = '<p class="gb-note">暂无已保存场景</p>'; return; }
        list.innerHTML = ids.map(function (id) {
            const sc = data.scenes[id];
            return '<div class="gb-scene-item" data-scene="' + esc(id) + '">' +
                '<span class="gb-scene-name">' + esc((sc && sc.title) || '未命名场景') + '</span>' +
                '<span class="gb-scene-meta">' + ((sc && sc.objects && sc.objects.length) || 0) + ' 个对象</span>' +
                '<button type="button" class="gb-tbtn danger" data-scene-del="' + esc(id) + '">删除</button></div>';
        }).join('');
    }
    $('gbModalList').addEventListener('click', function (e) {
        const del = e.target.closest('[data-scene-del]');
        if (del) {
            e.stopPropagation();
            const id = del.getAttribute('data-scene-del');
            const data = readStore();
            delete data.scenes[id];
            if (data.currentId === id) data.currentId = '';
            writeStore(data);
            openSceneLibrary();
            return;
        }
        const it = e.target.closest('[data-scene]');
        if (it) {
            const id = it.getAttribute('data-scene');
            const data = readStore();
            const sc = data.scenes[id];
            if (!sc) return;
            pushUndo();
            scene = Scene.fromJSON(sc);
            scene.id = id;
            selection = null; pending = [];
            resetTime();
            renderAll();
            reloadImages();
            closeModal(null);
            toast('已载入场景：' + (scene.title || '未命名'), 'success', 1600);
        }
    });

    /* ---------- 导入导出 ---------- */
    function downloadBlob(blob, name) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = name;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    }
    function blobToDataURL(blob) {
        return new Promise(function (resolve) {
            const r = new FileReader();
            r.onload = function () { resolve(r.result); };
            r.onerror = function () { resolve(''); };
            r.readAsDataURL(blob);
        });
    }
    function exportJSON() {
        const json = scene.toJSON();
        const jobs = scene.images.map(function (im) {
            return idbGet(im.blobKey).then(function (blob) {
                if (!blob) return;
                return blobToDataURL(blob).then(function (url) { im.dataUrl = url; });
            }).catch(function () { });
        });
        Promise.all(jobs).then(function () {
            const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
            downloadBlob(blob, (scene.title || '几何画板') + '.geoboard.json');
            toast('场景 JSON 已导出（含内嵌底图）', 'success', 1800);
        });
    }
    function importSceneFile(file) {
        const reader = new FileReader();
        reader.onload = function () {
            let data;
            try { data = JSON.parse(String(reader.result || '')); } catch (e) { toast('文件不是有效的 JSON', 'error'); return; }
            if (!data || data.format !== 'zk-geoboard') { toast('不是几何画板场景文件', 'error'); return; }
            const sc = Scene.fromJSON(data);
            const imgJobs = (sc.images || []).filter(function (im) { return im.dataUrl; }).map(function (im) {
                return fetch(im.dataUrl).then(function (r) { return r.blob(); }).then(function (blob) { return idbPut(im.blobKey, blob); }).catch(function () { });
            });
            Promise.all(imgJobs).then(function () {
                pushUndo();
                sc.id = uid('scene');
                sc.images.forEach(function (im) { delete im.dataUrl; });
                scene = sc;
                selection = null; pending = [];
                resetTime();
                renderAll();
                reloadImages();
                scheduleSave();
                toast('场景已导入', 'success', 1800);
            });
        };
        reader.readAsText(file);
    }
    function exportSVG() {
        const clone = svgEl.cloneNode(true);
        clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        // 内联样式，保证导出文件独立可用
        const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
        style.textContent = '.gb-grid line{stroke:#e2e8f0;stroke-width:1}.gb-axes line{stroke:#94a3b8;stroke-width:1.2}' +
            '.gb-label{font:600 13px system-ui,sans-serif;fill:#1e293b}.gb-text{font:500 14px system-ui,sans-serif}' +
            '.gb-measure rect{fill:rgba(255,255,255,.92);stroke:#cbd5e1}.gb-measure text{font:600 12px system-ui,sans-serif;fill:#334155;text-anchor:middle}' +
            '.gb-preview{stroke:#94a3b8;stroke-width:1.5;stroke-dasharray:5 4;fill:none}';
        clone.insertBefore(style, clone.firstChild);
        const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
        downloadBlob(new Blob([xml], { type: 'image/svg+xml' }), (scene.title || '几何画板') + '.svg');
        toast('SVG 已导出', 'success', 1500);
    }
    function exportPNG() {
        const W = stageW, H = stageH;
        const k = 2;
        const cv = document.createElement('canvas');
        cv.width = Math.round(W * k); cv.height = Math.round(H * k);
        const ctx = cv.getContext('2d');
        ctx.scale(k, k);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, W, H);
        // 1) 图片底图
        let chain = Promise.resolve();
        scene.images.forEach(function (im) {
            chain = chain.then(function () {
                return loadImageEntry(im.blobKey).then(function (entry) {
                    if (!entry || !entry.img) return;
                    const tl = toScreen({ x: im.x, y: im.y + im.h });
                    ctx.globalAlpha = im.opacity == null ? 0.7 : im.opacity;
                    ctx.drawImage(entry.img, tl.x, tl.y, im.w * scene.viewport.scale, im.h * scene.viewport.scale);
                    ctx.globalAlpha = 1;
                });
            });
        });
        chain.then(function () {
            // 2) SVG 层
            const clone = svgEl.cloneNode(true);
            clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
            const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
            style.textContent = '.gb-grid line{stroke:#e2e8f0;stroke-width:1}.gb-axes line{stroke:#94a3b8;stroke-width:1.2}' +
                '.gb-label{font:600 13px system-ui,sans-serif;fill:#1e293b}.gb-text{font:500 14px system-ui,sans-serif}' +
                '.gb-measure rect{fill:rgba(255,255,255,.92);stroke:#cbd5e1}.gb-measure text{font:600 12px system-ui,sans-serif;fill:#334155;text-anchor:middle}' +
                '.gb-preview{stroke:#94a3b8;stroke-width:1.5;stroke-dasharray:5 4;fill:none}';
            clone.insertBefore(style, clone.firstChild);
            // 图片已由 canvas 绘制，SVG 内移除避免重复
            Array.from(clone.querySelectorAll('image')).forEach(function (n) { n.remove(); });
            const xml = new XMLSerializer().serializeToString(clone);
            const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
            return new Promise(function (resolve) {
                const img = new Image();
                img.onload = function () {
                    ctx.drawImage(img, 0, 0, W, H);
                    resolve();
                };
                img.onerror = function () { resolve(); };
                img.src = url;
            });
        }).then(function () {
            // 3) 手写层
            ctx.drawImage(inkEl, 0, 0, W, H);
            // 4) 参数化/锚定批注气泡（文本）
            ctx.font = '600 13px system-ui, sans-serif';
            scene.annotations.anchored.forEach(function (a) {
                const p = scene.pos(a.target); if (!p) return;
                const sp = toScreen(p);
                ctx.fillStyle = '#fff7ed'; ctx.strokeStyle = '#fdba74';
                const tw = ctx.measureText(a.text || '').width + 14;
                const x = sp.x + (a.dx || 14), y = sp.y + (a.dy || -30) - 12;
                ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, tw, 24, 6) : ctx.rect(x, y, tw, 24);
                ctx.fill(); ctx.stroke();
                ctx.fillStyle = '#9a3412'; ctx.fillText(a.text || '', x + 7, y + 17);
            });
            scene.annotations.parametric.forEach(function (a) {
                const sp = toScreen({ x: a.x, y: a.y });
                const txt = evalParametric(a.text);
                const tw = ctx.measureText(txt).width + 14;
                ctx.fillStyle = '#eef2ff'; ctx.strokeStyle = '#a5b4fc';
                ctx.beginPath(); ctx.roundRect ? ctx.roundRect(sp.x, sp.y - 16, tw, 24, 6) : ctx.rect(sp.x, sp.y - 16, tw, 24);
                ctx.fill(); ctx.stroke();
                ctx.fillStyle = '#3730a3'; ctx.fillText(txt, sp.x + 7, sp.y + 1);
            });
            cv.toBlob(function (blob) {
                if (blob) { downloadBlob(blob, (scene.title || '几何画板') + '.png'); toast('PNG 已导出', 'success', 1500); }
            }, 'image/png');
        });
    }

    /* ---------- 备份接口（与学习数据导出导入打通） ---------- */
    window.zkGeoBoard = {
        exportBackup: function () { return readStore(); },
        importBackup: function (data) {
            if (!data || typeof data !== 'object' || !data.scenes) return;
            writeStore(data);
            const cur = data.currentId && data.scenes[data.currentId];
            if (cur) {
                scene = Scene.fromJSON(cur);
                selection = null; pending = [];
                renderAll();
                reloadImages();
            }
        },
        getScene: function () { return scene.toJSON(); },
        loadTemplate: function (key) {
            if (!TEMPLATES[key]) return false;
            scene = TEMPLATES[key].make();
            scene.viewport = Object.assign({ scale: 44, tx: stageW / 2, ty: stageH / 2, grid: 1, showGrid: true, snap: false });
            selection = null; pending = [];
            resetTime();
            renderAll();
            reloadImages();
            return true;
        }
    };

    /* ---------- 初始化 ---------- */
    function initScene() {
        const data = readStore();
        const cur = data.currentId && data.scenes[data.currentId];
        if (cur) {
            scene = Scene.fromJSON(cur);
            scene.id = data.currentId;
        } else {
            scene = TEMPLATES.triangle.make();
            scene.viewport = Object.assign(scene.viewport, { scale: 44, tx: stageW / 2, ty: stageH / 2, grid: 1, showGrid: true, snap: false });
        }
        if (!scene.viewport.tx && !scene.viewport.ty) {
            scene.viewport.tx = stageW / 2; scene.viewport.ty = stageH / 2;
        }
        selection = null; pending = [];
        resetTime();
        renderAll();
        reloadImages();
        setTool('select');
    }

    // 首次尺寸测量需等布局完成
    requestAnimationFrame(function () {
        resize();
        initScene();
    });

    return {
        destroy: function () { pause(); if (window.__gbRaf) cancelAnimationFrame(window.__gbRaf); },
        getScene: function () { return scene; }
    };
}
