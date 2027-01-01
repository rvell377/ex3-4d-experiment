(function(root,factory){const node=typeof module==='object'&&module.exports;const api=factory(node?require('../core/contracts.js'):root.V3Contracts,node?require('../core/rotation4d.js'):root.V3Rotation,node?require('./display4d.js'):root.V3Display,node?require('./slice_surface.js'):root.V3SliceSurface);if(node)module.exports=api;else root.V3ObjectGeometry=api;})(globalThis,function(C,R,D,S){
    'use strict';
    const VERSION='object-stimulus-1';
    const geometryCache=new WeakMap();
    const shift=(p,q,sign=1)=>({x:p.x+sign*q.x,y:p.y+sign*q.y,z:p.z+sign*q.z,w:p.w+sign*q.w});
    const shapes={
        tesseract:{name:'テッセラクト',centers:[[0,0,0,0]],size:2},
        asymmetric:{name:'非対称4D-L',centers:[[0,0,0,0],[1,0,0,0],[2,0,0,0],[0,1,0,0],[0,2,0,0],[0,0,1,0],[0,0,0,1]],size:.9}
    };
    function stimulus(id,matrix=R.identity(),pivot=C.vec(0,1,2,0)){
        if(!shapes[id])throw Error('Unknown stimulus');R.validate(matrix);C.finitePoint(pivot);const shape=shapes[id],colors=['#8ec9ff','#77c9ef','#55aee3','#a1dd98','#6dc783','#ffcb85','#c9a0ed'];
        return {version:VERSION,id,matrix:matrix.slice(),pivot:{...pivot},boxes:shape.centers.map((center,i)=>({id:'object-'+i,color:colors[i],min:C.vec(...center.map(v=>v-shape.size/2)),max:C.vec(...center.map(v=>v+shape.size/2))}))};
    }
    function localCamera(camera,object){
        const inverse=R.transpose(object.matrix),basis={};for(const k of ['r','u','f','n'])basis[k]=R.apply(inverse,camera.frame[k]);basis.pitch=camera.frame.pitch;
        basis.local=(p,o)=>{const x=p.x-o.x,y=p.y-o.y,z=p.z-o.z,w=p.w-o.w,dot=v=>x*v.x+y*v.y+z*v.z+w*v.w;return {r:dot(basis.r),u:dot(basis.u),f:dot(basis.f),n:dot(basis.n)};};basis.snapshot=()=>C.clone({r:basis.r,u:basis.u,f:basis.f,n:basis.n,pitch:basis.pitch});
        return {...camera,frame:basis,eye:R.apply(inverse,shift(camera.eye,object.pivot,-1)),player:R.apply(inverse,shift(camera.player,object.pivot,-1))};
    }
    // The spatial tasks use two perpendicular sets of strips with a common
    // height and W extent. Verify the layout before using the grid shortcuts.
    function spatialGrid(boxes) {
        const strips = boxes.filter(b => b.id.startsWith('grid-'));
        if (strips.length !== 22) return null;
        const min = {...strips[1].min, z:strips[0].min.z};
        const max = {...strips[1].max, z:strips[0].max.z};
        const step = 2, radius = 10, half = .025;
        const cuts = [min.x];
        if (min.x !== min.z || max.x !== max.z || min.x >= -radius-half || max.x <= radius+half) return null;
        for (let i = 0; i < strips.length; i++) {
            const axis = i % 2 ? 'z' : 'x', center = Math.floor(i / 2) * step - radius;
            const box = strips[i];
            for (const k of C.AXES) {
                if (box.min[k] !== (k === axis ? center - half : min[k]) ||
                    box.max[k] !== (k === axis ? center + half : max[k])) return null;
            }
            if (axis === 'x') cuts.push(box.min.x,box.max.x);
        }
        cuts.push(max.x);
        return {min,max,step,radius,half,cuts,strips};
    }
    function build(object,camera,settings){
        // Surface topology depends on the slice/near plane, not tangential travel.
        // Keep only the latest result per object. Serialize mutable stimulus data
        // so changing a box or its pose never returns a stale surface.
        const plane=C.dot(settings.mode==='slice'?camera.player:camera.eye,camera.frame.n),local=localCamera(camera,object);
        let planeKey=plane;
        if(settings.mode==='slice'){
            const axis=C.AXES.find(k=>Math.abs(local.frame.n[k])===1&&C.AXES.every(j=>j===k||local.frame.n[j]===0));
            // Inside an axis-aligned slab, cross-section shape changes only when
            // crossing a box boundary. The world slice still follows the player.
            if(axis&&object.boxes.every(b=>Math.abs(local.player[axis]-b.min[axis])>2e-5&&Math.abs(local.player[axis]-b.max[axis])>2e-5))
                planeKey=[axis,object.boxes.map(b=>local.player[axis]>b.min[axis]&&local.player[axis]<b.max[axis])];
        }
        const key=JSON.stringify([object,settings.mode,settings.near4D,camera.frame.r,camera.frame.u,camera.frame.f,camera.frame.n,planeKey]);
        const cached=geometryCache.get(object);if(cached?.key===key){
            if(cached.plane===plane)return cached.result;
            const translated=new WeakMap(),delta=plane-cached.plane,n=camera.frame.n,point=p=>{let q=translated.get(p);if(!q){q={x:p.x+n.x*delta,y:p.y+n.y*delta,z:p.z+n.z*delta,w:p.w+n.w*delta};translated.set(p,q);}return q;};
            return cached.result.map(b=>({...b,observationGeometry:{...b.observationGeometry,triangles:b.observationGeometry.triangles.map(t=>t.map(point)),edges:b.observationGeometry.edges.map(e=>e.map(point))}}));
        }
        R.validate(object.matrix);const transformed=new WeakMap(),toWorld=p=>{let q=transformed.get(p);if(!q){q=shift(R.apply(object.matrix,p),object.pivot);transformed.set(p,q);}return q;};
        if(settings.mode==='slice'){
            // Use a plane-fixed origin so triangulation and outline rounding do
            // not change when the eye moves tangentially within the same plane.
            const offset=C.dot(local.player,local.frame.n),anchor=Object.fromEntries(C.AXES.map(k=>[k,local.frame.n[k]*offset]));
            local.eye=anchor;local.player=anchor;
        }
        const identity = C.AXES.every(k => object.pivot[k] === 0) &&
            object.matrix.every((v,i) => v === (i%5 === 0 ? 1 : 0));
        let slice;
        if (settings.mode === 'slice') {
            const grid = identity && object.id.endsWith('-world-2') && spatialGrid(object.boxes);
            const rest = grid && object.boxes.filter(b => !b.id.startsWith('grid-'));
            const separate = grid && rest.every(b => b.max.y < grid.min.y-.0001 || b.min.y > grid.max.y+.0001);
            const strips = separate && S.sliceGrid(grid,local);
            slice = S.build(strips ? rest : object.boxes,local);
            if (strips) for (const [id,geometry] of strips) slice.geometries.set(id,geometry);
        }
        const result=object.boxes.map(box=>{
            const geometry=settings.mode==='slice'?slice.geometries.get(box.id):D.projectionGeometry(box,local,settings);
            if (identity) return {...box,observationGeometry:geometry};
            const mapped={triangles:geometry.triangles.map(t=>t.map(toWorld)),edges:geometry.edges.map(e=>e.map(toWorld)),normals:geometry.normals||[]};
            // AABB is conservative culling only. The rendered geometry retains the exact rotated shape.
            const corners=D.boxCorners(box).map(toWorld),bound=key=>Object.fromEntries(C.AXES.map(k=>[k,Math[key](...corners.map(p=>p[k]))]));
            return {...box,min:bound('min'),max:bound('max'),observationGeometry:mapped};
        });
        geometryCache.set(object,{key,plane,result});return result;
    }
    function signature(object,normal=C.vec(0,0,0,1),offset=0){
        const player=C.vec(0,0,0,offset),frame={r:C.vec(1),u:C.vec(0,1),f:C.vec(0,0,1),n:normal};
        // Use a fixed world frame for shape comparison. Normal matching has a separate metric.
        if(C.distance(normal,C.vec(0,0,0,1))>1e-8)throw Error('Shape signature currently requires the W slice');
        const camera={eye:C.vec(0,0,0,offset),player,frame},s={...D.DEFAULTS,mode:'slice'};
        const points=build(object,camera,s).flatMap(b=>b.observationGeometry.triangles.flat());
        const unique=[...new Set(points.map(p=>C.AXES.slice(0,3).map(k=>Math.round(p[k]*1e5)).join(',')))].sort();return {vertices:unique,bounds:points.length?Object.fromEntries(C.AXES.slice(0,3).map(k=>[k,[Math.min(...points.map(p=>p[k])),Math.max(...points.map(p=>p[k]))]])):null};
    }
    function symmetryMatrices(id){
        if(id!=='tesseract')return [R.identity()];const result=[];
        const permutations=(a)=>a.length?a.flatMap((v,i)=>permutations(a.filter((_,j)=>j!==i)).map(p=>[v,...p])):[[]];
        for(const p of permutations([0,1,2,3]))for(let signs=0;signs<16;signs++){const m=new Array(16).fill(0);for(let row=0;row<4;row++)m[row*4+p[row]]=signs&(1<<row)?-1:1;if(R.determinant(m)>.5)result.push(m);}
        return result;
    }
    const sub3=(a,b)=>a.map((v,i)=>v-b[i]),dot3=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross3=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    const area3=p=>{let area=0;for(let i=1;i+1<p.length;i++)area+=Math.hypot(...cross3(sub3(p[i],p[0]),sub3(p[i+1],p[0])))/2;return area;};
    function meshRecords(triangles){return triangles.map(t=>{const points=t.map(p=>Array.isArray(p)?p:[p.x,p.y,p.z]),cross=cross3(sub3(points[1],points[0]),sub3(points[2],points[0])),length=Math.hypot(...cross);if(length<1e-10)return null;let normal=cross.map(v=>v/length);if(normal.find(v=>Math.abs(v)>1e-7)<0)normal=normal.map(v=>-v);return {points,normal,offset:dot3(normal,points[0]),area:length/2};}).filter(Boolean);}
    function cut(poly,origin,inward,inside){const out=[];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],da=dot3(sub3(a,origin),inward)*(inside?1:-1),db=dot3(sub3(b,origin),inward)*(inside?1:-1);if(da>=-1e-9)out.push(a);if(da*db<0)out.push(a.map((v,k)=>v+(b[k]-v)*da/(da-db)));}return out;}
    function subtractTriangle(poly,triangle){let remaining=poly;const outside=[];for(let i=0;i<3&&remaining.length>=3;i++){const a=triangle.points[i],b=triangle.points[(i+1)%3],third=triangle.points[(i+2)%3];let inward=cross3(triangle.normal,sub3(b,a));if(dot3(sub3(third,a),inward)<0)inward=inward.map(v=>-v);const part=cut(remaining,a,inward,false);if(part.length>=3&&area3(part)>1e-10)outside.push(part);remaining=cut(remaining,a,inward,true);}return outside;}
    function compareBoundaryMeshes(a,b){
        const A=meshRecords(a),B=meshRecords(b),uncovered=(from,to)=>from.reduce((sum,face)=>{let pieces=[face.points];const candidates=to.filter(q=>dot3(q.normal,face.normal)>1-1e-7&&Math.abs(q.offset-face.offset)<1e-6);for(const q of candidates){pieces=pieces.flatMap(p=>subtractTriangle(p,q));if(!pieces.length)break;}return sum+pieces.reduce((s,p)=>s+area3(p),0);},0),difference=uncovered(A,B)+uncovered(B,A),total=A.concat(B).reduce((s,f)=>s+f.area,0);
        return {shapeMatches:difference<=1e-6+total*1e-7,uncoveredBoundaryArea:difference,totalBoundaryArea:total,shapeMetric:'fixed-W-symmetric-boundary-coverage'};
    }
    function evaluatePose(id,answer,target){const poseError=R.poseError(answer,target,symmetryMatrices(id)),frame={r:C.vec(1),u:C.vec(0,1),f:C.vec(0,0,1),n:C.vec(0,0,0,1)},camera={eye:C.vec(),player:C.vec(),frame},settings={...D.DEFAULTS,mode:'slice'},mesh=matrix=>build(stimulus(id,matrix,C.vec()),camera,settings).flatMap(b=>b.observationGeometry.triangles),shape=compareBoundaryMeshes(mesh(answer),mesh(target));return {version:'rotation-assessment-2',poseError,poseMetric:'symmetry-minimized-normalized-matrix-distance',poseMatches:poseError<1e-5,...shape,note:'断面の一致だけで全4D姿勢の一致とは判定しません。'};}
    return {VERSION,shapes,stimulus,localCamera,build,spatialGrid,signature,symmetryMatrices,compareBoundaryMeshes,evaluatePose};
});
