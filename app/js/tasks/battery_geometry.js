(function(root,factory){const node=typeof module==='object'&&module.exports;const api=factory(node?require('../core/contracts.js'):root.V3Contracts,node?require('../core/rotation4d.js'):root.V3Rotation,node?require('../render/object_geometry.js'):root.V3ObjectGeometry,node?require('../render/display4d.js'):root.V3Display,node?require('../core/frame4d.js'):root.V3Frame);if(node)module.exports=api;else root.V3BatteryGeometry=api;})(globalThis,function(C,R,G,D,F){
    'use strict';
    function object(item,matrix=item.initial){
        const centers=[C.vec()];item.shape.arms.forEach((n,k)=>{for(let i=1;i<=n;i++){const p=C.vec();p[C.AXES[k]]=i*.55;centers.push(p);}});
        const colors=['#e8f2ff','#ffbc78','#97d49d','#c6a6ee'];
        return {version:G.VERSION,id:item.familyId,matrix:matrix.slice(),pivot:C.vec(-.6,-.6,2,0),boxes:centers.map((p,i)=>({id:'stimulus-'+i,color:colors[i%4],min:Object.fromEntries(C.AXES.map(k=>[k,p[k]-item.shape.width/2])),max:Object.fromEntries(C.AXES.map(k=>[k,p[k]+item.shape.width/2]))}))};
    }
    function settings(mode){return {...D.DEFAULTS,mode,projectionEyeOffset:4,bodyAnchor:false,monitor:false,screens:false,clipImage:false,far:28,fadeStart:24,detailRadius:24};}
    const player=offset=>({position:C.vec(0,0,0,offset),frame:new F.Frame4D()});
    function signature(item,matrix,mode){const p=player(item.offset),s=settings(mode),camera=D.makeCamera(p,s,{solids:[]});const entries=G.build(object(item,matrix),camera,s).map(b=>({id:b.id,vertices:[...new Set(b.observationGeometry.triangles.flat().map(q=>{const v=D.projectPoint(q,camera,s);return v?[v.x,v.y,v.z].map(n=>Math.round(n*1e4)).join(','):'outside';}))].sort()}));return JSON.stringify(entries);}
    function choices(item,mode){
        const poses=[item.target],signatures=[signature(item,item.target,mode)];
        for(const plane of R.PLANES)for(const angle of [90,-90,45,-45]){if(poses.length===4)break;const pose=R.multiply(R.givens(plane,angle*Math.PI/180),item.target),key=signature(item,pose,mode);if(!signatures.includes(key)){poses.push(pose);signatures.push(key);}}
        if(poses.length!==4)throw Error('Image candidates are not distinct');
        const order=[0,1,2,3],rng=C.random(JSON.stringify({shape:item.shape,initial:item.initial,target:item.target,offset:item.offset,mode}));for(let i=3;i>0;i--){const j=Math.floor(rng()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
        return {version:'image-options-1',mode,matrices:order.map(i=>poses[i]),signatures:order.map(i=>signatures[i]),correctIndex:order.indexOf(0)};
    }
    function observation(objects,mode,offset=0){
        const s=settings(mode),p=player(offset),camera=D.makeCamera(p,s,{solids:[]}),points=objects.flatMap(o=>G.build(o,camera,s).flatMap(b=>b.observationGeometry.triangles.flat().map(q=>D.projectPoint(q,camera,s)).filter(Boolean)));
        if(!points.length)throw Error('Empty stimulus image');
        const lo=['x','y','z'].map(k=>Math.min(...points.map(p=>p[k]))),hi=['x','y','z'].map(k=>Math.max(...points.map(p=>p[k]))),target=lo.map((v,i)=>(v+hi[i])/2),radius=Math.hypot(...hi.map((v,i)=>(v-lo[i])/2));
        return {kind:'overview',yaw:.55,pitch:.45,distance:Math.max(6,Math.min(30,radius*1.35/Math.tan(Math.PI/12))),target,fov:30,face:null};
    }
    // Unit ticks and target centers stay in world coordinates; rotation is observation only.
    function spatialObject(item,matrix=R.identity()){
        const boxes=[],box=(id,p,size,color)=>boxes.push({id,color,min:Object.fromEntries(C.AXES.map(k=>[k,p[k]-size])),max:Object.fromEntries(C.AXES.map(k=>[k,p[k]+size]))});
        const colors=['#ff6688','#ffe066','#55ddee','#bb88ff'];
        C.AXES.forEach((axis,i)=>{for(let n=-4;n<=4;n++){if(!n)continue;const p=C.vec();p[axis]=n;box('axis-'+axis+'-'+n,p,n===4?.13:.065,colors[i]);}});
        box('origin',C.vec(),.1,'#ffffff');
        item.points.forEach((p,i)=>box('point-'+'ABC'[i],p,.24,['#3288ff','#ff9922','#44ee66'][i]));
        return {version:G.VERSION,id:item.id+'-visual-1',matrix:matrix.slice(),pivot:C.vec(0,0,2,0),boxes:boxes.map(b=>({...b,min:Object.fromEntries(C.AXES.map(k=>[k,b.min[k]*.3])),max:Object.fromEntries(C.AXES.map(k=>[k,b.max[k]*.3]))}))};
    }
    function spatialSettings(mode){return {...settings(mode),focal:4,projectionEyeOffset:4,far:60,fadeStart:50,detailRadius:50};}
    function spatialPlayer(offset=0){const p=player(offset*.3);p.position.y=-1.5;return p;}
    function worldSpatialObject(item){
        const o=spatialObject(item);o.id=item.id+'-world-2';o.pivot=C.vec();
        o.boxes=o.boxes.map(b=>({...b,min:Object.fromEntries(C.AXES.map(k=>[k,b.min[k]/.3])),max:Object.fromEntries(C.AXES.map(k=>[k,b.max[k]/.3]))}));
        o.boxes.push({id:'floor',color:'#4c6b84',min:C.vec(-12,-5.3,-12,-12),max:C.vec(12,-5.2,12,12)});
        for(let n=-10;n<=10;n+=2){o.boxes.push({id:'grid-x-'+n,color:'#85a7c2',min:C.vec(n-.025,-5.19,-12,-12),max:C.vec(n+.025,-5.17,12,12)});o.boxes.push({id:'grid-z-'+n,color:'#85a7c2',min:C.vec(-12,-5.19,n-.025,-12),max:C.vec(12,-5.17,n+.025,12)});}
        return o;
    }
    function worldSpatialSettings(mode){return {...spatialSettings(mode),focal:2,camera:'fps',contact:false};}
    return {object,settings,player,signature,choices,observation,spatialObject,spatialSettings,spatialPlayer,worldSpatialObject,worldSpatialSettings};
});
