(async function () {
    'use strict';
    const flow=await V3ParticipantBridge.prepare('tutorial');if(flow.blocked)return;
    const C = window.V3Contracts, { FixedClock } = window.V3Frame;
    const canvas = document.getElementById('world'), mapCanvas = document.getElementById('diagnostic'), ctx = mapCanvas.getContext('2d');
    const $ = id => document.getElementById(id), clock = new FixedClock(), keys = new Set();
    let world, player, log, paused = false, focused = false, dragging = false, dragMode = 'player', dragButton=0, dragMotion=0, lastTime = null, viewWidth = 0, viewHeight = 0, statusTime = 0, nextCameraSample = 0;
    const display = { ...window.V3Display.DEFAULTS }; let viewport = null, renderFailed = false;
    const movement = { variant: 'A', style: 'discrete', display: 'projection' }, comparison = new window.V3Comparison.ComparisonSession();
    let tutorial, tutorialStorageError='', sandboxBeforeTutorial=null, tutorialQuizKey=''; const tutorialArchives=[];
    try { if(flow.active)tutorial=new V3Tutorial.Tutorial(flow.training.tutorial);else { const raw=localStorage.getItem(window.V3Tutorial.STORAGE_KEY); tutorial=new window.V3Tutorial.Tutorial(raw?JSON.parse(raw):null); } }
    catch(error){ tutorial=new window.V3Tutorial.Tutorial(); tutorialStorageError='保存した練習を復元できませんでした。共通操作から始められます。'; }
    try { viewport = new window.V3Viewport.Viewport4D(canvas); }
    catch (error) { display.mode = 'diagnostic'; $('render-error').hidden = false; $('render-error').textContent = 'WebGLを初期化できませんでした。確認図で操作できます。'; }
    const mapEditor=new window.V3MapEditor.MapEditor($('map-workspace'),(type,data)=>player?.emit(type,data));
    const dialog = $('help-dialog');
    const compassHost=document.createElement('section');compassHost.id='training-compass';const compass=new V3BodyCompass.Compass(compassHost);$('tutorial-guide-host').append(compassHost);
    const guide=new V3TutorialGuide.Guide($('tutorial-panel'),()=>player?.emit('tutorial_demo_played',{version:V3TutorialGuide.VERSION,step:tutorial.preparation().id,practice:true}));
    const statusHud=document.createElement('div');statusHud.className='v3-status-hud';statusHud.setAttribute('aria-hidden','true');$('canvas-shell').append(statusHud);let lastStatusKey='';
    function updateStatusHud(){
        const isPaused=paused||dialog.open||document.hidden;
        const inter=isPaused?['v3-pill--paused','停止中']:outerControls?.target==='outer'?['v3-pill--outer','外側観察']:['v3-pill--body','身体操作'];
        const mode=display.mode==='slice'?['v3-pill--slice','スライス法']:['v3-pill--projection','投影法'];
        const eye=display.camera==='tps'?'後方追従':'身体基準';
        const aid=display.mode==='projection'?(display.screens?(display.screenFocus==='front'?'手前1面':'6面影'):display.monitor?'参照箱':'スクリーンOFF'):'';
        const key=`${inter[0]}|${mode[0]}|${eye}|${aid}|${display.mode}`;
        if(key===lastStatusKey)return;lastStatusKey=key;
        statusHud.hidden=display.mode==='diagnostic';
        statusHud.innerHTML=`<span class="v3-pill ${inter[0]}">${inter[1]}</span><span class="v3-pill ${mode[0]}">${mode[1]}</span><span class="v3-pill v3-pill--eye">${eye}</span>`+(aid?`<span class="v3-pill v3-pill--eye">${aid}</span>`:'');
    }
    function populateLandmarks() {
        mapEditor.setWorld(world.manifest);
        $('landmarks').replaceChildren(...world.manifest.landmarks.map(l=>{const li=document.createElement('li');li.dataset.landmark=l.id;const dot=document.createElement('span');dot.className='marker-dot';dot.style.background=l.color;const name=document.createElement('span');name.textContent=l.name;const state=document.createElement('small');state.textContent='未訪問';li.append(dot,name,state);return li;}));
    }
    function create(seed, practiceManifest=null, kind='sandbox') {
        const manifest = practiceManifest || ($('island-size').value==='medium'?window.V3Medium.makeIsland(seed):window.V3World.makeSmallIsland(seed));
        if(kind!=='tutorial')mapEditor.setWorld(manifest,true);
        world = new window.V3World.BoxWorld4D(manifest); log = new window.V3Telemetry.EventLog(manifest, { ...C.defaultCondition(), display: display.mode, movement: window.V3Movement.resolveMode(movement.variant, movement.display), aids: { contact: display.contact } });
        log.metadata.initialDisplaySettings = C.clone(display);
        log.metadata.initialRenderProfile=window.V3Viewport.profileFor(display.mode);
        log.metadata.sessionKind=kind;
        player = new window.V3Player.Player4D(world, log); keys.clear(); clock.reset(); clock.droppedSeconds = 0; lastTime = null;
        player.setMovementCondition(movement.variant, movement.display, movement.style); log.metadata.initialMovementCondition = player.policy.snapshot();
        populateLandmarks();
        $('visit-feedback').textContent = '目印に近づいてから確認してください。'; statusTime = 0; nextCameraSample = 0;
        if (viewport) { viewport.lastKey = ''; viewport.resetObservations(); renderFailed = false; } syncDisplayUI();log.metadata.initialObservation=viewport?.observer.snapshot();log.metadata.initialStateContract=window.V3Rotation.stateContract(player,display,window.V3Display.makeCamera(player,display,world),viewport?.observer.snapshot()); updateHUD();
    }
    function blocked() { return paused || !focused || dialog.open || document.hidden; }
    function focusWorld(target = canvas) { if (!paused && !dialog.open) { target.focus(); focused = true; updateStatusHud(); } }
    function suspend() { observeComparison(); focused = false; dragging = false; keys.clear(); player?.policy.cancel(player, 'focus-lost'); clock.reset(); observeComparison(); updateStatusHud(); }
    function observeComparison() { comparison.observe(blocked(), { contact: display.contact, depthColor: display.depthColor, monitor:display.mode==='projection'&&display.monitor,screens:display.mode==='projection'&&display.screens,sections:display.mode==='slice'&&display.sections,orbitCoupling:display.orbitCoupling,diagnostic: display.mode === 'diagnostic' || $('diagnostic-panel').open }, performance.now()); }
    function saveTutorial() { if(flow.active){flow.saveTutorial(tutorial.save());return;}try {localStorage.setItem(window.V3Tutorial.STORAGE_KEY,JSON.stringify(tutorial.save()));tutorialStorageError='';}catch(error){tutorialStorageError='ブラウザへ進捗を保存できません。閉じる前にJSONを保存してください。';} }
    function applyTutorialLesson(def) {
        suspend();outerControls.restore(null);player.policy.cancel(player,'tutorial-placement');
        if(player.penetrating(def.start)||!world.supported(def.start))throw Error('Unsafe tutorial checkpoint');
        const from={...player.position};player.teleportDistance+=C.distance(from,def.start);player.position={...def.start};player.velocity=C.vec();player.frame.reset();player.frame.pitch=-.12;
        player.grounded=true;player.stableTime=0;player.restTime=0;player.invalidTime=0;player.airStallTime=0;player.previousJump=false;player.recentFalls=[];player.lastSafe={...def.start};player.checkpoint={...def.start};player.contacts=[];player.visited.clear();
        const before=C.clone(display);Object.assign(display,{mode:tutorial.profile.mode,camera:'fps',contact:true,depthColor:false,outlines:true,faces:true,occlusion:true,outlineXray:!['normal-aids','slice-surface','projection-screens','observation-controls','body-controls','outer-drag','compass'].includes(def.id),tutorialLandmarkBonus:def.id==='normal-aids'?0:2,monitor:tutorial.profile.mode==='projection'&&['projection-screens','observation-controls','outer-drag'].includes(def.id),trainingVisibleLandmarks:['walk','jump','fall'].includes(def.id)?[]:['extra','projection-scale','projection-clip','slice-appear','policy-check'].includes(def.id)?['w-site']:def.id==='confirm'?['home']:def.id==='slice-rotate'?['x-site']:null,screens:def.id==='projection-screens',sections:false,trainingVisibility:def.id!=='normal-aids',screenOpacity:.16,monitorHalf:[4,2,4],orbitCoupling:false,bodyAnchor:!['walk','jump','fall'].includes(def.id),clipImage:true});
        if(def.id==='body-controls'){$('body-rotation-panel').open=true;$('body-reference').value='local';$('body-reference').onchange();$('body-plane').value='fn';$('body-angle').value='90';$('body-preset').value='standard';}
        movement.display=display.mode;player.setMovementCondition(movement.variant,movement.display,movement.style);
        if(def.goal&&def.id!=='normal-aids')world.manifest.practiceTarget={...def.goal};else delete world.manifest.practiceTarget;
        player.emit('tutorial_placement',{step:def.id,from,to:player.position,distance:C.distance(from,player.position),frame:player.frame.snapshot(),practice:true});
        player.emit('tutorial_display_boundary',{step:def.id,before,after:display,practice:true});
        viewport.lastKey='';viewport.observer.use(display.mode);viewport.setObservationPreset('walk');clock.reset();lastTime=null;nextCameraSample=player.time;tutorial.enter(player);tutorialQuizKey='';saveTutorial();syncDisplayUI();updateHUD();
    }
    function startTutorial(scope) {
        if(tutorial.active||comparison.active||!viewport||renderFailed)return;
        const pending=tutorial.data.pending, profile=scope==='resume'?pending?.profile:{mode:display.mode,variant:movement.variant,style:movement.style};
        if(!profile||!['projection','slice'].includes(profile.mode)||(scope==='difference'&&!tutorial.commonComplete()))return;
        suspend();sandboxBeforeTutorial={world,player,log,display:C.clone(display),movement:C.clone(movement),paused,diagnosticOpen:$('diagnostic-panel').open,orbit:{...viewport.orbit},observerStates:viewport.observer.snapshot(),bodyPanelOpen:$('body-rotation-panel').open,observationControls:outerControls.snapshot()};
        const seed=scope==='resume'?pending.seed:'experiment3-tutorial-1';
        Object.assign(display,{mode:profile.mode,camera:'fps'});Object.assign(movement,{variant:profile.variant,style:profile.style,display:profile.mode});
        create(seed,window.V3World.makeTutorialIsland(seed),'tutorial');log.metadata.tutorialVersion=window.V3Tutorial.VERSION;log.metadata.trainingAids={compass:V3BodyCompass.VERSION,guidance:V3TutorialGuide.VERSION,scope:'training-only',withdrawnAt:'normal-aids'};
        paused=false;$('pause').textContent='一時停止';$('pause-overlay').hidden=true;
        const def=tutorial.begin(scope,profile,seed,log.metadata.runId,player,log);applyTutorialLesson(def);
        $('tutorial-panel').scrollIntoView({block:'start'});
    }
    function leaveTutorial(interrupted) {
        if(interrupted)tutorial.interrupt(player);
        saveTutorial();tutorialArchives.push({run:log.export(),manifest:C.clone(world.manifest),state:player.snapshot(),progress:tutorial.save()});
        const old=sandboxBeforeTutorial;sandboxBeforeTutorial=null;suspend();world=old.world;player=old.player;log=old.log;Object.assign(display,old.display);Object.assign(movement,old.movement);paused=old.paused;
        viewport.observer.restore(old.observerStates);outerControls.restore(old.observationControls);$('body-rotation-panel').open=old.bodyPanelOpen;viewport.lastKey='';$('diagnostic-panel').open=old.diagnosticOpen;clock.reset();lastTime=null;nextCameraSample=player.time;
        $('pause').textContent=paused?'再開する':'一時停止';$('pause-overlay').hidden=!paused;populateLandmarks();syncDisplayUI();tutorialQuizKey='';
        player.emit('tutorial_returned',{interrupted,completedCommon:tutorial.commonComplete(),practice:true});
        $('tutorial-feedback').textContent=interrupted?'中断しました。保存から再開すると、未完の項目を安全な開始位置から練習できます。':'練習を完了しました。開始前の島・位置・設定へ戻りました。';updateHUD();if(flow.active){suspend();flow.finishPractice();}
    }
    function renderTutorial() {
        if(tutorial.active)tutorial.observe(player,world,display,viewport?.orbit);
        const t=tutorial.snapshot(),active=t.active,mode=['projection','slice'].includes(display.mode)?display.mode:null;
        document.body.classList.toggle('tutorial-active',active);$('tutorial-guide-host').hidden=!active;
        const panel=$('tutorial-panel');if(active&&panel.parentElement!==$('tutorial-guide-host'))$('tutorial-guide-host').prepend(panel);else if(!active&&panel.parentElement!==$('tutorial-home'))$('tutorial-home').append(panel);
        compassHost.hidden=!active||!['rotate','body-controls','compass'].includes(t.step.id);if(!compassHost.hidden)compass.update(player.frame);guide.update(t,player,viewport,display,world);const guidance=guide.guidance;const goal=guidance?.goal;if(active&&t.step.id!=='normal-aids'){const before=JSON.stringify(world.manifest.practiceTarget||null);if(goal)world.manifest.practiceTarget={...goal};else delete world.manifest.practiceTarget;if(before!==JSON.stringify(world.manifest.practiceTarget||null))viewport.lastKey='';}
        $('tutorial-launch').hidden=active;$('tutorial-actions').hidden=!active;
        $('tutorial-start').disabled=active||comparison.active||!viewport||renderFailed||!mode;
        $('tutorial-resume').disabled=active||comparison.active||!viewport||!t.canResume;
        $('tutorial-difference').disabled=active||comparison.active||!viewport||!mode||!t.commonComplete;
        $('tutorial-difference').textContent=mode&&tutorial.methodComplete(mode)?'この方式の差分を再練習':'この方式の差分';
        $('tutorial-title').textContent=active?t.step.title:t.commonComplete?'共通操作は学習済みです':'4D操作を順番に練習';
        $('tutorial-text').textContent=active?t.step.text:t.commonComplete?'方式を変えたときは差分だけ練習できます。共通操作を再練習することもできます。':'専用の小島で、実際に歩いて操作と見え方を覚えます。練習結果は比較試行に混ぜません。';
        $('tutorial-hint').textContent=active?t.step.hint:tutorialStorageError||(tutorial.data.migration?.displayLessonsAdded?'新しい観察・回転操作の差分練習を追加しました。共通操作の履歴は保持しています。':null)||'中断・再読み込み後は、未完の項目を安全な開始位置から再開します。';
        $('tutorial-counter').textContent=active?`${t.index+1} / ${t.plan.length}`:t.canResume?'保存した続きがあります':'';
        $('tutorial-progress').max=active?t.plan.length:1;$('tutorial-progress').value=active?t.index+(t.ready?1:0):t.commonComplete?1:0;
        $('tutorial-back').disabled=!active||t.index===0;$('tutorial-next').disabled=!active||!t.ready||!!(flow.active&&(flow.pending||flow.blocked));$('tutorial-next').textContent=t.index===t.plan.length-1?'練習を完了':'次へ';
        $('tutorial-requirements').replaceChildren(...(active?t.requirements:[]).map(r=>{const li=document.createElement('li');li.textContent=`${r.done?'✓':'○'} ${r.label}`;li.className=r.done?'done':'';return li;}));
        const quizKey=active?`${t.index}:${t.attempt}`:'inactive';
        if(quizKey!==tutorialQuizKey){tutorialQuizKey=quizKey;$('tutorial-answers').replaceChildren(...(active?t.step.choices||[]:[]).map(choice=>{const b=document.createElement('button');b.type='button';b.dataset.answer=choice.id;b.textContent=choice.label;b.onclick=()=>{tutorial.answer(choice.id,player);updateHUD();};return b;}));}
        $('tutorial-answers').hidden=!active||!t.step.choices;
        if(active)$('tutorial-feedback').textContent=t.answerFeedback||(t.ready?'達成しました。「次へ」で進めます。':tutorialStorageError||'実際の操作を確認しています。');
        $('tutorial-target').hidden=!active||t.step.id==='normal-aids';
        if(active){
            let guide=`操作練習 ${t.index+1} / ${t.plan.length} · ${t.step.title}\n${guidance?.instruction||''}`;
            
            $('tutorial-target').textContent=guide;
        }
    }
    function input() { return { right: Number(keys.has('KeyD')) - Number(keys.has('KeyA')), forward: Number(keys.has('KeyW')) - Number(keys.has('KeyS')), extra: Number(keys.has('KeyE')) - Number(keys.has('KeyQ')), jump: keys.has('Space') }; }
    const eventNames = { run_start: '検証を開始', jump: 'ジャンプ', landed: '接地', recovery: '安全な足場へ復帰', landmark_confirmed: '訪問を確認', visit_rejected: '近くに目印なし', focus_lost: '操作を解除', pause: '一時停止', resume: '再開', frame_reset: '向きを初期化', visibility_pause: '画面を離れたため停止', display_changed: '表示条件を変更', display_orbit_changed: '外側の表示を回転' };
    function syncDisplayUI() {
        $('display-mode').value = display.mode; $('camera-mode').value = display.camera;
        $('canvas-shell').hidden = display.mode === 'diagnostic';
        if (display.mode === 'diagnostic') $('diagnostic-panel').open = true;
        $('view-badge').textContent = `${display.mode === 'slice' ? 'スライス法' : '投影法'} · ${display.camera === 'fps' ? '4D眼：身体基準' : '4D眼：後方追従'}`;
        $('crosshair').hidden = display.camera !== 'fps'||display.mode==='projection';
        $('observation-preset').value=viewport?.observer.states[display.mode]?.kind==='walk'?'walk':viewport?.observer.states[display.mode]?.kind==='overview'?'overview':'front';
        for(const[id,key]of[['depth-color','depthColor'],['contact-aid','contact'],['outlines','outlines'],['faces','faces'],['occlusion','occlusion'],['outline-xray','outlineXray'],['monitor-aid','monitor'],['screens-aid','screens'],['orbit-coupling','orbitCoupling'],['body-anchor','bodyAnchor'],['clip-image','clipImage']])$(id).checked=display[key];
        $('screen-opacity').value=display.screenOpacity;
        $('depth-note').textContent = display.mode === 'slice' ? 'スライスの断面内では4D奥行きが一定なので、深度色も同じになります。補助や条件の変更は記録されます。' : '色は固定の W 軸ではなく、4Dカメラの奥行きに対応します。補助や条件の変更は記録されます。';
        $('display-explanation').textContent = display.mode === 'slice' ? 'プレイヤーを通る、厚みのない断面を不透明な面と陰影で表示します。4Dで回転すると断面の向きも変わります。輪郭と足元・接触の補助は個別に切り替えられます。' : display.mode === 'projection' ? '身体とは別に、投影眼を追加方向の後方へ配置します。参照箱は3D像を読むための枠で、歩行する壁ではありません。近接面の手前は表示しません。' : '構造と座標を調べるための確認図です。探索用の表示方式とは区別して記録します。';
    }
    function setDisplay(patch) {
        if (!viewport && patch.mode && patch.mode !== 'diagnostic') return;
        if(tutorial.active&&Object.keys(patch).some(k=>!(k==='camera'&&tutorial.preparation().id==='camera')&&!(['contact','depthColor'].includes(k)&&tutorial.preparation().id==='normal-aids')&&!(k==='outlines'&&tutorial.preparation().id==='slice-surface')&&!(['screens','monitor'].includes(k)&&tutorial.preparation().id==='projection-screens'))){$('tutorial-feedback').textContent='この項目の表示条件を保ちます。方式の変更は中断・完了後に行えます。';syncDisplayUI();return;}
        if (comparison.active && Object.keys(patch).some(k => !['contact', 'depthColor'].includes(k))) { $('comparison-feedback').textContent = '比較中は表示方式・視点・基本描画条件を固定します。終了後に切り替えてください。'; syncDisplayUI(); return; }
        const before = C.clone(display), after = { ...display, ...patch }; window.V3Display.validateSettings(after);
        Object.assign(display, after);if(['projection','slice'].includes(display.mode))viewport?.observer.use(display.mode); nextCameraSample = player.time; syncDisplayUI();
        if (patch.mode && ['projection', 'slice'].includes(patch.mode)) { movement.display = patch.mode; player.setMovementCondition(movement.variant, movement.display, movement.style); }
        player.emit('display_changed', { before, after: display, renderProfile:window.V3Viewport.profileFor(display.mode),position: player.position, velocity: player.velocity }); updateHUD();
    }
    function visit() {
        if (paused || dialog.open) return;
        const ids = player.confirmVisit();
        $('visit-feedback').textContent = ids.length ? ids.map(id => world.manifest.landmarks.find(l => l.id === id).name).join('・') + 'を確認しました。' : '目印まで近づいてください（実4D距離で判定）。';
        updateHUD();
        if (comparison.active && ids.includes(comparison.active.target)) finishComparison('success');
    }
    function setMovement() {
        if (comparison.active||tutorial.active) return;
        movement.variant = $('movement-variant').value; movement.style = $('extra-style').value;
        player.setMovementCondition(movement.variant, movement.display, movement.style); updateHUD();
    }
    function syncComparisonLocks() {
        const active = Boolean(comparison.active)||tutorial.active;
        for (const id of ['island-size','movement-variant', 'extra-style', 'display-mode', 'camera-mode', 'comparison-scenario', 'seed', 'outlines', 'faces', 'occlusion','outline-xray','monitor-aid','screens-aid','screen-opacity','orbit-coupling','body-anchor','clip-image','observation-access','aid-preset', 'view-distance']) $(id).disabled = active;
        if(tutorial.active&&tutorial.preparation().id==='slice-surface')$('outlines').disabled=false;
        if(tutorial.active&&tutorial.preparation().id==='camera')$('camera-mode').disabled=false;
        for(const id of ['contact-aid','depth-color'])$(id).disabled=tutorial.active&&tutorial.preparation().id!=='normal-aids';
        $('outline-xray').disabled=true;
        for(const id of ['monitor-aid','screens-aid','screen-opacity'])$(id).disabled=active||display.mode!=='projection';
        if(tutorial.active&&tutorial.preparation().id==='projection-screens')for(const id of ['monitor-aid','screens-aid'])$(id).disabled=false;
        $('screen-navigation').hidden=display.mode==='diagnostic';
        for(const button of $('face-buttons').children)button.setAttribute('aria-pressed',String(viewport?.orbit.face===button.dataset.face));
        $('face-state').textContent=viewport?.orbit.face?window.V3Screens.FACES.find(f=>f.id===viewport.orbit.face).label:viewport?.orbit.kind==='overview'?'斜め俯瞰':viewport?.orbit.kind==='walk'?'身体基準':viewport?.orbit.kind==='front'?'正面観察':'自由観察';
        outerControls.refresh();
        const fixed=!outerControls.enabled();$('observation-preset').disabled=fixed;for(const button of $('face-buttons').children)button.disabled=fixed;
        for(const id of ['zoom-in','zoom-out','reset-orbit'])$(id).disabled=fixed;
        for(const id of ['body-rotate-minus','body-rotate-plus','body-preset-apply'])$(id).disabled=!player.policy.canRotate(player)||(tutorial.active&&!['body-controls'].includes(tutorial.preparation().id));
        $('seed-form').querySelector('button').disabled = active;
        $('observation-access').disabled=active;
        $('comparison-start').disabled = active || display.mode === 'diagnostic' || !viewport || renderFailed;
        $('comparison-abort').disabled = !comparison.active;
    }
    function renderComparisonRecords() {
        $('comparison-records').replaceChildren(...comparison.records.map(record => {
            const r = record.result, tr = document.createElement('tr');
            for (const value of [`${r.variant} / ${r.display === 'slice' ? 'スライス' : '投影'} / ${r.style === 'discrete' ? '単発' : '連続'} / ${r.aidPreset==='common'?'共通補助':'方式固有補助'} / 観察${r.observationPolicy==='fixed'?'固定':'自由'}`, window.V3Comparison.SCENARIOS[r.scenarioId].name, r.outcome === 'success' ? r.assisted ? '到達（救済あり）' : '到達' : '未完了', `${r.simulationSeconds.toFixed(1)} / ${r.wallSeconds.toFixed(1)}`, r.physicalDistance.toFixed(2), `${r.contacts} / ${r.outsideContacts}`, `${r.falls} / ${r.recoveries}`]) { const td = document.createElement('td'); td.textContent = value; tr.append(td); }
            tr.title = `seed: ${r.worldSeed} / 制限拒否: ${r.policyRejections} / 逆方向入力: ${r.reversedInputs}`; return tr;
        }));
        $('comparison-empty').hidden = comparison.records.length > 0;
    }
    function startComparison() {
        if (comparison.active || tutorial.active || display.mode === 'diagnostic' || !viewport || renderFailed) return;
        const scenarioId = $('comparison-scenario').value, scenario = window.V3Comparison.SCENARIOS[scenarioId];
        const initialObserver=viewport.observer.snapshot();applyAidPreset();
        $('island-size').value='small';create($('seed').value.trim() || 'experiment3-small-1');
        viewport.observer.restore(initialObserver);viewport.observer.use(display.mode);log.metadata.initialObservation=viewport.observer.snapshot();
        if (scenario.rotation) { player.frame.rotate('f', 'n', scenario.rotation); player.emit('scenario_frame', { frame: player.frame.snapshot() }); }
        paused = false; $('pause').textContent = '一時停止'; $('pause-overlay').hidden = true; suspend(); lastTime = null;
        log.metadata.initialStateContract=window.V3Rotation.stateContract(player,display,window.V3Display.makeCamera(player,display,world),viewport.observer.snapshot());
        comparison.start(player, world, log, scenarioId, display, performance.now(),$('aid-preset').value);comparison.active.observationPolicy=$('observation-access').value;comparison.active.initialObservation=viewport.observer.snapshot();player.emit('comparison_observation_condition',{access:$('observation-access').value,initial:viewport.observer.snapshot()}); syncComparisonLocks();
        $('comparison-feedback').textContent = `${scenario.name}。目標へ到達したら Enter で確認してください。`;
        updateHUD();
    }
    function finishComparison(outcome) {
        observeComparison(); const result = comparison.finish(outcome, performance.now());
        suspend(); syncComparisonLocks(); renderComparisonRecords();
        $('comparison-feedback').textContent = outcome === 'success' ? `到達を記録しました${result.assisted ? '（救済あり）' : ''}。次の条件を選んで開始できます。` : '未完了として記録しました。次の条件を選んで開始できます。'; updateHUD();
    }
    function updateHUD() {
        renderTutorial();
        const policy = player.policy.snapshot(), phases = { free: '水平3方向へ連続移動', 'plane-walk': '断面内を歩行中', ready: '停止済み · Q/Eで追加移動', waiting: '歩行キーを離して0.15秒停止', extra: '追加方向へ移動中 · 歩行と回転は停止', blocked: '操作を開始してください' };
        $('policy-status').textContent = `${policy.variant} · ${policy.mode === 'free' ? '自由移動' : '分離操作'} / ${phases[policy.phase] || policy.phase}${policy.mode === 'separated' ? '。Q/Eは一度離して押し直します。追加4D回転も停止中のみ。' : ''}`;
        $('comparison-active').textContent = comparison.active ? `比較中: ${window.V3Comparison.SCENARIOS[comparison.active.scenarioId].name} / ${policy.variant}・${display.mode === 'slice' ? 'スライス' : '投影'}` : `記録済み ${comparison.records.length} 試行。仮候補 ${comparison.candidate.value}（${comparison.candidate.status === 'user-review' ? '試遊所見あり' : 'ユーザー試遊待ち'}）。`;
        syncComparisonLocks();
        $('position').textContent = C.AXES.map(k => `${k.toUpperCase()} ${player.position[k].toFixed(2)}`).join('  ·  ');
        $('ground-state').textContent = player.grounded ? '● 接地' : '○ 空中';
        $('ground-state').hidden = !display.contact;
        $('contact').textContent = display.contact ? player.contacts.filter(c => c.axis !== 'y').map(c => `${c.axis.toUpperCase()}方向の壁`).join(' / ') || (player.grounded ? '足場の上' : '落下・ジャンプ中') : '接触補助 OFF';
        $('footing-aid').hidden = !display.contact;
        $('footing-aid').textContent = `${player.grounded ? '● 足元に接地' : '○ 足元は空中'}${player.contacts.some(c => c.axis !== 'y') ? ' / 壁に接触' : ''}`;
        const render = viewport?.snapshot();
        const cameraInfo=window.V3Display.makeCamera(player,display,world);
        $('projection-camera-note').hidden=display.mode!=='projection';
        $('projection-camera-note').textContent=`投影眼：視点基準の追加方向後方 ${cameraInfo.projectionOffsetActual.toFixed(2)} 単位（${display.camera==='fps'?'一人称':'三人称'}の基準位置から）。身体位置は変わりません。${cameraInfo.projectionObstruction?'壁で眼の配置を短縮中。近くの対象が見えにくくなる場合があります。':''}${tutorial.data.migration?.displayLessonsAdded&&!tutorial.methodComplete('projection')?'見え方の更新に合わせ、投影の差分練習を再確認できます。共通操作の履歴は保持しています。':''}`;
        $('render-stats').textContent = render ? `候補 ${render.stats.candidates} / 範囲外 ${render.stats.culled}\n${render.stats.triangles} triangles · build ${render.stats.buildMs.toFixed(1)} ms\nCPU draw ${render.stats.drawMs.toFixed(1)} ms` : '確認図を使用中';
        $('distance').textContent = player.distance.toFixed(2); $('teleport-distance').textContent = player.teleportDistance.toFixed(2);
        const short = v => ['x', 'z', 'w'].map(k => `${k.toUpperCase()} ${v[k].toFixed(2)}`).join(' ');
        $('observation-preset').value=viewport?.observer.states[display.mode]?.kind||'walk';
        document.querySelector('.anchor-legend').hidden=display.mode!=='projection'||!display.bodyAnchor;
        $('body-frame-details').textContent=JSON.stringify({frame:player.frame.snapshot(),pivot:player.position,observation:viewport?.observer.snapshot()},null,2);
        $('frame-readout').textContent = `前方  ${short(player.frame.f)}\n追加  ${short(player.frame.n)}\n上下視線  ${(player.frame.pitch * 180 / Math.PI).toFixed(0)}°`;
        $('safe-readout').textContent = player.lastSafe ? '安定した足場を記録済み。繰り返し落下した場合は出発地点へ戻ります。' : '0.65秒以上、安定した足場に接地すると復帰位置を記録します。';
        $('visited-count').textContent = `${player.visited.size} / ${world.manifest.landmarks.length}`;
        for (const li of $('landmarks').children) li.querySelector('small').textContent = player.visited.has(li.dataset.landmark) ? '✓ 確認済み' : '未訪問';
        $('events').replaceChildren(...log.events.filter(e => eventNames[e.type]).slice(-8).reverse().map(e => {
            const li = document.createElement('li'); li.textContent = `${e.simulationTime.toFixed(1)}s · ${eventNames[e.type]}${e.type === 'recovery' ? ` (${e.data.reason} / ${e.data.source})` : ''}`; return li;
        }));
        $('canvas-hint').textContent = outerControls.target==='outer' ? '外側を観察中 · 左ドラッグで回転 · ホイールで拡大縮小 · 歩行は停止' : focused ? 'WASD / Q・E で移動 · ドラッグで視線 · Shift + ドラッグで4D方向' : '図をクリックして操作開始 · Esc で操作を解除';
        updateStatusHud();
    }
    function resize() {
        const rect = mapCanvas.getBoundingClientRect(), ratio = Math.min(devicePixelRatio || 1, 2);
        if (rect.width < 1 || rect.height < 1) return false;
        if (mapCanvas.width !== Math.round(rect.width * ratio) || mapCanvas.height !== Math.round(rect.height * ratio)) { mapCanvas.width = Math.round(rect.width * ratio); mapCanvas.height = Math.round(rect.height * ratio); }
        viewWidth = rect.width; viewHeight = rect.height; ctx.setTransform(ratio, 0, 0, ratio, 0, 0); return true;
    }
    function text(value, x, y, color = '#9daec4', size = 11) { ctx.fillStyle = color; ctx.font = `${size}px "Segoe UI", "Yu Gothic UI", sans-serif`; ctx.fillText(value, x, y); }
    function line(a, b, color, width = 1) { ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); }
    function arrow(from, to, color, width = 2) {
        line(from, to, color, width); const a = Math.atan2(to[1] - from[1], to[0] - from[0]);
        line(to, [to[0] - 6 * Math.cos(a - 0.5), to[1] - 6 * Math.sin(a - 0.5)], color, width);
        line(to, [to[0] - 6 * Math.cos(a + 0.5), to[1] - 6 * Math.sin(a + 0.5)], color, width);
    }
    function panel(x, y, w, h, title, subtitle) {
        ctx.fillStyle = '#111e2e'; ctx.fillRect(x, y, w, h); ctx.strokeStyle = '#293a50'; ctx.lineWidth = 1; ctx.strokeRect(x + .5, y + .5, w - 1, h - 1);
        text(title, x + 16, y + 24, '#d9e7f6', 12); text(subtitle, x + 16, y + 43, '#7e94af', 10);
    }
    function drawPlane(x, y, w, h, a, b, remaining, title) {
        panel(x, y, w, h, title, `${remaining.toUpperCase()} = ${player.position[remaining].toFixed(2)} / Y = ${player.position.y.toFixed(2)}`);
        const minA = a === 'x' ? -6 : -5, maxA = a === 'x' ? 15 : 11;
        const minB = b === 'w' ? -3 : -5, maxB = b === 'w' ? 11 : 10;
        const scale = Math.min((w - 46) / (maxA - minA), (h - 89) / (maxB - minB));
        const origin = [x + (w - scale * (maxA - minA)) / 2, y + 60 + (h - 89 - scale * (maxB - minB)) / 2];
        const p = point => [origin[0] + (point[a] - minA) * scale, origin[1] + (maxB - point[b]) * scale];
        ctx.save(); ctx.beginPath(); ctx.rect(x + 2, y + 53, w - 4, h - 60); ctx.clip();
        for (let n = Math.ceil(minA); n <= maxA; n++) line(p({ [a]: n, [b]: minB }), p({ [a]: n, [b]: maxB }), '#203148');
        for (let n = Math.ceil(minB); n <= maxB; n++) line(p({ [a]: minA, [b]: n }), p({ [a]: maxA, [b]: n }), '#203148');
        for (const solid of world.solids) {
            const active = player.position[remaining] + .26 >= solid.min[remaining] && player.position[remaining] - .26 <= solid.max[remaining];
            const atHeight = solid.min.y <= player.position.y + 1.7 && solid.max.y >= player.position.y - .08;
            const lo = p(solid.min), hi = p(solid.max), rw = hi[0] - lo[0], rh = lo[1] - hi[1];
            ctx.globalAlpha = active && atHeight ? 1 : .3; ctx.strokeStyle = solid.color;
            ctx.setLineDash(active && atHeight ? [] : [3, 4]); ctx.lineWidth = solid.kind === 'wall' ? 2 : 1;
            if (active && atHeight) { ctx.fillStyle = solid.color + (solid.kind === 'wall' ? '99' : '3a'); ctx.fillRect(lo[0], hi[1], rw, rh); }
            ctx.strokeRect(lo[0], hi[1], rw, rh);
        }
        ctx.setLineDash([]); ctx.globalAlpha = 1;
        for (const landmark of world.manifest.landmarks) {
            const point = p(landmark.visitPoint), same = Math.abs(player.position[remaining] - landmark.visitPoint[remaining]) < 1;
            ctx.globalAlpha = same ? 1 : .3; ctx.fillStyle = landmark.color; ctx.beginPath(); ctx.arc(...point, 4, 0, Math.PI * 2); ctx.fill(); text(world.manifest.id==='loop-island'?landmark.id.toUpperCase():(landmark.id === 'home' ? 'A' : landmark.id === 'w-site' ? 'B' : 'C'), point[0] + 6, point[1] - 6, landmark.color, 10);
        }
        ctx.globalAlpha = 1; const pos = p(player.position);
        if(world.manifest.practiceTarget){const g=p(world.manifest.practiceTarget);line([g[0]-6,g[1]],[g[0]+6,g[1]],'#fff',2);line([g[0],g[1]-6],[g[0],g[1]+6],'#fff',2);}
        const tip = axis => p({ ...player.position, [a]: player.position[a] + player.frame[axis][a] * 1.5, [b]: player.position[b] + player.frame[axis][b] * 1.5 });
        arrow(pos, tip('f'), '#f5e5a3'); arrow(pos, tip('n'), '#d0a4ff', 1.5);
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(...pos, Math.max(3, scale * .26), 0, Math.PI * 2); ctx.fill();
        ctx.restore(); text(`${a.toUpperCase()} →`, x + w - 37, y + h - 12, '#9ab0ca', 10); text(`${b.toUpperCase()} ↑`, x + 13, y + 65, '#9ab0ca', 10);
    }
    function overview(x, y, w, h) {
        panel(x, y, w, h, 'X / Z / W · 全体のつながり', '白: 現在地　黄: 前方　紫: 追加方向');
        const scale = Math.min((w - 50) / 25, (h - 90) / 18);
        const project = point => [x + w * .30 + (point.x + point.w * .56 + point.z * .2) * scale, y + h * .70 + (-point.z * .8 - point.w * .48 - point.y * .7) * scale];
        ctx.save(); ctx.beginPath(); ctx.rect(x + 2, y + 52, w - 4, h - 55); ctx.clip();
        for (const box of world.solids) {
            ctx.strokeStyle = box.color; ctx.lineWidth = box.kind === 'wall' ? 1.2 : 1;
            const axes = ['x', 'z', 'w'], corners = Array.from({ length: 8 }, (_, mask) => ({ x: box[(mask & 1) ? 'max' : 'min'].x, z: box[(mask & 2) ? 'max' : 'min'].z, w: box[(mask & 4) ? 'max' : 'min'].w, y: box.max.y }));
            ctx.globalAlpha = box.kind === 'floor' ? .65 : .8;
            for (let i = 0; i < 8; i++) axes.forEach((axis, k) => { const j = i ^ (1 << k); if (j > i) line(project(corners[i]), project(corners[j]), box.color); });
        }
        ctx.globalAlpha = 1;
        for (const l of world.manifest.landmarks) { const pos = project(l.anchor); ctx.fillStyle = l.color; ctx.beginPath(); ctx.arc(...pos, 4, 0, Math.PI * 2); ctx.fill(); text(world.manifest.id==='loop-island'?l.id.toUpperCase():(l.id === 'home' ? 'A' : l.id === 'w-site' ? 'B' : 'C'), pos[0] + 8, pos[1] - 8, l.color, 11); }
        const pos = project(player.position);
        for (const [axis, color] of [['f', '#f5e5a3'], ['n', '#d0a4ff']]) arrow(pos, project(Object.fromEntries(C.AXES.map(k => [k, player.position[k] + player.frame[axis][k] * 2]))), color);
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(...pos, 4.5, 0, Math.PI * 2); ctx.fill();
        const root = { x: -4, y: 0, z: -3, w: -1 };
        for (const [axis, color] of [['x', '#98bcf2'], ['z', '#85c9ac'], ['w', '#c7a4ed']]) { const end = project({ ...root, [axis]: root[axis] + 2.5 }); arrow(project(root), end, color, 1); text(axis.toUpperCase(), end[0] + 4, end[1], color, 10); }
        ctx.restore();
    }
    function draw() {
        if (display.mode !== 'diagnostic' && viewport && !renderFailed) {
            try {
                viewport.render(world, player, display);guide.capture(canvas,tutorial.snapshot(),viewport,player,display,world);
                if (player.time >= nextCameraSample) { nextCameraSample = player.time + .2; player.emit('display_pose', { settings: display, renderProfile:window.V3Viewport.profileFor(display.mode),camera: viewport.lastCamera, orbit: viewport.orbit,contract:window.V3Rotation.stateContract(player,display,window.V3Display.makeCamera(player,display,world),viewport.observer.snapshot()) }); }
            } catch (error) { renderFailed = true; $('render-error').hidden = false; $('render-error').textContent = `表示エラー: ${error.message}`; player.emit('display_error', { message: error.message }); }
        }
        if (!$('diagnostic-panel').open || !resize()) return;
        ctx.clearRect(0, 0, viewWidth, viewHeight);
        const gap = 12, inset = 12, w = (viewWidth - 2 * inset - gap) / 2, h = (viewHeight - 2 * inset - gap - 34) / 2;
        overview(inset, inset, w, h); drawPlane(inset + w + gap, inset, w, h, 'x', 'z', 'w', 'XZ · 前後と左右');
        drawPlane(inset, inset + h + gap, w, h, 'z', 'w', 'x', 'ZW · 前方と追加方向');
        drawPlane(inset + w + gap, inset + h + gap, w, h, 'x', 'w', 'z', 'XW · 左右と追加方向');
    }
    for (const target of [canvas, mapCanvas]) {
        target.addEventListener('contextmenu', event => event.preventDefault());
        target.addEventListener('pointerdown', event => { if (![0, 2].includes(event.button) || paused || dialog.open) return; focusWorld(target); dragging = true;dragButton=event.button;dragMotion=0; dragMode = target===canvas&&outerControls.isOuter(event.button,event) ? 'orbit' : 'player'; if(dragMode==='orbit')keys.clear(); target.setPointerCapture(event.pointerId); });
        target.addEventListener('pointermove', event => { if (dragging && !blocked()) { if (dragMode === 'orbit') {if(!observationLocked()){viewport?.rotateDisplay(event.movementX,event.movementY);dragMotion+=Math.hypot(event.movementX,event.movementY);}} else if(player.look(event.movementX,event.movementY,event.shiftKey)&&event.shiftKey&&display.orbitCoupling&&!observationLocked()){viewport?.rotateDisplay(event.movementX,event.movementY);player.emit('display_orbit_changed',{orbit:viewport?.orbit,reason:'coupled-extra-rotation'});} } });
        const endDrag = () => { if (dragging && dragMode === 'orbit'&&dragMotion>.5) player.emit('display_orbit_changed', { orbit: viewport?.orbit,reason:'outer-drag',button:dragButton,inputTarget:outerControls.target }); dragging = false; };
        target.addEventListener('pointerup', endDrag); target.addEventListener('lostpointercapture', endDrag); target.addEventListener('pointercancel', suspend);
        target.addEventListener('focus', () => { if (!paused && !dialog.open) { focused = true; updateStatusHud(); } });
        target.addEventListener('blur', () => { if (focused) player.emit('focus_lost', {}); suspend(); });
    }
    document.addEventListener('keydown', event => {
        if (event.code === 'Escape') { suspend(); canvas.blur(); return; }
        if (blocked() || ![canvas, mapCanvas].includes(document.activeElement)) return;
        if (event.code === 'KeyV' || event.code === 'KeyC') { event.preventDefault(); if (!event.repeat) setDisplay(event.code === 'KeyV' ? { mode: display.mode === 'slice' ? 'projection' : 'slice' } : { camera: display.camera === 'fps' ? 'tps' : 'fps' }); return; }
        if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'Space', 'Enter'].includes(event.code)) event.preventDefault();
        if (event.code === 'Enter') { if (!event.repeat) visit(); return; }
        if((outerControls.target==='outer'||(dragging&&dragMode==='orbit')||event.ctrlKey||event.metaKey)&&['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','Space'].includes(event.code))return;
        keys.add(event.code);
    });
    document.addEventListener('keyup', event => keys.delete(event.code));
    window.addEventListener('blur', suspend);
    document.addEventListener('visibilitychange', () => { observeComparison(); suspend(); observeComparison(); lastTime = null; if (document.hidden) player.emit('visibility_pause', {}); });
    $('pause').onclick = () => { paused = !paused; suspend(); player.emit(paused ? 'pause' : 'resume', {}); $('pause').textContent = paused ? '再開する' : '一時停止'; $('pause-overlay').hidden = !paused; updateStatusHud(); };
    $('recover').onclick = () => { keys.clear(); player.recover('manual'); updateHUD(); };
    $('reset-frame').onclick = () => { keys.clear(); if (player.resetFrame()) player.emit('frame_reset', {}); updateHUD(); };
    $('confirm-visit').onclick = visit;
    $('display-mode').onchange = () => setDisplay({ mode: $('display-mode').value });
    $('camera-mode').onchange = () => setDisplay({ camera: $('camera-mode').value });
    for (const [id, setting] of [['depth-color', 'depthColor'], ['contact-aid', 'contact'], ['outlines', 'outlines'], ['faces', 'faces'], ['occlusion', 'occlusion'],['outline-xray','outlineXray'],['monitor-aid','monitor'],['screens-aid','screens'],['orbit-coupling','orbitCoupling'],['body-anchor','bodyAnchor'],['clip-image','clipImage']]) $(id).onchange = () => setDisplay({ [setting]: $(id).checked });
    const applyScreenOpacity=()=>{const v=Number($('screen-opacity').value);if(Math.abs(v-display.screenOpacity)>1e-9)setDisplay({screenOpacity:v});};
    $('screen-opacity').oninput=applyScreenOpacity;$('screen-opacity').onchange=applyScreenOpacity;
    function applyAidPreset(){if(comparison.active||tutorial.active)return;const native=$('aid-preset').value==='native';setDisplay({contact:true,depthColor:false,outlines:true,faces:true,occlusion:true,outlineXray:false,monitor:native,screens:native,sections:false,orbitCoupling:false,bodyAnchor:native});}
    $('aid-preset').onchange=applyAidPreset;
    const applyViewDistance=()=>{const far=Number($('view-distance').value);$('distance-value').value=far;if(far!==display.far)setDisplay({far,fadeStart:far*.7});};
    $('view-distance').oninput=applyViewDistance;$('view-distance').onchange=applyViewDistance;
    function observationLocked(){return !!comparison.active&&comparison.active.observationPolicy==='fixed';}
    function observationEvent(reason){nextCameraSample=player.time;player.emit('display_orbit_changed',{reason,orbit:viewport.orbit,observation:viewport.observer.snapshot()});updateHUD();}
    $('observation-preset').onchange=()=>{if(!outerControls.enabled())return;viewport.observer.use(display.mode);const preset=$('observation-preset').value;if(!['walk','front','overview'].includes(preset))return;viewport.setObservationPreset(preset);observationEvent('preset');};
    const zoom=delta=>{if(!outerControls.enabled())return;viewport.zoomDisplay(delta);observationEvent('zoom');};
    const outerControls=new V3ObservationControls.Controls({host:$('outer-controls'),viewport:()=>viewport,enabled:()=>!!viewport&&!paused&&!dialog.open&&!document.hidden&&!observationLocked()&&['projection','slice'].includes(display.mode),release:suspend,faceHost:$('face-buttons'),zoomIn:$('zoom-in'),zoomOut:$('zoom-out'),reset:$('reset-orbit'),change:(reason,data)=>{if(reason==='face')player.emit('display_face_snapped',{face:data.face,orbit:viewport.orbit,position:player.position,frame:player.frame.snapshot()});else if(reason==='target')player.emit('observation_input_changed',data);else observationEvent(reason);nextCameraSample=player.time;updateHUD();}});
    canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY);},{passive:false});
    function bodyRotation(sign){if(tutorial.active&&tutorial.preparation().id!=='body-controls')return;if(!player.policy.canRotate(player)){player.emit('policy_rejected',{reason:'rotation-requires-stop',source:'numeric'});$('body-rotation-feedback').textContent='歩行キーを離し、接地して停止してから回転してください。';return;}const degrees=Number($('body-angle').value)*sign;if(!Number.isFinite(degrees)||Math.abs(degrees)<.1||Math.abs(degrees)>180){$('body-rotation-feedback').textContent='角度を0.1〜180°で指定してください。';return;}const before=player.frame.snapshot();window.V3Rotation.rotateFrame(player.frame,$('body-plane').value,degrees,$('body-reference').value);$('body-rotation-feedback').textContent='身体を支点に基底を回しました。位置と重力は変わりません。';player.emit('body_rotated',{before,after:player.frame.snapshot(),degrees,plane:$('body-plane').value,reference:$('body-reference').value,pivot:player.position});nextCameraSample=player.time;updateHUD();}
    $('body-reference').onchange=()=>{const names=$('body-reference').value==='local'?[['rf','右／前 r-f'],['rn','右／追加 r-n'],['fn','前／追加 f-n']]:[['XZ','世界 XZ'],['XW','世界 XW'],['ZW','世界 ZW']];$('body-plane').replaceChildren(...names.map(([id,name])=>{const o=document.createElement('option');o.value=id;o.textContent=name;return o;}));};
    $('body-rotate-minus').onclick=()=>bodyRotation(-1);$('body-rotate-plus').onclick=()=>bodyRotation(1);
    $('body-preset-apply').onclick=()=>{if(tutorial.active&&tutorial.preparation().id!=='body-controls'||!player.policy.canRotate(player))return;window.V3Rotation.presetFrame(player.frame,$('body-preset').value);player.emit('body_preset_applied',{id:$('body-preset').value,frame:player.frame.snapshot(),pivot:player.position});nextCameraSample=player.time;updateHUD();};
    $('help').onclick = () => { suspend(); player.emit('help_opened', {}); dialog.showModal(); }; $('close-help').onclick = () => dialog.close();
    $('diagnostic-panel').addEventListener('toggle', () => { if (player) player.emit('map_aid_changed', { open: $('diagnostic-panel').open }); });
    $('movement-variant').onchange = setMovement; $('extra-style').onchange = setMovement;
    $('comparison-start').onclick = startComparison; $('comparison-abort').onclick = () => finishComparison('aborted');
    $('candidate-form').onsubmit = event => { event.preventDefault(); comparison.nominate($('candidate').value, $('candidate-reason').value); $('candidate-status').textContent = `候補 ${comparison.candidate.value}: ${comparison.candidate.reason}（記録 ${comparison.candidate.basedOn.length} 件を参照）`; player.emit('candidate_reviewed', comparison.candidate); };
    $('tutorial-start').onclick=()=>startTutorial('full');$('tutorial-resume').onclick=()=>startTutorial('resume');$('tutorial-difference').onclick=()=>startTutorial('difference');
    $('tutorial-next').onclick=()=>{tutorial.observe(player,world,display,viewport.orbit);if(!tutorial.ready||flow.active&&(flow.pending||flow.blocked))return;const def=tutorial.advance(player);saveTutorial();if(def)applyTutorialLesson(def);else leaveTutorial(false);};
    $('tutorial-back').onclick=()=>applyTutorialLesson(tutorial.revisit(true,player));$('tutorial-retry').onclick=()=>applyTutorialLesson(tutorial.revisit(false,player));$('tutorial-interrupt').onclick=()=>leaveTutorial(true);
    $('island-size').onchange=()=>{if(comparison.active||tutorial.active)return;create($('seed').value);};
    $('seed-form').onsubmit = event => { event.preventDefault(); if (comparison.active||tutorial.active) return; const seed = $('seed').value.trim(); if (!seed) return; create(seed); };
    $('export').onclick = () => {
        if(viewport&&display.mode!=='diagnostic'&&!renderFailed)viewport.render(world,player,display);
        const payload = { ...log.export(), manifest: world.manifest, finalState: player.snapshot(), displaySettings: C.clone(display), observationControls:outerControls.snapshot(), comparison: comparison.export(), tutorial:{progress:tutorial.save(),current:tutorial.snapshot(),archives:C.clone(tutorialArchives)}, map:world.manifest.id==='loop-island'?mapEditor.snapshot():null,renderer: viewport?.snapshot(),contract:window.V3Rotation.stateContract(player,display,window.V3Display.makeCamera(player,display,world),viewport?.observer.snapshot()), clock: { fixedStep: clock.step, droppedSeconds: clock.droppedSeconds } };
        const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
        const anchor = document.createElement('a'); anchor.href = url; anchor.download = `experiment3-${log.metadata.runId}.json`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    create($('seed').value);
    if(flow.active){flow.freeze=()=>{paused=true;suspend();};flow.exit=async()=>{if(tutorial.active)tutorial.interrupt(player);suspend();saveTutorial();await flow.flush();};Object.assign(display,{mode:flow.profile.mode});Object.assign(movement,{variant:flow.profile.variant,style:flow.profile.style,display:flow.profile.mode});startTutorial(flow.state.resume?'resume':tutorial.commonComplete()?'difference':'full');}
    // Read-only diagnostics. Browser tests exercise actual keyboard and UI events.
    window.getExperiment3Diagnostics = () => ({ ...player.snapshot(), metadata: C.clone(log.metadata), events: C.clone(log.events), paused, focused, observationControls:outerControls.snapshot(), manifest: C.clone(world.manifest), display: C.clone(display), renderer: viewport?.snapshot(), renderFailed,contract:window.V3Rotation.stateContract(player,display,window.V3Display.makeCamera(player,display,world),viewport?.observer.snapshot()), comparison: comparison.snapshot(), tutorial:tutorial.snapshot(),map:world.manifest.id==='loop-island'?mapEditor.snapshot():null,trainingAids:{compassVisible:!compassHost.hidden,compass:compassHost.hidden?null:V3BodyCompass.model(player.frame),guidance:V3TutorialGuide.VERSION},tutorialArchives:tutorialArchives.length });
    function animate(now) {
        observeComparison();
        const elapsed = lastTime === null ? 0 : (now - lastTime) / 1000; lastTime = now;
        if (!paused && !dialog.open && !document.hidden) clock.advance(elapsed, dt => {player.step(dt, input(), blocked());if(tutorial.active)tutorial.observe(player,world,display,viewport.orbit);});
        else clock.reset();
        if (now - statusTime > 100) { updateHUD(); statusTime = now; }
        draw(); requestAnimationFrame(animate);
    }
    requestAnimationFrame(animate);
})();
