(function (root, factory) {
    const api = factory(typeof module === 'object' && module.exports ? require('../core/contracts.js') : root.V3Contracts);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.V3World = api;
})(globalThis, function (C) {
    'use strict';
    function makeSmallIsland(seed = 'experiment3-small-1') {
        if (typeof seed !== 'string' || !seed) throw Error('Seed must be a nonempty string');
        const rng = C.random(seed);
        const box = (id, min, max, color, kind = 'floor') => ({ id, min: C.vec(...min), max: C.vec(...max), color, kind });
        const solids = [
            box('start-floor', [-5, -1, -4, -1.8], [5, 0, 5, 1.8], '#6391bd'),
            box('w-bridge', [-1.2, -1, 2, 1.5], [1.2, 0, 4.5, 7], '#60b8a6'),
            box('w-landing', [-4, -1, 0, 6.5], [4, 0, 8, 10], '#cca064'),
            box('x-bridge', [4.5, -1, -1, -0.8], [10, 0, 1, 0.8], '#8c78bc'),
            box('x-landing', [9.5, -1, -3, -1.8], [14, 0, 3, 1.8], '#8c78bc'),
            box('z-wall', [-4, 0, 2, -1.8], [-1.8, 2.8, 2.3, 1.8], '#b16f72', 'wall'),
            box('w-door-left', [-1.2, 0, 2, 4.2], [-0.48, 2.8, 4.5, 4.5], '#c37c62', 'wall'),
            box('w-door-right', [0.48, 0, 2, 4.2], [1.2, 2.8, 4.5, 4.5], '#c37c62', 'wall'),
            box('w-door-top', [-0.48, 2.3, 2, 4.2], [0.48, 2.8, 4.5, 4.5], '#c37c62', 'wall'),
            box('jump-block', [2.5, 0, 2.6, -0.7], [3.6, 0.35, 3.7, 0.7], '#bab66c', 'wall')
        ];
        const landmark = (id, name, solidId, values, color) => {
            const point = C.vec(...values);
            return { id, name, solidId, anchor: { ...point }, mapPoint: { ...point }, visitPoint: { ...point }, visitRadius: 0.85, color };
        };
        const landmarks = [
            landmark('home', '出発の広場', 'start-floor', [0, 0, 0, 0], '#89bbff'),
            landmark('w-site', '追加方向の広場', 'w-landing', [0, 0, 3.2, 8], '#ffc373'),
            landmark('x-site', '細道の先', 'x-landing', [12, 0, 0, 0], '#cfacff')
        ];
        return C.validateManifest({ id: 'validation-island', seed, version: C.VERSIONS.world,
            spawn: C.vec(0, 0, -1.5, 0), checkpoint: C.vec(0, 0, -1.5, 0), solids, landmarks,
            decorationHue: Math.floor(rng() * 360),
            task: { id: 'explore-small', version: C.VERSIONS.task, type: 'diagnostic-exploration', familyId: 'small-island', targetIds: landmarks.map(l => l.id) } });
    }
    function makeTutorialIsland(seed = 'experiment3-tutorial-1') {
        const m = makeSmallIsland(seed);
        const box = (id, lo, hi, color, kind = 'floor') => ({ id, min: C.vec(...lo), max: C.vec(...hi), color, kind });
        m.id = 'tutorial-island'; m.version = C.VERSIONS.tutorialWorld;
        m.spawn = C.vec(0, 0, -1, 0); m.checkpoint = { ...m.spawn };
        m.solids = [
            box('start-floor', [-3,-1,-2,-1.5], [3,0,5,1.5], '#6391bd'),
            box('w-bridge', [-1,-1,1,1], [1,0,3,4.5], '#60b8a6'),
            box('w-landing', [-2,-1,0,4], [2,0,4,8.5], '#cca064'),
            box('lesson-wall', [-2.8,0,1.8,-1.5], [-1.8,2.5,2.1,1.5], '#b16f72'),
            box('jump-block', [1.2,0,1.4,-.5], [2,.3,2.3,.5], '#bab66c')
        ];
        const marker = (id, name, solidId, point, color, shape) => ({ id, name, solidId, anchor: C.vec(...point), mapPoint: C.vec(...point), visitPoint: C.vec(...point), visitRadius: .65, color, shape });
        m.landmarks = [marker('home','A · 青い灯台','start-floor',[0,0,0,0],'#89bbff','beacon'), marker('w-site','B · 橙の門','w-landing',[0,0,2,5],'#ffc373','arch'), marker('x-site','C · 紫のT塔','start-floor',[2,0,3.5,0],'#cfacff','tee')];
        m.task = { id: 'tutorial-practice', version: C.VERSIONS.tutorialTask, type: 'tutorial', familyId: 'tutorial-small', targetIds: m.landmarks.map(l => l.id) };
        return C.validateManifest(m);
    }
    class BoxWorld4D {
        constructor(manifest) { this.manifest = C.clone(C.validateManifest(manifest)); this.solids = this.manifest.solids; }
        colliders() { return this.solids; }
        supported(point, tolerance = 0.045) {
            return this.solids.some(b => Math.abs(point.y - b.max.y) <= tolerance && ['x', 'z', 'w'].every(k => point[k] > b.min[k] + 1e-6 && point[k] < b.max[k] - 1e-6));
        }
        nearLandmark(point) { return this.manifest.landmarks.filter(l => C.distance(point, l.visitPoint) <= l.visitRadius); }
    }
    return { makeSmallIsland, makeTutorialIsland, BoxWorld4D };
});
