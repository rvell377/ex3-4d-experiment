(function (root, factory) {
    const node = typeof module === 'object' && module.exports;
    const api = factory(node ? require('../core/contracts.js') : root.V3Contracts, node ? require('../math/exact_slicer4d.js') : root.ExactSlicer4D);
    if (node) module.exports = api; else root.V3Display = api;
})(globalThis, function (C, Slicer) {
    'use strict';
    const DEFAULTS = Object.freeze({ mode: 'projection', camera: 'fps', focal: 2, near4D: .5, viewerDistance: 4, projectionEyeOffset:2,projectionSide:1,monitor:true,screens:false,screenOpacity:.16,sections:false,monitorHalf:Object.freeze([4,2,4]),orbitCoupling:false,bodyAnchor:true,clipImage:true,far: 20, fadeStart: 14, detailRadius: 6, tutorialLandmarkBonus: 0, trainingVisibility:false,trainingVisibleLandmarks:null, depthColor: false, contact: true, outlines: true, faces: true, occlusion: true, outlineXray: false });
    const add = (p, v, amount = 1) => Object.fromEntries(C.AXES.map(k => [k, p[k] + v[k] * amount]));
    const lerp = (a, b, t) => Object.fromEntries(C.AXES.map(k => [k, a[k] + (b[k] - a[k]) * t]));
    function validateSettings(s) {
        if(s.screenFocus!=null&&!['all','front','back','left','right','top','bottom'].includes(s.screenFocus))throw Error('Invalid screen focus');
        if (!['slice', 'projection', 'diagnostic'].includes(s.mode) || !['fps', 'tps'].includes(s.camera) || !['near4D', 'focal', 'viewerDistance', 'far', 'fadeStart', 'detailRadius'].every(k => Number.isFinite(s[k])) || !(s.near4D > 0 && s.focal > 0 && s.focal / s.near4D <= 8 && s.viewerDistance > 0 && s.far > s.fadeStart && s.fadeStart > 0 && s.detailRadius > 0)) throw Error('Invalid display settings');
        for (const k of ['depthColor', 'contact', 'outlines', 'faces', 'occlusion']) if (typeof s[k] !== 'boolean') throw Error('Invalid display flag');
        if (typeof s.outlineXray !== 'boolean' || !Number.isFinite(s.tutorialLandmarkBonus) || s.tutorialLandmarkBonus < 0 || s.tutorialLandmarkBonus > 4) throw Error('Invalid tutorial aid');
        if(!Number.isFinite(s.projectionEyeOffset)||s.projectionEyeOffset<0||s.projectionEyeOffset>4||![1,-1].includes(s.projectionSide)||typeof s.monitor!=='boolean')throw Error('Invalid projection camera/monitor');
        if(typeof s.screens!=='boolean'||typeof s.sections!=='boolean'||typeof s.orbitCoupling!=='boolean'||typeof s.bodyAnchor!=='boolean'||typeof s.clipImage!=='boolean'||!Number.isFinite(s.screenOpacity)||s.screenOpacity<.02||s.screenOpacity>.6||!Array.isArray(s.monitorHalf)||s.monitorHalf.length!==3||!s.monitorHalf.every(v=>Number.isFinite(v)&&v>=.5&&v<=8))throw Error('Invalid screen settings');
        return s;
    }
    // Closed 4D segment/AABB intersection. t=1 means endpoint contact, not occlusion.
    function rayBox(start, end, box) {
        let enter = 0, exit = 1;
        for (const k of C.AXES) {
            const delta = end[k] - start[k];
            if (Math.abs(delta) < 1e-10) { if (start[k] < box.min[k] || start[k] > box.max[k]) return null; }
            else {
                const a = (box.min[k] - start[k]) / delta, b = (box.max[k] - start[k]) / delta;
                enter = Math.max(enter, Math.min(a, b)); exit = Math.min(exit, Math.max(a, b));
                if (exit < enter) return null;
            }
        }
        return { enter, exit };
    }
    function isOccluded(eye, point, boxes) {
        return boxes.some(b => { const hit = rayBox(eye, point, b); return hit && hit.enter < 1 - 1e-4 && hit.exit > 1e-4 && hit.exit - hit.enter > 1e-6; });
    }
    function makeCamera(player, settings, world) {
        let frame = player.frame;
        if(settings.mode==='projection'&&settings.projectionSide===-1){
            const basis=C.clone(player.frame.snapshot());basis.n=Object.fromEntries(C.AXES.map(k=>[k,-basis.n[k]]));
            frame={...basis,local(p,o){return Object.fromEntries(['r','u','f','n'].map(k=>[k,C.dot(Object.fromEntries(C.AXES.map(a=>[a,p[a]-o[a]])),basis[k])]))},snapshot(){return C.clone(basis)}};
        }
        const firstEye = add(player.position, frame.u, 1.5);
        let eye = firstEye, obstruction = null,projectionObstruction=null;
        if (settings.camera === 'tps') {
            const desired = add(add(firstEye, frame.f, -3.8), frame.u, 1.2);
            let fraction = 1;
            for (const box of world.solids) {
                const hit = rayBox(firstEye, desired, box);
                if (hit && hit.enter < fraction) { fraction = Math.max(0, hit.enter - .04); obstruction = box.id; }
            }
            eye = lerp(firstEye, desired, fraction);
        }
        const anchor={...eye};let projectionOffsetActual=0;
        if(settings.mode==='projection'){
            const desired=add(anchor,frame.n,-settings.projectionEyeOffset);let fraction=1;
            for(const box of world.solids){const hit=rayBox(anchor,desired,box);if(hit&&hit.enter<fraction){fraction=Math.max(0,hit.enter-.04);projectionObstruction=box.id;}}
            eye=lerp(anchor,desired,fraction);projectionOffsetActual=settings.projectionEyeOffset*fraction;
        }
        return { eye, anchor,projectionOffsetRequested:settings.mode==='projection'?settings.projectionEyeOffset:0,projectionOffsetActual,projectionObstruction,projectionSide:settings.mode==='projection'?settings.projectionSide:1,player: { ...player.position }, frame, pitch: frame.pitch + (settings.camera === 'tps' ? -.27 : 0), camera: settings.camera, mode: settings.mode, obstruction };
    }
    function coordinates(point, camera) { return camera.frame.local(point, camera.eye); }
    // A 3D observer at the image origin would cancel the 4D perspective factor
    // in x/z and y/z. Stand outside the 3D image to preserve visible depth shrink.
    function observerDistance(settings) { return settings.mode === 'projection' ? settings.viewerDistance : 0; }
    function projectPoint(point, camera, settings) {
        const q = coordinates(point, camera);
        if (settings.mode === 'projection' && q.n < settings.near4D - 1e-8) return null;
        const scale = settings.mode === 'projection' ? settings.focal / Math.max(settings.near4D, q.n) : 1;
        return { x: q.r * scale, y: q.u * scale, z: -q.f * scale, depth: q.n, scale };
    }
    function clipPolygon(points, camera, near) {
        const output = [];
        for (let i = 0; i < points.length; i++) {
            const a = points[i], b = points[(i + 1) % points.length];
            const da = coordinates(a, camera).n - near, db = coordinates(b, camera).n - near;
            if (da >= -1e-9) output.push(a);
            if ((da < 0 && db > 0) || (da > 0 && db < 0)) output.push(lerp(a, b, da / (da - db)));
        }
        return output;
    }
    function clipEdge(a, b, camera, near) {
        const da = coordinates(a, camera).n - near, db = coordinates(b, camera).n - near;
        if (da < 0 && db < 0) return null;
        if (da < 0) a = lerp(a, b, da / (da - db));
        else if (db < 0) b = lerp(a, b, da / (da - db));
        return [a, b];
    }
    function minDistance(point, box) { return Math.hypot(...C.AXES.map(k => Math.max(box.min[k] - point[k], 0, point[k] - box.max[k]))); }
    function fade(distance, settings) {
        const t = Math.max(0, Math.min(1, (distance - settings.fadeStart) / (settings.far - settings.fadeStart)));
        return 1 - t * t * (3 - 2 * t);
    }
    function boxCorners({min,max}) {
        const corners = [];
        for (let i=0;i<16;i++) corners.push(C.vec(i&1?max.x:min.x, i&2?max.y:min.y,
                                                    i&4?max.z:min.z, i&8?max.w:min.w));
        return corners;
    }
    const edgeIndices = [], faceIndices = [];
    for (let i=0;i<16;i++) for (let a=1;a<=8;a*=2) {
        if (i&a) continue;
        edgeIndices.push([i,i|a]);
    }
    for (let a=1;a<=8;a*=2) for (let b=a*2;b<=8;b*=2) {
        for (let i=0;i<16;i++) if (!(i&(a|b))) faceIndices.push([i,i|a,i|a|b,i|b]);
    }
    function projectionGeometry(box, camera, settings) {
        const corners = boxCorners(box), triangles = [], edges = [];
        const depths = corners.map(p=>coordinates(p,camera).n - settings.near4D);
        if (Math.max(...depths)<-1e-9) return {triangles,edges};
        const inside = Math.min(...depths)>=0;
        for (const [i,j] of edgeIndices) {
            const edge = inside ? [corners[i],corners[j]] : clipEdge(corners[i],corners[j],camera,settings.near4D);
            if (edge) edges.push(edge);
        }
        // The 24 square two-faces of a 4D box, clipped before perspective division.
        for (const [first,second,third,fourth] of faceIndices) {
            const face = [corners[first],corners[second],corners[third],corners[fourth]];
            const polygon = inside ? face : clipPolygon(face,camera,settings.near4D);
            for (let i = 1; i + 1 < polygon.length; i++) triangles.push([polygon[0], polygon[i], polygon[i + 1]]);
        }
        return { triangles, edges };
    }
    function sliceGeometry(box, camera) {
        const size = C.AXES.map(k => box.max[k] - box.min[k]), center = C.AXES.map(k => (box.max[k] + box.min[k]) / 2);
        const n = C.AXES.map((k, i) => camera.frame.n[k] * size[i]), norm = Math.hypot(...n);
        const d = C.AXES.reduce((sum, k, i) => sum + camera.frame.n[k] * (camera.player[k] - center[i]), 0) / norm;
        const basis = { u1: C.AXES.map((k, i) => camera.frame.r[k] / size[i]), u2: C.AXES.map((k, i) => camera.frame.u[k] / size[i]), u3: C.AXES.map((k, i) => camera.frame.f[k] / size[i]), projectToLocal3D(x, y, z, w) {
            const unit = [x, y, z, w], point = Object.fromEntries(C.AXES.map((k, i) => [k, center[i] + unit[i] * size[i]]));
            const local = coordinates(point, camera); return { u1: local.r, u2: local.u, u3: local.f };
        } };
        const poly = Slicer.sliceHypercube([0, 0, 0, 0], 1, n.map(v => v / norm), d, basis);
        if (!poly) return { triangles: [], edges: [] };
        const normalOffset = C.dot(camera.frame.n, camera.player) - C.dot(camera.frame.n, camera.eye);
        const sourceCache=[];
        const source = index => {
            if(sourceCache[index])return sourceCache[index];
            const a = poly.vertices[index * 3], b = poly.vertices[index * 3 + 1], c = poly.vertices[index * 3 + 2];
            return sourceCache[index]=Object.fromEntries(C.AXES.map(k => [k, camera.eye[k] + camera.frame.r[k] * a + camera.frame.u[k] * b + camera.frame.f[k] * c + camera.frame.n[k] * normalOffset]));
        };
        const triangles = [], edgeMap = new Map();
        const pointKey = p => C.AXES.map(k => Math.round(p[k] * 1e5)).join(',');
        for (let i = 0; i < poly.indices.length; i += 3) {
            const indices = Array.from(poly.indices.slice(i, i + 3)), tri = indices.map(source); triangles.push(tri);
            const q = indices[0] * 3, normal = Array.from(poly.normals.slice(q, q + 3));
            for (let e = 0; e < 3; e++) {
                const a = tri[e], b = tri[(e + 1) % 3], key = [pointKey(a), pointKey(b)].sort().join('|');
                const existing = edgeMap.get(key);
                if (existing) { existing.samePlane = existing.samePlane && Math.abs(existing.normal.reduce((s, v, k) => s + v * normal[k], 0)) > .999; existing.count++; }
                else edgeMap.set(key, { points: [a, b], normal, count: 1, samePlane: true });
            }
        }
        return { triangles, edges: [...edgeMap.values()].filter(e => e.count === 1 || !e.samePlane).map(e => e.points) };
    }
    function packGeometry(primitives, camera, settings) {
        const positions = [], overDepth = [], inverseDepth = [], projectedPoints = new WeakMap();
        for (const points of primitives) for (const point of points) {
            let projected = projectedPoints.get(point);
            if (!projected) { projected = projectPoint(point, camera, settings); if(projected)projectedPoints.set(point,projected); }
            if (!projected) throw Error('Geometry must be clipped before projection');
            const inv = settings.mode === 'projection' ? 1 / Math.max(settings.near4D, projected.depth) : 1;
            positions.push(projected.x, projected.y, projected.z); inverseDepth.push(inv);
            overDepth.push(point.x*inv,point.y*inv,point.z*inv,point.w*inv);
        }
        return { positions, overDepth, inverseDepth };
    }
    return { DEFAULTS, validateSettings, add, lerp, rayBox, isOccluded, makeCamera, coordinates, observerDistance, projectPoint, clipPolygon, minDistance, fade, boxCorners, projectionGeometry, sliceGeometry, packGeometry };
});
