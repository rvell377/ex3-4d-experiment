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
    function build(boxes,camera){
        // The camera is fixed throughout this build; shared triangle vertices repeat often.
        camera={...camera,surfacePointCache:new WeakMap()};
        const geometries=new Map(),records=[],stats={inputTriangles:0,outputTriangles:0,removedArea:0,outlineSegments:0};
        boxes.forEach((box,index)=>{
            const base=D.sliceGeometry(box,camera),out={triangles:[],normals:[],edges:[]};geometries.set(box.id,out);stats.inputTriangles+=base.triangles.length;
            const points=base.triangles.flat(),interior=Object.fromEntries(C.AXES.map(k=>[k,points.length?points.reduce((s,p)=>s+p[k],0)/points.length:0]));
            const neighbors=boxes.map((b,i)=>({box:b,index:i})).filter(n=>n.index!==index&&boundsOverlap(box,n.box));
            for(const {polygon,n} of facePolygons(base.triangles,interior,camera)){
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
        const edges=outlines(records,camera);for(const[id,g]of geometries){g.edges=edges.get(id)||[];stats.outputTriangles+=g.triangles.length;stats.outlineSegments+=g.edges.length;}
        return{geometries,stats};
    }
    function pack(geometry,camera,settings){const data=D.packGeometry(geometry.triangles,camera,settings);data.normals=[];for(const n of geometry.normals)for(let i=0;i<3;i++)data.normals.push(n[0],n[1],n[2]);return data;}
    return{VERSION:'slice-solid-1',build,pack,area};
});
