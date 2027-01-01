(async function(){
    'use strict';
    const example=new URLSearchParams(location.search).get('example')==='position';
    const flow=await V3ParticipantBridge.prepare(example?'position-example':'battery');
    if(flow.blocked)return;
    if(example&&!flow.active){location.replace('participant.html');return;}
    const B=V3Battery,C=V3Contracts,R=V3Rotation,G=V3BatteryGeometry,$=id=>document.getElementById(id),pose=new R.ObjectPose();
    let spatialStimulus=null, zoomUntil=0;
    let runtime=null,taskLayout=null,spatialOffset=0,cameraControls=null,spatialCamera=new V3SpatialCamera.Camera();
    const inWorld=()=>!!item?.points&&session.condition.spatialDisplay==='world-2';
    const visual=()=>!!item?.points&&['visual-1','world-2'].includes(session.condition.spatialDisplay);
    const aidsLocked=()=>!!runtime?.trial;
    function defaultAids(worldMode=false){return {depthColor:false,outlines:true,faces:true,occlusion:true,monitor:worldMode,screenMode:'none',screenOpacity:0.16,clipImage:false,bodyAnchor:false,far:null};}
    const baseDisplaySettings=()=>session.condition.spatialDisplay==='world-2'?G.worldSpatialSettings(session.condition.mode):session.condition.spatialDisplay==='visual-1'?G.spatialSettings(session.condition.mode):G.settings(session.condition.mode);
    const displaySettings=()=>{
        const base=baseDisplaySettings();
        const far=aids.far!=null?Math.max(8,Math.min(60,Number(aids.far))):base.far;
        const fadeStart=aids.far!=null?Math.max(4,far*.8):base.fadeStart;
        return V3Display.validateSettings({
            ...base,
            depthColor:!!aids.depthColor,
            outlines:!!aids.outlines,
            faces:!!aids.faces,
            occlusion:!!aids.occlusion,
            bodyAnchor:inWorld()?!!aids.bodyAnchor:false,
            far,
            fadeStart,
            ...(base.mode==='projection'?{
                monitor:!!aids.monitor,
                screens:aids.screenMode!=='none',
                screenFocus:aids.screenMode==='front'?'front':'all',
                screenOpacity:Math.max(.02,Math.min(.6,Number(aids.screenOpacity))),
                clipImage:!!aids.clipImage
            }:{})
        });
    };
    let session=null,item=null,die=null,options=null,choice=null,locked=false,pending=false,dirty=false,seed='',views=[],renderers=[],rollLog=[],lastGrade=null,aids=defaultAids(),committedAids=defaultAids();
    const mainCanvasInit=$('battery-main'),overlayWrap=document.createElement('div');overlayWrap.className='battery-canvas-wrap';mainCanvasInit.before(overlayWrap);overlayWrap.append(mainCanvasInit);
    const overlay=document.createElement('div');overlay.id='battery-canvas-overlay';overlay.className='battery-canvas-overlay';overlay.setAttribute('aria-hidden','true');
    const statusPill=document.createElement('div');statusPill.id='battery-status-pill';statusPill.className='battery-status-pill';statusPill.hidden=true;
    const labelLayer=document.createElement('div');labelLayer.className='battery-label-layer';
    const wBadge=document.createElement('div');wBadge.id='battery-w-badge';wBadge.className='battery-w-badge';wBadge.hidden=true;
    overlay.append(statusPill,labelLayer,wBadge);overlayWrap.append(overlay);
    const L5_KINDS=['cells','roll-predict','roll-reproduce'];
    const L5_FACES=[['+X',C.vec(1,0,2,0),'#ff9aa8'],['-X',C.vec(-1,0,2,0),'#ff9aa8'],['+Y',C.vec(0,1,2,0),'#ffe484'],['-Y',C.vec(0,-1,2,0),'#ffe484'],['+Z',C.vec(0,0,3,0),'#7ce2f5'],['-Z',C.vec(0,0,1,0),'#7ce2f5']];
    function syncDisplayAids(){
        const host=$('battery-display-aids');if(!host)return;
        const show=!!session&&!session.ended&&!!item&&(!item.points||visual());
        host.hidden=!show;
        const lockedByTrial=aidsLocked();
        const dis=!show||locked||session?.pausedAt!=null||!!session?.ended||lockedByTrial;
        const summary=host.querySelector('summary');
        if(summary)summary.textContent=lockedByTrial?'見え方と補助（本課題では割付条件で固定）':'見え方と補助（表示設定）';
        const proj=session?.condition.mode==='projection';
        const projDis=dis||!proj;
        const worldMode=show&&inWorld();
        const currentFar=aids.far!=null?aids.far:(show?baseDisplaySettings().far:28);
        $('battery-depth-color').checked=!!aids.depthColor;$('battery-depth-color').disabled=dis;
        $('battery-outlines').checked=!!aids.outlines;$('battery-outlines').disabled=dis;
        $('battery-faces').checked=!!aids.faces;$('battery-faces').disabled=dis;
        $('battery-occlusion').checked=!!aids.occlusion;$('battery-occlusion').disabled=dis;
        $('battery-monitor-toggle').checked=proj&&!!aids.monitor;$('battery-monitor-toggle').disabled=projDis;
        $('battery-screen-mode').value=proj?aids.screenMode:'none';$('battery-screen-mode').disabled=projDis;
        $('battery-screen-opacity').value=String(aids.screenOpacity);$('battery-screen-opacity').disabled=projDis;
        $('battery-clip-image').checked=proj&&!!aids.clipImage;$('battery-clip-image').disabled=projDis;
        $('battery-body-anchor-label').hidden=!worldMode;
        $('battery-body-anchor').checked=worldMode&&!!aids.bodyAnchor;$('battery-body-anchor').disabled=dis||!worldMode;
        $('battery-view-distance').value=String(currentFar);$('battery-view-distance').disabled=dis;
        $('battery-distance-value').value=String(currentFar);
    }
    function updateStatusPill(){if(!session||session.ended||!item||!views.length){statusPill.hidden=true;return;}const modeText=session.condition.mode==='slice'?'スライス法':'投影法',paused=session.pausedAt!=null,controlText=paused?'停止中':inWorld()?(cameraControls?.drag?.outer?'外側観察':'身体操作'):'外側観察';const aidText=session.condition.mode==='projection'?(aids.screenMode==='six'?'6面影':aids.screenMode==='front'?'手前1面':aids.monitor?'参照箱':'スクリーンOFF'):'';statusPill.textContent=aidText?`${controlText} · ${modeText} · ${aidText}`:`${controlText} · ${modeText}`;statusPill.dataset.paused=String(paused);statusPill.hidden=false;}
    function updateOverlay(player,settings){
        updateStatusPill();
        const mainView=views[0]?.v;if(!mainView||!item){labelLayer.replaceChildren();wBadge.hidden=true;return;}
        const items=[];
        if(inWorld()){
            wBadge.hidden=true;
            const entries=[['A',item.points[0],'#74b4ff',.24],['B',item.points[1],'#ffb866',.24],['C',item.points[2],'#7ef296',.24],['O',C.vec(0,0,0,0),'#ffffff',.10],['+X',C.vec(4,0,0,0),'#ff859f',.13],['+Y',C.vec(0,4,0,0),'#ffe47a',.13],['+Z',C.vec(0,0,4,0),'#70e6f5',.13],['+W',C.vec(0,0,0,4),'#cfa3ff',.13]];
            for(const [text,point,color,half] of entries){
                if(example&&!['C','O','+X','+Y'].includes(text))continue;
                if(settings.mode==='slice'&&Math.abs(player.frame.local(point,player.position).n)>half+.04)continue;
                const proj=mainView.guidePosition(point,player,settings);
                if(!proj||!proj.visible||Math.abs(proj.x)>.96||Math.abs(proj.y)>.94)continue;
                items.push({text,x:50+proj.x*50,y:50-proj.y*50,color,face:false,back:false});
            }
        }else if(L5_KINDS.includes(item.kind)){
            const mat=die?B.flat(die.matrix):item.initial,d=new TesseractDie4D({matrix:B.nested(mat)});
            const sym=dir=>{const id=d.getCellAtDirection(dir);return id?item.labels[id-1]:'?';};
            if(settings.mode==='projection'){wBadge.textContent=`+W: ${sym('+W')}  /  −W: ${sym('-W')}`;wBadge.hidden=false;}else wBadge.hidden=true;
            const camPos=mainView.camera.position,faceCam=V3Display.makeCamera(player,settings,views[0].world),centerProj=V3Display.projectPoint(C.vec(0,0,2,0),faceCam,settings);
            for(const [dir,point,color] of L5_FACES){
                if(settings.mode==='slice'&&Math.abs(player.frame.local(point,player.position).n)>.55)continue;
                const proj=mainView.guidePosition(point,player,settings);
                if(!proj||!proj.visible||Math.abs(proj.x)>.96||Math.abs(proj.y)>.94)continue;
                let back=false;const p3=V3Display.projectPoint(point,faceCam,settings);
                if(p3&&centerProj){const nx=p3.x-centerProj.x,ny=p3.y-centerProj.y,nz=p3.z-centerProj.z,vx=camPos.x-p3.x,vy=camPos.y-p3.y,vz=camPos.z-p3.z;back=(nx*vx+ny*vy+nz*vz)<0;}
                items.push({text:sym(dir),x:50+proj.x*50,y:50-proj.y*50,color,face:true,back});
            }
        }else wBadge.hidden=true;
        labelLayer.replaceChildren(...items.map(it=>{const el=document.createElement('span');el.className='battery-3d-label'+(it.face?' is-face':'')+(it.back?' is-back':'');el.textContent=it.text;el.style.left=it.x.toFixed(2)+'%';el.style.top=it.y.toFixed(2)+'%';el.style.borderColor=it.color;el.style.color=it.color;return el;}));
    }
    for(const kind of B.KINDS){const o=document.createElement('option');o.value=kind;o.textContent=B.names[kind];$('battery-kind').append(o);}
    for(const plane of R.PLANES){const o=document.createElement('option');o.textContent=plane;$('battery-plane').append(o);}
    const labels=ids=>ids.map(id=>{const o=document.createElement('option');o.value=id;o.textContent=id;return o;});
    function safe(fn){try{fn();runtime?.save(false);$('battery-error').textContent='';}catch(e){$('battery-error').textContent=e.message;}}
    function record(type,data={}){if(runtime?.restoring)return;session?.record(type,{itemId:item?.id||null,...data});}
    function table(title,rows,collapsible=false){const heading=document.createElement('h3');heading.textContent=title;const tbl=document.createElement('table');for(const row of rows){const tr=document.createElement('tr');for(const cell of row){const td=document.createElement('td');td.textContent=cell;tr.append(td);}tbl.append(tr);}if(!collapsible){$('battery-reference').append(heading,tbl);return;}const d=document.createElement('details');d.className='reference-fold';const s=document.createElement('summary');s.textContent=title+'（必要な場合のみ開く）';d.append(s,tbl);d.addEventListener('toggle',()=>{if(d.open)record('reference_table_opened',{title,kind:item?.kind||null});});$('battery-reference').append(d);}
    function basis(matrix){return C.AXES.map((k,i)=>[k.toUpperCase(),...C.AXES.map((_,j)=>matrix[j*4+i].toFixed(3))]);}
    function cellRows(matrix){const d=new TesseractDie4D({matrix:B.nested(matrix)});return Array.from({length:8},(_,i)=>[item.labels[i],d.getDirectionOfCell(i+1)]);}
    function dispose(){cameraControls?.dispose();cameraControls=null;labelLayer.replaceChildren();wBadge.hidden=true;statusPill.hidden=true;for(const v of renderers){v.renderer.forceContextLoss();v.dispose();}for(const id of ['battery-main','battery-target']){const canvas=$(id);canvas.replaceWith(canvas.cloneNode(false));}renderers=[];views=[];}
    function addView(canvas,object,label){const v=new V3Viewport.Viewport4D(canvas,{task:true});canvas.addEventListener('webglcontextrestored',()=>{dirty=true;});v.observer.use(session.condition.mode);v.setObservationPreset('overview');const objects=['rotation','image'].includes(item.kind)?[G.object(item,item.initial),G.object(item,item.target),...(item.kind==='image'?G.choices(item,session.condition.mode).matrices.map(m=>G.object(item,m)):[])]:[object()];v.orbit=visual()?{kind:'overview',yaw:.55,pitch:.45,distance:8,target:[0,0,-2],fov:30,face:null}:G.observation(objects,session.condition.mode,item.offset||0);if(inWorld())v.setObservationPreset('walk');record('initial_observer',{label,state:v.observer.snapshot()});renderers.push(v);views.push({v,object,label,world:objectWorld(null)});return v;}
    function objectWorld(object){return {manifest:{version:B.VERSION,seed:item.id,landmarks:[]},solids:[],objectStimulus:object};}
    $('numeric-answer').addEventListener('change',e=>{if(session?.condition.measurement&&!locked&&session.pausedAt==null)record('numeric_changed',{field:e.target.name,value:e.target.value});});$('battery-choice').onchange=()=>{if(session?.condition.measurement&&!locked&&session.pausedAt==null)record('cell_choice_changed',{value:$('battery-choice').value});};
    function setNumeric(fields){$('numeric-answer').replaceChildren(...fields.map(([id,label])=>{const l=document.createElement('label');l.textContent=label;const input=document.createElement('input');input.name=id;input.type='number';input.step='any';input.required=true;input.value=inWorld()?'':'0';input.placeholder='推定値';if(inWorld()&&item.kind!=='position'){input.min='0';if(item.kind==='angle')input.max='180';}l.append(input);return l;}));}
    function chart(){
        const canvas=$('coordinate-chart'),ctx=canvas.getContext('2d'),w=Math.max(300,canvas.clientWidth),small=w<600,h=small?420:300;canvas.width=w*devicePixelRatio;canvas.height=h*devicePixelRatio;ctx.scale(devicePixelRatio,devicePixelRatio);ctx.fillStyle='#101d30';ctx.fillRect(0,0,w,h);
        const colors=['#80c2ff','#ffca8b','#a6e0ab'];['xy','xz','zw'].forEach((pair,i)=>{const ww=small?w:w/3,hh=small?140:h,x=small?0:i*ww,y=small?i*hh:0,s=Math.min((ww-50)/10,(hh-40)/10),ox=x+ww/2,oy=y+hh/2+10;ctx.font='12px sans-serif';ctx.fillStyle='#ddd';ctx.fillText(pair.toUpperCase(),x+8,y+16);for(let n=-4;n<=4;n++){ctx.strokeStyle=n===0?'#859bb4':'#2a3a51';ctx.beginPath();ctx.moveTo(ox+n*s,oy-4*s);ctx.lineTo(ox+n*s,oy+4*s);ctx.moveTo(ox-4*s,oy+n*s);ctx.lineTo(ox+4*s,oy+n*s);ctx.stroke();ctx.fillStyle='#9bb0c8';ctx.fillText(n,ox+n*s-3,oy+4*s+15);ctx.fillText(n,ox-4*s-18,oy-n*s+4);}item.points.forEach((p,j)=>{const px=ox+p[pair[0]]*s,py=oy-p[pair[1]]*s;ctx.fillStyle=colors[j];ctx.beginPath();ctx.arc(px,py,5,0,Math.PI*2);ctx.fill();ctx.fillText('ABC'[j],px+7,py-7-j*2);});ctx.fillStyle='#ddd';ctx.fillText(pair[0].toUpperCase()+'→ '+pair[1].toUpperCase()+'↑',x+ww-70,y+16);});
    }
    function load(){
        dispose();item=session.current();if(!item){finish();return;}record('item_started',{taskLayoutVersion:V3TaskLayout.VERSION,id:item.id,familyId:item.familyId,kind:item.kind,mode:session.condition.mode,offset:item.offset||0});spatialOffset=0;spatialStimulus=inWorld()?G.worldSpatialObject(item):null;if(example)spatialStimulus.boxes=spatialStimulus.boxes.filter(box=>box.id!=='point-A'&&box.id!=='point-B');spatialCamera.reset();choice=null;locked=false;pending=false;options=null;rollLog=[];lastGrade=null;pose.reset();if(item.initial)pose.matrix=item.initial.slice();die=item.kind.startsWith('roll')?B.dieFor(item):null;
        taskLayout?.battery(session,item);$('battery-task').hidden=false;$('battery-progress').textContent=`${session.condition.split==='practice'?'練習':'評価候補'} · ${session.index+1} / ${session.items.length} · ${session.condition.measurement?.domain==='reference'?'共通座標図（方式比較対象外）':session.condition.mode==='slice'?'スライス':'投影'}`;$('battery-title').textContent=B.names[item.kind];$('battery-reference').replaceChildren();$('battery-feedback').textContent='';$('battery-next').hidden=true;
        $('coordinate-chart').hidden=!item.points||visual();$('geometry-views').hidden=!!item.points&&!visual();$('spatial-controls').hidden=!visual()||inWorld();$('spatial-camera-controls').hidden=!inWorld();$('spatial-offset-label').hidden=session.condition.mode!=='slice';$('spatial-offset').value='0';$('spatial-offset-value').textContent='0.0';$('target-view').hidden=item.kind!=='rotation';$('candidate-views').hidden=item.kind!=='image';$('candidate-views').replaceChildren();$('choice-label').hidden=!['cells','fold','roll-predict'].includes(item.kind);$('battery-choice').replaceChildren(...labels(B.LABELS));const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='胞の記号を選択';placeholder.disabled=true;placeholder.selected=true;$('battery-choice').prepend(placeholder);$('battery-choice').required=!$('choice-label').hidden;$('rotation-controls').hidden=item.kind!=='rotation';$('roll-controls').hidden=item.kind!=='roll-reproduce';$('observation-controls').hidden=inWorld()||!!item.points&&!visual()||item.kind==='image';setNumeric([]);
        const instructions={position:'点Cのworld座標XYZWを答えてください。各図の1目盛は1単位です。',distance:'点AとBの4D距離を答えてください。XY・XZ・ZWを合わせて全成分を確認できます。',angle:'点Bを頂点とするA–B–Cの4D角度を度数で答えてください。',rotation:'目標の4D姿勢を再現してください。色付きの形状と4軸の方向表が基準です。形が同じ断面に見えるだけでは一致としません。',image:session.condition.mode==='projection'?'初期姿勢に下記の世界基準回転を順に加えた後、同じ観察条件で見える投影像を1つ選んでください。':'初期姿勢に下記の世界基準回転を順に加えた後、同じ断面位置・観察条件で見える断面像を1つ選んでください。',cells:'3D/4D表示を見て、指定した胞に隣接しない反対側の胞を選んでください。',fold:'3D展開図を4Dへ折り畳んだとき、指定した胞の反対側になる胞を選んでください。図の線は貼り合わせる接続です。','roll-predict':'初期の胞配置から、指定の順に転がした後の接地胞（−Y）を予測してください。','roll-reproduce':'目標の位置と全8胞の方向を再現してください。Yを上とし、±X/±Z/±Wへ1単位転がします。操作列は自由です。'};
        $('battery-instruction').textContent=instructions[item.kind];
        if(item.points){setNumeric(item.kind==='position'?C.AXES.map(k=>[k,k.toUpperCase()]):[['value',item.kind==='angle'?'角度（0〜180度）':'距離（目盛1＝1単位）']]);if(visual()){addView($('battery-main'),()=>inWorld()?spatialStimulus:G.spatialObject(item,pose.matrix),'spatial');$('battery-instruction').textContent=({position:'緑の点Cの位置を、元のXYZWの軸目盛を手掛かりに推定してください。',distance:'青の点Aと橙の点Bの4D距離を推定してください。',angle:'橙の点Bを頂点とする、青A–橙B–緑Cの4D角度を推定してください。'})[item.kind]+(inWorld()?' 4D世界内を移動して観察してください。対象の位置は固定されています。箱の中心を点として判断します。表示の見かけではなく元の4D空間で答えます。分からない場合は「未回答で次へ」を使えます。':' 画面上の長さや角度ではなく、観察を動かして元の4D空間の関係を考えます。');table('対象と軸の目印',[['A：青','B：橙','C：緑'],['X：桃色','Y：黄色','Z：水色','W：紫'],['白：原点','軸の点は1単位間隔','大きい軸端は +4']]);}else requestAnimationFrame(chart);}
        else if(['rotation','image'].includes(item.kind)){
            addView($('battery-main'),()=>G.object(item,pose.matrix),'answer');
            if(item.kind==='rotation'){addView($('battery-target'),()=>G.object(item,item.target),'target');table('目標の各軸が向く方向（列は X / Y / Z / W）',basis(item.target));}
            else{options=G.choices(item,session.condition.mode);record('image_options',{version:options.version,mode:options.mode,matrices:options.matrices,signatures:options.signatures,correctIndex:options.correctIndex});table('適用する回転の順序',item.operations.map((o,i)=>[i+1,o.plane,o.degrees+'°']));table('初期の4軸方向（X / Y / Z / W）',basis(item.initial),true);options.matrices.forEach((matrix,i)=>{const host=document.createElement('div'),button=document.createElement('button'),canvas=document.createElement('canvas');button.type='button';button.textContent='候補 '+(i+1);host.append(canvas,button);$('candidate-views').append(host);addView(canvas,()=>G.object(item,matrix),'candidate-'+i);button.onclick=()=>{if(locked||session?.pausedAt!=null)return;choice=i;for(const node of $('candidate-views').children)node.classList.toggle('selected',node===host);record('image_selected',{index:i});};});}
        }else if(item.kind==='fold'){
            table('展開図の3D位置と接続',item.net.map((n,i)=>[n.label,n.p.join(', '),n.parent==null?'中心':item.net[n.parent].label+' と接続']));const net={version:V3ObjectGeometry.VERSION,id:'net',matrix:R.identity(),pivot:C.vec(0,0,2,0),boxes:item.net.map((n,i)=>({id:'net-'+i,color:['#8ec9ff','#ffca8b','#a6e0ab'][i%3],min:C.vec(n.p[0]*.65-.28,n.p[1]*.65-.28,n.p[2]*.65-.28,-.28),max:C.vec(n.p[0]*.65+.28,n.p[1]*.65+.28,n.p[2]*.65+.28,.28)}))};addView($('battery-main'),()=>net,'net');$('battery-instruction').textContent+=` 指定胞：${item.net[item.query].label}。`;
        }else{
            table('初期の胞配置',cellRows(item.initial),item.kind==='cells');
            if(item.kind==='cells')$('battery-instruction').textContent+=` 指定胞：${item.labels[item.query-1]}。`;
            if(item.kind==='roll-predict')table('転がす順序',item.sequence.map((d,i)=>[i+1,d]));
            if(item.kind==='roll-reproduce'){table('目標の胞配置',cellRows(item.target.matrix));table('目標のworld位置',[C.AXES.map(k=>k.toUpperCase()),C.AXES.map(k=>item.target.position[k])]);}
            addView($('battery-main'),()=>V3ObjectGeometry.stimulus('tesseract',die?B.flat(die.matrix):item.initial,C.vec(0,0,2,0)),'die');
        }
        if(example){
            $('main-view-label').textContent='色付きの目盛と緑の目印';
            $('battery-progress').textContent='採点前の見本';
            $('battery-title').textContent='緑の目印Cの位置を読む';
            $('battery-instruction').textContent='白いOから目盛を数えます。色付きの軸は1目盛が1単位です。画面をクリックし、練習と同じように見回したり、Q/Eで追加方向へ動いたりして、目印Cの見え方を確かめてください。目印は同じ位置にあります。'+(session.condition.mode==='slice'?'断面から外れると目印が消えます。反対に動くと同じ目印が見えます。':'');
            $('battery-reference').replaceChildren();
            const heading=document.createElement('h3'),steps=document.createElement('ul');
            heading.textContent='軸と目盛を読む';
            for(const text of ['O（白）を基準にします。ここでは4つの値がすべて0です。','X（桃色）は、Oからプラスへ2目盛です。','Y（黄色）・Z（水色）・W（紫）は、Oと同じ値です。']){
                const line=document.createElement('li');
                line.textContent=text;
                steps.append(line);
            }
            $('battery-reference').append(heading,steps);
            $('battery-submit').textContent='見本の答えを確認する';
            $('battery-skip').hidden=true;
        }
        if(inWorld()){cameraControls=new V3SpatialCameraControls.Controls($('battery-main'),$('spatial-camera-controls'),spatialCamera,()=>!locked&&session.pausedAt==null,(type,data)=>{if(type)record(type,data);if(type==='outer_observation_zoom')zoomUntil=performance.now()+150;dirty=true;},renderers[0]);record('camera_initial',{...spatialCamera.snapshot(),interactionVersion:'shared-observation-2'});}
        for(const e of $('battery-answer').elements)e.disabled=false;$('battery-abort').disabled=example;syncDisplayAids();if(example)$('battery-display-aids').hidden=true;updateCurrent();dirty=true;
    }
    function updateCurrent(){if(item.kind==='rotation'){const old=$('current-basis');old?.remove();const pre=document.createElement('pre');pre.id='current-basis';pre.textContent='現在の4軸方向\n'+basis(pose.matrix).map(r=>r.join(' ')).join('\n');$('battery-reference').append(pre);}if(die){const old=$('current-die');old?.remove();const pre=document.createElement('pre');pre.id='current-die';pre.textContent='現在位置 '+JSON.stringify(die.position)+'\n'+cellRows(B.flat(die.matrix)).map(r=>r.join(' ')).join('\n');if(item.kind==='roll-reproduce')$('battery-reference').append(pre);}dirty=true;}
    for(const dir of B.DIRS){const b=document.createElement('button');b.type='button';b.textContent=dir;b.dataset.roll=dir;b.onclick=()=>safe(()=>{if(locked||session?.pausedAt!=null||!die)return;die.roll(dir);rollLog.push(dir);record('rolled',{direction:dir,position:die.position,matrix:B.flat(die.matrix)});updateCurrent();});$('roll-controls').append(b);}
    const undo=document.createElement('button');undo.type='button';undo.textContent='転がしを戻す';undo.id='battery-roll-undo';undo.onclick=()=>{if(!locked&&session?.pausedAt==null&&die?.undo()){rollLog.pop();record('roll_undo');updateCurrent();}};$('roll-controls').append(undo);
    function rotate(sign){if(locked||session?.pausedAt!=null)return;pose.rotate($('battery-plane').value,Number($('battery-angle').value)*sign);record('rotated',pose.snapshot());updateCurrent();}
    $('battery-plus').onclick=()=>safe(()=>rotate(1));$('battery-minus').onclick=()=>safe(()=>rotate(-1));$('battery-pose-undo').onclick=()=>{if(!locked&&session?.pausedAt==null&&pose.undo()){record('rotation_undo');updateCurrent();}};
    function answer(){if(item.kind==='position')return Object.fromEntries(C.AXES.map(k=>[k,Number($('battery-answer').elements[k].value)]));if(['distance','angle'].includes(item.kind))return Number($('battery-answer').elements.value.value);if(item.kind==='rotation')return pose.matrix.slice();if(item.kind==='roll-reproduce')return {matrix:B.flat(die.matrix),position:{...die.position},operations:[...rollLog]};if(item.kind==='image'){if(choice==null)throw Error('候補を選んでください。');return choice;}return $('battery-choice').value;}
    function submitExample(){
        cameraControls?.release();
        if(locked)return;
        const grade=B.grade(item,answer());
        $('battery-feedback').textContent=grade.correct
            ?'読み取れました。次の課題でも、目印を見比べて元の空間での位置を答えます。'
            :'桃色のXを2、黄色のY・水色のZ・紫のWを0として入力してみましょう。';
        if(!grade.correct)return;
        locked=true;
        for(const e of $('battery-answer').elements)e.disabled=true;
        $('battery-next').textContent='見本を終えて次へ';
        $('battery-next').hidden=false;
    }
    function submit(skip=false){cameraControls?.release();if(locked||session?.pausedAt!=null||!session?.current())return;const a=skip?null:answer(),evaluation=item.kind==='image'?{answered:!skip,correct:skip?null:choice===options.correctIndex,mode:session.condition.mode,imageMetric:'distinct-colored-world-image'}:null;lastGrade=session.submit(a,evaluation);locked=true;for(const e of $('battery-answer').elements)e.disabled=true;syncDisplayAids();if(lastGrade){$('battery-feedback').textContent=lastGrade.answered?(lastGrade.correct?'一致しました。':'今回は一致していません。')+' '+JSON.stringify(lastGrade):'未回答として保存しました。';}if(lastGrade){const truth=item.kind==='image'?'候補 '+(options.correctIndex+1):JSON.stringify(B.expected(item));$('battery-feedback').textContent+=' 正解：'+truth;}else $('battery-feedback').textContent='回答を記録しました。評価は系列の終了後に表示します。';if(flow.active)$('battery-feedback').textContent='回答を記録しました。';pending=true;$('battery-next').hidden=false;$('battery-next').textContent=session.ended?(flow.active?'課題を終了':'結果へ'):'次の問題へ';}
    $('battery-answer').onsubmit=e=>{e.preventDefault();safe(()=>example?submitExample():submit());};
    $('battery-skip').onclick=()=>safe(()=>submit(true));
    $('battery-next').onclick=async()=>{
        if(!example){safe(()=>{if(pending&&session?.pausedAt==null)load();});return;}
        if(!locked||$('battery-next').disabled)return;
        $('battery-next').disabled=true;
        flow.button.disabled=true;
        try{await flow.finishPositionExample();}
        catch(e){$('battery-error').textContent=e.message;$('battery-next').disabled=false;flow.button.disabled=false;}
    };
    $('battery-start').onclick=()=>safe(()=>{seed=runtime?.trial?.seed||$('battery-seed').value.trim();const pool=B.makePool(seed);session=new B.Session(pool,{kind:runtime?.trial?.kind||$('battery-kind').value,split:runtime?.trial?.split||$('battery-split').value,mode:runtime?.trial?.mode||$('battery-mode').value,count:runtime?.trial?.count||Number($('battery-count').value),offset:runtime?.trial?.offset||0,spatialDisplay:runtime?.trial?(runtime.trial.measurement?.spatialDisplay||'reference-1'):'world-2',...(runtime?.trial?.measurement?{measurement:runtime.trial.measurement}:{})});aids=defaultAids(session.condition.spatialDisplay==='world-2');committedAids={...aids};$('battery-setup').hidden=true;load();});
    function finish(){taskLayout?.battery(session,item);dispose();$('battery-task').hidden=true;$('battery-results').hidden=false;$('battery-abort').disabled=true;const result=session.result(),host=$('battery-summary');host.replaceChildren();for(const row of result.rows){const p=document.createElement('p');p.textContent=`${row.id}：${row.evaluation.answered?(row.evaluation.correct?'一致':'不一致'):'未回答'} · ${JSON.stringify(row.evaluation)}`;host.append(p);}const p=document.createElement('p');p.textContent=`未実施 ${result.missingIds.length} 問。共通課題と方式別の像予測は別集計です。能力の総合点は作りません。`;host.append(p);}
    $('battery-abort').onclick=()=>safe(()=>{session?.abort();finish();});
    $('battery-export').onclick=()=>safe(()=>{const data={...session.result(),seed,renderVersion:V3ObjectGeometry.VERSION,displaySettings:displaySettings()},url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='experiment3-battery.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
    $('battery-observer').onchange=()=>{if(locked||session?.pausedAt!=null)return;for(const v of renderers){v.setObservationPreset($('battery-observer').value);if(visual()&&$('battery-observer').value!=='walk')v.orbit={...v.orbit,distance:8,target:[0,0,-2],fov:30};}record('observer_changed',{preset:$('battery-observer').value});dirty=true;};
    function setAid(field,value,commit=true){if(!session||session.ended||locked||session.pausedAt!=null||aidsLocked()){syncDisplayAids();return;}const prev=aids[field];const changed=prev!==value;aids[field]=value;try{displaySettings();}catch(e){aids[field]=prev;syncDisplayAids();return;}syncDisplayAids();updateStatusPill();if(changed)dirty=true;if(commit&&committedAids[field]!==value){committedAids[field]=value;record('display_aid_changed',{field,value,aids:{...aids}});runtime?.save(false);}}
    for(const [id,field]of [['battery-depth-color','depthColor'],['battery-outlines','outlines'],['battery-faces','faces'],['battery-occlusion','occlusion'],['battery-monitor-toggle','monitor'],['battery-clip-image','clipImage'],['battery-body-anchor','bodyAnchor']])$(id).onchange=()=>setAid(field,$(id).checked,true);
    $('battery-screen-mode').onchange=()=>setAid('screenMode',$('battery-screen-mode').value,true);
    $('battery-screen-opacity').oninput=()=>setAid('screenOpacity',Number($('battery-screen-opacity').value),false);
    $('battery-screen-opacity').onchange=()=>setAid('screenOpacity',Number($('battery-screen-opacity').value),true);
    const applyDistance=commit=>{const far=Number($('battery-view-distance').value);$('battery-distance-value').value=String(far);setAid('far',far,commit);};
    $('battery-view-distance').oninput=()=>applyDistance(false);$('battery-view-distance').onchange=()=>applyDistance(true);
    for(const [id,delta]of [['battery-zoom-in',-140],['battery-zoom-out',140]])$(id).onclick=()=>{if(locked||session?.pausedAt!=null)return;for(const v of renderers)v.zoomDisplay(delta);record('zoom',{delta});dirty=true;};
    const canObserve=()=>visual()&&!locked&&session.pausedAt==null;
    for(const plane of R.PLANES){const o=document.createElement('option');o.value=plane;o.textContent=plane.toUpperCase();$('spatial-plane').append(o);}$('spatial-plane').value='XW';
    for(const [id,sign]of [['spatial-minus',-1],['spatial-plus',1]])$(id).onclick=()=>{if(!canObserve())return;pose.rotate($('spatial-plane').value,15*sign);record('spatial_observation_rotation',pose.snapshot());dirty=true;};
    $('spatial-reset').onclick=()=>{if(!canObserve())return;pose.reset();spatialOffset=0;$('spatial-offset').value='0';$('spatial-offset-value').textContent='0.0';record('spatial_observation_reset');dirty=true;};
    $('spatial-offset').oninput=()=>{if(!canObserve()){ $('spatial-offset').value=String(spatialOffset);return;}spatialOffset=Number($('spatial-offset').value);$('spatial-offset-value').textContent=spatialOffset.toFixed(1);record('spatial_slice_changed',{offset:spatialOffset});dirty=true;};
    window.addEventListener('resize',()=>{if(item?.points&&!visual())chart();dirty=true;});
    function pause(reason='manual'){cameraControls?.release();if(!session||session.ended)return;session.pause(reason);taskLayout?.battery(session,item);for(const e of $('battery-answer').elements)e.disabled=true;syncDisplayAids();$('battery-feedback').textContent='停止中です。上の一時停止／再開ボタンで再開してください。';updateStatusPill();}
    if(example){
        document.body.classList.add('assessment-page','position-example');
        $('battery-setup').hidden=true;
        $('battery-abort').hidden=true;
        $('task-help').hidden=true;
        flow.button.textContent='入口に戻る';
        document.querySelector('header h1').textContent='位置の見本';
        flow.status.textContent='採点用の課題は練習のあとに始まります。途中で戻った場合は、この見本から再開できます。';
        const demonstration={
            id:'position-guide-example',familyId:'position-guide-example',version:B.VERSION,
            kind:'position',split:'practice',methodSpecific:false,
            points:[C.vec(),C.vec(),C.vec(2,0,0,0)]
        };
        session=new B.Session([demonstration],{kind:'position',split:'practice',mode:flow.state.mode,count:1,spatialDisplay:'world-2'});
        aids=defaultAids(true);
        load();
    }else{
    runtime=attachBatteryRuntime({
        pause,togglePause:()=>{if(!session||session.ended)return;if(session.pausedAt==null)pause();else{session.resume();taskLayout?.battery(session,item);for(const e of $('battery-answer').elements)e.disabled=locked;syncDisplayAids();$('battery-feedback').textContent='再開しました。';updateStatusPill();}runtime.save(false);},
        capture:()=>session?V3Checkpoints.battery(session,{layout:taskLayout?.snapshot(),aids:C.clone(aids),spatialOffset,spatialCamera:session.condition.spatialDisplay==='world-2'?spatialCamera.snapshot():null,pending,locked,itemId:item?.id,pose:{...pose.snapshot(),undoStack:pose.undoStack,redoStack:pose.redoStack},rollLog,choice,numeric:Object.fromEntries([...$('numeric-answer').querySelectorAll('input')].map(e=>[e.name,e.value])),cellChoice:$('battery-choice').value,observers:renderers.map(v=>v.observer.snapshot())},seed):null,
        result:()=>session?.ended?{...session.result(),seed,renderVersion:V3ObjectGeometry.VERSION,displaySettings:displaySettings()}:null,
        restore:data=>{const restored=V3Checkpoints.restoreBattery(data);session=restored.session;seed=restored.seed;const ui=restored.ui;const baseAids=defaultAids(session.condition.spatialDisplay==='world-2');aids=!aidsLocked()&&ui.aids?{...baseAids,...C.clone(ui.aids)}:baseAids;committedAids={...aids};taskLayout?.restore(ui.layout);$('battery-setup').hidden=true;$('battery-results').hidden=true;if(session.ended){finish();return;}load();if(!ui.pending){if(item.id!==ui.itemId)throw Error('編集対象の問題が一致しません。');if(inWorld()){spatialCamera.restore(ui.spatialCamera);cameraControls?.refresh();}spatialOffset=ui.spatialOffset||0;$('spatial-offset').value=String(spatialOffset);$('spatial-offset-value').textContent=spatialOffset.toFixed(1);pose.matrix=ui.pose.matrix.slice();pose.operations=C.clone(ui.pose.operations);pose.undoStack=C.clone(ui.pose.undoStack||[]);pose.redoStack=C.clone(ui.pose.redoStack||[]);if(die){for(const dir of ui.rollLog)die.roll(dir);rollLog=ui.rollLog.slice();}choice=ui.choice;for(const [name,value]of Object.entries(ui.numeric))if($('battery-answer').elements[name])$('battery-answer').elements[name].value=value;$('battery-choice').value=ui.cellChoice;ui.observers.forEach((state,i)=>renderers[i]?.observer.restore(state));if(choice!=null)$('candidate-views').children[choice]?.classList.add('selected');updateCurrent();}session.record('checkpoint_resumed',{offlineSeconds:restored.offlineSeconds,taskLayoutVersion:V3TaskLayout.VERSION});pause('checkpoint-resume');dirty=true;},
    });
    taskLayout=new V3TaskLayout.Layout('battery',runtime);if(flow.active){flow.bindRuntime(runtime);await runtime.readyPromise;if(!runtime.blocked&&!runtime.saved&&!runtime.committed)runtime.startButton.click();}
    }
    window.addEventListener('blur',()=>{cameraControls?.release();if(session&&!session.ended)record('window_focus_lost',{hidden:document.hidden});});window.addEventListener('focus',()=>{if(session&&!session.ended)record('window_focus_returned');});document.addEventListener('visibilitychange',()=>{if(document.hidden&&runtime){pause('hidden');runtime.save(false);}});
    window.getBatteryDiagnostics=()=>session?{version:B.VERSION,kind:session.condition.kind,split:session.condition.split,index:session.index,count:session.items.length,ended:session.ended,paused:session.pausedAt!=null,locked,aidsLocked:aidsLocked(),displaySettings:item&&!session.ended?displaySettings():null,avatarVisible:renderers[0]?.lastCamera?.avatarVisible??false,result:session.ended?session.result():null,spatialDisplay:session.condition.spatialDisplay,spatialOffset,outerObservation:renderers[0]?.observer.snapshot()||null,spatialCamera:inWorld()?spatialCamera.snapshot():null,viewCount:views.length,rendered:views.every(v=>!!v.v.lastCamera)}:null;
    let lastFrame=null;
    let wasMoving = false;
    function animate(now) {
        const dt = lastFrame == null ? 0 : (now - lastFrame) / 1000;
        lastFrame = now;
        const stepped = cameraControls?.step(dt);
        const moving = Boolean(stepped || cameraControls?.drag || now < zoomUntil);
        if (stepped || moving !== wasMoving) dirty = true;
        wasMoving = moving;
        if (dirty && item && renderers.length) {
            try {
                const settings = displaySettings();
                const player = inWorld() ? spatialCamera : visual() ? G.spatialPlayer(spatialOffset) : G.player(item.offset || 0);
                for (const view of views) view.v.render(Object.assign(view.world,{objectStimulus:view.object()}),player,settings,moving);
                cameraControls?.refresh();
                updateOverlay(player,settings);
                dirty = false;
            } catch (e) {
                $('battery-error').textContent = e.message;
            }
        }
        requestAnimationFrame(animate);
    }
    requestAnimationFrame(animate);
})();
