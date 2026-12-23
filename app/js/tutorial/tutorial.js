(function (root, factory) {
    const node = typeof module === 'object' && module.exports;
    const api = factory(node ? require('../core/contracts.js') : root.V3Contracts, node ? require('../render/display4d.js') : root.V3Display);
    if (node) module.exports = api; else root.V3Tutorial = api;
})(globalThis, function (C, D) {
    'use strict';
    const VERSION = 'guided-tutorial-5', STORAGE_KEY = 'experiment3-tutorial-v1';
    const COMMON = ['walk','extra','rotate','jump','fall','camera','confirm','mini-route','mini-question'];
    const METHODS = { projection: ['projection-scale','projection-clip','projection-screens','observation-controls','body-controls','outer-drag','compass'], slice: ['slice-appear','slice-rotate','slice-surface','observation-controls','body-controls','outer-drag','compass'] };
    const point = (...args) => C.vec(...args);
    const choices = (...pairs) => pairs.map(([id,label]) => ({ id,label }));
    const STEPS = {
        walk: { title:'歩いて、見回す', text:'画面をクリックし、W/S・A/Dで目標ガイドの位置へ歩きます。左ドラッグで左右と上下も見回してください。', hint:'目標は正面の広場。黄色が前方、紫が追加方向です。見回した後、向きを初期化しても構いません。', start:point(0,0,-1,0), goal:point(0,0,.5,0) },
        extra: { title:'追加方向へ、橋を渡る', text:'Q/Eは左右・前後とは別の方向です。Eで橋を渡り、橙の門Bへ近づいてEnterで訪問を確認してください。', hint:'分離操作ではキーを離して停止し、Eを押し直します。単発送りでは10回で5単位進みます。', start:point(0,0,2,0), goal:point(0,0,2,5) },
        rotate: { title:'4D方向を変えてから歩く', text:'Shift＋左ドラッグの横移動で、前方を追加方向へ約45°回します。その後Wで斜めの目標へ歩いてください。', hint:'分離操作では接地して停止してから回転します。前方のW成分が0.7前後になる向きが目安です。', start:point(0,0,2,0), goal:point(0,0,3.1,1.1) },
        jump: { title:'跳んで、同じ足場へ着地する', text:'Spaceでジャンプし、実際に浮き上がってから足場へ着地してください。', hint:'この練習以外の主要経路は歩いて進めます。キーを押すだけでは達成になりません。', start:point(0,0,0,0) },
        fall: { title:'足場の外と、落下からの復帰', text:'Eで追加方向の床の端へ進み、実際に落下して自動復帰を体験してください。ここには橋がありません。', hint:'落下すると安定した足場へ戻ります。手動の復帰ボタンだけでは、この項目は達成しません。', start:point(0,0,-.5,0), goal:point(0,0,-.5,2.2) },
        camera: { title:'4D眼の配置と、外側の表示', text:'Cで4D眼を後方追従へ切り替え、身体基準へ戻します。Ctrl＋左ドラッグ／右ドラッグで外側の3D表示も回してみてください。眼の配置と俯瞰は別の設定です。', hint:'Ctrl＋左ドラッグ／右ドラッグはプレイヤーの位置や4D方向を変えません。「外側を俯瞰へ戻す」で表示を整えられます。', start:point(0,0,1,0) },
        confirm: { title:'目印は、近づいてから確認する', text:'青い灯台Aまで歩き、Enterで訪問を確定してください。見えているだけでは訪問になりません。', hint:'距離は実際の4D空間で判定します。', start:point(0,0,-1,0), goal:point(0,0,0,0) },
        'mini-route': { title:'短い課題：紫のT塔へ', text:'紫のT塔Cへ歩き、Enterで確認してください。前後と左右を組み合わせて経路をたどります。', hint:'目印は形と色が違います。確認図も利用できます。', start:point(0,0,2,0), goal:point(2,0,3.5,0) },
        'mini-question': { title:'短い課題：帰る方向を考える', text:'今いる紫のT塔Cから、青い灯台Aへ戻る方向を選んでください。今回は初期の向きに戻しています。', hint:'これは練習です。間違えても観察し直して回答できます。', start:point(2,0,3.5,0), choices:choices(['home','左後ろ（−X / −Z）'],['front','正面（＋Z）'],['right','右（＋X）'],['extra','追加方向（＋W）']), correct:'home', explanation:'AはCよりXもZも小さい位置にあり、Wは同じです。' },
        'policy-check': { title:'分離操作の差分練習', text:'歩行を止め、Q/Eを押し直して目標まで進んでください。単発は0.5単位、連続は押している間だけ動きます。', hint:'追加移動中は歩行や4D回転を行いません。', start:point(0,0,2,0), goal:point(0,0,2,1) },
        'projection-scale': { title:'投影：近づくほど大きくなる', text:'Eで橙の門Bへ1単位近づき、Qで元の目標ガイドの位置へ戻ってください。その間の門の大きさを観察し、下で回答します。', hint:'奥行きは固定のWではなく、カメラの追加方向です。この練習は初期方向で行います。', start:point(0,0,2,1), goal:point(0,0,2,1), choices:choices(['larger','近づくほど大きく見える'],['same','追加方向に動いても大きさは変わらない'],['smaller','近づくほど小さく見える']), correct:'larger', explanation:'4Dの奥行きが小さくなると投影が拡大し、最終画面でも大きくなります。' },
        'projection-clip': { title:'投影：身体と眼、重なりと近接面', text:'投影眼は身体より追加方向の後方にあります。見えている橙の門Bも、身体からは1単位離れています。まずEnterで未到達を確認し、Eで約1単位進んで消失を観察してからQで目標へ戻ってください。', hint:'Eで進むと、身体からは門を離れる一方、後方の投影眼は門へ近づきます。見えている像と身体の接触位置は別です。', start:point(0,0,2,6), goal:point(0,0,2,6), choices:choices(['near','投影眼の近接面を越え、表示する側から外れた'],['deleted','物体がワールドから削除された'],['collision','表示されない物体には衝突しない']), correct:'near', explanation:'身体・投影眼・画面上の像は別です。近接面の外でも物体や足場は存在します。' },
        'slice-appear': { title:'スライス：断面を横切ると現れる', text:'Eで橙の門Bの断面まで1単位進み、門が現れたらQで元の目標ガイドの位置へ戻ってください。', hint:'近くても断面の外なら見えません。見えない場所にも物体や床は存在します。', start:point(0,0,2,4), goal:point(0,0,2,4), choices:choices(['plane','物体が現在の断面を横切った'],['distance','3Dで近づいた物体はすべて表示される'],['deleted','見えない物体は消滅している']), correct:'plane', explanation:'スライスはプレイヤーを通る断面を表示します。追加方向への移動で断面に入る物体が変わります。' },
        'slice-rotate': { title:'スライス：回転で断面が変わる', text:'その場でShift＋左ドラッグを横に動かし、紫のT塔Cが断面から外れる様子を観察します。その後「向きを初期化」で元へ戻してください。', hint:'分離操作では停止中に回転します。プレイヤーを動かさずに見える構造が変わります。', start:point(0,0,1,0), choices:choices(['normal','断面の向きが変わった'],['move','回転するたび身体も移動する'],['axis','いつもworld Wに垂直な断面のまま']), correct:'normal', explanation:'回転はプレイヤーを支点に断面の向きを変えます。world座標や重力は変えません。' },
        'projection-screens': {title:'投影：中央像と6面の影',text:'6面の影を一度OFFにしてからONにし、手前・奥・左・右・上・下の各ボタンで同じ像を観察してください。最後に「外側を俯瞰へ戻す」で自由観察へ戻します。',hint:'6面は中央の3D像を各面へ直交投影した影です。6つの4Dカメラでも、歩行する壁でもありません。左右・上下は像空間の軸です。',start:point(0,0,1,0),choices:choices(['shadow','中央の3D像を6面へ写した影'],['cameras','6つの異なる4D眼からの景色'],['walls','身体が衝突する6枚の壁']),correct:'shadow',explanation:'面スナップは外側の観察だけを変えます。身体・4D方向・足場は変わりません。'},
        'slice-surface': {title:'スライス：不透明な面と輪郭',text:'輪郭を一度OFFにし、床・壁の面と陰影を観察してからONに戻してください。通常面は手前が奥を隠します。下で見え方の理由を回答します。',hint:'足元・接触補助や練習専用の壁越し輪郭は、実際の断面とは別です。6面断面は比較画面の物体観察用で、投影の影とは異なります。',start:point(0,0,1,0),choices:choices(['surface','厚みのない断面を不透明な面として表示している'],['thickness','見やすくするため断面にW方向の厚みを加えている'],['ghost','通常面は壁越しの補助表示である']),correct:'surface',explanation:'断面に厚みは足しません。現在の追加方向nに垂直な断面で、手前の面が奥を隠します。'},
        'observation-controls': {title:'身体の向きと、外側の観察',text:'外側の観察を「斜め俯瞰」と「モニター正面」に切り替え、像を拡大・縮小してください。最後に「身体基準の正面」へ戻します。身体を歩かせたり回したりせずに行います。',hint:'俯瞰は局所の像を見る操作です。4D眼や身体の前方f、追加方向nは変わりません。Ctrl＋左ドラッグ／右ドラッグやホイールでも外側観察を操作できます。',start:point(0,0,1,0),choices:choices(['outer','変えたのは外側から像を見るカメラ'],['body','観察を回すたび身体の前方も回る'],['axis','俯瞰にするとworld YとWを交換する']),correct:'outer',explanation:'外側観察と移動基準は別です。WASD/QEは同じ身体基底を使います。'},
        'body-controls': {title:'身体を支点に、4D方向を調整',text:'下の回転パネルで「視点基準・前／追加 f-n」を選び、＋90°と−90°を操作します。最後に「標準：法線W」の身体基底プリセットを適用してください。',hint:'この操作は外側カメラではなく身体の4D基底を回します。位置と重力は変えません。分離操作では接地して停止してから行います。',start:point(0,0,1,0),choices:choices(['frame','身体の基底と断面の向きが変わる'],['outside','外側カメラだけを回す'],['position','回転のたび身体を別の座標へ移す']),correct:'frame',explanation:'同じ基底を投影とスライスで共有します。Yを含む物体回転は別の観察台で練習できます。'},
        'normal-aids': { title:'通常の補助条件で、もう一度歩く', text:'壁越し輪郭と目印の延長表示を終了しました。足元補助と深度色を一度OFFにし、目標ガイドまで歩いてください。', hint:'通常条件では補助を必要に応じて使えます。練習を終えると開始前の設定へ戻ります。', start:point(0,0,0,0), goal:point(1,0,.7,0) }
    };
    STEPS['outer-drag']={title:'普通のドラッグで外側を観察する',text:'「外側モニターを観察」に切り替え、図を左ドラッグしてください。身体コンパスが変わらないことを確認し、「歩く・見回す」に戻します。',hint:'外側観察中は歩行キーも停止します。像を回しても、身体の前方fや追加nは回りません。',start:point(0,0,1,0),choices:choices(['outer','外側の観察だけが変わり、身体は変わらない'],['body','身体も同じだけ回る']),correct:'outer',explanation:'操作する対象を切り替えました。外側カメラと身体の向きは別です。'};
    STEPS.compass={title:'身体コンパスで追加方向を読む',text:'「歩く・見回す」のままShift＋左ドラッグで身体を回し、紫の追加nを観察します。最後に「向きを初期化」で戻してください。',hint:'細い線は世界X/Z/W、色の線は身体の右r・前f・追加nです。成分欄は重なって見える方向も区別できます。',start:point(0,0,1,0),choices:choices(['basis','追加nは身体の回転に追随し、世界W固定ではない'],['fixed','追加nはいつも世界Wに固定される']),correct:'basis',explanation:'身体の基底に追随するnが追加方向です。外側カメラはこの基底を変えません。'};
    STEPS['normal-aids'].text='案内矢印とコンパスを外しました。足元補助と深度色をOFFにして、右へ1単位、前へ0.7単位ほど歩きます。';
    const blank = () => ({ version: VERSION, worldVersion: C.VERSIONS.tutorialWorld, taskVersion: C.VERSIONS.tutorialTask, ledger: { common: [], methods: { projection: [], slice: [] }, policies: [] }, pending: null, history: [] });
    const policyKey = profile => profile.variant === 'C' || (profile.variant === 'B' && profile.mode === 'slice') ? `separated/${profile.style}` : 'free';
    function validateProfile(p) { if (!p || !['A','B','C'].includes(p.variant) || !['projection','slice'].includes(p.mode) || !['discrete','continuous'].includes(p.style)) throw Error('Invalid tutorial profile'); return p; }
    function validateSave(value,legacy=null) {
        const methods=legacy==='guided-tutorial-4'?{projection:['projection-scale','projection-clip','projection-screens','observation-controls','body-controls'],slice:['slice-appear','slice-rotate','slice-surface','observation-controls','body-controls']}:legacy==='guided-tutorial-3'?{projection:['projection-scale','projection-clip','projection-screens'],slice:['slice-appear','slice-rotate','slice-surface']}:legacy?{projection:['projection-scale','projection-clip'],slice:['slice-appear','slice-rotate']}:METHODS;
        const v = C.clone(value), checkList = (list, allowed) => Array.isArray(list) && list.length === new Set(list).size && list.every(id => allowed.includes(id));
        if (v.version !== (legacy||VERSION) || v.worldVersion !== (legacy==='guided-tutorial-1'?'tutorial-island-1':C.VERSIONS.tutorialWorld) || v.taskVersion !== (legacy==='guided-tutorial-1'?'tutorial-practice-1':legacy==='guided-tutorial-2'?'tutorial-practice-2':legacy==='guided-tutorial-3'?'tutorial-practice-3':legacy==='guided-tutorial-4'?'tutorial-practice-4':C.VERSIONS.tutorialTask) || !v.ledger || !checkList(v.ledger.common,COMMON) || !checkList(v.ledger.policies,['free','separated/discrete','separated/continuous'])) throw Error('Tutorial progress version/ledger mismatch');
        for (const mode of ['projection','slice']) if (!checkList(v.ledger.methods?.[mode],[...methods[mode],'normal-aids'])) throw Error('Invalid method ledger');
        if (!Array.isArray(v.history) || v.history.length > 200) throw Error('Invalid tutorial history');
        if (v.pending) {
            const p = v.pending; validateProfile(p.profile);
            if(p.plan?.[0]==='policy-check'&&policyKey(p.profile)==='free')throw Error('Free movement does not require separated practice');
            const full = [...COMMON,...methods[p.profile.mode],'normal-aids'], delta = [...(p.plan?.[0] === 'policy-check' ? ['policy-check'] : []),...methods[p.profile.mode],'normal-aids'];
            const upgrade=[...(p.plan?.[0]==='policy-check'?['policy-check']:[]),'outer-drag','compass','normal-aids'];
            const expected = p.scope === 'full' ? full : p.scope === 'difference' ? delta : p.scope==='upgrade'&&!legacy&&METHODS[p.profile.mode].filter(id=>!['outer-drag','compass'].includes(id)).every(id=>v.ledger.methods[p.profile.mode].includes(id))?upgrade:null;
            if (!expected || JSON.stringify(p.plan) !== JSON.stringify(expected) || !Number.isInteger(p.index) || p.index < 0 || p.index >= p.plan.length || typeof p.seed !== 'string' || !p.seed || p.seed.length > 100 || typeof p.runId !== 'string') throw Error('Invalid tutorial checkpoint');
            if (['difference','upgrade'].includes(p.scope) && !COMMON.every(id => v.ledger.common.includes(id))) throw Error('Difference course requires common practice');
            for (const id of p.plan.slice(0,p.index)) if (COMMON.includes(id) ? !v.ledger.common.includes(id) : id === 'policy-check' ? !v.ledger.policies.includes(policyKey(p.profile)) : !v.ledger.methods[p.profile.mode].includes(id)) throw Error('Unverified prior lesson');
        }
        return v;
    }
    class Tutorial {
        constructor(saved = null) {
            if(['guided-tutorial-1','guided-tutorial-2','guided-tutorial-3','guided-tutorial-4'].includes(saved?.version)){
                const from=saved.version,migrated=validateSave(saved,from),oldPlan=migrated.pending?.plan;
                Object.assign(migrated,{version:VERSION,worldVersion:C.VERSIONS.tutorialWorld,taskVersion:C.VERSIONS.tutorialTask});
                if(from==='guided-tutorial-1')migrated.ledger.methods.projection=[];
                if(migrated.pending){const p=migrated.pending,oldIndex=p.index,oldStep=oldPlan[oldIndex];
                    p.plan=[...(p.scope==='full'?COMMON:oldPlan[0]==='policy-check'?['policy-check']:[]),...METHODS[p.profile.mode],'normal-aids'];
                    if(from==='guided-tutorial-1'&&p.profile.mode==='projection')p.index=p.scope==='full'?Math.min(oldIndex,COMMON.length):0;
                    else if(oldStep==='normal-aids')p.index=p.plan.indexOf(from==='guided-tutorial-4'?'outer-drag':from==='guided-tutorial-3'?'observation-controls':p.profile.mode==='projection'?'projection-screens':'slice-surface');
                    else p.index=p.plan.indexOf(oldStep);
                }
                migrated.history=migrated.history.map(r=>({...r,tutorialVersion:r.tutorialVersion||from}));
                migrated.migration={from,projectionReset:from==='guided-tutorial-1',displayLessonsAdded:true,commonRetained:true};saved=validateSave(migrated);
            }
            this.data = saved ? validateSave(saved) : blank(); this.active = false; this.ready = false; this.answerFeedback = ''; this.attempt = 0;
        }
        commonComplete() { return COMMON.every(id => this.data.ledger.common.includes(id)); }
        methodComplete(mode) { return [...METHODS[mode],'normal-aids'].every(id => this.data.ledger.methods[mode].includes(id)); }
        begin(scope, profile, seed, runId, player, log) {
            if (this.active) throw Error('Tutorial already active');
            let pending;
            if (scope === 'resume') { if (!this.data.pending) throw Error('No tutorial checkpoint'); pending = C.clone(this.data.pending); }
            else {
                validateProfile(profile); if (!['full','difference'].includes(scope) || (scope === 'difference' && !this.commonComplete())) throw Error('Common tutorial is required first');
                const upgrade=scope==='difference'&&this.data.migration?.from==='guided-tutorial-4'&&!this.methodComplete(profile.mode)&&METHODS[profile.mode].filter(id=>!['outer-drag','compass'].includes(id)).every(id=>this.data.ledger.methods[profile.mode].includes(id));
                const plan = [...(scope === 'full' ? COMMON : policyKey(profile)!=='free'&&!this.data.ledger.policies.includes(policyKey(profile)) ? ['policy-check'] : []),...(upgrade?['outer-drag','compass']:METHODS[profile.mode]),'normal-aids'];
                pending = { scope:upgrade?'upgrade':scope, profile: C.clone(profile), seed, plan, index: 0, runId };
            }
            this.previousRunId = pending.runId; pending.runId = runId; this.data.pending = pending;
            this.profile = pending.profile; this.plan = pending.plan; this.index = pending.index; this.log = log; this.active = true;
            log.record(scope === 'resume' ? 'tutorial_resumed' : 'tutorial_started', player.time, { version: VERSION, scope: pending.scope, plan: this.plan, profile: this.profile, previousRunId: this.previousRunId, practice: true });
            return this.preparation();
        }
        preparation() { return C.clone({ id: this.plan[this.index], ...STEPS[this.plan[this.index]] }); }
        enter(player) {
            this.attempt++; this.requirements=[];this.nearGoal=false; this.ready = false; this.answerCorrect = false; this.answerFeedback = ''; this.cursor = this.log.events.length;
            this.base = { position: { ...player.position }, frame: player.frame.snapshot(), physicalDistance: player.distance };
            this.lastPosition = { ...player.position }; this.lastInput = { blocked: true, input: {} };
            this.stats = { looked: 0, pitch: 0, forwardTravel: 0, extraTravel: 0, jumped: false, landed: false, maxY: player.position.y, falls: 0, visits: [], cameras: [], orbited: false, nTurn: 0, sequence: 0, depthMin: null, depthMax: null, away: false, unaided: 0, extraCompleted: 0, extraStarted: 0,faces:[],screenOff:false,screenOn:false,outlineOff:false,outlineOn:false,observerReset:false,observerPresets:[],zoomed:false,bodyRotations:0,bodyPreset:false,inputTargets:[],outerDragged:false,bodyReset:false };
            this.log.record('tutorial_step_started',player.time,{step:this.plan[this.index],index:this.index,attempt:this.attempt,profile:this.profile,practice:true});
        }
        observe(player, world, display, orbit = {yaw:0,pitch:0}) {
            if (!this.active || !this.base) return;
            const id = this.plan[this.index], def = STEPS[id], events = this.log.events.slice(this.cursor); this.cursor = this.log.events.length;
            let teleported = false;
            for (const e of events) {
                if(e.type==='observation_input_changed'&&!this.stats.inputTargets.includes(e.data.target))this.stats.inputTargets.push(e.data.target);
                if(e.type==='display_orbit_changed'&&e.data.reason==='outer-drag'&&e.data.button===0&&e.data.inputTarget==='outer')this.stats.outerDragged=true;
                if(e.type==='frame_reset')this.stats.bodyReset=true;
                if (e.type === 'movement_input') this.lastInput = e.data;
                if (e.type === 'recovery' || e.type === 'tutorial_placement') { teleported = true; if (e.data.reason === 'fall') this.stats.falls++; }
                if (e.type === 'jump') this.stats.jumped = true;
                if (e.type === 'landed' && this.stats.jumped) this.stats.landed = true;
                if (e.type === 'landmark_confirmed' && !this.stats.visits.includes(e.data.landmarkId)) this.stats.visits.push(e.data.landmarkId);
                if (id === 'projection-clip' && e.type === 'visit_rejected' && C.distance(e.data.position,def.start)<.38) this.stats.overlapRejected = true;
                if (e.type === 'display_changed' && e.data.before.camera !== e.data.after.camera) this.stats.cameras.push(e.data.after.camera);
                if (e.type === 'display_orbit_changed' && Math.hypot(e.data.orbit?.yaw || 0,e.data.orbit?.pitch || 0) > .1) this.stats.orbited = true;
                if(e.type==='display_orbit_changed'&&e.data.reason==='preset'&&!this.stats.observerPresets.includes(e.data.orbit?.kind))this.stats.observerPresets.push(e.data.orbit?.kind);
                if(e.type==='display_orbit_changed'&&e.data.reason==='zoom')this.stats.zoomed=true;
                if(e.type==='body_rotated')this.stats.bodyRotations++;
                if(e.type==='body_preset_applied'&&e.data.id==='standard')this.stats.bodyPreset=true;
                if(e.type==='display_face_snapped'&&!this.stats.faces.includes(e.data.face))this.stats.faces.push(e.data.face);
                if(e.type==='display_orbit_changed'&&e.data.reason==='reset')this.stats.observerReset=true;
                if(e.type==='display_changed'){
                    if(!e.data.after.screens)this.stats.screenOff=true;
                    if(this.stats.screenOff&&e.data.after.screens)this.stats.screenOn=true;
                    if(!e.data.after.outlines)this.stats.outlineOff=true;
                    if(this.stats.outlineOff&&e.data.after.outlines)this.stats.outlineOn=true;
                }
                if (e.type === 'extra_motion_started') this.stats.extraStarted++;
                if (e.type === 'extra_motion_finished' && e.data.outcome === 'completed') this.stats.extraCompleted++;
            }
            const delta = Object.fromEntries(C.AXES.map(k => [k, teleported ? 0 : player.position[k]-this.lastPosition[k]])); this.lastPosition = {...player.position};
            if (!this.lastInput.blocked) {
                if ((this.lastInput.input.forward || 0) > 0) this.stats.forwardTravel += Math.max(0,C.dot(delta,player.frame.f));
                if (this.lastInput.input.extra) this.stats.extraTravel += Math.abs(C.dot(delta,player.frame.n));
                if (player.grounded && !display.contact && !display.depthColor && !display.outlineXray && display.occlusion && ['forward','right','extra'].some(k=>this.lastInput.input[k])) this.stats.unaided += C.length(delta);
            }
            this.stats.looked = Math.max(this.stats.looked,Math.acos(Math.max(-1,Math.min(1,C.dot(player.frame.f,this.base.frame.f)))));
            this.stats.pitch = Math.max(this.stats.pitch,Math.abs(player.frame.pitch-this.base.frame.pitch));
            this.stats.nTurn = Math.max(this.stats.nTurn,Math.acos(Math.max(-1,Math.min(1,C.dot(player.frame.n,this.base.frame.n)))));
            this.stats.maxY = Math.max(this.stats.maxY,player.position.y);
            if (C.distance(player.position,this.base.position) >= .8 && this.stats.extraTravel >= .6) this.stats.away = true;
            if (['projection-scale','projection-clip','slice-appear','slice-rotate'].includes(id)) {
                const marker = world.manifest.landmarks.find(l=>l.id===(id==='slice-rotate'?'x-site':'w-site'));
                const camera = D.makeCamera(player,display,world), depth = C.dot(marker.anchor,camera.frame.n)-C.dot(camera.eye,camera.frame.n);
                this.stats.depthMin = this.stats.depthMin===null ? depth : Math.min(this.stats.depthMin,depth); this.stats.depthMax = this.stats.depthMax===null ? depth : Math.max(this.stats.depthMax,depth);
                const half = Math.abs(camera.frame.n.x)*.6+Math.abs(camera.frame.n.z)*.15+Math.abs(camera.frame.n.w)*.15;
                const offset = C.dot(marker.anchor,camera.frame.n)-C.dot(player.position,camera.frame.n);
                const visible = this.profile.mode==='slice' ? Math.abs(offset)<=half+1e-6 : depth+half>=display.near4D;
                const expected = id==='slice-appear' ? [false,true,false] : [true,false,true];
                if (visible===expected[this.stats.sequence]) this.stats.sequence++;
            }
            const traveled = player.distance-this.base.physicalDistance, near = def.goal ? C.distance(player.position,def.goal)<(id==='extra'?.65:id==='rotate'?.5:.38) : true;
            const q = (label,done) => ({label,done:Boolean(done)}), s=this.stats; let requirements=[];
            if(id==='walk') requirements=[q('実際に歩く',traveled>=1),q('左右を見回す',s.looked>=.12),q('上下を見回す',s.pitch>=.08),q('目標ガイドへ到達',near&&player.grounded)];
            if(id==='extra') requirements=[q('追加方向へ移動',s.extraTravel>=4),q('門Bへ到達',near),q('EnterでBを確認',s.visits.includes('w-site'))];
            if(id==='rotate') requirements=[q('追加4D回転',s.nTurn>=.3&&C.dot(player.frame.f,this.base.frame.n)>.25),q('新しい前方へ歩く',s.forwardTravel>=.6),q('斜めの目標へ到達',near&&player.grounded)];
            if(id==='jump') requirements=[q('実際に浮き上がる',s.jumped&&s.maxY-this.base.position.y>.25),q('足場へ着地',s.landed&&player.grounded)];
            if(id==='fall') requirements=[q('床の外で実際に落下',s.falls>0),q('自動復帰して接地',s.falls>0&&player.grounded&&world.supported(player.position))];
            if(id==='camera') requirements=[q('三人称に切替',s.cameras.includes('tps')),q('一人称へ戻す',s.cameras.includes('fps')&&display.camera==='fps'),q('外側の表示を回す',s.orbited)];
            if(id==='confirm') requirements=[q('灯台Aへ歩く',traveled>.4&&near),q('EnterでAを確認',s.visits.includes('home'))];
            if(id==='mini-route') requirements=[q('T塔Cへ歩く',traveled>1.2&&near),q('EnterでCを確認',s.visits.includes('x-site'))];
            if(id==='mini-question') requirements=[q('帰る方向を回答',this.answerCorrect)];
            if(id==='policy-check') requirements=[q('追加方向へ移動',s.extraTravel>.8&&near),q('選んだ送り操作を実行',this.profile.style==='discrete'?s.extraCompleted>=2:s.extraStarted>=1)];
            if(id==='projection-scale') requirements=[q('近づいて目標へ戻る',s.away&&near&&s.extraTravel>=1.2),q('奥行きの変化を体験',s.depthMax-s.depthMin>=.7),q('大きさの変化を回答',this.answerCorrect)];
            if(['projection-clip','slice-appear'].includes(id)) requirements=[q('出現・消失と復帰を体験',s.sequence>=3&&near&&s.extraTravel>=1),q('理由を回答',this.answerCorrect)];
            if(id==='projection-clip') requirements.unshift(q('重なっても未到達と確認',s.overlapRejected));
            if(id==='slice-rotate') requirements=[q('その場で断面を回す',s.nTurn>=.2&&C.distance(player.position,this.base.position)<.15),q('消えてから元に戻る',s.sequence>=3&&C.dot(player.frame.n,this.base.frame.n)>.995),q('理由を回答',this.answerCorrect)];
            if(id==='projection-screens')requirements=[q('6面の影をOFFからONへ',s.screenOff&&s.screenOn&&display.screens),q('6方向から観察',s.faces.length===6),q('自由観察に戻す',s.observerReset&&!orbit.face),q('影の意味を回答',this.answerCorrect)];
            if(id==='slice-surface')requirements=[q('輪郭をOFFからONへ',s.outlineOff&&s.outlineOn&&display.outlines),q('断面の面の意味を回答',this.answerCorrect)];
            if(id==='observation-controls')requirements=[q('俯瞰と正面を観察',s.observerPresets.includes('overview')&&s.observerPresets.includes('front')),q('外側ズームを試す',s.zoomed),q('身体基準の正面へ戻る',orbit.kind==='walk'),q('身体位置・基底は同じ',C.distance(player.position,this.base.position)<.1&&C.dot(player.frame.f,this.base.frame.f)>.9999&&C.dot(player.frame.n,this.base.frame.n)>.9999),q('違いを回答',this.answerCorrect)];
            if(id==='body-controls')requirements=[q('回転調整を2回操作',s.bodyRotations>=2&&s.nTurn>.3),q('標準の身体基底へ戻す',s.bodyPreset&&C.dot(player.frame.n,this.base.frame.n)>.9999),q('身体位置は同じ',C.distance(player.position,this.base.position)<.1),q('回転の意味を回答',this.answerCorrect)];
            if(id==='outer-drag')requirements=[q('外側モニターを選ぶ',s.inputTargets.includes('outer')),q('左ドラッグで外側を回す',s.outerDragged),q('歩く・見回すへ戻す',s.inputTargets.at(-1)==='body'),q('身体位置・向きは同じ',C.distance(player.position,this.base.position)<.1&&C.dot(player.frame.f,this.base.frame.f)>.9999&&C.dot(player.frame.n,this.base.frame.n)>.9999),q('違いを回答',this.answerCorrect)];
            if(id==='compass')requirements=[q('身体を4D回転する',s.nTurn>.3),q('身体の向きを初期化する',s.bodyReset&&C.dot(player.frame.n,this.base.frame.n)>.9999),q('身体位置は同じ',C.distance(player.position,this.base.position)<.1),q('追加方向の意味を回答',this.answerCorrect)];
            if(id==='normal-aids') requirements=[q('通常の補助条件で歩く',s.unaided>=.6),q('指定された位置へ到達',near&&player.grounded)];
            this.nearGoal=near;this.requirements=requirements; this.ready=requirements.length>0&&requirements.every(r=>r.done);
        }
        answer(id,player) {
            const def=STEPS[this.plan[this.index]]; if(!this.active||!def.choices?.some(c=>c.id===id)) throw Error('No such practice answer');
            this.answerCorrect=id===def.correct; this.answerFeedback=this.answerCorrect?def.explanation:'もう一度、位置や見え方を確かめて回答してください。';
            this.log.record('tutorial_answered',player.time,{step:this.plan[this.index],answer:id,correct:this.answerCorrect,practice:true});
        }
        advance(player) {
            if(!this.active||!this.ready) throw Error('Practice actions not completed');
            const id=this.plan[this.index], record={tutorialVersion:VERSION,step:id,mode:this.profile.mode,policy:policyKey(this.profile),attempt:this.attempt,runId:this.data.pending.runId,stats:C.clone(this.stats),time:player.time};
            this.log.record('tutorial_step_completed',player.time,{...record,practice:true});this.data.history.push(record);this.data.history=this.data.history.slice(-200);
            const list=COMMON.includes(id)?this.data.ledger.common:id==='policy-check'?null:this.data.ledger.methods[this.profile.mode]; if(list&&!list.includes(id))list.push(id);
            if(['extra','policy-check','normal-aids'].includes(id)&&!this.data.ledger.policies.includes(policyKey(this.profile)))this.data.ledger.policies.push(policyKey(this.profile));
            if(++this.index===this.plan.length){this.log.record('tutorial_completed',player.time,{version:VERSION,profile:this.profile,scope:this.data.pending.scope,practice:true});this.active=false;this.data.pending=null;return null;}
            this.data.pending.index=this.index;return this.preparation();
        }
        revisit(previous,player) { if(!this.active)throw Error('No active tutorial');if(previous)this.index=Math.max(0,this.index-1);this.data.pending.index=this.index;this.log.record('tutorial_step_retried',player.time,{index:this.index,step:this.plan[this.index],previous});return this.preparation(); }
        interrupt(player) { if(!this.active)return;this.log.record('tutorial_interrupted',player.time,{step:this.plan[this.index],index:this.index,practice:true});this.active=false; }
        save() { return C.clone(this.data); }
        snapshot() { return {version:VERSION,active:this.active,index:this.index,plan:C.clone(this.plan||[]),profile:C.clone(this.profile||null),step:this.active?this.preparation():null,ready:this.ready,stats:C.clone(this.stats||{}),nearGoal:this.nearGoal,requirements:C.clone(this.requirements||[]),answerFeedback:this.answerFeedback,attempt:this.attempt,commonComplete:this.commonComplete(),ledger:C.clone(this.data.ledger),canResume:Boolean(this.data.pending)}; }
    }
    return { Tutorial, VERSION, STORAGE_KEY, COMMON, METHODS, STEPS, validateSave, validateProfile, policyKey };
});
