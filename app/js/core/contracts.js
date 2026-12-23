(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.V3Contracts = api;
})(globalThis, function () {
    'use strict';
    const AXES = Object.freeze(['x', 'y', 'z', 'w']);
    const VERSIONS = Object.freeze({ schema: 1, world: 'small-island-1', mediumWorld: 'loop-island-1', tutorialWorld: 'tutorial-island-2', task: 'diagnostic-1', tutorialTask: 'tutorial-practice-5', condition: 'observation-rotation-4.10' });
    const vec = (x = 0, y = 0, z = 0, w = 0) => ({ x, y, z, w });
    function finitePoint(p, label = 'point') {
        if (!p || !AXES.every(k => Number.isFinite(p[k]))) throw Error(`${label}: finite XYZW required`);
        return p;
    }
    const dot = (a, b) => a.x*b.x+a.y*b.y+a.z*b.z+a.w*b.w;
    const length = a => Math.sqrt(dot(a, a));
    const distance = (a, b) => Math.hypot(...AXES.map(k => a[k] - b[k]));
    const clone = value => JSON.parse(JSON.stringify(value));
    function random(seed) {
        let h = 2166136261;
        for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
        return () => { h += 0x6D2B79F5; let t = Math.imul(h ^ h >>> 15, 1 | h); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    }
    function validateManifest(m) {
        if (!m || ![VERSIONS.world, VERSIONS.mediumWorld, VERSIONS.tutorialWorld].includes(m.version) || typeof m.seed !== 'string' || !m.seed) throw Error('Unknown world version or seed');
        finitePoint(m.spawn, 'spawn'); finitePoint(m.checkpoint, 'checkpoint');
        if (!Array.isArray(m.solids) || !m.solids.length || !Array.isArray(m.landmarks)) throw Error('World arrays required');
        const ids = new Set();
        for (const b of m.solids) {
            if (!b.id || ids.has(b.id)) throw Error('Duplicate/missing solid ID');
            ids.add(b.id); finitePoint(b.min, b.id); finitePoint(b.max, b.id);
            if (!AXES.every(k => b.min[k] < b.max[k])) throw Error('Invalid solid bounds');
        }
        const landmarks = new Set();
        for (const l of m.landmarks) {
            if (!l.id || landmarks.has(l.id) || !ids.has(l.solidId)) throw Error('Invalid landmark reference/ID');
            landmarks.add(l.id);
            for (const k of ['anchor', 'mapPoint', 'visitPoint']) finitePoint(l[k], `${l.id}.${k}`);
            if (!(l.visitRadius > 0) || !Number.isFinite(l.visitRadius)) throw Error('Invalid visit radius');
        }
        if (!m.task || ![VERSIONS.task, VERSIONS.tutorialTask].includes(m.task.version) || new Set(m.task.targetIds).size !== m.task.targetIds.length || m.task.targetIds.some(id => !landmarks.has(id))) throw Error('Invalid task references');
        if (m.physics && (!Number.isFinite(m.physics.stepHeight) || m.physics.stepHeight < 0 || m.physics.stepHeight > .22)) throw Error('Invalid step height');
        if (m.routes) {
            const edges = new Set();
            for (const r of m.routes) {
                const key = [r.from,r.to].sort().join('|');
                if (!landmarks.has(r.from) || !landmarks.has(r.to) || r.from === r.to || edges.has(key) || !Array.isArray(r.waypoints) || r.waypoints.length < 2) throw Error('Invalid route');
                edges.add(key); r.waypoints.forEach(p=>finitePoint(p,'route waypoint'));
                if (distance(r.waypoints[0],m.landmarks.find(l=>l.id===r.from).visitPoint)>1e-6 || distance(r.waypoints.at(-1),m.landmarks.find(l=>l.id===r.to).visitPoint)>1e-6) throw Error('Route endpoints must match landmarks');
            }
        }
        return m;
    }
    const defaultCondition = () => ({ version: VERSIONS.condition, display: 'diagnostic', movement: 'free', aids: { contact: true }, formal: false });
    function validateCondition(c) {
        if (!c || c.version !== VERSIONS.condition || !['diagnostic', 'slice', 'projection'].includes(c.display) || !['free', 'separated'].includes(c.movement) || c.formal !== false || typeof c.aids?.contact !== 'boolean') throw Error('Unsupported experiment3 condition');
        return c;
    }
    return { AXES, VERSIONS, vec, finitePoint, dot, length, distance, clone, random, validateManifest, defaultCondition, validateCondition };
});
