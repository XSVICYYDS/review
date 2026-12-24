/* ============================================================
 * geoboard/math.js — 几何画板数学基础
 * 纯函数，不依赖 DOM；坐标采用数学世界坐标（x 向右，y 向上）。
 * ============================================================ */

export const EPS = 1e-9;

export const vec = (x, y) => ({ x: x, y: y });
export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a, k) => ({ x: a.x * k, y: a.y * k });
export const dot = (a, b) => a.x * b.x + a.y * b.y;
export const cross = (a, b) => a.x * b.y - a.y * b.x;
export const len = a => Math.hypot(a.x, a.y);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const norm = a => { const l = len(a); return l < EPS ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l }; };
export const perp = a => ({ x: -a.y, y: a.x });
export const rot = (a, ang) => ({ x: a.x * Math.cos(ang) - a.y * Math.sin(ang), y: a.x * Math.sin(ang) + a.y * Math.cos(ang) });
export const deg = r => r * 180 / Math.PI;
export const rad = d => d * Math.PI / 180;
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const round = (v, n) => { const p = Math.pow(10, n == null ? 2 : n); return Math.round(v * p) / p; };

/** 点到直线（无限延长）的投影 */
export function projectOnLine(p, a, b) {
    const ab = sub(b, a);
    const l2 = dot(ab, ab);
    if (l2 < EPS) return { x: a.x, y: a.y, t: 0 };
    const t = dot(sub(p, a), ab) / l2;
    return { x: a.x + ab.x * t, y: a.y + ab.y * t, t: t };
}

/** 点到线段最近点（t 限制在 [0,1]） */
export function projectOnSegment(p, a, b) {
    const pr = projectOnLine(p, a, b);
    const t = clamp(pr.t, 0, 1);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, t: t };
}

export function pointOnCircle(c, r, angle) {
    return { x: c.x + r * Math.cos(angle), y: c.y + r * Math.sin(angle) };
}

/** 两直线交点；平行返回 null */
export function lineLine(a, b, c, d) {
    const r = sub(b, a), s = sub(d, c);
    const den = cross(r, s);
    if (Math.abs(den) < 1e-10) return null;
    const t = cross(sub(c, a), s) / den;
    return { x: a.x + r.x * t, y: a.y + r.y * t };
}

/** 直线与圆交点（0/1/2 个） */
export function lineCircle(a, b, c, r) {
    const d = sub(b, a);
    const f = sub(a, c);
    const A = dot(d, d);
    if (A < EPS) return [];
    const B = 2 * dot(f, d);
    const C = dot(f, f) - r * r;
    let disc = B * B - 4 * A * C;
    if (disc < -1e-9) return [];
    disc = Math.max(0, disc);
    const sq = Math.sqrt(disc);
    const t1 = (-B - sq) / (2 * A), t2 = (-B + sq) / (2 * A);
    const out = [{ x: a.x + d.x * t1, y: a.y + d.y * t1, t: t1 }];
    if (Math.abs(t2 - t1) > 1e-7) out.push({ x: a.x + d.x * t2, y: a.y + d.y * t2, t: t2 });
    return out;
}

/** 两圆交点 */
export function circleCircle(c1, r1, c2, r2) {
    const d = dist(c1, c2);
    if (d < 1e-9 || d > r1 + r2 + 1e-9 || d < Math.abs(r1 - r2) - 1e-9) return [];
    const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
    const h2 = r1 * r1 - a * a;
    const h = Math.sqrt(Math.max(0, h2));
    const u = { x: (c2.x - c1.x) / d, y: (c2.y - c1.y) / d };
    const mid = { x: c1.x + u.x * a, y: c1.y + u.y * a };
    const off = { x: -u.y * h, y: u.x * h };
    const p1 = { x: mid.x + off.x, y: mid.y + off.y };
    if (h < 1e-7) return [p1];
    return [p1, { x: mid.x - off.x, y: mid.y - off.y }];
}

export function polygonArea(pts) {
    let s = 0;
    for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        s += a.x * b.y - b.x * a.y;
    }
    return Math.abs(s) / 2;
}

/** ∠ABC（顶点 B），返回弧度 [0, π] */
export function angleAt(a, b, c) {
    const u = sub(a, b), v = sub(c, b);
    const lu = len(u), lv = len(v);
    if (lu < EPS || lv < EPS) return 0;
    return Math.acos(clamp(dot(u, v) / (lu * lv), -1, 1));
}

/** 点到线段的屏幕/世界距离 */
export function distToSegment(p, a, b) {
    const q = projectOnSegment(p, a, b);
    return dist(p, q);
}

/* ---------- 安全表达式编译（函数图像 / 参数方程 / 参数公式共用） ---------- */
const ALLOWED_IDS = ['x', 'y', 't', 'a', 'b', 'c', 'k', 'n', 'r', 'pi', 'e',
    'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh',
    'sqrt', 'abs', 'exp', 'log', 'ln', 'pow', 'min', 'max', 'floor', 'ceil', 'sign'];
const MAX_LEN = 90;

/**
 * 编译表达式为函数 fn(scope)。
 * scope 形如 {x:1, a:2}；返回 null 表示表达式非法。
 */
export function compileExpr(expr, extraIds) {
    let src = String(expr == null ? '' : expr).trim().toLowerCase();
    if (!src || src.length > MAX_LEN) return null;
    src = src.replace(/²/g, '^2').replace(/³/g, '^3').replace(/×/g, '*').replace(/÷/g, '/').replace(/π/g, 'pi');
    src = src.replace(/\s+/g, '');
    if (!/^[0-9a-z_+\-*/^().,]+$/.test(src)) return null;
    if (/\d{7,}/.test(src)) return null;
    const ids = src.match(/[a-z_]+/g) || [];
    const allowed = ALLOWED_IDS.concat(extraIds || []);
    if (ids.some(id => allowed.indexOf(id) < 0)) return null;
    src = src.replace(/\^/g, '**');
    // 隐式乘法：2x → 2*x，)x → )*x，x( → x*(，2( → 2*(
    src = src.replace(/(\d)([a-z(])/g, '$1*$2').replace(/\)([a-z0-9(])/g, ')*$1');
    // ln → log
    src = src.replace(/\bln\(/g, 'log(');
    try {
        const fn = new Function('__s', 'with(__s){var __v=(' + src + ');return (typeof __v==="number"&&isFinite(__v))?__v:NaN;}');
        const probe = { x: 0.5, y: 0.5, t: 0.5, a: 1, b: 1, c: 1, k: 1, n: 1, r: 1, pi: Math.PI, e: Math.E };
        fn(probe);
        return function (scope) {
            const s = Object.assign({}, probe, scope || {});
            try { return fn(s); } catch (e) { return NaN; }
        };
    } catch (e) {
        return null;
    }
}

export function fmt(v, digits) {
    if (!isFinite(v)) return '—';
    const d = digits == null ? 2 : digits;
    const s = Number(v).toFixed(d);
    return s.replace(/\.?0+$/, '') || '0';
}
