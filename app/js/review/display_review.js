(function(root,factory){
    const node=typeof module==='object'&&module.exports;
    const api=factory(node?require('../core/contracts.js'):root.V3Contracts,node?require('../world/small_island.js'):root.V3World,node?require('../core/frame4d.js'):root.V3Frame,node?require('./baseline_display4d.js'):root.V3ReviewBaselineDisplay,node?require('../render/display4d.js'):root.V3Display);
    if(node)module.exports=api;else root.V3DisplayReview=api;
})(globalThis,function(C,W,F,B,P){
    'use strict';
    const VERSION='display-review-5';
    const CASES=[
        {id:'tesseract',name:'テッセラクト',purpose:'厳密断面と投影、近接面で切られる辺を比較する。'},
        {id:'asymmetric-l',name:'非対称L字',purpose:'向きや鏡像を対称な形で見落とさないよう比較する。'},
        {id:'two-depths',name:'同XZ・異なる追加座標',purpose:'手前と奥の大きさ・重なり・断面所属の違いを比較する。'},
        {id:'floor-wall',name:'床と薄壁',purpose:'床・壁の判別、遮蔽、透け方を比較する。'},
        {id:'small-island',name:'標準小島（A/C消失の再現）',purpose:'初期方向でA/Cが近接面の外に出る現行仕様を再現する。'}
    ];
    const PROFILES=[
        {id:'v3-baseline-slice',name:'変更前・スライス',mode:'slice',status:'実装済みの検証用表示',geometry:'プレイヤーを通る法線nの厳密3D断面',material:'透明面 .72・深度書き込みなし',sixFaces:'なし',coupling:'外側回転と4D方向は独立'},
        {id:'v3-baseline-projection',name:'段階4基準・投影',mode:'projection',status:'実装済みの検証用表示',geometry:'4D箱の辺と2次元境界面を3Dへ透視投影',material:'透明面 .16・4D rayによる遮蔽',sixFaces:'なし',coupling:'外側回転と4D方向は独立'},
        {id:'slice-solid-1',name:'段階4.2・不透明スライス',mode:'slice',status:'本体の標準表示',geometry:'厳密断面の外表面・内部面と同一平面の継ぎ目を整理',material:'不透明面・陰影・深度書き込み',sixFaces:'なし',coupling:'外側回転と4D方向は独立'},
        {id:'projection-offset',name:'投影眼を後方へ配置',mode:'projection',status:'後方配置・初期オフセット2',geometry:'身体と眼を分離した3D像・参照枠',material:'透明な境界面と輪郭',sixFaces:'なし',coupling:'外側回転と4D方向は独立'},
        {id:'projection-body-positive',name:'身体の眼・＋側チャンネル',mode:'projection',status:'比較用の別案',geometry:'身体の眼から追加方向＋側を観察',material:'透明な境界面と輪郭',sixFaces:'なし',coupling:'チャンネルは身体の向きを変えない'},
        {id:'projection-body-negative',name:'身体の眼・−側チャンネル',mode:'projection',status:'比較用の別案',geometry:'身体の眼から追加方向−側を別像として観察',material:'透明な境界面と輪郭',sixFaces:'なし',coupling:'＋像と−像は重ねない'}
    ];
    PROFILES.push({id:'projection-screens',name:'投影＋6面の影',mode:'projection',status:'4.4標準表示',geometry:'近接面で切断した中央3D像を参照箱内で切り、6面へ直交投影',material:'色・4D遮蔽・距離消失を継承',sixFaces:'6面の影',coupling:'面スナップは外側観察のみ'}, {id:'slice-sections',name:'断面＋表示箱の6面断面',mode:'slice',status:'物体観察用の別補助',geometry:'現在の3D断面と表示箱境界の交線',material:'不透明な中央面＋境界の線',sixFaces:'6面断面（影ではない）',coupling:'範囲を変えても身体・4D姿勢は不変'});
    const CONTRACT=[
        {id:'slice',name:'3D断面',meaning:'4D物体とプレイヤーを通る3D超平面の共通部分',source:'v2 / v3',next:'幾何・共通物理を維持。4.2で不透明面・陰影・外表面の整理を追加済み'},
        {id:'retina',name:'投影の3D像',meaning:'4D眼から3Dの像空間へ写した形。外側3Dカメラで観察する',source:'intuition / v3',next:'4.3で眼・近接面・参照枠を更新済み'},
        {id:'retina-shadows',name:'3D像の6面への影',meaning:'投影済み3D像を箱の6面へ直交投影した影。独立した6つの4Dカメラ像ではない',source:'intuition',next:'4.4で中央像・6面の影・面スナップを実装済み'},
        {id:'boundary-sections',name:'表示箱の6面断面',meaning:'表示箱の各境界面で取った断面。3D像の影とは別の情報',source:'v2',next:'4.4で物体観察用の別補助として実装済み。島では通常非表示'}
    ];
    const OBSERVERS={front:{yaw:0,pitch:0},back:{yaw:Math.PI,pitch:0},left:{yaw:-Math.PI/2,pitch:0},right:{yaw:Math.PI/2,pitch:0},top:{yaw:0,pitch:-Math.PI/2},bottom:{yaw:0,pitch:Math.PI/2}};
    function makeCase(id,offset=0){
        if(!CASES.some(c=>c.id===id)||!Number.isFinite(offset)||Math.abs(offset)>8)throw Error('Invalid review case/offset');
        const m=W.makeSmallIsland('display-review-fixed-1');
        if(id!=='small-island'){
            const box=(name,lo,hi,color)=>({id:name,min:C.vec(...lo),max:C.vec(...hi),color});
            m.spawn=C.vec();m.checkpoint=C.vec();m.landmarks=[];m.task.targetIds=[];
            if(id==='tesseract')m.solids=[box('tesseract',[-1,0,3,-1],[1,2,5,1],'#8ec9ff')];
            if(id==='asymmetric-l')m.solids=[box('stem',[-1.5,0,3,-.8],[-.5,2,4,.8],'#8ec9ff'),box('foot',[-.5,0,3,-.8],[1.5,1,4,.8],'#ffd087'),box('tip',[1.5,0,3,-.8],[2,1,4,.8],'#bba4ff')];
            if(id==='two-depths')m.solids=[box('near',[-.6,.5,3,-.6],[.6,1.7,4.2,.6],'#8ec9ff'),box('far',[-.6,.5,3,2.4],[.6,1.7,4.2,3.6],'#ffd087')];
            if(id==='floor-wall')m.solids=[box('floor',[-3,-.4,-1,-1],[3,0,8,1],'#83b8c5'),box('thin-wall',[-2,0,4,-1],[2,2.5,4.15,1],'#e1a27c')];
        }
        for(const b of m.solids){b.min.w+=offset;b.max.w+=offset;}
        for(const l of m.landmarks)for(const key of ['anchor','mapPoint','visitPoint'])l[key].w+=offset;
        m.review={version:VERSION,caseId:id,worldWOffset:offset,readOnlyBody:true};
        return C.validateManifest(m);
    }
    function makePose(manifest,extraDegrees=0,yawDegrees=0){
        if(![extraDegrees,yawDegrees].every(v=>Number.isFinite(v)&&Math.abs(v)<=180))throw Error('Invalid review rotation');
        const frame=new F.Frame4D();frame.rotate('r','f',yawDegrees*Math.PI/180);frame.rotate('f','n',extraDegrees*Math.PI/180);
        return{position:{...manifest.spawn},frame};
    }
    function settings(mode,camera,flags={},eyeOffset=2){
        if(!['slice','projection','slice-solid','projection-offset','projection-body-positive','projection-body-negative','projection-screens','slice-sections'].includes(mode)||!Number.isFinite(eyeOffset)||eyeOffset<0||eyeOffset>4)throw Error('Invalid review mode/eye offset');
        const allowed=['faces','outlines','occlusion','depthColor','monitor','screens','sections','screenOpacity','monitorHalf','matchedObserver','clipImage'];
        if(flags.matchedObserver!==undefined&&typeof flags.matchedObserver!=='boolean')throw Error('Invalid matched observer flag');
        if(Object.keys(flags).some(k=>!allowed.includes(k)))throw Error('Unsupported review flag');
        const current=mode==='slice-solid'||mode==='slice-sections'||mode.startsWith('projection-'),math=current?P:B;
        return math.validateSettings({...math.DEFAULTS,mode:mode==='slice'||mode==='slice-solid'||mode==='slice-sections'?'slice':'projection',camera,contact:false,...flags,reviewRenderer:current?'production':'baseline',reviewMatchedObserver:flags.matchedObserver!==false,bodyAnchor:false,projectionEyeOffset:['projection-offset','projection-screens'].includes(mode)?eyeOffset:0,projectionSide:mode==='projection-body-negative'?-1:1,screens:mode==='projection-screens'&&flags.screens!==false,sections:mode==='slice-sections'&&flags.sections!==false,monitor:current&&!mode.startsWith('slice')&&flags.monitor!==false});
    }
    function describe(world,pose,s){
        const D=s.reviewRenderer==='production'?P:B;
        const camera=D.makeCamera(pose,s,world);
        const items=world.solids.map(b=>{const center=Object.fromEntries(C.AXES.map(k=>[k,(b.min[k]+b.max[k])/2]));const g=s.mode==='slice'?D.sliceGeometry(b,camera):D.projectionGeometry(b,camera,s);return{id:b.id,center,depth:D.coordinates(center,camera).n,triangles:g.triangles.length,edges:g.edges.length,inRange:D.minDistance(pose.position,b)<s.far};});
        const landmarks=world.manifest.landmarks.map(l=>{const b={min:C.vec(l.anchor.x-.15,l.anchor.y+.04,l.anchor.z-.15,l.anchor.w-.15),max:C.vec(l.anchor.x+.15,l.anchor.y+1.35,l.anchor.z+.15,l.anchor.w+.15)};const g=s.mode==='slice'?D.sliceGeometry(b,camera):D.projectionGeometry(b,camera,s);return{id:l.id,depth:D.coordinates(l.anchor,camera).n,triangles:g.triangles.length};});
        return C.clone({mode:s.mode,camera:s.camera,body:pose.position,frame:pose.frame.snapshot(),observationFrame:camera.frame.snapshot(),eye:camera.eye,anchor:camera.anchor||camera.eye,projectionOffsetActual:camera.projectionOffsetActual||0,projectionObstruction:camera.projectionObstruction||null,slicePlane:{normal:pose.frame.n,constant:C.dot(pose.frame.n,pose.position)},near4D:s.near4D,focal:s.focal,outerObserverDistance:D.observerDistance(s),eyeOffsetFromBody:D.add(camera.eye,pose.position,-1),settings:s,items,landmarks,note:'幾何候補数。画角・遮蔽・範囲・知覚を含む最終可視性の判定ではない。'});
    }
    return{VERSION,CASES,PROFILES,CONTRACT,OBSERVERS,makeCase,makePose,settings,describe};
});
