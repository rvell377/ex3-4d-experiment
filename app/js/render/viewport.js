(function () {
    'use strict';
    const T = window.THREE, C = window.V3Contracts, D = window.V3Display, S = window.V3SliceSurface, H = window.V3Screens, O=window.V3Observation;
    const MAX_BOXES = 64;
    const TASK_PIXEL_BUDGET = 360000;
    const SOFTWARE_PIXEL_BUDGET = 120000;
    const MIN_MOVING_PIXELS = 40000;
    const skyVertexShader = `
        varying vec3 vDir;
        void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`;
    const skyFragmentShader = `
        precision mediump float;
        varying vec3 vDir;
        void main() {
            float y = clamp(vDir.y, -1.0, 1.0);
            vec3 zenith = vec3(0.027, 0.059, 0.114);
            vec3 horizon = vec3(0.078, 0.137, 0.227);
            vec3 nadir = vec3(0.039, 0.067, 0.110);
            vec3 col = y >= 0.0
                ? mix(horizon, zenith, smoothstep(0.0, 0.72, y))
                : mix(horizon, nadir, smoothstep(0.0, 0.55, -y));
            gl_FragColor = vec4(col, 1.0);
        }`;
    const vertexShader = `
        attribute vec4 sourceOverDepth;
        attribute float inverseDepth;
        attribute vec3 surfaceNormal;
        attribute vec3 screenTint;
        varying vec3 vTint;
        varying vec3 vImage;
        varying vec3 vNormal;
        varying vec4 vSource;
        varying float vInverseDepth;
        void main() {
            vImage=position;vTint = screenTint; vSource = sourceOverDepth; vInverseDepth = inverseDepth; vNormal = surfaceNormal;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`;
    const fragmentShader = limit => `
        precision highp float;
        uniform vec3 baseColor;
        varying vec3 vTint;
        varying vec3 vImage;
        uniform bool clipImage;
        uniform vec3 imageMin;
        uniform vec3 imageMax;
        uniform float opacity;
        uniform bool solidSlice;
        uniform vec3 sliceLight;
        varying vec3 vNormal;
        uniform mat4 rayTransform;
        uniform vec4 rayPivot;
        uniform vec4 eye4D;
        uniform vec4 player4D;
        uniform vec4 depthAxis;
        uniform vec4 boxesMin[${limit}];
        uniform vec4 boxesMax[${limit}];
        uniform int boxCount;
        uniform bool useOcclusion;
        uniform bool testGrid;
        uniform vec4 gridMin;
        uniform vec4 gridMax;
        uniform vec3 gridSpacing;
        uniform bool useDepthColor;
        uniform float fadeStart;
        uniform float farDistance;
        varying vec4 vSource;
        varying float vInverseDepth;
        bool blocked(vec4 start, vec4 inverseDirection, bvec4 parallel, vec4 lo, vec4 hi) {
            // Parallel axes are either already outside the slab or impose no bound.
            bvec4 below = lessThan(start,lo), above = greaterThan(start,hi);
            if ((parallel.x && (below.x || above.x)) || (parallel.y && (below.y || above.y)) ||
                (parallel.z && (below.z || above.z)) || (parallel.w && (below.w || above.w))) return false;
            vec4 a = (lo - start) * inverseDirection;
            vec4 b = (hi - start) * inverseDirection;
            vec4 nearT = mix(min(a,b), vec4(0.0), vec4(parallel));
            vec4 farT = mix(max(a,b), vec4(1.0), vec4(parallel));
            float enter = max(0.0, max(max(nearT.x, nearT.y), max(nearT.z, nearT.w)));
            float leave = min(1.0, min(min(farT.x, farT.y), min(farT.z, farT.w)));
            return enter < 0.9998 && leave > 0.0002 && leave - enter > 0.000002;
        }
        void main() {
            if(clipImage&&(any(lessThan(vImage,imageMin-vec3(.00001)))||any(greaterThan(vImage,imageMax+vec3(.00001)))))discard;
            // Perspective-correct across BOTH the 4D projection and the 3D camera.
            vec4 source = vSource / max(vInverseDepth, 0.0000001);
            float distance4D = length(source - player4D);
            if (distance4D >= farDistance) discard;
            if (useOcclusion) {
                vec4 start = rayTransform * (eye4D-rayPivot);
                vec4 end = rayTransform * (source-rayPivot);
                vec4 direction = end - start;
                bvec4 parallel = lessThan(abs(direction), vec4(0.000001));
                vec4 inverseDirection = 1.0 / mix(direction, vec4(1.0), vec4(parallel));
                if (testGrid) {
                    // Only one strip per axis can intersect the ray within the thin grid slab.
                    float t = (0.5 * (gridMin.y + gridMax.y) - start.y) * inverseDirection.y;
                    vec2 hit = start.xz + direction.xz * t;
                    vec2 center = clamp(floor(hit / gridSpacing.x + 0.5) * gridSpacing.x,
                                        -gridSpacing.y, gridSpacing.y);
                    vec4 lo = gridMin, hi = gridMax;
                    lo.x = center.x - gridSpacing.z;
                    hi.x = center.x + gridSpacing.z;
                    if (blocked(start,inverseDirection,parallel,lo,hi)) discard;
                    lo = gridMin;
                    hi = gridMax;
                    lo.z = center.y - gridSpacing.z;
                    hi.z = center.y + gridSpacing.z;
                    if (blocked(start,inverseDirection,parallel,lo,hi)) discard;
                }
                // Reject boxes outside the segment bounds before the slab test.
                vec4 segmentMin = min(start,end) - vec4(0.00001);
                vec4 segmentMax = max(start,end) + vec4(0.00001);
                for (int i = 0; i < ${limit}; i++) {
                    if (i >= boxCount) break;
                    vec4 lo = boxesMin[i], hi = boxesMax[i];
                    if (any(greaterThan(lo,segmentMax)) || any(lessThan(hi,segmentMin))) continue;
                    if (blocked(start,inverseDirection,parallel,lo,hi)) discard;
                }
            }
            float fade = 1.0 - smoothstep(fadeStart, farDistance, distance4D);
            vec3 color = baseColor * vTint;
            if (useDepthColor) {
                float depth = dot(source - eye4D, depthAxis);
                vec3 cue = mix(vec3(0.28, 0.66, 1.0), vec3(1.0, 0.58, 0.29), clamp(depth / farDistance, 0.0, 1.0));
                color = mix(color, cue, 0.20);
            }
            if (solidSlice) {
                vec3 normal = normalize(vNormal);
                if (!gl_FrontFacing) normal = -normal;
                vec3 hemi = mix(vec3(0.30, 0.32, 0.38), vec3(0.54, 0.58, 0.66), normal.y * 0.5 + 0.5);
                float key = max(0.0, dot(normal, normalize(sliceLight)));
                color *= min(vec3(1.12), hemi + vec3(0.48, 0.46, 0.43) * key);
                // Ordered coverage fades the range without making near surfaces transparent.
                vec2 p = mod(floor(gl_FragCoord.xy), 4.0);
                vec2 a = mod(p, 2.0), b = floor(p / 2.0);
                float low = 2.0*a.x + 3.0*a.y - 4.0*a.x*a.y;
                float high = 2.0*b.x + 3.0*b.y - 4.0*b.x*b.y;
                if (fade < (4.0*low + high + 0.5)/16.0) discard;
                gl_FragColor = vec4(color, 1.0);
            } else gl_FragColor = vec4(color, opacity * fade);
        }`;
    const vector = p => new T.Vector4(p.x, p.y, p.z, p.w);
    // At each t, rays to a box span [eye + t*(min-eye), eye + t*(max-eye)].
    // Intersect the possible t intervals conservatively before testing individual pixels.
    function canBlock(eye, target, obstacle) {
        let enter = 0, leave = 1;
        for (const axis of C.AXES) {
            const start = eye[axis];
            const low = obstacle.min[axis] - 0.0001, high = obstacle.max[axis] + 0.0001;
            const a = target.min[axis] - start, b = target.max[axis] - start;
            if (start < low) {
                if (b <= 0) return false;
                enter = Math.max(enter, (low - start) / b);
            } else if (b < 0) leave = Math.min(leave, (low - start) / b);
            if (start > high) {
                if (a >= 0) return false;
                enter = Math.max(enter, (high - start) / a);
            } else if (a > 0) leave = Math.min(leave, (high - start) / a);
            if (enter > leave) return false;
        }
        return true;
    }
    function gridIndex(boxes, eye) {
        const grid = window.V3ObjectGeometry.spatialGrid(boxes);
        if (!grid) return null;
        const {min,max,step,radius,half} = grid;
        // Bound the horizontal drift from the slab midpoint for every possible hit.
        const distance = Math.max(min.y - eye.y, eye.y - max.y);
        const span = Math.max(Math.abs(eye.x-min.x),Math.abs(eye.x-max.x),
                              Math.abs(eye.z-min.z),Math.abs(eye.z-max.z));
        if (distance <= .001 || span * (max.y-min.y) / (2*distance) + half >= step/2 - .001) return null;
        return {min, max, spacing: new T.Vector3(step,radius,half)};
    }
    function taskPixelBudget(gl) {
        const debug = gl.getExtension('WEBGL_debug_renderer_info');
        const renderer = gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
        const constrained = navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 4;
        return constrained || /swiftshader|llvmpipe|softpipe|software|basic render driver/i.test(renderer)
            ? SOFTWARE_PIXEL_BUDGET : TASK_PIXEL_BUDGET;
    }
    class Viewport4D {
        constructor(canvas, { task = false } = {}) {
            this.canvas = canvas; this.renderer = new T.WebGLRenderer({ canvas, antialias: !task, alpha: false, preserveDrawingBuffer: true });
            this.pixelBudget = task ? taskPixelBudget(this.renderer.getContext()) : Infinity;
            this.movingBudget = this.pixelBudget === SOFTWARE_PIXEL_BUDGET ? MIN_MOVING_PIXELS : this.pixelBudget;
            this.slowFrames = 0;
            this.lastMotion = 0;
            this.onContextRestored=()=>{this.lastDrawKey='';};canvas.addEventListener('webglcontextrestored',this.onContextRestored);
            this.renderer.setClearColor('#101c2d'); this.scene = new T.Scene();
            this.skyDome = new T.Mesh(new T.SphereGeometry(50, 24, 16), new T.ShaderMaterial({ vertexShader: skyVertexShader, fragmentShader: skyFragmentShader, side: T.BackSide, depthWrite: false, depthTest: false }));
            this.skyDome.frustumCulled = false; this.skyDome.renderOrder = -1000; this.scene.add(this.skyDome);
            this.camera = new T.PerspectiveCamera(72, 1, .075, 180);
            this.boxCapacity=24;this.pool = new Map(); this.observer=new O.Observation(); this.lastKey = ''; this.lastDrawKey = '';
            this.stats = { optimizationVersion:'grid-slice-3', buildMs: 0, drawMs: 0, candidates: 0, culled: 0, triangles: 0, geometryBuilds: 0, drawFrames: 0, skippedDraws: 0, bufferAllocations: 0 };
            this.anchorGroup=new T.Group();this.scene.add(this.anchorGroup);
            const anchorGeometry=new T.BufferGeometry();anchorGeometry.setAttribute('position',new T.Float32BufferAttribute(new Array(18).fill(0),3));anchorGeometry.setAttribute('color',new T.Float32BufferAttribute([1,1,1,1,1,1,1,.85,.3,1,.85,.3,.65,.85,1,.65,.85,1],3));
            this.anchorLines=new T.LineSegments(anchorGeometry,new T.LineBasicMaterial({vertexColors:true,depthTest:false,depthWrite:false}));this.anchorLines.renderOrder=9;this.anchorGroup.add(this.anchorLines);
            this.screenPool=new Map();this.monitor=new T.Group();this.scene.add(this.monitor);
            const frameGeometry=new T.EdgesGeometry(new T.BoxGeometry(8,4,8)),frameLines=new T.LineSegments(frameGeometry,new T.LineBasicMaterial({color:'#8faac5',transparent:true,opacity:.23,depthWrite:false}));frameLines.position.z=-3;this.monitor.add(frameLines);
            const grid=new T.GridHelper(8,8,'#688ca5','#344f65');grid.position.set(0,-2,-3);grid.material.transparent=true;grid.material.opacity=.35;this.monitor.add(grid);
            const axes=new T.BufferGeometry();axes.setAttribute('position',new T.Float32BufferAttribute([0,0,0,1.5,0,0,0,0,0,0,1.5,0,0,0,0,0,0,-1.5],3));axes.setAttribute('color',new T.Float32BufferAttribute([1,.5,.5,1,.5,.5,.5,1,.6,.5,1,.6,.5,.7,1,.5,.7,1],3));this.monitor.add(new T.LineSegments(axes,new T.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.65,depthWrite:false})));
        }
        material(color, opacity, settings) {
            return new T.ShaderMaterial({ vertexShader, fragmentShader:fragmentShader(this.boxCapacity), uniforms: {
                baseColor: { value: new T.Color(color) }, opacity: { value: opacity },
                solidSlice: { value: false }, sliceLight: { value: new T.Vector3() },clipImage:{value:false},imageMin:{value:new T.Vector3()},imageMax:{value:new T.Vector3()},
                rayTransform:{value:new T.Matrix4()},rayPivot:{value:new T.Vector4()},eye4D: { value: new T.Vector4() }, player4D: { value: new T.Vector4() }, depthAxis: { value: new T.Vector4() },
                boxesMin: { value: Array.from({ length: this.boxCapacity }, () => new T.Vector4()) }, boxesMax: { value: Array.from({ length: this.boxCapacity }, () => new T.Vector4()) },
                testGrid:{value:false},gridMin:{value:new T.Vector4()},gridMax:{value:new T.Vector4()},gridSpacing:{value:new T.Vector3()},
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
        prepareGeometry(g, count) {
            // Keep GPU buffers while the active vertex count fits. Grow geometrically.
            const allocated = g.attributes.position?.count;
            if (!allocated || allocated < count) {
                const capacity=Math.max(1,2**Math.ceil(Math.log2(Math.max(1,count))));
                // Release the old GPU attributes before replacing them on the same geometry.
                g.dispose();
                for (const [name,size] of [['position',3],['sourceOverDepth',4],['inverseDepth',1],['screenTint',3],['surfaceNormal',3]]) {
                    const a = new T.BufferAttribute(new Float32Array(capacity*size),size);
                    if (name === 'screenTint') a.array.fill(1);
                    a.setUsage(T.DynamicDrawUsage);
                    g.setAttribute(name,a);
                    this.stats.bufferAllocations++;
                }
            }
            g.setDrawRange(0,count);g.boundingSphere=null;g.boundingBox=null;
            return g.attributes;
        }
        geometry(data,g) {
            const attributes = this.prepareGeometry(g,data.positions.length/3);
            for (const [name,values] of [['position',data.positions],['sourceOverDepth',data.overDepth],
                    ['inverseDepth',data.inverseDepth],['screenTint',data.colors],['surfaceNormal',data.normals]]) {
                if (!values) continue;
                const attribute = attributes[name];
                attribute.array.set(values);
                attribute.updateRange.count = values.length;
                attribute.needsUpdate = true;
            }
            return g;
        }
        // Write the main view directly into reusable attributes. Only screen
        // projections need intermediate arrays for clipping and interpolation.
        writeView(g,primitives,normals,camera,settings) {
            if (!primitives.length) { g.setDrawRange(0,0); return; }
            const count = primitives.length*primitives[0].length;
            const {position,sourceOverDepth,inverseDepth,surfaceNormal} = this.prepareGeometry(g,count);
            const projection = settings.mode === 'projection';
            let i = 0;
            for (let j=0;j<primitives.length;j++) {
                const primitive = primitives[j];
                for (let k=0;k<primitive.length;k++) {
                    const p = primitive[k], q = camera.frame.local(p,camera.eye);
                    const inv = projection ? 1/Math.max(settings.near4D,q.n) : 1;
                    const scale = projection ? settings.focal*inv : 1;
                    position.setXYZ(i,q.r*scale,q.u*scale,-q.f*scale);
                    sourceOverDepth.setXYZW(i,p.x*inv,p.y*inv,p.z*inv,p.w*inv);
                    inverseDepth.array[i] = inv;
                    if (normals) surfaceNormal.array.set(normals[j],3*i);
                    i++;
                }
            }
            for (const attribute of [position,sourceOverDepth,inverseDepth,surfaceNormal]) {
                if (attribute === surfaceNormal && !normals) continue;
                attribute.updateRange.count = count*attribute.itemSize;
                attribute.needsUpdate = true;
            }
        }
        updateUniforms(material, camera, settings, boxes, opacity, outline = false) {
            const u = material.uniforms,solid=settings.mode==='slice'&&!outline;
            const imageBounds=H.bounds(settings.monitorHalf);u.clipImage.value=settings.mode==='projection'&&settings.clipImage;u.imageMin.value.fromArray(imageBounds.min);u.imageMax.value.fromArray(imageBounds.max);
            u.eye4D.value.copy(vector(camera.occlusionEye||camera.eye)); u.player4D.value.copy(vector(camera.player)); u.depthAxis.value.copy(vector(camera.frame.n));
            // A strict slice is ordinary 3D geometry: opaque surfaces use its depth buffer.
            // Retain ray occlusion for projection and for hidden-line rendering.
            u.boxCount.value = boxes.count; u.useOcclusion.value = settings.occlusion && !solid && !(outline && settings.outlineXray); u.useDepthColor.value = settings.depthColor;
            u.fadeStart.value = settings.fadeStart; u.farDistance.value = settings.far; u.opacity.value = opacity;
            u.solidSlice.value=solid;
            const light=C.vec(-.35,.8,-.48,-.3);
            u.sliceLight.value.set(C.dot(light,camera.frame.r),C.dot(light,camera.frame.u),-C.dot(light,camera.frame.f));
            u.boxesMin.value=boxes.min;u.boxesMax.value=boxes.max;
            u.testGrid.value=!!boxes.grid;
            if (boxes.grid) {
                u.gridMin.value.copy(boxes.grid.min);
                u.gridMax.value.copy(boxes.grid.max);
                u.gridSpacing.value.copy(boxes.grid.spacing);
            }
            // Projection overlap is not a 4D occluder. Slice rays also use the same 4D test.
            material.transparent=!solid;material.depthTest=settings.mode==='slice'&&!(outline&&settings.outlineXray);material.depthWrite=solid;
            material.polygonOffset=solid;material.polygonOffsetFactor=1;material.polygonOffsetUnits=1;
        }
        setBoxCapacity(required){const capacity=required<=24?24:required<=40?40:64;if(capacity===this.boxCapacity)return;for(const pool of [this.pool,this.screenPool]){for(const entry of pool.values()){for(const object of [entry.mesh,entry.lines]){object.geometry.dispose();object.material.dispose();this.scene.remove(object);}}pool.clear();}this.boxCapacity=capacity;}
        rebuild(world, player, settings, camera) {
            const started = performance.now(),screenItems=[];this.setBoxCapacity(Math.max(world.solids.length,world.objectStimulus?.boxes.length||0));
            if (world.solids.length > MAX_BOXES) throw Error(`描画の遮蔽上限は${MAX_BOXES}構造物です。空間分割が必要です。`);
            for (const entry of this.pool.values()) { entry.mesh.visible = false; entry.lines.visible = false; }
            const boxes = world.solids.filter(box => D.minDistance(player.position, box) < settings.far);
            let occluders = world.solids.filter(box => D.minDistance(player.position, box) < settings.far + settings.tutorialLandmarkBonus);
            this.stats.candidates = boxes.length; this.stats.culled = world.solids.length - boxes.length; this.stats.triangles = 0; this.stats.detailObjects = 0; this.stats.silhouetteObjects = 0;
            const renderables = boxes.map(box => ({ ...box, landmark: false }));
            if(world.objectStimulus){if(world.objectStimulus.boxes.length>MAX_BOXES)throw Error('Object occlusion limit');renderables.push(...window.V3ObjectGeometry.build(world.objectStimulus,camera,settings));occluders=world.objectStimulus.boxes;}
            const stimulus = world.objectStimulus;
            const worldSpace = !stimulus || (C.AXES.every(k => stimulus.pivot[k] === 0) &&
                stimulus.matrix.every((v,i) => v === (i%5 === 0 ? 1 : 0)));
            const filterRays = worldSpace && settings.mode === 'projection' && settings.occlusion;
            const grid = filterRays && stimulus ? gridIndex(occluders,camera.eye) : null;
            const candidates = grid ? occluders.filter(b => !b.id.startsWith('grid-')) : occluders;
            const empty = new T.Vector4();
            const bounds = candidates.map(b => ({box:b,min:vector(b.min),max:vector(b.max)}));
            const rayList = target => {
                const min = new Array(this.boxCapacity).fill(empty), max = new Array(this.boxCapacity).fill(empty);
                let count = 0;
                for (const b of bounds) {
                    if (target && !canBlock(camera.eye,target,b.box)) continue;
                    min[count] = b.min;
                    max[count++] = b.max;
                }
                return {count,min,max,grid:grid && (!target || canBlock(camera.eye,target,grid)) ? grid : null};
            };
            const allRays = rayList(null);
            let sliceSurfaces = null;
            if (settings.mode === 'slice') {
                // Translation along the same slice changes the view, not its world surfaces.
                const {r,u,f,n} = camera.frame;
                const planeKey = JSON.stringify([boxes,r,u,f,n,C.dot(camera.player,n)]);
                if (this.sliceKey !== planeKey) {
                    this.sliceMesh = S.build(boxes,camera);
                    this.sliceKey = planeKey;
                }
                sliceSurfaces = this.sliceMesh;
            }
            this.stats.sliceSurfaces=sliceSurfaces?.stats||null;
            for (const landmark of world.manifest.landmarks) {
                if(settings.trainingVisibleLandmarks&&!settings.trainingVisibleLandmarks.includes(landmark.id))continue;
                const p = landmark.anchor;
                const parts = landmark.shape==='arch' ? [[-.6,.04,-.15,-.35,1.35,.15],[.35,.04,-.15,.6,1.35,.15],[-.6,1.1,-.15,.6,1.35,.15]] : landmark.shape==='tee' ? [[-.15,.04,-.15,.15,1.1,.15],[-.55,1.05,-.15,.55,1.35,.15]] : landmark.shape==='beacon' ? [[-.15,.04,-.15,.15,1.05,.15],[-.3,1,-.3,.3,1.35,.3]] : [[-.15,.04,-.15,.15,1.35,.15]];
                parts.forEach((part,i)=>renderables.push({id:`marker-${landmark.id}-${i}`,color:landmark.color,landmark:true,min:C.vec(p.x+part[0],p.y+part[1],p.z+part[2],p.w-.15),max:C.vec(p.x+part[3],p.y+part[4],p.z+part[5],p.w+.15)}));
            }
            if(world.manifest.practiceTarget){const p=world.manifest.practiceTarget;renderables.push({id:'practice-target',color:'#ffffff',min:C.vec(p.x-.2,p.y+.02,p.z-.2,p.w-.2),max:C.vec(p.x+.2,p.y+.12,p.z+.2,p.w+.2),guide:true});}
            const hasEmbodiedPlayer = world.solids.length > 0 || Boolean(world.objectStimulus?.id?.endsWith('-world-2'));
            const buildAvatar = hasEmbodiedPlayer || settings.camera === 'tps';
            this.avatarVisibility = { mesh: false, lines: false };
            if (buildAvatar) renderables.push({ id: 'player-avatar', color: '#f2e4ac', avatar: true,
                min: C.vec(player.position.x - .26, player.position.y, player.position.z - .26, player.position.w - .26),
                max: C.vec(player.position.x + .26, player.position.y + 1.7, player.position.z + .26, player.position.w + .26) });
            for (const box of renderables) {
                const emphasis = settings.trainingVisibility && (box.landmark || box.guide);
                const drawSettings = box.guide ? {...settings,depthColor:false} : box.landmark && settings.tutorialLandmarkBonus ? {...settings,far:settings.far+settings.tutorialLandmarkBonus,fadeStart:settings.fadeStart+settings.tutorialLandmarkBonus} : settings;
                if (D.minDistance(player.position, box) >= drawSettings.far) continue;
                const geometry = box.observationGeometry || (settings.mode === 'slice' ? sliceSurfaces.geometries.get(box.id)||S.build([box],camera).geometries.get(box.id) : D.projectionGeometry(box, camera, settings));
                const detailed = emphasis || settings.mode==='slice'||D.minDistance(player.position, box) < settings.detailRadius || !settings.outlines;
                const detailDistance = D.minDistance(player.position, box), fadeT = Math.max(0, Math.min(1, (detailDistance - settings.detailRadius * .75) / (settings.detailRadius * .25)));
                const detailFade = emphasis ? 1 : settings.outlines ? 1 - fadeT * fadeT * (3 - 2 * fadeT) : 1;
                if (detailed) this.stats.detailObjects++; else this.stats.silhouetteObjects++;
                const skipScreen=box.guide||box.id==='floor'||(typeof box.id==='string'&&box.id.startsWith('grid-'));
                if(!skipScreen&&((settings.mode==='projection'&&settings.screens)||(settings.mode==='slice'&&settings.sections))){
                    const packed=settings.mode==='slice'?S.pack(geometry,camera,settings):D.packGeometry(detailed&&settings.faces?geometry.triangles:[],camera,settings),color=new T.Color(box.color);
                    screenItems.push({data:packed,edges:D.packGeometry(settings.outlines?geometry.edges:[],camera,settings),color:[color.r,color.g,color.b]});
                }
                const entry = this.entry(box.id, box.color, settings);
                this.writeView(entry.mesh.geometry,detailed && settings.faces ? geometry.triangles : [],
                    settings.mode==='slice' ? geometry.normals : null,camera,settings);
                this.writeView(entry.lines.geometry,settings.outlines ? geometry.edges : [],null,camera,settings);
                const rays = filterRays ? rayList(box) : allRays;
                this.updateUniforms(entry.mesh.material, camera, drawSettings, rays, (box.guide ? .95 : emphasis ? .65 : box.avatar ? .4 : settings.mode === 'slice' ? .72 : .16) * detailFade);
                this.updateUniforms(entry.lines.material, camera, drawSettings, rays, box.avatar || box.landmark || box.guide ? .95 : .65, true);
                for(const object of [entry.mesh,entry.lines]){object.material.uniforms.rayTransform.value.identity();object.material.uniforms.rayPivot.value.set(0,0,0,0);if(world.objectStimulus){object.material.uniforms.rayTransform.value.fromArray(world.objectStimulus.matrix);object.material.uniforms.rayPivot.value.copy(vector(world.objectStimulus.pivot));}}
                entry.mesh.visible = settings.faces && detailed && geometry.triangles.length > 0;
                entry.lines.visible = settings.outlines && geometry.edges.length > 0;
                if (box.avatar) this.avatarVisibility = { mesh: entry.mesh.visible, lines: entry.lines.visible };
                if (entry.mesh.visible) this.stats.triangles += geometry.triangles.length;
            }
            const active=settings.mode==='projection'?settings.screens:settings.sections;
            const screenGeometry=active?H.build(screenItems,settings.mode==='projection'?'shadow':'section',settings.monitorHalf):null;
            this.stats.screens={kind:settings.mode==='projection'?'shadow':'section',faces:{}};
            for(const face of H.FACES){
                if(!this.screenPool.has(face.id)&&active){
                    const mesh=new T.Mesh(new T.BufferGeometry(),this.material('#ffffff',.1,settings)),lines=new T.LineSegments(new T.BufferGeometry(),this.material('#ffffff',.5,settings));
                    mesh.frustumCulled=lines.frustumCulled=false;mesh.renderOrder=3;lines.renderOrder=4;
                    this.scene.add(mesh,lines);this.screenPool.set(face.id,{mesh,lines});
                }
                const entry=this.screenPool.get(face.id);if(!entry)continue;
                entry.mesh.visible=entry.lines.visible=false;if(!active||(settings.screenFocus&&settings.screenFocus!=='all'&&settings.screenFocus!==face.id))continue;
                for(const [object,data,isLine]of[[entry.mesh,screenGeometry[face.id].triangles,false],[entry.lines,screenGeometry[face.id].edges,true]]){
                    object.geometry=this.geometry(data,object.geometry);
                    this.updateUniforms(object.material,camera,settings,allRays,settings.screenOpacity*(isLine?2:1),isLine);
                    object.material.uniforms.solidSlice.value=false;object.material.transparent=true;object.material.depthTest=false;object.material.depthWrite=false;
                    if(world.objectStimulus){object.material.uniforms.rayTransform.value.fromArray(world.objectStimulus.matrix);object.material.uniforms.rayPivot.value.copy(vector(world.objectStimulus.pivot));}else{object.material.uniforms.rayTransform.value.identity();object.material.uniforms.rayPivot.value.set(0,0,0,0);}
                    object.visible=data.positions.length>0&&(isLine||settings.faces);
                }
                this.stats.screens.faces[face.id]={triangles:screenGeometry[face.id].triangles.positions.length/9,segments:screenGeometry[face.id].edges.positions.length/6};
            }
            this.stats.buildMs = performance.now() - started; this.stats.geometryBuilds++;
        }
        guidePosition(point, player, settings) {
            if(!this.lastWorld)return null;
            const p = D.projectPoint(point, D.makeCamera(player, settings, this.lastWorld), settings);
            if (!p) return null;
            this.camera.updateMatrixWorld();
            const v = new T.Vector3(p.x,p.y,p.z).project(this.camera);
            return Number.isFinite(v.x+v.y+v.z) ? {x:v.x,y:v.y,visible:v.z>=-1&&v.z<=1} : null;
        }
        render(world, player, settings, moving = false) {
            const rect = this.canvas.getBoundingClientRect();
            if (!rect.width || !rect.height) return this.snapshot();
            D.validateSettings(settings);
            this.monitor.visible=(settings.mode==='projection'&&settings.monitor)||(settings.mode==='slice'&&settings.sections);
            this.monitor.scale.set(settings.monitorHalf[0]/4,settings.monitorHalf[1]/2,settings.monitorHalf[2]/4);this.monitor.position.z=-3+3*settings.monitorHalf[2]/4;
            const camera = D.makeCamera(player, settings, world);
            const budget = moving ? this.movingBudget : this.pixelBudget;
            const ratio = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(budget / (rect.width * rect.height)));
            if (this.width !== rect.width || this.height !== rect.height || this.renderer.getPixelRatio() !== ratio) {
                this.width = rect.width;
                this.height = rect.height;
                this.renderer.setDrawingBufferSize(rect.width, rect.height, ratio);
                this.camera.aspect = rect.width / rect.height;
                this.camera.updateProjectionMatrix();
            }
            if (this.lastWorld !== world) { this.lastKey = ''; this.lastDrawKey = ''; this.lastWorld = world; }
            this.observer.use(settings.mode);
            const outer=settings.reviewMatchedObserver?O.solveReviewReference(this.orbit,settings,camera.pitch):O.solve(this.orbit,settings,camera.pitch);this.lastOuter=outer;this.camera.up.fromArray(outer.up);this.camera.position.fromArray(outer.position);this.camera.lookAt(new T.Vector3().fromArray(outer.target));
            if(this.camera.fov!==outer.fov){this.camera.fov=outer.fov;this.camera.updateProjectionMatrix();}
            this.anchorGroup.visible=settings.mode==='projection'&&settings.bodyAnchor;
            if(this.anchorGroup.visible){const origin=D.add(player.position,player.frame.u,.85),points=[D.add(origin,player.frame.r,-.15),D.add(origin,player.frame.r,.15),origin,D.add(origin,player.frame.f,1),origin,D.add(origin,player.frame.r,.8)].map(p=>D.projectPoint(p,camera,settings));
                this.anchorGroup.visible=points.every(Boolean);if(this.anchorGroup.visible){const data=this.anchorLines.geometry.attributes.position;points.forEach((p,i)=>data.setXYZ(i,p.x,p.y,p.z));data.needsUpdate=true;this.anchorLines.geometry.computeBoundingSphere();}}
            if(settings.mode==='slice')camera.occlusionEye=Object.fromEntries(C.AXES.map(k=>[k,camera.eye[k]+camera.frame.r[k]*this.camera.position.x+camera.frame.u[k]*this.camera.position.y-camera.frame.f[k]*this.camera.position.z]));
            const key = JSON.stringify({ version: world.manifest.version, seed: world.manifest.seed, position: player.position, frame: player.frame.snapshot(), settings, object:world.objectStimulus||null, eye: camera.eye });
            if (key !== this.lastKey) { this.rebuild(world, player, settings, camera); this.lastKey = key; }
            const hasEmbodiedPlayer = world.solids.length > 0 || Boolean(world.objectStimulus?.id?.endsWith('-world-2'));
            const showAvatar = settings.camera === 'tps' || (hasEmbodiedPlayer && this.orbit.kind !== 'walk');
            const avatarEntry = this.pool.get('player-avatar');
            if (avatarEntry) {
                avatarEntry.mesh.visible = showAvatar && !!this.avatarVisibility?.mesh;
                avatarEntry.lines.visible = showAvatar && !!this.avatarVisibility?.lines;
            }
            const drawKey=JSON.stringify([key,outer,showAvatar,rect.width,rect.height,ratio]);
            if(drawKey===this.lastDrawKey){this.stats.skippedDraws++;return this.snapshot();}
            // Account for drivers whose GPU name is hidden. Step down only on
            // sustained slow motion, always restoring the reading resolution at rest.
            if (Number.isFinite(this.movingBudget) && this.movingBudget > MIN_MOVING_PIXELS) {
                const now = performance.now(), gap = now - this.lastMotion;
                if (moving && this.lastMotion && gap > 40 && gap < 300) this.slowFrames++;
                else this.slowFrames = 0;
                if (this.slowFrames >= 5) {
                    this.movingBudget = Math.max(MIN_MOVING_PIXELS, Math.floor(this.canvas.width*this.canvas.height/2));
                    this.slowFrames = 0;
                }
                this.lastMotion = moving ? now : 0;
            }
            if(camera.occlusionEye)for(const entry of [...this.pool.values(),...this.screenPool.values()])for(const material of [entry.mesh.material,entry.lines.material])material.uniforms.eye4D.value.copy(vector(camera.occlusionEye));
            this.skyDome.position.copy(this.camera.position);
            const started = performance.now(); this.renderer.render(this.scene, this.camera); this.lastDrawKey=drawKey;this.stats.drawFrames++; this.stats.drawMs = performance.now() - started;
            this.lastCamera = { eye: C.clone(camera.eye),anchor:C.clone(camera.anchor),projectionOffsetRequested:camera.projectionOffsetRequested,projectionOffsetActual:camera.projectionOffsetActual,projectionSide:camera.projectionSide,projectionObstruction:camera.projectionObstruction,monitorVisible:this.monitor.visible,screensVisible:settings.mode==='projection'&&settings.screens,screenFocus:settings.screenFocus||'all',contactAid:settings.contact,sectionsVisible:settings.mode==='slice'&&settings.sections,screenOpacity:settings.screenOpacity,screenVersion:H.VERSION,monitorHalf:[...settings.monitorHalf],outerFace:this.orbit.face||null,bodyAnchorVisible:this.anchorGroup.visible,avatarVisible:!!(avatarEntry&&(avatarEntry.mesh.visible||avatarEntry.lines.visible)),clipImage:settings.mode==='projection'&&settings.clipImage,observationVersion:O.VERSION,outerObservation:{...this.orbit},outerCamera:{position:this.camera.position.toArray(),up:this.camera.up.toArray(),target:outer.target,fov:outer.fov},occlusionEye:camera.occlusionEye?C.clone(camera.occlusionEye):C.clone(camera.eye), frame: camera.frame.snapshot(), observerDistance: D.observerDistance(settings), obstruction: camera.obstruction, pitch: camera.pitch, mode: settings.mode, camera: settings.camera };
            return this.snapshot();
        }
        get orbit(){return this.observer.state;}
        set orbit(value){this.observer.assign(value);}
        snapFace(face){this.observer.snap(face);}
        setObservationPreset(kind){this.observer.preset(kind);}
        rotateDisplay(dx,dy){this.observer.rotate(dx,dy,this.lastOuter);}
        zoomDisplay(delta){this.observer.zoom(delta,this.lastOuter);}
        resetOrbit(){this.observer.reset();}
        resetObservations(){this.observer.resetAll();}
        clear(){this.renderer.clear();this.lastDrawKey='';}
        dispose() {
            this.canvas.removeEventListener('webglcontextrestored',this.onContextRestored);
            for (const entry of [...this.pool.values(),...this.screenPool.values()]) { entry.mesh.geometry.dispose(); entry.lines.geometry.dispose(); entry.mesh.material.dispose(); entry.lines.material.dispose(); this.scene.remove(entry.mesh, entry.lines); }
            this.pool.clear(); this.skyDome.geometry.dispose(); this.skyDome.material.dispose(); this.scene.remove(this.skyDome); this.renderer.dispose();
            this.anchorGroup.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
            this.monitor.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
        }
        snapshot() { return { renderProfile:profileFor(this.lastCamera?.mode),settings: this.lastCamera, orbit: { ...this.orbit },observation:this.observer.snapshot(), stats: { ...this.stats, shaderBoxCapacity:this.boxCapacity, geometries: this.renderer.info.memory.geometries, drawCalls: this.renderer.info.render.calls }, webgl: true }; }
    }
    const profileFor=mode=>mode==='slice'?S.VERSION:mode==='projection'?'projection-observation-4':'diagnostic-1';
    window.V3Viewport = { Viewport4D, profileFor };
})();
