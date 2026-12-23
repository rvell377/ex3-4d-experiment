(function (root, factory) {
    const api = factory(typeof module === 'object' && module.exports ? require('./contracts.js') : root.V3Contracts);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.V3Frame = api;
})(globalThis, function (C) {
    'use strict';
    class Frame4D {
        constructor() { this.reset(); }
        reset() { this.r = C.vec(1); this.u = C.vec(0, 1); this.f = C.vec(0, 0, 1); this.n = C.vec(0, 0, 0, 1); this.pitch = 0; }
        rotate(a, b, angle) {
            if (!Number.isFinite(angle) || !['r:f', 'f:n', 'r:n'].includes(`${a}:${b}`)) throw Error('Invalid horizontal rotation');
            const va = { ...this[a] }, vb = { ...this[b] }, c = Math.cos(angle), s = Math.sin(angle);
            for (const k of C.AXES) { this[a][k] = c * va[k] + s * vb[k]; this[b][k] = c * vb[k] - s * va[k]; }
            // Gram-Schmidt keeps accumulated mouse rotations orthonormal without rebuilding from a normal.
            const done = [];
            for (const axis of ['r', 'f', 'n']) {
                const v = this[axis]; v.y = 0;
                for (const u of done) { const d = C.dot(v, u); for (const k of C.AXES) v[k] -= d * u[k]; }
                const norm = C.length(v); for (const k of C.AXES) v[k] /= norm;
                done.push(v);
            }
        }
        look(dx, dy, extra = false) {
            if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
            if (extra) { this.rotate('f', 'n', dx * 0.004); this.rotate('r', 'n', -dy * 0.004); }
            else { this.rotate('r', 'f', -dx * 0.004); this.pitch = Math.max(-1.3, Math.min(1.3, this.pitch - dy * 0.004)); }
        }
        movement(right, forward, extra) {
            if (![right, forward, extra].every(Number.isFinite)) throw Error('Finite movement required');
            const norm = Math.max(1, Math.hypot(right, forward, extra));
            return Object.fromEntries(C.AXES.map(k => [k, (this.r[k] * right + this.f[k] * forward + this.n[k] * extra) / norm]));
        }
        local(point, origin) { const x=point.x-origin.x,y=point.y-origin.y,z=point.z-origin.z,w=point.w-origin.w,dot=a=>x*a.x+y*a.y+z*a.z+w*a.w;return {r:dot(this.r),u:dot(this.u),f:dot(this.f),n:dot(this.n)}; }
        snapshot() { return C.clone({ r: this.r, u: this.u, f: this.f, n: this.n, pitch: this.pitch }); }
    }
    class FixedClock {
        constructor(step = 1 / 120) { this.step = step; this.accumulator = 0; this.droppedSeconds = 0; }
        advance(seconds, tick) {
            if (!Number.isFinite(seconds) || seconds < 0) throw Error('Invalid elapsed time');
            const accepted = Math.min(seconds, 0.1); this.droppedSeconds += seconds - accepted;
            this.accumulator += accepted;
            let count = 0;
            while (this.accumulator + 1e-12 >= this.step) { tick(this.step); this.accumulator -= this.step; count++; }
            return count;
        }
        reset() { this.accumulator = 0; }
    }
    return { Frame4D, FixedClock };
});
