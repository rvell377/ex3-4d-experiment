(function(root,factory){const node=typeof module==='object'&&module.exports;const api=factory(node?require('../core/contracts.js'):root.V3Contracts);if(node)module.exports=api;else root.V3Medium=api;})(globalThis,function(C){
    'use strict';
    function makeIsland(seed='experiment3-loop-1'){
        const nodes=[['a','A · 青い灯台',0,0,0,0,'#89bbff','beacon'],['b','B · 紫の門',8,0,0,0,'#cfacff','arch'],['c','C · 橙のT塔',0,0,0,8,'#ffc373','tee'],['d','D · 緑の灯台',8,0,8,0,'#79dfb5','beacon'],['e','E · 桃の門',0,0,8,8,'#ff9dbb','arch'],['f','F · 高台のT塔',8,.8,8,8,'#fff09a','tee']];
        const box=(id,min,max,color='#637e9b',kind='floor')=>({id,min:C.vec(...min),max:C.vec(...max),color,kind});
        const solids=nodes.map(([id,,x,y,z,w,color])=>box('platform-'+id,[x-1.5,y-1,z-1.5,w-1.5],[x+1.5,y,z+1.5,w+1.5],color));
        const pairs=[['a','b','x'],['a','c','w'],['b','d','z'],['c','e','z'],['d','f','w'],['e','f','x']];
        const landmarks=nodes.map(([id,name,x,y,z,w,color,shape])=>({id,name,solidId:'platform-'+id,anchor:C.vec(x,y,z,w),mapPoint:C.vec(x,y,z,w),visitPoint:C.vec(x,y,z,w),visitRadius:.8,color,shape}));
        const routes=pairs.map(([from,to,axis])=>{
            const a=landmarks.find(l=>l.id===from).mapPoint,b=landmarks.find(l=>l.id===to).mapPoint;
            const elevated=b.y>a.y, count=elevated?4:1;
            for(let i=0;i<count;i++){
                const lo={...a},hi={...a};
                for(const k of ['x','z','w']){lo[k]-=1.15;hi[k]+=1.15;}
                lo[axis]=1.25+5.5*i/count;hi[axis]=1.25+5.5*(i+1)/count+.02;
                hi.y=elevated?.2*(i+1):0;lo.y=-1;
                solids.push({id:`path-${from}-${to}-${i}`,min:lo,max:hi,color:'#688c95',kind:'floor'});
            }
            return {from,to,waypoints:[{...a},{...b}],kind:elevated?'stairs':'walk'};
        });
        // A short sheltered passage on C–E. Its floor and entrance are real 4D volumes.
        solids.push(box('passage-left',[-1.15,0,2,6.85],[-.9,2.7,6,9.15],'#9a8776','wall'),box('passage-right',[.9,0,2,6.85],[1.15,2.7,6,9.15],'#9a8776','wall'),box('passage-roof',[-1.15,2.4,2,6.85],[1.15,2.7,6,9.15],'#9a8776','wall'));
        return C.validateManifest({id:'loop-island',version:C.VERSIONS.mediumWorld,seed,spawn:C.vec(0,0,-.7,0),checkpoint:C.vec(0,0,-.7,0),physics:{stepHeight:.22},solids,landmarks,routes,
            task:{id:'explore-loop',version:C.VERSIONS.task,type:'diagnostic-exploration',familyId:'loop-island',targetIds:landmarks.map(l=>l.id)}});
    }
    return {makeIsland};
});
