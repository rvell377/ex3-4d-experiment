// Frozen stage-4 rendering baseline for display review; future production changes use separate profiles.
(function () {
    'use strict';
    const T = window.THREE, C = window.V3Contracts, D = window.V3ReviewBaselineDisplay;
    const MAX_BOXES = 24;
    const vertexShader = `
        attribute vec4 sourceOverDepth;
        attribute float inverseDepth;
        varying vec4 vSource;
        varying float vInverseDepth;
        void main() {
            vSource = sourceOverDepth; vInverseDepth = inverseDepth;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`;
    const fragmentShader = `
        precision highp float;
        uniform vec3 baseColor;
        uniform float opacity;
        uniform vec4 eye4D;
        uniform vec4 player4D;
        uniform vec4 depthAxis;
        uniform vec4 boxesMin[${MAX_BOXES}];
        uniform vec4 boxesMax[${MAX_BOXES}];
        uniform int boxCount;
        uniform bool useOcclusion;
        uniform bool useDepthColor;
        uniform float fadeStart;
        uniform float farDistance;
        varying vec4 vSource;
        varying float vInverseDepth;
        bool blocked(vec4 source, vec4 lo, vec4 hi) {
            vec4 direction = source - eye4D;
            float enter = 0.0; float leave = 1.0;
            for (int k = 0; k < 4; k++) {
                if (abs(direction[k]) < 0.000001) {
                    if (eye4D[k] < lo[k] || eye4D[k] > hi[k]) return false;
                } else {
                    float a = (lo[k] - eye4D[k]) / direction[k];
                    float b = (hi[k] - eye4D[k]) / direction[k];
                    enter = max(enter, min(a, b)); leave = min(leave, max(a, b));
                    if (leave < enter) return false;
                }
            }
            return enter < 0.9998 && leave > 0.0002 && leave - enter > 0.000002;
        }
        void main() {
            // Perspective-correct across BOTH the 4D projection and the 3D camera.
            vec4 source = vSource / max(vInverseDepth, 0.0000001);
            float distance4D = length(source - player4D);
            if (distance4D >= farDistance) discard;
            if (useOcclusion) {
                for (int i = 0; i < ${MAX_BOXES}; i++) {
                    if (i >= boxCount) break;
                    if (blocked(source, boxesMin[i], boxesMax[i])) discard;
                }
            }
            float fade = 1.0 - smoothstep(fadeStart, farDistance, distance4D);
            vec3 color = baseColor;
            if (useDepthColor) {
                float depth = dot(source - eye4D, depthAxis);
                vec3 cue = mix(vec3(0.28, 0.66, 1.0), vec3(1.0, 0.58, 0.29), clamp(depth / farDistance, 0.0, 1.0));
                color = mix(baseColor, cue, 0.72);
            }
            gl_FragColor = vec4(color, opacity * fade);
        }`;
    const vector = p => new T.Vector4(p.x, p.y, p.z, p.w);
    class Viewport4D {
        constructor(canvas) {
            this.canvas = canvas; this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
            this.renderer.setClearColor('#101c2d'); this.scene = new T.Scene();
            this.camera = new T.PerspectiveCamera(72, 1, .075, 180);
            this.pool = new Map(); this.orbit = { yaw: 0, pitch: 0 }; this.lastKey = '';
            this.stats = { buildMs: 0, drawMs: 0, candidates: 0, culled: 0, triangles: 0, geometryBuilds: 0 };
        }
        material(color, opacity, settings) {
            return new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms: {
                baseColor: { value: new T.Color(color) }, opacity: { value: opacity },
                eye4D: { value: new T.Vector4() }, player4D: { value: new T.Vector4() }, depthAxis: { value: new T.Vector4() },
                boxesMin: { value: Array.from({ length: MAX_BOXES }, () => new T.Vector4()) }, boxesMax: { value: Array.from({ length: MAX_BOXES }, () => new T.Vector4()) },
                boxCount: { value: 0 }, useOcclusion: { value: true }, useDepthColor: { value: false }, fadeStart: { value: settings.fadeStart }, farDistance: { value: settings.far }
            }, side: T.DoubleSide, transparent: true, depthTest: settings.mode === 'slice', depthWrite: false });
        }
        entry(id, color, settings) {
            if (!this.pool.has(id)) {
                const faceMaterial = this.material(color, .18, settings), lineMaterial = this.material(color, .85, settings);
                const mesh = new T.Mesh(new T.BufferGeometry(), faceMaterial), lines = new T.LineSegments(new T.BufferGeometry(), lineMaterial);
                mesh.frustumCulled = lines.frustumCulled = false; lines.renderOrder = 2;
                this.scene.add(mesh, lines); this.pool.set(id, { mesh, lines });
            }
            return this.pool.get(id);
        }
        geometry(data) {
            const g = new T.BufferGeometry();
            g.setAttribute('position', new T.Float32BufferAttribute(data.positions, 3));
            g.setAttribute('sourceOverDepth', new T.Float32BufferAttribute(data.overDepth, 4));
            g.setAttribute('inverseDepth', new T.Float32BufferAttribute(data.inverseDepth, 1));
            return g;
        }
        updateUniforms(material, camera, settings, boxes, opacity, outline = false) {
            const u = material.uniforms;
            u.eye4D.value.copy(vector(camera.eye)); u.player4D.value.copy(vector(camera.player)); u.depthAxis.value.copy(vector(camera.frame.n));
            u.boxCount.value = boxes.length; u.useOcclusion.value = settings.occlusion && !(outline && settings.outlineXray); u.useDepthColor.value = settings.depthColor;
            u.fadeStart.value = settings.fadeStart; u.farDistance.value = settings.far; u.opacity.value = opacity;
            boxes.forEach((box, i) => { u.boxesMin.value[i].copy(vector(box.min)); u.boxesMax.value[i].copy(vector(box.max)); });
            // Projection overlap is not a 4D occluder. Slice rays also use the same 4D test.
            material.depthTest = settings.mode === 'slice'; material.depthWrite = false;
        }
        rebuild(world, player, settings, camera) {
            const started = performance.now();
            if (world.solids.length > MAX_BOXES) throw Error(`段階2の遮蔽上限は${MAX_BOXES}構造物です。空間分割が必要です。`);
            for (const entry of this.pool.values()) { entry.mesh.visible = false; entry.lines.visible = false; }
            const boxes = world.solids.filter(box => D.minDistance(player.position, box) < settings.far);
            const occluders = world.solids.filter(box => D.minDistance(player.position, box) < settings.far + settings.tutorialLandmarkBonus);
            this.stats.candidates = boxes.length; this.stats.culled = world.solids.length - boxes.length; this.stats.triangles = 0; this.stats.detailObjects = 0; this.stats.silhouetteObjects = 0;
            const renderables = boxes.map(box => ({ ...box, landmark: false }));
            for (const landmark of world.manifest.landmarks) {
                const p = landmark.anchor;
                const parts = landmark.shape==='arch' ? [[-.6,.04,-.15,-.35,1.35,.15],[.35,.04,-.15,.6,1.35,.15],[-.6,1.1,-.15,.6,1.35,.15]] : landmark.shape==='tee' ? [[-.15,.04,-.15,.15,1.1,.15],[-.55,1.05,-.15,.55,1.35,.15]] : landmark.shape==='beacon' ? [[-.15,.04,-.15,.15,1.05,.15],[-.3,1,-.3,.3,1.35,.3]] : [[-.15,.04,-.15,.15,1.35,.15]];
                parts.forEach((part,i)=>renderables.push({id:`marker-${landmark.id}-${i}`,color:landmark.color,landmark:true,min:C.vec(p.x+part[0],p.y+part[1],p.z+part[2],p.w-.15),max:C.vec(p.x+part[3],p.y+part[4],p.z+part[5],p.w+.15)}));
            }
            if(world.manifest.practiceTarget){const p=world.manifest.practiceTarget;renderables.push({id:'practice-target',color:'#ffffff',min:C.vec(p.x-.2,p.y+.02,p.z-.2,p.w-.2),max:C.vec(p.x+.2,p.y+.12,p.z+.2,p.w+.2),guide:true});}
            if (settings.camera === 'tps') renderables.push({ id: 'player-avatar', color: '#f2e4ac', avatar: true,
                min: C.vec(player.position.x - .26, player.position.y, player.position.z - .26, player.position.w - .26),
                max: C.vec(player.position.x + .26, player.position.y + 1.7, player.position.z + .26, player.position.w + .26) });
            for (const box of renderables) {
                const drawSettings = box.landmark && settings.tutorialLandmarkBonus ? {...settings,far:settings.far+settings.tutorialLandmarkBonus,fadeStart:settings.fadeStart+settings.tutorialLandmarkBonus} : settings;
                if (D.minDistance(player.position, box) >= drawSettings.far) continue;
                const geometry = settings.mode === 'slice' ? D.sliceGeometry(box, camera) : D.projectionGeometry(box, camera, settings);
                const detailed = D.minDistance(player.position, box) < settings.detailRadius || !settings.outlines;
                const detailDistance = D.minDistance(player.position, box), fadeT = Math.max(0, Math.min(1, (detailDistance - settings.detailRadius * .75) / (settings.detailRadius * .25)));
                const detailFade = settings.outlines ? 1 - fadeT * fadeT * (3 - 2 * fadeT) : 1;
                if (detailed) this.stats.detailObjects++; else this.stats.silhouetteObjects++;
                const entry = this.entry(box.id, box.color, settings);
                entry.mesh.geometry.dispose(); entry.lines.geometry.dispose();
                entry.mesh.geometry = this.geometry(D.packGeometry(detailed ? geometry.triangles : [], camera, settings));
                entry.lines.geometry = this.geometry(D.packGeometry(geometry.edges, camera, settings));
                this.updateUniforms(entry.mesh.material, camera, drawSettings, occluders, (box.avatar ? .4 : settings.mode === 'slice' ? .72 : .16) * detailFade);
                this.updateUniforms(entry.lines.material, camera, drawSettings, occluders, box.avatar || box.landmark || box.guide ? .95 : .65, true);
                entry.mesh.visible = !box.guide && settings.faces && detailed && geometry.triangles.length > 0;
                entry.lines.visible = settings.outlines && geometry.edges.length > 0;
                if (entry.mesh.visible) this.stats.triangles += geometry.triangles.length;
            }
            this.stats.buildMs = performance.now() - started; this.stats.geometryBuilds++;
        }
        render(world, player, settings) {
            D.validateSettings(settings);
            const camera = D.makeCamera(player, settings, world), rect = this.canvas.getBoundingClientRect();
            const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
            if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);
            if (this.width !== rect.width || this.height !== rect.height) { this.width = rect.width; this.height = rect.height; this.renderer.setSize(rect.width, rect.height, false); this.camera.aspect = rect.width / Math.max(1, rect.height); this.camera.updateProjectionMatrix(); }
            if (this.lastWorld !== world) { this.lastKey = ''; this.lastWorld = world; }
            const key = JSON.stringify({ version: world.manifest.version, seed: world.manifest.seed, position: player.position, frame: player.frame.snapshot(), settings, eye: camera.eye });
            if (key !== this.lastKey) { this.rebuild(world, player, settings, camera); this.lastKey = key; }
            const pitch = camera.pitch, base = new T.Vector3(0, Math.sin(pitch), -Math.cos(pitch));
            const observer = new T.Vector3(0, 0, D.observerDistance(settings)), target = base.clone().multiplyScalar(4).add(observer);
            const offset = base.clone().multiplyScalar(-4).applyAxisAngle(new T.Vector3(1, 0, 0), this.orbit.pitch).applyAxisAngle(new T.Vector3(0, 1, 0), this.orbit.yaw);
            this.camera.position.copy(target).add(offset); this.camera.lookAt(target);
            const started = performance.now(); this.renderer.render(this.scene, this.camera); this.stats.drawMs = performance.now() - started;
            this.lastCamera = { eye: C.clone(camera.eye), frame: camera.frame.snapshot(), observerDistance: D.observerDistance(settings), obstruction: camera.obstruction, pitch: camera.pitch, mode: settings.mode, camera: settings.camera };
            return this.snapshot();
        }
        rotateDisplay(dx, dy) { this.orbit.yaw += dx * .006; this.orbit.pitch = Math.max(-1.2, Math.min(1.2, this.orbit.pitch + dy * .006)); }
        resetOrbit() { this.orbit = { yaw: 0, pitch: 0 }; }
        dispose() {
            for (const entry of this.pool.values()) { entry.mesh.geometry.dispose(); entry.lines.geometry.dispose(); entry.mesh.material.dispose(); entry.lines.material.dispose(); this.scene.remove(entry.mesh, entry.lines); }
            this.pool.clear(); this.renderer.dispose();
        }
        snapshot() { return { settings: this.lastCamera, orbit: { ...this.orbit }, stats: { ...this.stats, geometries: this.renderer.info.memory.geometries, drawCalls: this.renderer.info.render.calls }, webgl: true }; }
    }
    window.V3ReviewBaselineViewport = { Viewport4D };
})();
