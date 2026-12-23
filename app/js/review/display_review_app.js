(function(){
    'use strict';
    const R=window.V3DisplayReview,C=window.V3Contracts,$=id=>document.getElementById(id);
    let world,pose,appliedControls,descriptions={},observer='front',dirty=true,failed=false;
    const events=[],views={},banks={};
    for(const side of ['left','right']){
        try{banks[side]={baseline:new window.V3ReviewBaselineViewport.Viewport4D($(side)),solid:new window.V3Viewport.Viewport4D($(side+'-solid'))};views[side]=banks[side].baseline;}
        catch(error){failed=true;$('status').textContent=`WebGLを開始できません: ${error.message}`;}
    }
    function record(type,data){events.push({id:events.length+1,type,time:performance.now(),data:C.clone(data)});}
    function controls(){return{caseId:$('case').value,extraDegrees:Number($('extra').value),yawDegrees:Number($('yaw').value),worldWOffset:Number($('offset').value),projectionEyeOffset:Number($('eye-offset').value),camera:$('camera').value,modes:{left:$('left-mode').value,right:$('right-mode').value},flags:{...Object.fromEntries(['faces','outlines','occlusion','depthColor','monitor','clipImage'].map(id=>[id,$(id).checked])),monitorHalf:['half-x','half-y','half-z'].map(id=>Number($(id).value)),screenOpacity:Number($('screen-density').value),matchedObserver:![$('left-mode').value,$('right-mode').value].some(m=>['projection-screens','slice-sections'].includes(m))}};}
    function rebuild(){
        try{
            const control=controls(),manifest=R.makeCase(control.caseId,control.worldWOffset);
            const nextPose=R.makePose(manifest,control.extraDegrees,control.yawDegrees);
            for(const side of ['left','right'])R.settings(control.modes[side],control.camera,control.flags,control.projectionEyeOffset);
            for(const side of ['left','right']){
                const solid=['slice-solid','slice-sections'].includes(control.modes[side])||control.modes[side].startsWith('projection-'),next=banks[side][solid?'solid':'baseline'];const inherited={...views[side].orbit};if(solid)next.observer.use(R.settings(control.modes[side],control.camera,control.flags,control.projectionEyeOffset).mode);next.orbit=inherited;views[side]=next;
                $(side).hidden=solid;$(side+'-solid').hidden=!solid;
            }
            world=new window.V3World.BoxWorld4D(manifest);pose=nextPose;appliedControls=C.clone(control);
            $('case-purpose').textContent=R.CASES.find(c=>c.id===control.caseId).purpose;
            $('input-error').textContent='';record('review_conditions_changed',control);if(R.OBSERVERS[observer])setObserver(observer);dirty=true;
        }catch(error){$('input-error').textContent=`条件を反映できません: ${error.message}`;}
    }
    function setObserver(id){
        observer=id;const screenPair=Object.values(controls().modes).some(mode=>['projection-screens','slice-sections'].includes(mode));for(const v of Object.values(views)){if(screenPair&&v.snapFace)v.snapFace(id);else v.orbit={...R.OBSERVERS[id]};}
        for(const b of $('observer-buttons').children)b.setAttribute('aria-pressed',String(b.dataset.observer===id));
        record('review_observer_changed',{observer,orbit:R.OBSERVERS[id]});dirty=true;
    }
    for(const c of R.CASES){const option=document.createElement('option');option.value=c.id;option.textContent=c.name;$('case').append(option);}
    const labels={front:'正面',back:'背面',left:'左',right:'右',top:'上',bottom:'下'};
    for(const id of Object.keys(R.OBSERVERS)){const button=document.createElement('button');button.textContent=labels[id];button.dataset.observer=id;button.onclick=()=>setObserver(id);$('observer-buttons').append(button);}
    for(const id of ['case','camera','extra','yaw','offset','eye-offset','left-mode','right-mode','half-x','half-y','half-z','screen-density','faces','outlines','occlusion','depthColor','monitor','clipImage'])$(id).addEventListener('change',rebuild);
    for(const side of ['left','right'])for(const id of [side,side+'-solid']){
        const canvas=$(id);let dragging=false;
        canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;dragging=true;canvas.setPointerCapture(e.pointerId);});
        canvas.addEventListener('pointermove',e=>{
            if(!dragging||!views[side])return;
            views[side].rotateDisplay(e.movementX,e.movementY);
            const orbit={...views[side].orbit},matched=appliedControls.flags.matchedObserver,sourceBaseline=views[side]===banks[side].baseline,canonical={...orbit,pitch:!matched&&sourceBaseline?-orbit.pitch:orbit.pitch};for(const other of ['left','right'])views[other].orbit={...canonical,pitch:!matched&&views[other]===banks[other].baseline?-canonical.pitch:canonical.pitch};observer='custom';
            for(const b of $('observer-buttons').children)b.setAttribute('aria-pressed','false');dirty=true;
        });
        const finish=()=>{if(dragging)record('review_observer_changed',{observer,orbit:views[side]?.orbit});dragging=false;};
        canvas.addEventListener('pointerup',finish);canvas.addEventListener('lostpointercapture',finish);
    }
    for(const row of R.CONTRACT){const tr=document.createElement('tr');for(const key of ['name','meaning','source','next']){const td=document.createElement('td');td.textContent=row[key];tr.append(td);}$('contract').append(tr);}
    for(const p of R.PROFILES){const article=document.createElement('article'),title=document.createElement('h3'),text=document.createElement('p');title.textContent=p.name;text.textContent=[p.status,p.geometry,p.material,`6面：${p.sixFaces}`,p.coupling].join('。');article.append(title,text);$('profiles').append(article);}
    function reset(){
        $('case').value='tesseract';$('camera').value='fps';$('extra').value=$('yaw').value=$('offset').value='0';
        $('left-mode').value='slice';$('right-mode').value='projection';$('eye-offset').value='2';
        for(const id of ['faces','outlines','occlusion','depthColor','monitor','clipImage'])$(id).checked=id!=='depthColor';setObserver('front');rebuild();
    }
    $('reset').onclick=()=>{for(const [id,value]of[['half-x',4],['half-y',2],['half-z',4],['screen-density',.16]])$(id).value=value;reset();};
    $('compare-screens').onclick=()=>{$('left-mode').value='projection-offset';$('right-mode').value='projection-screens';rebuild();setObserver('front');};
    $('compare-sections').onclick=()=>{$('left-mode').value='slice-solid';$('right-mode').value='slice-sections';rebuild();setObserver('front');};
    $('compare-slice').onclick=()=>{$('left-mode').value='slice';$('right-mode').value='slice-solid';rebuild();};
    $('compare-projection').onclick=()=>{$('left-mode').value='projection';$('right-mode').value='projection-offset';rebuild();};
    $('compare-channels').onclick=()=>{$('left-mode').value='projection-body-positive';$('right-mode').value='projection-body-negative';rebuild();};
    function snapshot(){return C.clone({version:R.VERSION,contractVersions:C.VERSIONS,practice:true,observationOnly:true,formal:false,controls:appliedControls,draftControls:controls(),appliedCase:world?.manifest.review,manifest:world?.manifest,body:pose?{position:pose.position,frame:pose.frame.snapshot()}:null,observer,views:descriptions,renderers:Object.fromEntries(Object.entries(views).map(([k,v])=>[k,{...v.snapshot(),outerCamera:{position:v.camera.position.toArray(),quaternion:v.camera.quaternion.toArray(),fov:v.camera.fov,aspect:v.camera.aspect,near:v.camera.near,far:v.camera.far}}])),profiles:R.PROFILES,displayContract:R.CONTRACT,references:window.V3ReviewReferences||[],events,error:$('input-error').textContent,failed,note:'旧版参照画像は別場面・別カメラ。新しい描画方式や本試験結果ではない。'});}
    $('export').onclick=()=>{
        renderApplied();
        const blob=new Blob([JSON.stringify(snapshot(),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`experiment3-display-review-${Date.now()}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
    window.getDisplayReviewDiagnostics=snapshot;
    new ResizeObserver(()=>{dirty=true;}).observe(document.querySelector('.views'));
    function renderApplied(){
        if(dirty&&!failed&&world){
            try{
                const control=appliedControls;
                // Invalid draft inputs leave the last applied world visible and labelled.
                    for(const side of ['left','right']){
                        const s=R.settings(control.modes[side],control.camera,control.flags,control.projectionEyeOffset);views[side].render(world,pose,s);
                        const d=R.describe(world,pose,s);d.profile=control.modes[side]==='slice-solid'?'slice-solid-1':control.modes[side].startsWith('projection-')?control.modes[side]:`v3-baseline-${s.mode}`;descriptions[side]=d;
                        const counts=d.items.reduce((r,b)=>({triangles:r.triangles+b.triangles,edges:r.edges+b.edges}),{triangles:0,edges:0});
                        $(side+'-summary').textContent=`共通場面 ${world.manifest.review.caseId} · 三角形候補 ${counts.triangles} / 辺候補 ${counts.edges}。幾何候補数は画面上の可視数とは異なります。`;
                        $(side+'-data').textContent=JSON.stringify({body:d.body,frame:d.frame,observationFrame:d.observationFrame,anchor:d.anchor,projectionOffsetActual:d.projectionOffsetActual,projectionObstruction:d.projectionObstruction,eye:d.eye,eyeOffsetFromBody:d.eyeOffsetFromBody,slicePlane:d.slicePlane,near4D:d.near4D,focal:d.focal,outerObserverDistance:d.outerObserverDistance,settings:d.settings,landmarks:d.landmarks},null,2);
                    }
                    $('observer-state').textContent=`観察方向：${labels[observer]||'自由回転'} · 左右で同期`;
                    $('status').textContent='共通の4D場面を描画中 · 観察専用';
                dirty=false;
            }catch(error){failed=true;$('status').textContent=`表示エラー: ${error.message}`;console.error(error);}
        }
    }
    function draw(){renderApplied();requestAnimationFrame(draw);}
    reset();const pair=new URLSearchParams(location.search).get('pair');if(pair==='slice')$('compare-slice').click();if(pair==='screens')$('compare-screens').click();if(pair==='sections')$('compare-sections').click();if(pair==='projection')$('compare-projection').click();requestAnimationFrame(draw);
})();
