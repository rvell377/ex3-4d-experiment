(function(root,factory){const node=typeof module==='object'&&module.exports;const api=factory(node?require('../core/contracts.js'):root.V3Contracts);if(node)module.exports=api;else root.V3Islands=api;})(globalThis,function(C){
    'use strict';
    const VERSION='matched-islands-1',SPECS={A:{x:8,notch:0},B:{x:6,notch:2},C:{x:7,notch:1},D:{x:5,notch:3}};
    function make(id='A',seed='operations-island-1'){
        const spec=SPECS[id];if(!spec)throw Error('Unknown island');const x=spec.x,n=spec.notch;
        const nodes=[['a',0,0,0,0,'#89bbff','beacon','青い灯台'],['b',x,0,0,0,'#cfacff','arch','紫の門'],['c',0,0,-n,8,'#ffc373','tee','橙のT塔'],['d',x,0,8,0,'#79dfb5','beacon','緑の灯台'],['e',0,0,8,8,'#ff9dbb','arch','桃の門'],['f',x,.8,8,8,'#fff09a','tee','高台のT塔']];
        const solids=[],landmarks=nodes.map(([id,x,y,z,w,color,shape,name])=>{solids.push({id:'platform-'+id,min:C.vec(x-1.5,y-1,z-1.5,w-1.5),max:C.vec(x+1.5,y,z+1.5,w+1.5),color,kind:'floor'});return {id,name:id.toUpperCase()+' · '+name,solidId:'platform-'+id,anchor:C.vec(x,y,z,w),mapPoint:C.vec(x,y,z,w),visitPoint:C.vec(x,y,z,w),visitRadius:.8,color,shape};});
        const point=id=>landmarks.find(l=>l.id===id).mapPoint;
        const elevColor=y=>y<=.05?'#73a3ad':y<=.25?'#82b2b2':y<=.45?'#91c0b6':y<=.65?'#a1cebc':'#b2ddc3';
        const routes=[['a','b'],['a','c'],['b','d'],['c','e'],['d','f'],['e','f']].map(([from,to])=>{const a=point(from),b=point(to),waypoints=from==='a'&&to==='c'&&n?[{...a},C.vec(0,0,-n,0),{...b}]:[{...a},{...b}];
            for(let j=0;j<waypoints.length-1;j++){const p=waypoints[j],q=waypoints[j+1],axis=['x','z','w'].find(k=>p[k]!==q[k]),lo=Math.min(p[axis],q[axis]),hi=Math.max(p[axis],q[axis]),elevated=q.y>p.y,count=elevated?4:1;
                for(let i=0;i<count;i++){const min={...p},max={...p};for(const k of ['x','z','w']){min[k]-=1.15;max[k]+=1.15;}min[axis]=elevated?lo+1.25+(hi-lo-2.5)*i/count:lo-1.15;max[axis]=elevated?lo+1.25+(hi-lo-2.5)*(i+1)/count+.02:hi+1.15;min.y=-1;max.y=elevated?.2*(i+1):0;solids.push({id:`path-${from}-${to}-${j}-${i}`,min,max,color:elevColor(max.y),kind:'floor'});}
            }return {from,to,waypoints,kind:b.y>a.y?'stairs':'walk'};});
        for(const [id,lo,hi]of [['left',[-1.15,0,2,6.85],[-.9,2.7,6,9.15]],['right',[.9,0,2,6.85],[1.15,2.7,6,9.15]],['roof',[-1.15,2.4,2,6.85],[1.15,2.7,6,9.15]]])solids.push({id:'passage-'+id,min:C.vec(...lo),max:C.vec(...hi),color:'#9a8776',kind:'wall'});
        return C.validateManifest({id:'loop-island',islandId:id,islandPoolVersion:VERSION,version:C.VERSIONS.mediumWorld,seed,spawn:C.vec(0,0,-.7,0),checkpoint:C.vec(0,0,-.7,0),physics:{stepHeight:.22},solids,landmarks,routes,observationPoints:[C.vec(0,0,(8-n)/2,8),C.vec(x,0,4,0)],matching:{landmarks:6,routeCenterlineLength:48,height:.8,shelteredLength:4},task:{id:'operational-island-'+id,version:C.VERSIONS.task,type:'l6',familyId:'matched-island-'+id,targetIds:landmarks.map(l=>l.id)}});
    }
    return {VERSION,SPECS,make};
});
