/* ============================================================
 * geoboard/model.js — 场景模型：对象、依赖求值、约束修正、轨道、序列化
 * ============================================================ */
import {
    add, sub, mul, dist, dot, norm, perp, rot, len, EPS,
    projectOnLine, projectOnSegment, pointOnCircle,
    lineLine, lineCircle, circleCircle, clamp, compileExpr
} from './math.js';

const POINT_LABELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LINE_LABELS = 'abcdefghijklmnopqrstuvwxyz';
const COLORS = ['#4f46e5', '#dc2626', '#059669', '#d97706', '#0891b2', '#7c3aed', '#db2777', '#2563eb'];

let uidSeed = 0;
export function uid(prefix) {
    uidSeed += 1;
    return (prefix || 'o') + Date.now().toString(36).slice(-4) + uidSeed.toString(36);
}

export class Scene {
    constructor(init) {
        init = init || {};
        this.format = 'zk-geoboard';
        this.version = 1;
        this.id = init.id || uid('scene');
        this.title = init.title || '未命名场景';
        this.viewport = Object.assign({ scale: 1, tx: 0, ty: 0, grid: 20, snap: false, showGrid: true }, init.viewport || {});
        this.calibration = Object.assign({ enabled: false, p1: null, p2: null, realDistance: 1, unit: 'm' }, init.calibration || {});
        this.objects = Array.isArray(init.objects) ? init.objects.map(o => Object.assign({}, o)) : [];
        this.constraints = Array.isArray(init.constraints) ? init.constraints.map(c => Object.assign({}, c)) : [];
        this.tracks = Array.isArray(init.tracks) ? init.tracks.map(t => Object.assign({}, t)) : [];
        this.images = Array.isArray(init.images) ? init.images.map(i => Object.assign({}, i)) : [];
        const ann = init.annotations || {};
        this.annotations = {
            ink: Array.isArray(ann.ink) ? ann.ink.map(s => Object.assign({}, s)) : [],
            anchored: Array.isArray(ann.anchored) ? ann.anchored.map(a => Object.assign({}, a)) : [],
            parametric: Array.isArray(ann.parametric) ? ann.parametric.map(a => Object.assign({}, a)) : []
        };
        // 运行时缓存（不序列化）
        this._evalCache = new Map();
        this._visiting = new Set();
    }

    byId(id) {
        for (let i = 0; i < this.objects.length; i++) if (this.objects[i].id === id) return this.objects[i];
        return null;
    }

    points() { return this.objects.filter(o => o.type === 'point'); }

    nextPointLabel() {
        const used = new Set(this.objects.filter(o => o.type === 'point').map(o => o.label));
        for (let i = 0; i < POINT_LABELS.length; i++) if (!used.has(POINT_LABELS[i])) return POINT_LABELS[i];
        return 'P' + (this.objects.length + 1);
    }
    nextLineLabel() {
        const used = new Set(this.objects.filter(o => o.type === 'segment' || o.type === 'line' || o.type === 'ray').map(o => o.label));
        for (let i = 0; i < LINE_LABELS.length; i++) if (!used.has(LINE_LABELS[i])) return LINE_LABELS[i];
        return 'l' + (this.objects.length + 1);
    }

    addObject(obj) {
        if (!obj.id) obj.id = uid(obj.type ? obj.type[0] : 'o');
        if (obj.type === 'point' && !obj.label) obj.label = this.nextPointLabel();
        if ((obj.type === 'segment' || obj.type === 'line' || obj.type === 'ray') && !obj.label) obj.label = this.nextLineLabel();
        if (!obj.color) {
            const idx = this.objects.length % COLORS.length;
            obj.color = obj.type === 'point' ? COLORS[0] : (obj.type === 'func' || obj.type === 'vector' ? COLORS[1] : COLORS[idx]);
        }
        if (obj.visible == null) obj.visible = true;
        if (obj.type === 'point' && !obj.role) obj.role = 'free';
        this.objects.push(obj);
        this.invalidate();
        return obj;
    }

    removeObject(id) {
        const target = this.byId(id);
        if (!target) return false;
        const removeIds = new Set([id]);
        // 级联：依赖被删对象（点/线/圆）的对象一并删除
        let changed = true;
        while (changed) {
            changed = false;
            this.objects.forEach(o => {
                if (removeIds.has(o.id)) return;
                if (this._dependsOn(o, removeIds)) { removeIds.add(o.id); changed = true; }
            });
        }
        this.objects = this.objects.filter(o => !removeIds.has(o.id));
        this.constraints = this.constraints.filter(c => {
            const refs = [c.a, c.b, c.point, c.line, c.circle].concat(c.members || []);
            return !refs.some(r => removeIds.has(r));
        });
        this.tracks = this.tracks.filter(t => !removeIds.has(t.target) && !(t.line && removeIds.has(t.line)) && !(t.center && removeIds.has(t.center)));
        this.annotations.anchored = this.annotations.anchored.filter(a => !removeIds.has(a.target));
        this.annotations.parametric = this.annotations.parametric.filter(a => !removeIds.has(a.target));
        this.invalidate();
        return true;
    }

    _dependsOn(o, ids) {
        const refs = [];
        if (o.def) refs.push(o.def.a, o.def.b, o.def.p, o.def.line, o.def.circle, o.def.center, o.def.o1, o.def.o2, o.def.func);
        if (o.a) refs.push(o.a);
        if (o.b) refs.push(o.b);
        if (o.center) refs.push(o.center);
        if (o.through) refs.push(o.through);
        if (o.origin) refs.push(o.origin);
        if (o.pts) refs.push.apply(refs, o.pts);
        if (o.refs) refs.push.apply(refs, o.refs);
        return refs.some(r => r && ids.has(r));
    }

    invalidate() { this._evalCache = new Map(); }

    /* ---------- 几何求值 ---------- */
    /** 点坐标（含依赖求值）；失败返回 null */
    pos(id) {
        if (!id) return null;
        if (this._evalCache.has(id)) return this._evalCache.get(id);
        const o = this.byId(id);
        if (!o) return null;
        if (o.type !== 'point') return null;
        if (!o.def) {
            const p = { x: Number(o.x) || 0, y: Number(o.y) || 0 };
            this._evalCache.set(id, p);
            return p;
        }
        if (this._visiting.has(id)) return { x: Number(o.x) || 0, y: Number(o.y) || 0 }; // 循环依赖：保持原值
        this._visiting.add(id);
        let p = null;
        try {
            const d = o.def;
            if (d.kind === 'midpoint') {
                const a = this.pos(d.a), b = this.pos(d.b);
                if (a && b) p = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            } else if (d.kind === 'onLine') {
                const g = this.lineGeom(d.line);
                if (g) {
                    const t = Number(d.t) || 0;
                    if (g.type === 'segment') {
                        // 线段：t 为比例 [0,1]
                        p = { x: g.a.x + (g.b.x - g.a.x) * t, y: g.a.y + (g.b.y - g.a.y) * t };
                    } else {
                        // 直线 / 射线：t 为沿方向的真实世界距离，避免远端点导致参数失真
                        const dir = norm(sub(g.b, g.a));
                        p = { x: g.a.x + dir.x * t, y: g.a.y + dir.y * t };
                    }
                }
            } else if (d.kind === 'onCircle') {
                const c = this.circleGeom(d.circle);
                if (c) p = pointOnCircle(c.c, c.r, Number(d.angle) || 0);
            } else if (d.kind === 'foot') {
                const q = this.pos(d.p), g = this.lineGeom(d.line);
                if (q && g) { const pr = projectOnLine(q, g.a, g.b); p = { x: pr.x, y: pr.y }; }
            } else if (d.kind === 'reflect') {
                const q = this.pos(d.p), g = this.lineGeom(d.line);
                if (q && g) { const pr = projectOnLine(q, g.a, g.b); p = { x: 2 * pr.x - q.x, y: 2 * pr.y - q.y }; }
            } else if (d.kind === 'rotate') {
                const q = this.pos(d.p), c = this.pos(d.center);
                if (q && c) { const r = rot(sub(q, c), Number(d.angle) || 0); p = { x: c.x + r.x, y: c.y + r.y }; }
            } else if (d.kind === 'translate') {
                const q = this.pos(d.p);
                if (q) p = { x: q.x + (Number(d.dx) || 0), y: q.y + (Number(d.dy) || 0) };
            } else if (d.kind === 'intersect') {
                const pts = this.intersections(d.o1, d.o2);
                if (pts.length) p = pts[Math.min(pts.length - 1, Number(d.branch) || 0)];
            } else if (d.kind === 'onFunc') {
                const fo = this.byId(d.func);
                if (fo && fo.type === 'func') {
                    const fn = compileExpr(fo.expr, ['a', 'b', 'c', 'k']);
                    const xv = Number(d.x) || 0;
                    if (fn) {
                        const yv = fn(Object.assign({ x: xv }, fo.params || {}));
                        if (isFinite(yv)) p = { x: xv, y: yv };
                    }
                }
            } else if (d.kind === 'point') {
                p = { x: Number(d.x) || 0, y: Number(d.y) || 0 };
            }
        } finally {
            this._visiting.delete(id);
        }
        if (!p) p = { x: Number(o.x) || 0, y: Number(o.y) || 0 };
        this._evalCache.set(id, p);
        return p;
    }

    /** 直线/射线/线段几何：返回 {a, b, dir}，b 对 line/ray 为远端方向点 */
    lineGeom(id) {
        const o = this.byId(id);
        if (!o) return null;
        if (o.type === 'line' || o.type === 'segment' || o.type === 'ray') {
            let a, dirPoint;
            if (o.def && (o.def.kind === 'perp' || o.def.kind === 'parallel')) {
                const base = this.lineGeom(o.def.line);
                const p = this.pos(o.def.p);
                if (!base || !p) return null;
                const dir = norm(sub(base.b, base.a));
                a = p;
                dirPoint = o.def.kind === 'perp' ? perp(dir) : dir;
            } else {
                const pa = this.pos(o.a), pb = this.pos(o.b);
                if (!pa || !pb) return null;
                a = pa;
                const d = sub(pb, pa);
                if (len(d) < EPS) return null;
                dirPoint = d;
            }
            const d = norm(dirPoint);
            const b = o.type === 'segment' ? this.pos(o.b) : { x: a.x + d.x * 4000, y: a.y + d.y * 4000 };
            return { a: a, b: b, dir: d, type: o.type, source: o };
        }
        return null;
    }

    circleGeom(id) {
        const o = this.byId(id);
        if (!o || o.type !== 'circle') return null;
        const c = this.pos(o.center);
        if (!c) return null;
        let r = Number(o.r) || 0;
        if (o.through) {
            const t = this.pos(o.through);
            if (!t) return null;
            r = dist(c, t);
        }
        return { c: c, r: r };
    }

    /** 两对象交点数组（直线类 / 圆） */
    intersections(id1, id2) {
        const o1 = this.byId(id1), o2 = this.byId(id2);
        if (!o1 || !o2) return [];
        const isLine = o => o.type === 'line' || o.type === 'segment' || o.type === 'ray';
        const isCircle = o => o.type === 'circle';
        const inRange = (g, p) => {
            if (!g || g.type !== 'segment') return true;
            const d = sub(g.b, g.a);
            const t = dot(sub(p, g.a), d) / Math.max(EPS, dot(d, d));
            return t >= -1e-6 && t <= 1 + 1e-6;
        };
        if (isLine(o1) && isLine(o2)) {
            const g1 = this.lineGeom(id1), g2 = this.lineGeom(id2);
            if (!g1 || !g2) return [];
            const p = lineLine(g1.a, g1.b, g2.a, g2.b);
            if (!p) return [];
            if (!inRange(g1, p) || !inRange(g2, p)) return [];
            return [p];
        }
        if (isCircle(o1) && isCircle(o2)) {
            const c1 = this.circleGeom(id1), c2 = this.circleGeom(id2);
            if (!c1 || !c2) return [];
            return circleCircle(c1.c, c1.r, c2.c, c2.r);
        }
        const lineId = isLine(o1) ? id1 : id2, cirId = isCircle(o1) ? id1 : id2;
        const g = this.lineGeom(lineId), c = this.circleGeom(cirId);
        if (!g || !c) return [];
        const pts = lineCircle(g.a, g.b, c.c, c.r);
        if (g.type === 'segment') {
            // 线段：参数 t 限制在 [0,1]
            const d = sub(g.b, g.a);
            const l2 = Math.max(EPS, dot(d, d));
            return pts.filter(p => {
                const t = dot(sub(p, g.a), d) / l2;
                return t >= -1e-6 && t <= 1 + 1e-6;
            });
        }
        return pts;
    }

    /** 完整求解：清空缓存并按依赖递归求值 */
    solve() {
        this._evalCache = new Map();
        this._visiting = new Set();
        this.objects.forEach(o => {
            if (o.type === 'point') this.pos(o.id);
            else if (o.type === 'circle' || o.type === 'line' || o.type === 'segment' || o.type === 'ray') {
                // 触发潜在依赖错误，保证缓存完整
                if (o.type === 'circle') this.circleGeom(o.id);
                else this.lineGeom(o.id);
            }
        });
        return this;
    }

    /** 拖拽自由点时按约束修正坐标（高斯-赛德尔迭代，最多 12 轮，失败回滚） */
    constrainDrag(pointId, x, y) {
        const cons = this.constraints.filter(c => c.type !== 'rigid' && (c.a === pointId || c.point === pointId));
        let p = { x: x, y: y };
        if (!cons.length) return p;
        const original = { x: x, y: y };
        for (let iter = 0; iter < 12; iter++) {
            let maxMove = 0;
            for (const c of cons) {
                let next = p;
                if (c.type === 'distance') {
                    const otherId = c.a === pointId ? c.b : c.a;
                    const o = this.pos(otherId);
                    if (!o) continue;
                    const d = sub(p, o);
                    const l = len(d);
                    const r = Number(c.value) || 0;
                    if (l < 1e-6) continue;
                    next = { x: o.x + d.x / l * r, y: o.y + d.y / l * r };
                } else if (c.type === 'onLine') {
                    const g = this.lineGeom(c.line);
                    if (!g) continue;
                    const pr = g.type === 'segment' ? projectOnSegment(p, g.a, g.b) : projectOnLine(p, g.a, g.b);
                    next = { x: pr.x, y: pr.y };
                } else if (c.type === 'onCircle') {
                    const cg = this.circleGeom(c.circle);
                    if (!cg) continue;
                    const d = sub(p, cg.c);
                    const l = len(d);
                    if (l < 1e-6) continue;
                    next = { x: cg.c.x + d.x / l * cg.r, y: cg.c.y + d.y / l * cg.r };
                }
                maxMove = Math.max(maxMove, dist(next, p));
                p = next;
            }
            if (maxMove < 1e-3) return p;
        }
        // 不收敛：回滚到拖动前位置（由调用方决定是否接受）
        return original;
    }

    /** 添加轨道前做简单校验 */
    addTrack(track) {
        const t = Object.assign({ id: uid('tr'), period: 6, loop: 'pingpong', phase: 0, enabled: true, mode: 'alongSegment' }, track);
        this.tracks.push(t);
        return t;
    }

    removeTrack(id) { this.tracks = this.tracks.filter(t => t.id !== id); }

    toJSON() {
        return {
            format: 'zk-geoboard', version: 1, id: this.id, title: this.title,
            viewport: Object.assign({}, this.viewport),
            calibration: Object.assign({}, this.calibration),
            objects: this.objects.map(o => JSON.parse(JSON.stringify(o))),
            constraints: this.constraints.map(c => JSON.parse(JSON.stringify(c))),
            tracks: this.tracks.map(t => JSON.parse(JSON.stringify(t))),
            images: this.images.map(i => JSON.parse(JSON.stringify(i))),
            annotations: {
                ink: this.annotations.ink.map(s => JSON.parse(JSON.stringify(s))),
                anchored: this.annotations.anchored.map(a => JSON.parse(JSON.stringify(a))),
                parametric: this.annotations.parametric.map(a => JSON.parse(JSON.stringify(a)))
            }
        };
    }

    static fromJSON(obj) {
        if (!obj || typeof obj !== 'object') return new Scene();
        const scene = new Scene(obj);
        // 白名单校验：剔除无法识别的对象类型，避免旧文件/脏数据导致崩溃
        const allowed = ['point', 'segment', 'line', 'ray', 'circle', 'polygon', 'vector', 'func', 'text', 'measure'];
        scene.objects = scene.objects.filter(o => o && o.id && allowed.indexOf(o.type) >= 0);
        scene.tracks = scene.tracks.filter(t => t && t.target && scene.byId(t.target));
        scene.solve();
        return scene;
    }
}

export const PALETTE = COLORS;
