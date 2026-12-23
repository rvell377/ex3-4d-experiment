(function(root,factory){const node=typeof module==='object'&&module.exports;const api=factory(node?require('../core/contracts.js'):root.V3Contracts,node?require('../map/scoring.js'):root.V3MapScore,node?require('./island_tasks.js'):root.V3IslandTasks,node?require('./spatial_response.js'):root.V3Spatial);if(node)module.exports=api;else root.V3L6=api;})(globalThis,function(C,Score,T,S){
    'use strict';
    const VERSION='l6-session-1',DIRECTION_FAR=4;
    function validateDisplayConfig(a,mode){if(a==null)return;if(a.version!=='comparison-aids-1'||!['controlled','native'].includes(a.profile)||!['six','front','none'].includes(a.projectionScreens)||!['six','front','none'].includes(a.screens)||typeof a.contact!=='boolean'||a.monitor!==(mode==='projection')||a.screens!==(mode==='projection'?a.projectionScreens:'none')||a.informationEquivalent!==null||a.informationEquivalence!=='unvalidated'||a.doNotAssumeEquivalent!==true||a.profile==='native'&&(a.projectionScreens!=='six'||a.contact))throw Error('Invalid comparison aid config');}
    const angle=(a,b)=>{const norm=C.length(a)*C.length(b);return norm?Math.acos(Math.max(-1,Math.min(1,C.dot(a,b)/norm)))*180/Math.PI:null;};
    class Session {
        constructor(world,player,log,condition){
            if(world.manifest.id!=='loop-island')throw Error('L6 requires loop island');
            if(condition.displayAid!=null&&!['standard','front','central','contact'].includes(condition.displayAid))throw Error('Unknown display aid');validateDisplayConfig(condition.displayConfig,condition.display);if(condition.stimulusSeed!=null&&condition.stimulusSeed!==world.manifest.seed)throw Error('Stimulus seed mismatch');this.world=world;this.player=player;this.log=log;this.taskSet=T.resolve(world.manifest,condition.taskSetId,condition.observationOrder??null);const versions=T.versions(world.manifest,this.taskSet,condition.responseVersion);for(const [key,value]of Object.entries(versions))if(condition[key]!=null&&condition[key]!==value)throw Error('Task version mismatch: '+key);this.condition={...C.clone(condition),...versions};for(const point of [this.landmark(this.taskSet.revisit.start).visitPoint,this.landmark(this.taskSet.revisit.target).visitPoint,this.landmark(this.taskSet.direction.origin).visitPoint,...this.taskSet.observations.map(o=>o.position)])if(player.penetrating(point)||!world.supported(point))throw Error('Unsafe task set placement');log.metadata.islandTaskVersions=versions;this.phase='explore';this.visited=new Set();this.revisit=null;this.directions=[];this.memory=null;this.repair=null;this.locations=[];this.editing=false;this.started=player.time;this.outcome=null;this.wallNow=()=>globalThis.performance?.now?.()??Date.now();this.wallStarted=this.wallNow();
            this.emit('started',{version:VERSION,condition:this.condition,sequence:['explore','revisit','direction','memory','repair','localize'],directionFar:this.taskSet.direction.far});
        }
        emit(type,data={}){this.log.record('l6_'+type,this.player.time,{...C.clone(data),elapsedWallSeconds:((this.finishedWall??this.wallNow())-this.wallStarted)/1000});}
        require(phase){if(this.phase!==phase)throw Error('Unexpected L6 phase: '+this.phase);}
        landmark(id){const l=this.world.manifest.landmarks.find(l=>l.id===id);if(!l)throw Error('Unknown landmark');return l;}
        moveTo(point,reason){
            C.finitePoint(point);if(this.player.penetrating(point)||!this.world.supported(point))throw Error('Unsafe task placement');
            const p=this.player,from={...p.position};p.policy.cancel(p,'task-transition');p.position={...point};p.velocity=C.vec();p.teleportDistance+=C.distance(from,point);p.grounded=true;p.frame.reset();p.restTime=0;p.stableTime=0;p.lastSafe={...point};p.checkpoint={...point};p.contacts=[];p.invalidTime=0;p.airStallTime=0;p.previousJump=false;p.recentFalls=[];
            this.emit('transition_teleport',{reason,from,to:point,distance:C.distance(from,point),taskSuccess:false});
        }
        confirm(){
            if(!['explore','revisit','repair'].includes(this.phase)||this.editing)return [];
            const ids=this.player.confirmVisit();
            if(this.phase==='explore'){for(const id of ids)this.visited.add(id);this.emit('explore_visit',{ids,confirmed:[...this.visited]});}
            if(this.phase==='revisit'&&ids.includes(this.taskSet.revisit.target)){this.revisitConfirmed=true;this.endRevisit(true);}
            return ids;
        }
        endExplore(){this.require('explore');if(this.visited.size!==this.world.manifest.landmarks.length)throw Error('Visit every landmark first');this.phase='revisit-brief';this.emit('exploration_completed',{visited:[...this.visited],seconds:this.player.time-this.started});}
        beginRevisit(){this.require('revisit-brief');this.moveTo(this.landmark(this.taskSet.revisit.start).visitPoint,'revisit-start');this.phase='revisit';this.revisitStart=this.player.time;this.revisitDistance=this.player.distance;this.revisitEventIndex=this.log.events.length;this.emit('revisit_started',{start:this.taskSet.revisit.start,target:this.taskSet.revisit.target});}
        endRevisit(success=false){
            this.require('revisit');if(success&&(!this.revisitConfirmed||C.distance(this.player.position,this.landmark(this.taskSet.revisit.target).visitPoint)>this.landmark(this.taskSet.revisit.target).visitRadius))throw Error('Revisit success requires real proximity and confirmation');
            const events=this.log.events.slice(this.revisitEventIndex),recoveries=events.filter(e=>e.type==='recovery');
            this.revisit={outcome:success?'success':'unfinished',seconds:this.player.time-this.revisitStart,physicalDistance:this.player.distance-this.revisitDistance,recoveries:recoveries.length,assisted:recoveries.length>0};
            this.phase='direction-brief';this.emit('revisit_finished',this.revisit);
        }
        beginDirections(){
            this.require('direction-brief');this.moveTo(this.landmark(this.taskSet.direction.origin).visitPoint,'direction-start-after-revisit');
            // A marker extends < 1.6 world units from its anchor. A 2-unit
            // conservative margin excludes every part under any allowed frame/TPS.
            this.directionTargets=this.taskSet.direction.targets.slice();
            if(this.directionTargets.length<2)throw Error('Not enough invisible direction targets');
            this.directionOrigin={...this.player.position};this.directionReference=this.player.frame.snapshot();this.phase='direction';this.emit('direction_started',{targets:this.directionTargets,origin:this.directionOrigin,far:this.taskSet.direction.far,exclusion:'body-radial range + conservative 2-unit marker margin'});
        }
        answerDirection(vector,response=null){
            this.require('direction');if(this.condition.responseVersion===S.VERSION){const d=new S.Draft('direction').restore(response?.model);if(JSON.stringify(d.reference)!==JSON.stringify(this.directionReference)||C.distance(d.answer(),vector)>1e-7)throw Error('Direction response/reference mismatch');}if(C.distance(this.player.position,this.directionOrigin)>1e-6)throw Error('Direction origin moved');C.finitePoint(vector);if(!Number.isFinite(C.length(vector))||C.length(vector)<1e-8)throw Error('0以外の有限な方向ベクトルを入力してください。');
            const target=this.directionTargets[this.directions.length],normalized=Object.fromEntries(C.AXES.map(k=>[k,vector[k]/C.length(vector)]));
            this.directions.push({target,vector:normalized,origin:{...this.directionOrigin},frame:this.player.frame.snapshot(),reference:this.directionReference||null,response:C.clone(response)});this.emit('direction_answered',{target,vector:normalized,index:this.directions.length,response:C.clone(response),reference:this.directionReference||null});
            if(this.directions.length===this.directionTargets.length){this.phase='memory';this.emit('memory_started');}
        }
        validateMap(answer){for(const p of Object.values(answer?.points||{}))if(p&&C.AXES.some(k=>Math.abs(p[k])>1e6))throw Error('座標の絶対値は1000000以下にしてください。');Score.score(this.world.manifest,answer);return C.clone(answer);}
        commitMemory(answer){this.require('memory');this.memory=this.validateMap(answer);this.phase='repair';this.editing=false;this.repairStartPose={position:{...this.player.position},frame:this.player.frame.snapshot()};this.emit('memory_committed',{answer:this.memory});this.emit('repair_started',{initialAnswer:this.memory});return C.clone(this.memory);}
        toggleRepair(){this.require('repair');this.editing=!this.editing;this.player.policy.cancel(this.player,'map-mode-change');this.player.velocity=C.vec();this.emit('repair_mode_changed',{editing:this.editing,position:this.player.position,frame:this.player.frame.snapshot()});}
        commitRepair(answer){this.require('repair');if(!this.editing)throw Error('Enter map editing before committing');this.repair=this.validateMap(answer);this.phase='localize-brief';this.editing=false;this.emit('repair_committed',{answer:this.repair});}
        prepareLocalizationOnly(){this.require('explore');if(this.condition.task!=='localization-only')throw Error('Explicit localization-only condition required');this.phase='localize-brief';this.emit('localization_only_prepared',{exposure:this.condition.exposure});}
        orientObservation(){const o=this.taskSet.observations[this.locations.length];if(o.yawDegrees)this.player.frame.rotate('r','f',o.yawDegrees*Math.PI/180);this.emit('observation_started',{id:o.id,position:o.position,frame:this.player.frame.snapshot()});}
        beginLocalization(){this.require('localize-brief');this.locationPoints=C.clone(this.taskSet.observations.map(o=>o.position));this.phase='localize';this.moveTo(this.locationPoints[0],'unnamed-observation');this.orientObservation();this.locationReady=true;this.emit('correct_map_released',{afterMemory:!!this.memory,afterRepair:!!this.repair,task:this.condition.task||'full'});}
        answerLocation(point,response=null){
            this.require('localize');if(this.condition.responseVersion===S.VERSION){const d=new S.Draft('point').restore(response?.model);if(C.distance(d.answer(),point)>1e-7)throw Error('Location response mismatch');}if(!this.locationReady||C.distance(this.player.position,this.locationPoints[this.locations.length])>1e-6)throw Error('Observation placement required');C.finitePoint(point);if(C.AXES.some(k=>Math.abs(point[k])>1e6))throw Error('座標の絶対値は1000000以下にしてください。');this.locations.push({observationId:this.taskSet.observations[this.locations.length].id,answer:{...point},truth:{...this.locationPoints[this.locations.length]},response:C.clone(response)});this.locationReady=false;this.emit('location_answered',{index:this.locations.length,answer:point,response:C.clone(response)});
            if(this.locations.length===this.locationPoints.length){this.phase='done';this.outcome='completed';this.finishedWall=this.wallNow();this.emit('completed');}
        }
        nextLocalization(){this.require('localize');if(this.locations.length<1||this.locations.length>=this.locationPoints.length||this.locationReady)throw Error('No next localization');this.moveTo(this.locationPoints[this.locations.length],'next-unnamed-observation');this.orientObservation();this.locationReady=true;}
        abort(){if(['done','aborted'].includes(this.phase))return;const from=this.phase;if(from==='revisit')this.endRevisit(false);this.phase='aborted';this.outcome='aborted';this.finishedWall=this.wallNow();this.emit('aborted',{from});}
        policy(){return {canWalk:['explore','revisit','repair'].includes(this.phase)&&!this.editing,canLook:['explore','revisit','direction','repair','localize'].includes(this.phase)&&!this.editing,mapEditable:this.phase==='memory'||this.phase==='repair'&&this.editing,correctMap:this.phase==='localize'||this.phase==='done',far:this.phase==='direction'?this.taskSet.direction.far:20};}
        publicState(){return C.clone({version:VERSION,phase:this.phase,visited:[...this.visited],required:this.world.manifest.landmarks.length,revisit:this.revisit,directionTarget:this.phase==='direction'?this.directionTargets[this.directions.length]:null,directionIndex:this.directions.length,directionTotal:this.directionTargets?.length||0,locationIndex:this.locations.length,locationTotal:this.taskSet.observations.length,revisitStart:this.taskSet.revisit.start,revisitTarget:this.taskSet.revisit.target,directionOriginId:this.taskSet.direction.origin,editing:this.editing,outcome:this.outcome,policy:this.policy()});}
        result(){
            if(!['done','aborted'].includes(this.phase))throw Error('Results withheld until session ends');
            const directional=this.directions.map(d=>({...C.clone(d),angleErrorDegrees:angle(d.vector,Object.fromEntries(C.AXES.map(k=>[k,this.landmark(d.target).mapPoint[k]-d.origin[k]])))}));
            return C.clone({version:VERSION,outcome:this.outcome,condition:this.condition,taskSet:this.taskSet,simulationSeconds:this.player.time-this.started,wallSeconds:this.frozenWallSeconds??(this.finishedWall-this.wallStarted)/1000,exploration:{visited:[...this.visited],total:this.world.manifest.landmarks.length},revisit:this.revisit,direction:directional,memory:this.memory?{answer:this.memory,score:Score.score(this.world.manifest,this.memory)}:null,repair:this.repair?{answer:this.repair,score:Score.score(this.world.manifest,this.repair)}:null,localization:this.locations.map(r=>({...r,error:C.distance(r.answer,r.truth)})),combinedScore:null});
        }
    }
    return {validateDisplayConfig,VERSION,DIRECTION_FAR,Session,angle,resolveTaskSet:T.resolve,validateTaskSet:T.validate,taskVersions:T.versions};
});
