(function(root,factory){
    const node=typeof module==='object'&&module.exports;
    const api=factory(node?require('../core/contracts.js'):root.V3Contracts,node?require('./display4d.js'):root.V3Display);
    if(node)module.exports=api;else root.V3SliceSurface=api;
})(globalThis,function(C,D){
    'use strict';
    const EPS=1e-7,PROBE=1e-5;
    const sub=(a,b)=>Object.fromEntries(C.AXES.map(k=>[k,a[k]-b[k]]));
    const mix=(a,b,t)=>({x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y),z:a.z+t*(b.z-a.z),w:a.w+t*(b.w-a.w)});
    const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    const dot3=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
    const local=(p,c)=>{const cached=c.surfacePointCache?.get(p);if(cached)return cached;const q=c.frame.local(p,c.eye),v=[q.r,q.u,-q.f];c.surfacePointCache?.set(p,v);return v;};
    function split(poly,axis,bound,sign){
        const inside=[],outside=[],tolerance=1e-12,hasOutside=poly.some(p=>sign*(p[axis]-bound)<-tolerance);
        for(let i=0;i<poly.length;i++){
            const a=poly[i],b=poly[(i+1)%poly.length],da=sign*(a[axis]-bound),db=sign*(b[axis]-bound);
            if(da>=-tolerance)inside.push(a);
            if(da<=tolerance&&hasOutside)outside.push(a);
            if((da<-tolerance&&db>tolerance)||(da>tolerance&&db<-tolerance)){const p=mix(a,b,da/(da-db));inside.push(p);outside.push(p);}
        }
        return{inside,outside};
    }
    // Subtract a convex AABB from a polygon after probing along its outward normal.
    // This retains partially exposed faces instead of dropping the whole triangle.
    function subtract(poly,box,normal,probe){
        // Reject a fully separated polygon before splitting its other axes.
        for(const axis of C.AXES){
            const lo=box.min[axis]-EPS-normal[axis]*probe,hi=box.max[axis]+EPS-normal[axis]*probe;
            if(poly.every(p=>p[axis]<lo-1e-12)||poly.every(p=>p[axis]>hi+1e-12))return [poly];
        }
        let remaining=poly;const pieces=[];
        for(const axis of C.AXES)for(const side of ['min','max']){
            if(remaining.length<3)return pieces;
            const sign=side==='min'?1:-1,bound=box[side][axis]-sign*EPS-normal[axis]*probe;
            const parts=split(remaining,axis,bound,sign);if(parts.outside.length>=3)pieces.push(parts.outside);remaining=parts.inside;
        }
        return pieces;
    }
    function area(tri,camera){const p=tri.map(p=>local(p,camera)),a=p[1].map((v,i)=>v-p[0][i]),b=p[2].map((v,i)=>v-p[0][i]);return Math.hypot(...cross(a,b))/2;}
    function normalOf(tri,interior,camera){
        const p=tri.map(p=>local(p,camera));let normal=cross(p[1].map((v,i)=>v-p[0][i]),p[2].map((v,i)=>v-p[0][i]));
        const len=Math.hypot(...normal);if(len<EPS)return null;normal=normal.map(v=>v/len);
        let world=Object.fromEntries(C.AXES.map(k=>[k,camera.frame.r[k]*normal[0]+camera.frame.u[k]*normal[1]-camera.frame.f[k]*normal[2]]));
        const center=Object.fromEntries(C.AXES.map(k=>[k,tri.reduce((s,p)=>s+p[k],0)/3-interior[k]]));
        if(C.dot(world,center)<0){normal=normal.map(v=>-v);world=Object.fromEntries(C.AXES.map(k=>[k,-world[k]]));}
        return{normal,world};
    }
    function boundsOverlap(a,b){return C.AXES.every(k=>a.min[k]<=b.max[k]+PROBE&&a.max[k]>=b.min[k]-PROBE);}
    function facePolygons(triangles,interior,camera){
        // A sliced box has convex planar faces. Remove its triangulation before
        // subtracting neighbours so each artificial diagonal is not cut again.
        const groups=new Map();
        for(const tri of triangles){
            const n=normalOf(tri,interior,camera);if(!n)continue;
            const offset=dot3(n.normal,local(tri[0],camera)),key=[...n.normal,offset].map(v=>Math.round(v/1e-7)).join(',');
            let g=groups.get(key);if(!g){g={n,points:new Map()};groups.set(key,g);}
            for(const p of tri)g.points.set(C.AXES.map(k=>Math.round(p[k]/1e-7)).join(','),p);
        }
        return [...groups.values()].map(g=>{
            const points=[...g.points.values()],coords=points.map(p=>local(p,camera)),center=[0,1,2].map(k=>coords.reduce((sum,p)=>sum+p[k],0)/coords.length),u=coords[0].map((v,k)=>v-center[k]),v=cross(g.n.normal,u);
            const polygon=points.map((p,i)=>{const q=coords[i].map((x,k)=>x-center[k]);return {p,angle:Math.atan2(dot3(q,v),dot3(q,u))};}).sort((a,b)=>a.angle-b.angle).map(q=>q.p);
            return {polygon,n:g.n};
        });
    }
    function outlines(records,camera){
        const groups=new Map();
        for(const r of records)for(let i=0;i<3;i++){
            const a=r.triangle[i],b=r.triangle[(i+1)%3],pa=local(a,camera),pb=local(b,camera),delta=pb.map((v,k)=>v-pa[k]),len=Math.hypot(...delta);if(len<EPS)continue;
            let dir=delta.map(v=>v/len);const first=dir.find(v=>Math.abs(v)>1e-6);if(first<0)dir=dir.map(v=>-v);
            const t=dot3(pa,dir),origin=pa.map((v,k)=>v-dir[k]*t),key=[...dir,...origin].map(v=>Math.round(v/1e-5)).join(',');
            const group=groups.get(key)||{dir,origin,segments:[]};group.segments.push({lo:Math.min(t,dot3(pb,dir)),hi:Math.max(t,dot3(pb,dir)),record:r});groups.set(key,group);
        }
        const result=new Map();
        for(const g of groups.values()){
            const cuts=[...new Set(g.segments.flatMap(s=>[Math.round(s.lo/1e-6),Math.round(s.hi/1e-6)]))].sort((a,b)=>a-b).map(v=>v*1e-6);
            const starts=g.segments.map((s,index)=>({...s,index})).sort((a,b)=>a.lo-b.lo);let cursor=0,active=[];
            for(let i=0;i<cuts.length-1;i++){
                const lo=cuts[i],hi=cuts[i+1];if(hi-lo<1e-6)continue;const mid=(lo+hi)/2;
                while(cursor<starts.length&&starts[cursor].lo<mid+EPS)active.push(starts[cursor++]);
                active=active.filter(s=>s.hi>mid-EPS).sort((a,b)=>a.index-b.index);const incident=active;
                if(!incident.length)continue;
                const normal=incident[0].record.normal,sharp=incident.some(s=>dot3(normal,s.record.normal)<.99999);
                if(incident.length>1&&!sharp)continue; // fan diagonals and coplanar seams, including T junctions
                const world=t=>Object.fromEntries(C.AXES.map(k=>[k,camera.eye[k]+camera.frame.r[k]*(g.origin[0]+g.dir[0]*t)+camera.frame.u[k]*(g.origin[1]+g.dir[1]*t)-camera.frame.f[k]*(g.origin[2]+g.dir[2]*t)+camera.frame.n[k]*(C.dot(camera.player,camera.frame.n)-C.dot(camera.eye,camera.frame.n))]));
                const id=incident[0].record.id;if(!result.has(id))result.set(id,[]);result.get(id).push([world(lo),world(hi)]);
            }
        }
        return result;
    }
    // Horizontal rotation leaves Y vertical. Solve for the dominant normal
    // component to avoid division by a near-zero value as the player turns.
    function footprintOf(box,camera,cuts) {
        const {r,u,f,n} = camera.frame;
        if (u.y !== 1 || n.y !== 0 || r.y !== 0 || f.y !== 0) return null;
        const {min,max} = box;
        const axes = ['x','z','w'].sort((a,b)=>Math.abs(n[b])-Math.abs(n[a]));
        const [depth,a,b] = axes, offset = C.dot(camera.player,n);
        // Keep the general slicer's boundary convention for coincident planes.
        if (Math.abs(n[depth]) > 1-1e-10) {
            const boundaries = cuts && depth !== 'w' ? cuts : [min[depth],max[depth]];
            if (boundaries.some(x=>Math.abs(x*n[depth]-offset)<2e-5)) return null;
        }
        const footprint = [[min[a],min[b]],[max[a],min[b]],[max[a],max[b]],[min[a],max[b]]].map(([x,z])=>{
            const p = C.vec();
            p[a] = x;
            p[b] = z;
            p[depth] = (offset-x*n[a]-z*n[b])/n[depth];
            return p;
        });
        const [p,q,t] = footprint;
        const right = v => C.dot(v,r), forward = v => C.dot(v,f);
        if ((right(q)-right(p))*(forward(t)-forward(p)) < (right(t)-right(p))*(forward(q)-forward(p))) footprint.reverse();
        const lower = split(footprint,depth,min[depth],1).inside;
        return split(lower,depth,max[depth],-1).inside;
    }
    function prismFaces(box,camera) {
        const polygon = footprintOf(box,camera);
        if (!polygon) return null;
        if (polygon.length<3) return [];
        const top = polygon.map(v=>({...v,y:box.max.y})), bottom = polygon.map(v=>({...v,y:box.min.y}));
        const faces = [
            {polygon:top,n:{normal:[0,1,0],world:C.vec(0,1)}},
            {polygon:bottom.slice().reverse(),n:{normal:[0,-1,0],world:C.vec(0,-1)}}
        ];
        const {r,f} = camera.frame;
        for (let i=0;i<top.length;i++) {
            const j = (i+1)%top.length;
            const dx = C.dot(top[j],r)-C.dot(top[i],r), dz = C.dot(top[j],f)-C.dot(top[i],f);
            const length = Math.hypot(dx,dz);
            if (length<EPS) return null;
            const normal = [dz/length,0,dx/length];
            const world = C.vec();
            for (const k of C.AXES) world[k] = normal[0]*r[k]-normal[2]*f[k];
            faces.push({polygon:[bottom[i],bottom[j],top[j],top[i]],n:{normal,world}});
        }
        return faces;
    }
    // Partition the grid at its strip boundaries. Adjacent occupied cells
    // share their interior wall, so emit only the exterior faces and creases.
    function sliceGrid(grid,camera) {
        const {min,max,cuts,strips} = grid;
        const domain = footprintOf(grid,camera,cuts);
        if (!domain) return null;
        const right = v => C.dot(v,camera.frame.r), forward = v => C.dot(v,camera.frame.f);
        const result = new Map(strips.map(box=>[box.id,{triangles:[],normals:[],edges:[]}]));
        const last = cuts.length-2;
        const occupied = (i,j) => i>=0 && j>=0 && i<=last && j<=last && (i%2 || j%2);
        const along = (p,q,k,value) => Math.abs(p[k]-value)<EPS && Math.abs(q[k]-value)<EPS;
        const corners = new Map();
        function extrude(poly,i,j) {
            const xStrip = i%2 ? i-1 : Infinity, zStrip = j%2 ? j : Infinity;
            const g = result.get(strips[Math.min(xStrip,zStrip)].id);
            const top = poly.map(v=>({...v,y:max.y})), bottom = poly.map(v=>({...v,y:min.y}));
            for (let k=2;k<poly.length;k++) {
                g.triangles.push([top[0],top[k-1],top[k]],[bottom[0],bottom[k],bottom[k-1]]);
                g.normals.push([0,1,0],[0,-1,0]);
            }
            for (let k=0;k<poly.length;k++) {
                const next = (k+1)%poly.length, p = poly[k], q = poly[next];
                if ((occupied(i-1,j) && along(p,q,'x',cuts[i])) ||
                    (occupied(i+1,j) && along(p,q,'x',cuts[i+1])) ||
                    (occupied(i,j-1) && along(p,q,'z',cuts[j])) ||
                    (occupied(i,j+1) && along(p,q,'z',cuts[j+1]))) continue;
                const dx = right(q)-right(p), dz = forward(q)-forward(p), length = Math.hypot(dx,dz);
                if (length<EPS) continue;
                const normal = [dz/length,0,dx/length];
                g.triangles.push([bottom[k],bottom[next],top[next]],[bottom[k],top[next],top[k]]);
                g.normals.push(normal,normal);
                g.edges.push([top[k],top[next]],[bottom[k],bottom[next]]);
                for (const index of [k,next]) {
                    const v = poly[index], key = Math.round(right(v)*1e6)+','+Math.round(forward(v)*1e6);
                    const previous = corners.get(key);
                    if (previous && dot3(previous,normal)<.99999) g.edges.push([top[index],bottom[index]]);
                    corners.set(key,normal);
                }
            }
        }
        let rows = domain;
        for (let i=0;i<=last && rows.length>=3;i++) {
            const row = split(rows,'x',cuts[i+1],-1);
            rows = row.outside;
            let cells = row.inside;
            for (let j=0;j<=last && cells.length>=3;j++) {
                const cell = split(cells,'z',cuts[j+1],-1);
                cells = cell.outside;
                if (occupied(i,j) && cell.inside.length>=3) extrude(cell.inside,i,j);
            }
        }
        return result;
    }
    function build(boxes,camera){
        // The camera is fixed throughout this build; shared triangle vertices repeat often.
        camera={...camera,surfacePointCache:new WeakMap()};
        const geometries=new Map(),records=[],stats={inputTriangles:0,outputTriangles:0,removedArea:0,outlineSegments:0};
        boxes.forEach((box,index)=>{
            const out={triangles:[],normals:[],edges:[]};
            geometries.set(box.id,out);
            const prism = prismFaces(box,camera);
            let faces = prism;
            if (!faces) {
                const base = D.sliceGeometry(box,camera);
                const points=base.triangles.flat(),interior=Object.fromEntries(C.AXES.map(k=>[k,points.length?points.reduce((s,p)=>s+p[k],0)/points.length:0]));
                faces = facePolygons(base.triangles,interior,camera);
            }
            if (!faces.length) return;
            for (const face of faces) stats.inputTriangles += face.polygon.length - 2;
            if (prism && boxes.length === 1) {
                // Single landmarks and avatars have no neighboring seams.
                for (const {polygon,n} of faces) {
                    for (let i=2;i<polygon.length;i++) {
                        out.triangles.push([polygon[0],polygon[i-1],polygon[i]]);
                        out.normals.push(n.normal);
                    }
                    if (n.normal[1] === 0) {
                        out.edges.push([polygon[0],polygon[1]],[polygon[2],polygon[3]],[polygon[0],polygon[3]]);
                    }
                }
                return;
            }
            const neighbors=boxes.map((b,i)=>({box:b,index:i})).filter(n=>n.index!==index&&boundsOverlap(box,n.box));
            for(const {polygon,n} of faces){
                let fragments=[polygon];
                for(const neighbor of neighbors){
                    fragments=fragments.flatMap(poly=>subtract(poly,neighbor.box,n.world,PROBE));
                    if(neighbor.index<index)fragments=fragments.flatMap(poly=>subtract(poly,neighbor.box,n.world,-PROBE));
                    if(!fragments.length)break;
                }
                let retained=0;
                for(const poly of fragments)for(let i=1;i<poly.length-1;i++){
                    let triangle=[poly[0],poly[i],poly[i+1]];const a=area(triangle,camera);if(a<1e-10)continue;
                    const p=triangle.map(p=>local(p,camera)),winding=cross(p[1].map((v,k)=>v-p[0][k]),p[2].map((v,k)=>v-p[0][k]));
                    if(dot3(winding,n.normal)<0)triangle=[triangle[0],triangle[2],triangle[1]];
                    retained+=a;out.triangles.push(triangle);out.normals.push(n.normal);records.push({id:box.id,triangle,normal:n.normal});
                }
                let initialArea=0;for(let i=1;i<polygon.length-1;i++)initialArea+=area([polygon[0],polygon[i],polygon[i+1]],camera);
                stats.removedArea+=Math.max(0,initialArea-retained);
            }
        });
        const edges=outlines(records,camera);for(const[id,g]of geometries){g.edges=edges.get(id)||g.edges;stats.outputTriangles+=g.triangles.length;stats.outlineSegments+=g.edges.length;}
        return{geometries,stats};
    }
    function pack(geometry,camera,settings){const data=D.packGeometry(geometry.triangles,camera,settings);data.normals=[];for(const n of geometry.normals)for(let i=0;i<3;i++)data.normals.push(n[0],n[1],n[2]);return data;}
    return{VERSION:'slice-solid-1',build,sliceGrid,pack,area};
});
