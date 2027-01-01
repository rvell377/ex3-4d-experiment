(async function(){
    'use strict';const flow=await V3ParticipantBridge.prepare('l6');if(flow.blocked)return;
    const C=V3Contracts,$=id=>document.getElementById(id),canvas=$('l6-world'),keys=new Set(),clock=new V3Frame.FixedClock();
    let runtime=null,taskLayout=null;
    let world,player,log,session,viewport,paused=false,focused=false,transition=false,last=null,nextPose=0,drag=null;
    const settings={...V3Display.DEFAULTS},editor=new V3MapEditor.MapEditor($('l6-map'),(type,data)=>{if(session?.policy().mapEditable){player.emit(type,data);runtime?.save(false);}});
    let userAids={},committedUserAids={};
    const aidsLocked=()=>!!runtime?.trial;
    const statusHud=document.createElement('div');statusHud.className='v3-status-hud';statusHud.setAttribute('aria-hidden','true');canvas.parentElement.append(statusHud);let lastStatusKey='';
    function updateStatusHud(){
        if(!session){statusHud.hidden=true;return;}
        const p=session.policy(),isPaused=paused||transition||document.hidden||(!p.canWalk&&!p.canLook);
        const inter=isPaused?['v3-pill--paused','停止中']:outerControls?.target==='outer'?['v3-pill--outer','外側観察']:['v3-pill--body','身体操作'];
        const mode=settings.mode==='slice'?['v3-pill--slice','スライス法']:['v3-pill--projection','投影法'];
        const eye=settings.camera==='tps'?'後方追従':'身体基準';
        const aid=settings.mode==='projection'?(settings.screens?(settings.screenFocus==='front'?'手前1面':'6面影'):settings.monitor?'参照箱':'スクリーンOFF'):'';
        const key=`${inter[0]}|${mode[0]}|${eye}|${aid}`;
        if(key===lastStatusKey)return;lastStatusKey=key;
        statusHud.hidden=false;
        statusHud.innerHTML=`<span class="v3-pill ${inter[0]}">${inter[1]}</span><span class="v3-pill ${mode[0]}">${mode[1]}</span><span class="v3-pill v3-pill--eye">${eye}</span>`+(aid?`<span class="v3-pill v3-pill--eye">${aid}</span>`:'');
    }
    const changed=(kind,action,widget)=>{if(session&&active()){$('l6-error').textContent='';session.emit('response_ui_changed',{responseVersion:V3Spatial.VERSION,kind,action,view:widget.view,value:widget.model.value,touched:widget.model.touched});runtime?.save(false);}};
    const directionUI=new V3SpatialUI.Widget($('direction-handle'),'direction',action=>changed('direction',action,directionUI)),locationUI=new V3SpatialUI.Widget($('location-picker'),'point',action=>changed('location',action,locationUI));let directionCursor=-1,locationCursor=-1;
    function spatial(){return session?.condition.responseVersion===V3Spatial.VERSION;}
    function displayAids(){if(session?.condition.displayConfig){const a=session.condition.displayConfig;settings.screens=a.screens!=='none';settings.screenFocus=a.screens==='front'?'front':'all';settings.contact=a.contact;settings.monitor=a.monitor;return;}const aid=session?.condition.displayAid||'standard';settings.screens=aid!=='central';settings.screenFocus=aid==='front'?'front':'all';settings.contact=aid==='contact';}
    function applyUserAids(policyFar){
        if(userAids.depthColor!=null)settings.depthColor=!!userAids.depthColor;
        if(userAids.contact!=null)settings.contact=!!userAids.contact;
        if(userAids.outlines!=null)settings.outlines=!!userAids.outlines;
        if(userAids.faces!=null)settings.faces=!!userAids.faces;
        if(userAids.occlusion!=null)settings.occlusion=!!userAids.occlusion;
        if(userAids.orbitCoupling!=null)settings.orbitCoupling=!!userAids.orbitCoupling;
        if(userAids.bodyAnchor!=null)settings.bodyAnchor=!!userAids.bodyAnchor;
        if(settings.mode==='projection'){
            if(userAids.monitor!=null)settings.monitor=!!userAids.monitor;
            if(userAids.screenMode!=null){settings.screens=userAids.screenMode!=='none';settings.screenFocus=userAids.screenMode==='front'?'front':'all';}
            if(userAids.screenOpacity!=null)settings.screenOpacity=Math.max(.02,Math.min(.6,Number(userAids.screenOpacity)));
            if(userAids.clipImage!=null)settings.clipImage=!!userAids.clipImage;
        }
        if(userAids.far!=null){
            const maxFar=session?.phase==='direction'?policyFar:28;
            const far=Math.max(4,Math.min(maxFar,Number(userAids.far)));
            settings.far=far;
            settings.fadeStart=Math.min(far-.5,far*.7);
        }
    }
    function applyEffectiveAids(policyFar){
        displayAids();
        Object.assign(settings,{far:policyFar,fadeStart:policyFar*.7,contact:session?.condition.displayConfig?.contact??(session?.condition.displayAid==='contact'),depthColor:false,outlineXray:false,tutorialLandmarkBonus:0});
        if(!aidsLocked())applyUserAids(policyFar);
    }
    function syncDisplayAids(){
        const host=$('l6-display-aids');if(!host)return;
        const lockedByTrial=aidsLocked();
        const dis=!active()||paused||transition||lockedByTrial;
        const summary=host.querySelector('summary');
        if(summary)summary.textContent=lockedByTrial?'見え方と補助（本課題では割付条件で固定）':'見え方と補助（表示設定）';
        const proj=settings.mode==='projection';
        const projDis=dis||!proj;
        const curScreenMode=!proj||!settings.screens?'none':settings.screenFocus==='front'?'front':'six';
        const curFar=Math.round(settings.far);
        $('l6-depth-color').checked=!!settings.depthColor;$('l6-depth-color').disabled=dis;
        $('l6-contact-aid').checked=!!settings.contact;$('l6-contact-aid').disabled=dis;
        $('l6-outlines').checked=!!settings.outlines;$('l6-outlines').disabled=dis;
        $('l6-faces').checked=!!settings.faces;$('l6-faces').disabled=dis;
        $('l6-occlusion').checked=!!settings.occlusion;$('l6-occlusion').disabled=dis;
        $('l6-monitor-aid').checked=proj&&!!settings.monitor;$('l6-monitor-aid').disabled=projDis;
        $('l6-screen-mode').value=curScreenMode;$('l6-screen-mode').disabled=projDis;
        $('l6-screen-opacity').value=String(settings.screenOpacity);$('l6-screen-opacity').disabled=projDis;
        $('l6-orbit-coupling').checked=!!settings.orbitCoupling;$('l6-orbit-coupling').disabled=dis;
        $('l6-clip-image').checked=proj&&!!settings.clipImage;$('l6-clip-image').disabled=projDis;
        $('l6-body-anchor').checked=!!settings.bodyAnchor;$('l6-body-anchor').disabled=dis;
        $('l6-view-distance').value=String(Math.max(8,Math.min(28,curFar)));$('l6-view-distance').disabled=dis||session?.phase==='direction';
        $('l6-distance-value').value=String(curFar);
    }
    editor.setRestricted(true);editor.host.querySelector('.eyebrow').textContent='L6 / MAP ANSWER';editor.host.querySelector('p.note').textContent='XZ・ZW・WXは同じ回答の別の面です。省略軸と高さYは保持します。回答は確定まで編集でき、採点はL6終了後に表示します。';
    const descriptions={explore:['1 / 6 · 共通探索','6つの目印を訪ねる','島を自由に探索し、各目印の近くでEnterか確認ボタンを押してください。全目印を確認すると探索を終了できます。'],
        'revisit-brief':['2 / 6 · 再訪の準備','AからFへ再訪する','出発は青い灯台A、目標は高台のT塔Fです。開始すると暗転してAへ移ります。目標まで歩き、確認してください。難しい場合も未完了として次へ進めます。'],
        revisit:['2 / 6 · 再訪','A → Fをたどる','高台のT塔Fへ向かい、近くで確認してください。救済の利用は成功とは別に記録します。'],
        'direction-brief':['3 / 6 · 方向推定の準備','Fで、離れた目印への方向を答える','再訪の成否にかかわらず、暗転後にFへ移ります。身体位置を固定し、複数の目標へ回答します。目標が直接見えないよう、この課題だけ表示距離を4単位に制限します。'],
        direction:['3 / 6 · 方向推定','離れた目印を指す','見回しと外側観察は使えます。身体は移動しません。方向の正解は全課題の終了後に表示します。'],
        memory:['4 / 6 · 記憶地図','記憶から配置と接続を回答する','島の表示を隠しました。XZ・ZW・WXと立体補助を使い、記憶した地図を作ってください。未配置点を残して確定することもできます。確定した記憶地図は後から変更できません。'],
        repair:['5 / 6 · 再探索と地図修正','島を見直し、地図を修正する','記憶地図のコピーを修正します。「地図編集へ」で歩行を止め、編集を始めます。「探索へ戻る」で同じ身体位置・向きから探索できます。確定までは正しい地図や採点を表示しません。'],
        'localize-brief':['6 / 6 · 自己位置推定の準備','正しい地図で現在地を考える','2枚の回答を確定しました。次から正しい地図を使えます。暗転して名前のない地点へ移り、歩かずに周囲を見て現在地を回答します。観察地点は課題セットで決まります。'],
        localize:['6 / 6 · 自己位置推定','正しい地図と周囲から現在地を答える','見回し・FPS/TPS・外側観察を使えます。身体位置は固定です。各回答の正誤は終了後にまとめて表示します。'],
        done:['完了','L6が終了しました','各課題の結果を確認し、必要ならJSONを保存してください。'],aborted:['中断','試行を中断しました','回答済みの範囲を保存できます。未回答部分は未実施として扱います。']};
    function stop(){keys.clear();focused=false;drag=null;player?.policy.cancel(player,'input-released');clock.reset();}
    function active(){return session&&!['done','aborted'].includes(session.phase);}
    function safe(action){try{action();$('l6-error').textContent='';sync();runtime?.save(false);return true;}catch(error){$('l6-error').textContent=error.message;return false;}}
    async function dark(action){if(transition||!active())return;stop();transition=true;$('l6-blackout').hidden=false;$('viewer').hidden=false;sync();await new Promise(r=>setTimeout(r,350));try{action();const policy=session.policy();applyEffectiveAids(policy.far);if(policy.canWalk||policy.canLook)viewport.render(world,player,settings);}catch(error){$('l6-error').textContent=error.message;session.abort();}finally{transition=false;$('l6-blackout').hidden=true;last=null;clock.reset();sync();runtime?.save(false);}}
    function selectedManifest(){const id=runtime?.trial?.island||$('l6-island').value;return ['E','F','G','H'].includes(id)?V3Branching.make(id,runtime?.trial?.stimulusGeneratorSeed||'branching-'+(runtime?.runId||'practice')):['A','B','C','D'].includes(id)?V3Islands.make(id,'operations-'+(runtime?.runId||'practice')+'-'+id):V3Medium.makeIsland('experiment3-l6-loop-1');}
    function taskOptions(){const m=selectedManifest(),sets=m.taskSets||[V3IslandTasks.legacy(m)];$('l6-taskset').replaceChildren(...sets.map(t=>{const o=document.createElement('option');o.value=t.id;o.textContent=t.id==='legacy-af'?'旧・AからF':t.id==='route-main'?'往路：BからE':'帰路：FからA';return o;}));}
    $('l6-island').onchange=taskOptions;taskOptions();
    function start(){
        if(active())return;stop();paused=false;userAids={};committedUserAids={};Object.assign(settings,V3Display.DEFAULTS,{mode:runtime?.trial?.mode||$('l6-mode').value});
        $('l6-camera').value=settings.camera;world=new V3World.BoxWorld4D(selectedManifest());log=new V3Telemetry.EventLog(world.manifest,{...C.defaultCondition(),display:settings.mode,movement:V3Movement.resolveMode(runtime?.trial?.variant||$('l6-variant').value,settings.mode),aids:{contact:runtime?.trial?.displayConfig?.contact??((runtime?.trial?.displayAid||$('l6-aid').value)==='contact')}});
        player=new V3Player.Player4D(world,log);player.setMovementCondition(runtime?.trial?.variant||$('l6-variant').value,settings.mode,runtime?.trial?.style||$('l6-style').value);
        const condition={display:settings.mode,variant:player.policy.variant,style:player.policy.style,observation:'free',aids:{contact:false,coordinateHUD:false,overviewMap:false,monitor:settings.mode==='projection',screens:settings.mode==='projection'},taskSetId:runtime?.trial?.taskSetId||$('l6-taskset').value,responseVersion:runtime?.trial?.responseVersion||$('l6-response').value,displayAid:runtime?.trial?.displayAid||$('l6-aid').value,practice:!runtime?.trial,...(runtime?.trial?{task:runtime.trial.task,exposure:runtime.trial.exposure,islandId:runtime.trial.island,runId:runtime.runId,trialId:runtime.trialId,sessionNumber:runtime.trial.sessionNumber||1}:{} )};
        if(runtime?.trial)for(const k of ['islandFamilyId','islandVersion','taskSetVersion','responseVersion','measurement','displayConfig','observationOrder','transferRelation','stimulusSeed'])if(runtime.trial[k]!=null)condition[k]=runtime.trial[k];
        condition.aids={...condition.aids,contact:condition.displayConfig?.contact??(condition.displayAid==='contact'),screens:settings.mode==='projection'&&(condition.displayConfig?condition.displayConfig.screens!=='none':condition.displayAid!=='central'),screenFocus:(condition.displayConfig?condition.displayConfig.screens==='front':condition.displayAid==='front')?'front':'all'};session=new V3L6.Session(world,player,log,condition);displayAids();session.condition.aids={...session.condition.aids,screens:settings.mode==='projection'&&settings.screens,contact:settings.contact,screenFocus:settings.screenFocus};directionCursor=-1;locationCursor=-1;locationUI.setMap(null);if(condition.task==='localization-only')session.prepareLocalizationOnly();log.metadata.taskLayoutVersion=V3TaskLayout.VERSION;log.metadata.sessionKind='l6';log.metadata.practice=!runtime?.trial;log.metadata.operational=!!runtime?.trial;log.metadata.taskVersion=V3L6.VERSION;log.metadata.l6Condition=C.clone(session.condition);
        editor.setWorld(world.manifest,true);editor.setRestricted(true);viewport.resetObservations();outerControls.restore(null);last=null;nextPose=0;sync();
    }
    function input(){return {right:Number(keys.has('KeyD'))-Number(keys.has('KeyA')),forward:Number(keys.has('KeyW'))-Number(keys.has('KeyS')),extra:Number(keys.has('KeyE'))-Number(keys.has('KeyQ')),jump:keys.has('Space')};}
    function visit(){if(!active()||paused||transition)return;safe(()=>{const ids=session.confirm();$('task-status').textContent=ids.length?ids.map(id=>session.landmark(id).name).join('、')+'を確認しました。':'確認できる目印の近くまで歩いてください。';});}
    const guided=V3ParticipantFlow.guided(flow.run);
    let directionExample,directionHelp;
    if(guided){
        directionExample=document.createElement('details');
        directionExample.hidden=true;
        directionExample.open=true;
        const exampleText=document.createElement('summary');
        exampleText.textContent='見えている目印を指す見本';
        const instruction=document.createElement('p');
        instruction.textContent='矢印は自分の答えを表します。右側の橙の目印へ矢印を向けてみましょう。「左右の方位」を右へ動かす方法でも試せます。';
        const host=document.createElement('div');
        const feedback=document.createElement('p');
        feedback.setAttribute('role','status');
        directionExample.append(exampleText,instruction,host,feedback);
        $('task-text').after(directionExample);
        const widget=new V3SpatialUI.Widget(host,'direction',()=>{
            const v=V3Spatial.direction(widget.model.reference,widget.model.value);
            feedback.textContent=v.x>Math.cos(Math.PI/12)
                ?'目印を指せました。「方向の課題を始める」で、島の目印を思い出して答えます。'
                :'橙の目印に向けて、矢印の左右の向きを調整してください。';
        });
        widget.showExampleTarget();
        directionHelp=document.createElement('p');
        directionHelp.hidden=true;
        directionHelp.textContent='矢印はあなたの回答です。今いる地点から、表示された名前の目印があると思う方に向けます。方向を決めたら回答を確定してください。';
        $('direction-handle').before(directionHelp);
    }
    function sync(){
        outerControls.refresh();if(!session)return;const state=session.publicState(),phase=state.phase,p=state.policy,d=descriptions[phase];
        $('setup').hidden=true;$('task').hidden=false;$('l6-progress').textContent=d[0];$('task-title').textContent=d[1];$('task-text').textContent=d[2];if(['revisit-brief','revisit'].includes(phase)){$('task-title').textContent=session.landmark(state.revisitStart).name+' → '+session.landmark(state.revisitTarget).name;$('task-text').textContent=phase==='revisit-brief'?session.landmark(state.revisitStart).name+'から'+session.landmark(state.revisitTarget).name+'へ。開始すると出発地点へ移ります。目標まで歩き、近くで確認してください。未完了でも次へ進めます。':'目標へ歩いて戻り、近くで確認してください。救済は到達と別に記録します。';}if(phase==='direction-brief'){$('task-title').textContent=session.landmark(state.directionOriginId).name+'で方向を答える';$('task-text').textContent='再訪の成否にかかわらず、次の観察地点へ移ります。身体位置を固定して離れた目印への方向を回答します。';}
        if(!p.canWalk&&!p.canLook&&!transition)viewport.clear();$('viewer').hidden=!(p.canWalk||p.canLook||transition);$('l6-map').hidden=!p.mapEditable;editor.host.inert=paused||transition;$('direction-form').inert=paused||transition;$('location-form').inert=paused||transition;$('direction').hidden=phase!=='direction';$('localization').hidden=phase!=='localize';$('correct-map').hidden=!p.correctMap;$('l6-results').hidden=active();
        $('l6-next').hidden=!['explore','revisit-brief','direction-brief','localize-brief'].includes(phase);$('l6-next').disabled=paused||transition||phase==='explore'&&state.visited.length<state.required;$('l6-next').textContent=phase==='explore'?'探索を終了して再訪へ':'この課題を開始する';
        $('l6-unfinished').hidden=phase!=='revisit';$('l6-toggle').hidden=phase!=='repair';$('l6-toggle').textContent=state.editing?'探索へ戻る':'地図編集へ';$('l6-confirm-map').hidden=!p.mapEditable;
        $('l6-confirm-map').textContent=phase==='memory'?'記憶地図を確定する（未配置も保存）':'修正地図を確定する（未配置も保存）';
        if(guided){
            directionExample.hidden=phase!=='direction-brief'||!spatial();
            directionHelp.hidden=phase!=='direction'||!spatial();
            if(phase==='direction-brief'){
                $('task-text').textContent='次の地点では、ここまでに見た目印を思い出し、その方向を答えます。開始すると身体の位置が固定されます。';
                $('l6-next').textContent='方向の課題を始める';
            }
            if(phase==='memory'){
                $('task-text').textContent+=' たとえば、入口から階段を通って窓まで歩いたときは、地図に3つの点を置き、実際に通った入口―階段と階段―窓をつなぎます。';
            }
            if(phase==='localize-brief'){
                $('task-text').textContent+=' たとえば、2つの目印の中ほどにいると思ったら、その間を地図上で選びます。';
            }
        }
        for(const id of ['l6-next','l6-unfinished','l6-toggle','l6-confirm-map'])if(paused||transition)$(id).disabled=true;else if(id!=='l6-next')$(id).disabled=false;
        $('l6-pause').disabled=!active()||transition;$('l6-pause').textContent=paused?'再開する':'一時停止';$('l6-abort').disabled=!active()||transition;
        $('l6-visit').disabled=paused||!p.canWalk||transition;$('l6-recover').disabled=paused||!p.canWalk||transition;
        for(const id of ['l6-camera','l6-observer','l6-reset','l6-zoom-in','l6-zoom-out'])$(id).disabled=paused||transition||!p.canLook;
        if(session.condition.task==='localization-only'&&phase==='localize-brief'){$('task-title').textContent=session.condition.exposure==='first-visit'?'未探索の島で自己位置を答える':session.condition.exposure==='repeated-after-interruption'?'中断後の再試行で自己位置を答える':session.condition.exposure==='retention'?'既知島で保持を確認する':'正しい地図で自己位置を答える';$('task-text').textContent='正しい地図を使い、名前のない'+state.locationTotal+'地点で自己位置を回答します。探索や経路移動は行いません。この条件は記憶地図後の自己位置とは別に記録します。';}
        if(active())applyEffectiveAids(p.far);
        $('l6-view-label').textContent=paused?'一時停止中':p.canWalk?'クリックして歩行・見回し':p.canLook?'位置固定 · 見回しのみ':'';
        $('l6-face-note').textContent=settings.mode==='projection'?'中央は立体像、周囲はスクリーン上の影です。'+(settings.screens?(settings.screenFocus==='front'?'手前 ＋像Z の1面を表示。':'6面：手前＋像Z／奥−像Z／左−像X／右＋像X／上＋像Y／下−像Y。'):'スクリーンの影は非表示。')+'像の軸は世界XYZWと区別してください。':'断面は身体の r/u/f 面、追加方向は n。Shift＋左ドラッグで f/n・r/n 面を回します。見えない壁も共通の4D身体で衝突します。';
        $('l6-movement-note').textContent=`${settings.mode==='projection'?'投影法':'スライス法'} · ${player.policy.mode==='free'?'自由移動':'停止後に追加方向を操作'} · 表示距離 ${Math.round(settings.far)} 単位。`;
        for(const id of ['direction-form','location-form']){const f=$(id);f.querySelector('.legacy-input').hidden=spatial();for(const input of f.querySelectorAll('.legacy-input input'))input.disabled=spatial();} $('direction-handle').hidden=!spatial();$('location-picker').hidden=!spatial();
        if(spatial()&&phase==='direction'&&directionCursor!==state.directionIndex){directionUI.reset(session.directionReference);directionCursor=state.directionIndex;}
        if(spatial()&&phase==='localize'&&locationCursor!==state.locationIndex){locationUI.reset();locationUI.setMap(world.manifest);locationCursor=state.locationIndex;}
        if(phase==='direction')$('direction-target').textContent=`${state.directionIndex+1} / ${state.directionTotal}：${session.landmark(state.directionTarget).name} の方向`;
        if(phase==='localize')$('task-status').textContent=`観察地点 ${state.locationIndex+1} / ${state.locationTotal}`;
        $('l6-landmarks').replaceChildren(...world.manifest.landmarks.map(l=>{const li=document.createElement('li');li.textContent=l.name+(state.visited.includes(l.id)?' ✓':'');return li;}));
        taskLayout?.l6(state,paused);syncDisplayAids();updateStatusHud();if(p.mapEditable){editor.draw();}
        if(p.correctMap)drawTruth();
        if(!active())showResults();
    }
    function drawTruth(){
        const c=$('truth-canvas'),ctx=c.getContext('2d'),width=Math.max(300,c.clientWidth),small=width<600,height=small?420:260;c.style.height=height+'px'; c.width=width*devicePixelRatio;c.height=height*devicePixelRatio;ctx.scale(devicePixelRatio,devicePixelRatio);ctx.fillStyle='#101d30';ctx.fillRect(0,0,width,height);
        ['xz','zw','wx'].forEach((pair,i)=>{const w=small?width:width/3,h=small?140:height,ox=small?0:i*w,oy=small?i*h:0,points=world.manifest.landmarks.map(l=>l.mapPoint),bounds=points.concat(world.manifest.routes.flatMap(r=>r.waypoints)),lo=pair.split('').map(k=>Math.min(...bounds.map(p=>p[k]))-1),hi=pair.split('').map(k=>Math.max(...bounds.map(p=>p[k]))+1),s=Math.min((w-65)/(hi[0]-lo[0]),(h-50)/(hi[1]-lo[1])),project=p=>[ox+30+(p[pair[0]]-lo[0])*s,oy+h-25-(p[pair[1]]-lo[1])*s];ctx.font='12px sans-serif';ctx.fillStyle='#ddd';ctx.fillText(pair.toUpperCase()+' · '+pair[0].toUpperCase()+'→ '+pair[1].toUpperCase()+'↑',ox+8,oy+15);
            for(const r of world.manifest.routes){ctx.strokeStyle='#69829b';ctx.beginPath();r.waypoints.forEach((p,j)=>{const v=project(p);j?ctx.lineTo(...v):ctx.moveTo(...v);});ctx.stroke();ctx.fillStyle='#afc3da';for(const point of r.waypoints.slice(1,-1)){const v=project(point);ctx.fillText('Y'+point.y,v[0]+4,v[1]+13);}}
            world.manifest.landmarks.forEach((l,j)=>{const [x,y]=project(l.mapPoint);ctx.fillStyle=l.color;ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();const duplicate=points.slice(0,j).some(p=>pair.split('').every(k=>p[k]===l.mapPoint[k]));ctx.fillText(l.id.toUpperCase()+' Y'+l.mapPoint.y,x+5,y+(duplicate?14:-5));});ctx.fillStyle='#afc3da';for(let n=Math.ceil(lo[0]/2)*2;n<=hi[0];n+=2)ctx.fillText(String(n),ox+30+(n-lo[0])*s,oy+h-5);for(let n=Math.ceil(lo[1]/2)*2;n<=hi[1];n+=2)ctx.fillText(String(n),ox+5,oy+h-25-(n-lo[1])*s);
        });
    }
    function showResults(){
        const r=session.result(),host=$('result-content');host.replaceChildren();const add=(text)=>{const p=document.createElement('p');p.textContent=text;host.append(p);};
        add(`探索確認 ${r.exploration.visited.length}/${r.exploration.total}。再訪：${r.revisit?(r.revisit.outcome==='success'?'到達':'未完了')+`、救済 ${r.revisit.recoveries} 回、移動 ${r.revisit.physicalDistance.toFixed(2)} 単位`:'未実施'}。`);
        add('方向の角度誤差：'+(r.direction.length?r.direction.map(a=>a.target.toUpperCase()+': '+a.angleErrorDegrees.toFixed(1)+'°').join(' / '):'未実施'));
        for(const [name,value]of [['記憶地図',r.memory],['修正地図',r.repair]]){if(!value){add(name+'：未実施');continue;}const p=value.score.placement,c=value.score.connection,f=n=>n==null?'対象外':n.toFixed(3);add(`${name}：配置 ${p.placed}/${p.total}、絶対誤差 ${f(p.absoluteRms)}、相対XZW誤差 ${f(p.relativeRms)}、尺度比 ${f(p.scaleRatio)}、高さ誤差 ${f(p.heightRms)}、接続F1 ${f(c.f1)}。`);}
        add('自己位置の誤差：'+(r.localization.length?r.localization.map((a,i)=>`${i+1}: ${a.error.toFixed(3)} 単位`).join(' / '):'未実施'));
    }
    function formPoint(form){return Object.fromEntries(C.AXES.map(k=>[k,Number(form.elements[k].value)]));}
    $('l6-start').onclick=()=>safe(start);
    $('l6-next').onclick=()=>{if(!active()||paused||transition)return;if(session.phase==='explore')safe(()=>{stop();session.endExplore();$('task-status').textContent='';});else if(session.phase==='revisit-brief')dark(()=>session.beginRevisit());else if(session.phase==='direction-brief')dark(()=>session.beginDirections());else if(session.phase==='localize-brief')dark(()=>session.beginLocalization());};
    $('l6-unfinished').onclick=()=>{if(paused||transition)return;safe(()=>{stop();session.endRevisit(false);$('task-status').textContent='未完了として保存しました。次の地点で方向を回答します。';});};
    $('direction-form').onsubmit=e=>{e.preventDefault();if(paused||transition)return;safe(()=>{session.answerDirection(spatial()?directionUI.model.answer():formPoint(e.currentTarget),spatial()?directionUI.snapshot():null);e.currentTarget.reset();$('task-status').textContent='回答を記録しました。';stop();});};
    $('l6-toggle').onclick=()=>{if(paused||transition)return;safe(()=>{stop();session.toggleRepair();});};
    $('l6-confirm-map').onclick=()=>{if(paused||transition)return;safe(()=>{stop();const answer=editor.answer.snapshot();if(session.phase==='memory')editor.loadAnswer(session.commitMemory(answer));else session.commitRepair(answer);$('task-status').textContent='地図の回答を保存しました。';});};
    $('location-form').onsubmit=e=>{e.preventDefault();if(paused||transition)return;const answered=safe(()=>{stop();session.answerLocation(spatial()?locationUI.model.answer():formPoint(e.currentTarget),spatial()?locationUI.snapshot():null);e.currentTarget.reset();});if(answered&&session.phase==='localize')dark(()=>session.nextLocalization());};
    $('l6-visit').onclick=visit;$('l6-recover').onclick=()=>{if(active()&&session.policy().canWalk&&!paused&&!transition){stop();player.recover('manual');sync();}};
    $('l6-camera').onchange=()=>{if(!outerControls.enabled())return;settings.camera=$('l6-camera').value;player.emit('l6_camera_changed',{camera:settings.camera});updateStatusHud();};
    function setAid(field,value,commit=true){if(!active()||paused||transition||aidsLocked()){syncDisplayAids();return;}const prev=userAids[field];const changed=prev!==value;userAids[field]=value;const p=session.policy();applyEffectiveAids(p.far);try{V3Display.validateSettings(settings);}catch(e){if(prev===undefined)delete userAids[field];else userAids[field]=prev;applyEffectiveAids(p.far);syncDisplayAids();return;}if(changed&&viewport)viewport.lastKey='';syncDisplayAids();updateStatusHud();if(commit&&committedUserAids[field]!==value){committedUserAids[field]=value;session.emit('display_aid_changed',{field,value,stage:session.phase});runtime?.save(false);}}
    for(const [id,field]of [['l6-depth-color','depthColor'],['l6-contact-aid','contact'],['l6-outlines','outlines'],['l6-faces','faces'],['l6-occlusion','occlusion'],['l6-monitor-aid','monitor'],['l6-orbit-coupling','orbitCoupling'],['l6-clip-image','clipImage'],['l6-body-anchor','bodyAnchor']])$(id).onchange=()=>setAid(field,$(id).checked,true);
    $('l6-screen-mode').onchange=()=>setAid('screenMode',$('l6-screen-mode').value,true);
    $('l6-screen-opacity').oninput=()=>setAid('screenOpacity',Number($('l6-screen-opacity').value),false);
    $('l6-screen-opacity').onchange=()=>setAid('screenOpacity',Number($('l6-screen-opacity').value),true);
    const applyDistance=commit=>{const far=Number($('l6-view-distance').value);$('l6-distance-value').value=String(far);setAid('far',far,commit);};
    $('l6-view-distance').oninput=()=>applyDistance(false);$('l6-view-distance').onchange=()=>applyDistance(true);
    $('l6-observer').onchange=()=>{if(!outerControls.enabled())return;stop();viewport.setObservationPreset($('l6-observer').value);player?.emit('l6_observer_changed',viewport.observer.snapshot());};
    $('l6-reset').onclick=()=>{if(outerControls.enabled()){stop();if(player.resetFrame())player.emit('l6_frame_reset');}};
    let zoomUntil = 0;
    const zoom=delta=>{if(outerControls.enabled()){zoomUntil=performance.now()+150;viewport.zoomDisplay(delta);player.emit('l6_observer_changed',viewport.observer.snapshot());}};
    const outerControls=new V3ObservationControls.Controls({host:$('l6-outer-controls'),viewport:()=>viewport,enabled:()=>!!viewport&&active()&&!paused&&!transition&&!document.hidden&&session.policy().canLook,release:stop,zoomIn:$('l6-zoom-in'),zoomOut:$('l6-zoom-out'),change:(reason,data)=>{player?.emit(reason==='target'?'observation_input_changed':'l6_observer_changed',{reason,...data,observation:viewport.observer.snapshot()});updateStatusHud();runtime?.save(false);}});
    canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY);},{passive:false});
    $('l6-pause').onclick=()=>{if(!active()||transition)return;paused=!paused;stop();session.emit(paused?'paused':'resumed');sync();runtime?.save(false);};
    $('l6-abort').onclick=()=>{if(!active()||transition)return;stop();session.abort();sync();runtime?.save(false);};
    $('l6-export').onclick=()=>{if(active()||!session)return;const payload={...log.export(),manifest:C.clone(world.manifest),l6:session.result(),finalState:player.snapshot(),displaySettings:C.clone(settings),renderer:viewport.snapshot(),clock:{fixedStep:clock.step,droppedSeconds:clock.droppedSeconds}},url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='experiment3-l6.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
    canvas.oncontextmenu=e=>e.preventDefault();canvas.onpointerdown=e=>{if(![0,2].includes(e.button)||!outerControls.enabled())return;canvas.focus();focused=true;drag={x:e.clientX,y:e.clientY,outer:outerControls.isOuter(e.button,e)};if(drag.outer)keys.clear();canvas.setPointerCapture(e.pointerId);};
    canvas.onpointermove=e=>{if(!drag||!active()||paused||transition)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(drag.outer)viewport.rotateDisplay(dx,dy);else if(player.look(dx,dy,e.shiftKey)&&e.shiftKey&&settings.orbitCoupling)viewport.rotateDisplay(dx,dy);drag.x=e.clientX;drag.y=e.clientY;};canvas.onpointerup=()=>{if(drag){player.emit(drag.outer?'l6_observer_changed':'l6_body_look',{reason:'drag',observation:viewport.observer.snapshot()});runtime?.save(false);}drag=null;outerControls.refresh();};canvas.onlostpointercapture=()=>{drag=null;};canvas.onpointercancel=stop;canvas.onfocus=()=>{if(active()&&!paused&&!transition){focused=true;updateStatusHud();}};canvas.onblur=stop;
    document.addEventListener('keydown',e=>{if(e.code==='Escape'){stop();canvas.blur();return;}if(!active()||paused||transition||!focused||document.activeElement!==canvas)return;if(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','Space','Enter'].includes(e.code))e.preventDefault();if(e.code==='Enter'){if(!e.repeat)visit();return;}if(!session.policy().canWalk&&['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','Space'].includes(e.code)){if(!e.repeat)session.emit('movement_blocked',{code:e.code,phase:session.phase});return;}if((outerControls.target==='outer'||drag?.outer||e.ctrlKey||e.metaKey)&&['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','Space'].includes(e.code))return;keys.add(e.code);});
    document.addEventListener('keyup',e=>keys.delete(e.code));window.addEventListener('blur',()=>{stop();if(active())session.emit('window_focus_lost',{hidden:document.hidden});});window.addEventListener('focus',()=>{if(active())session.emit('window_focus_returned');});document.addEventListener('visibilitychange',()=>{stop();if(active()){if(document.hidden)paused=true;session.emit('visibility_changed',{hidden:document.hidden});sync();runtime?.save(false);}});
    window.addEventListener('resize',()=>{if(session?.policy().correctMap)drawTruth();});
    try{viewport=new V3Viewport.Viewport4D(canvas,{task:true});}catch(error){$('l6-start').disabled=true;$('l6-error').textContent='WebGLの初期化に失敗しました。'+error.message;}
    function payload(){return {...log.export(),manifest:C.clone(world.manifest),l6:session.result(),finalState:player.snapshot(),displaySettings:C.clone(settings),renderer:viewport.snapshot(),clock:{fixedStep:clock.step,droppedSeconds:clock.droppedSeconds}};}
    runtime=new V3Runtime.Runtime('l6',{
        capture:()=>session?V3Checkpoints.l6(session,{settings:C.clone(settings),userAids:C.clone(userAids),observers:viewport.observer.snapshot(),observationControls:outerControls.snapshot(),layout:taskLayout?.snapshot(),editor:editor.snapshot()?{...editor.snapshot(),selected:editor.selected,undoStack:editor.answer.undoStack,redoStack:editor.answer.redoStack,draft:Object.fromEntries(['x','y','z','w'].map(k=>[k,editor.$('map-'+k).value]))}:null,formDrafts:Object.fromEntries(['direction-form','location-form'].map(id=>[id,Object.fromEntries(C.AXES.map(k=>[k,$(id).elements[k].value]))])),spatialDrafts:spatial()?{direction:directionUI.snapshot(),location:locationUI.snapshot(),directionCursor,locationCursor}:null,paused,transition}):null,
        result:()=>session&&!active()?payload():null,suspend:()=>{paused=true;stop();sync();},disable:()=>{$('l6-start').disabled=true;},
        assign:trial=>{for(const [id,value]of [['l6-island',trial.island||'legacy'],['l6-mode',trial.mode],['l6-variant',trial.variant],['l6-style',trial.style]]){$(id).value=value;$(id).disabled=true;}$('l6-response').value=trial.responseVersion||V3Spatial.LEGACY;$('l6-response').disabled=true;$('l6-aid').value=trial.displayAid||'standard';$('l6-aid').disabled=true;taskOptions();$('l6-taskset').value=trial.taskSetId||'legacy-af';$('l6-taskset').disabled=true;},
        restore:data=>{const restored=V3Checkpoints.restoreL6(data);({world,player,log,session}=restored);const ui=restored.ui;userAids=aidsLocked()?{}:C.clone(ui.userAids||{});committedUserAids=C.clone(userAids);taskLayout?.restore(ui.layout);if(ui.spatialDrafts){directionUI.restore(ui.spatialDrafts.direction);locationUI.restore(ui.spatialDrafts.location);directionCursor=ui.spatialDrafts.directionCursor;locationCursor=ui.spatialDrafts.locationCursor;if(session.directionReference&&JSON.stringify(directionUI.model.reference)!==JSON.stringify(session.directionReference))throw Error('Direction reference changed');locationUI.setMap(session.policy().correctMap?world.manifest:null);}Object.assign(settings,ui.settings);$('l6-camera').value=settings.camera;displayAids();viewport.observer.restore(ui.observers);outerControls.restore(ui.observationControls);editor.setWorld(world.manifest,true);editor.setRestricted(true);if(ui.editor?.answer)editor.loadAnswer(ui.editor.answer);if(ui.editor?.view){editor.view=ui.editor.view;editor.$('map-view').value=ui.editor.view;}if(ui.editor?.selected)editor.selected=ui.editor.selected;if(ui.editor?.undoStack)editor.answer.undoStack=C.clone(ui.editor.undoStack);if(ui.editor?.redoStack)editor.answer.redoStack=C.clone(ui.editor.redoStack);if(ui.editor?.snap!=null)editor.$('map-snap').checked=ui.editor.snap;if(ui.editor?.layerFilter)editor.$('map-layer').value=ui.editor.layerFilter;editor.refresh();if(ui.editor?.draft)for(const k of ['x','y','z','w'])editor.$('map-'+k).value=ui.editor.draft[k];for(const [id,values]of Object.entries(ui.formDrafts||{}))for(const k of C.AXES)$(id).elements[k].value=values[k];paused=active();transition=false;stop();last=null;nextPose=player.time;if(session.phase==='localize'&&!session.locationReady)session.nextLocalization();if(active())session.emit('checkpoint_resumed',{offlineSeconds:restored.offlineSeconds,partialExtraMotionCancelled:true,taskLayoutVersion:V3TaskLayout.VERSION});sync();},
    });taskLayout=new V3TaskLayout.Layout('l6',runtime);runtime.readyPromise=runtime.ready();if(flow.active){flow.bindRuntime(runtime);await runtime.readyPromise;if(!runtime.blocked&&!runtime.saved&&!runtime.committed)runtime.startButton.click();}
    // Deliberately excludes coordinates, raw events, renderer rays and answer keys while active.
    window.getL6Diagnostics=()=>session?{...session.publicState(),paused,transition,simulationTime:player.time,focused,rendered:!!viewport.lastCamera,avatarVisible:viewport.lastCamera?.avatarVisible??false,aidsLocked:aidsLocked(),result:active()?null:session.result()}:null;
    function animate(now){
        const elapsed=last==null?0:(now-last)/1000;last=now;
        if(active()&&!paused&&!transition&&!document.hidden){clock.advance(elapsed,dt=>{if(session.policy().canWalk)player.step(dt,input(),!focused);else{player.time+=dt;player.restTime+=dt;player.velocity=C.vec();}});}else clock.reset();
        if(active()){
            const p=session.policy();applyEffectiveAids(p.far);
            const contact=$('l6-contact');
            if(contact.hidden===settings.contact)contact.hidden=!settings.contact;
            const contactText=(player.grounded?'● 接地':'○ 空中')+(player.contacts.some(c=>c.axis!=='y')?' / 壁に接触':'');
            if(settings.contact && contact.textContent!==contactText)contact.textContent=contactText;
            if((p.canWalk||p.canLook)&&!transition){try{viewport.render(world,player,settings,!paused&&(keys.size>0||Boolean(drag)||now<zoomUntil));const kind=viewport.observer.state.kind;$('l6-observer').value=['overview','front','walk'].includes(kind)?kind:'custom';if(player.time>=nextPose){nextPose=player.time+.2;session.emit('pose',{phase:session.phase,position:player.position,physicalDistance:player.distance,teleportDistance:player.teleportDistance,frame:player.frame.snapshot(),display:C.clone(settings),observation:viewport.observer.snapshot(),camera:viewport.snapshot().settings});}}catch(error){$('l6-error').textContent=error.message;paused=true;}}
        }
        requestAnimationFrame(animate);
    }
    requestAnimationFrame(animate);
})();
