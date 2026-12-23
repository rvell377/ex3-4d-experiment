(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.V3Screens=api;})(globalThis,function(){
    'use strict';
    const VERSION='six-screens-1';
    const FACES=Object.freeze([
        {id:'front',label:'手前 +像Z',axis:2,sign:1,up:[0,1,0]},
        {id:'back',label:'奥 −像Z',axis:2,sign:-1,up:[0,1,0]},
        {id:'left',label:'左 −像X',axis:0,sign:-1,up:[0,1,0]},
        {id:'right',label:'右 +像X',axis:0,sign:1,up:[0,1,0]},
        {id:'top',label:'上 +像Y',axis:1,sign:1,up:[0,0,-1]},
        {id:'bottom',label:'下 −像Y',axis:1,sign:-1,up:[0,0,1]}
    ].map(Object.freeze));
    function bounds(half=[4,2,4]){
        if(!Array.isArray(half)||half.length!==3||!half.every(v=>Number.isFinite(v)&&v>=.5&&v<=8))throw Error('Invalid monitor half extents');
        return {min:half.map((v,i)=>(i===2?-3:0)-v),max:half.map((v,i)=>(i===2?-3:0)+v)};
    }
    const blend=(a,b,t)=>({p:a.p.map((v,i)=>v+(b.p[i]-v)*t),s:a.s.map((v,i)=>v+(b.s[i]-v)*t),inv:a.inv+(b.inv-a.inv)*t,color:a.color});
    function clip(poly,axis,value,sign){
        const out=[];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],da=sign*(a.p[axis]-value),db=sign*(b.p[axis]-value);if(da>=-1e-8)out.push(a);if(da*db<0)out.push(blend(a,b,da/(da-db)));}return out;
    }
    const empty=()=>({positions:[],overDepth:[],inverseDepth:[],colors:[]});
    function emit(data,vertices,face,limit){for(const v of vertices){const p=[...v.p];if(face)p[face.axis]=limit;data.positions.push(...p);data.overDepth.push(...v.s);data.inverseDepth.push(v.inv);data.colors.push(...v.color);}}
    // Operates on the actual 3D image, after the 4D near cut and perspective divide.
    // Interpolate source/depth rather than world coordinates to preserve 4D ray tests.
    function build(items,kind='shadow',half=[4,2,4]){
        if(!['shadow','section'].includes(kind))throw Error('Unknown six-face meaning');
        const box=bounds(half),out=Object.fromEntries(FACES.map(f=>[f.id,{triangles:empty(),edges:empty()}]));
        for(const item of items){const d=item.data;if(d.positions.length%9||d.overDepth.length!==d.positions.length/3*4||d.inverseDepth.length!==d.positions.length/3)throw Error('Invalid packed triangles');
            for(let i=0;i<d.inverseDepth.length;i+=3){const tri=Array.from({length:3},(_,j)=>{const k=i+j;return {p:d.positions.slice(k*3,k*3+3),s:d.overDepth.slice(k*4,k*4+4),inv:d.inverseDepth[k],color:item.color||[1,1,1]};});
                if(!tri.every(v=>[...v.p,...v.s,v.inv,...v.color].every(Number.isFinite)))throw Error('Non-finite screen geometry');
                if(kind==='shadow'){
                    let poly=tri;for(let axis=0;axis<3;axis++){poly=clip(poly,axis,box.min[axis],1);poly=clip(poly,axis,box.max[axis],-1);}
                    for(const face of FACES){const target=out[face.id],limit=face.sign>0?box.max[face.axis]:box.min[face.axis];for(let j=1;j+1<poly.length;j++)emit(target.triangles,[poly[0],poly[j],poly[j+1]],face,limit);}
                }else for(const face of FACES){
                    const limit=face.sign>0?box.max[face.axis]:box.min[face.axis],points=[];
                    for(let j=0;j<3;j++){const a=tri[j],b=tri[(j+1)%3],da=a.p[face.axis]-limit,db=b.p[face.axis]-limit;if(Math.abs(da)<1e-8)points.push(a);if(da*db<0)points.push(blend(a,b,da/(da-db)));}
                    const unique=points.filter((p,j)=>!points.slice(0,j).some(q=>Math.hypot(...p.p.map((v,k)=>v-q.p[k]))<1e-7));
                    // Coplanar triangles retain their perimeter. Other intersections are lines.
                    const segments=unique.length===3?[[unique[0],unique[1]],[unique[1],unique[2]],[unique[2],unique[0]]]:unique.length===2?[[unique[0],unique[1]]]:[];
                    for(let line of segments){for(let axis=0;axis<3&&line.length;axis++){if(axis===face.axis)continue;for(const[lim,sign]of[[box.min[axis],1],[box.max[axis],-1]]){const[a,b]=line,da=sign*(a.p[axis]-lim),db=sign*(b.p[axis]-lim);if(da<0&&db<0){line=[];break;}if(da<0)line=[blend(a,b,da/(da-db)),b];else if(db<0)line=[a,blend(a,b,da/(da-db))];}}if(line.length)emit(out[face.id].edges,line,face,limit);}
                }
            }
            if(kind==='shadow'&&item.edges){const e=item.edges;
                for(let i=0;i<e.inverseDepth.length;i+=2){let line=[i,i+1].map(k=>({p:e.positions.slice(k*3,k*3+3),s:e.overDepth.slice(k*4,k*4+4),inv:e.inverseDepth[k],color:item.color||[1,1,1]}));
                    for(let axis=0;axis<3&&line.length;axis++)for(const[limit,sign]of[[box.min[axis],1],[box.max[axis],-1]]){const[a,b]=line,da=sign*(a.p[axis]-limit),db=sign*(b.p[axis]-limit);if(da<0&&db<0){line=[];break;}if(da<0)line=[blend(a,b,da/(da-db)),b];else if(db<0)line=[a,blend(a,b,da/(da-db))];}
                    if(line.length)for(const face of FACES)emit(out[face.id].edges,line,face,face.sign>0?box.max[face.axis]:box.min[face.axis]);
                }
            }
        }return out;
    }
    function observer(id,half=[4,2,4]){const f=FACES.find(f=>f.id===id);if(!f)throw Error('Unknown observation face');bounds(half);const target=[0,0,-3],position=[...target];position[f.axis]+=f.sign*Math.max(...half)*3;return {position,target,up:[...f.up]};}
    return {VERSION,FACES,bounds,build,observer};
});
