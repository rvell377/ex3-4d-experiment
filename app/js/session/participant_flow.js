(function(root,factory){const node=typeof module==='object'&&module.exports;const api=factory(node?require('./operations.js'):root.V3Operations,node?require('../tutorial/tutorial.js'):root.V3Tutorial,node?require('../tutorial/response_course.js'):root.V3ResponseCourse);if(node)module.exports=api;else root.V3ParticipantFlow=api;})(globalThis,function(O,T,R){
    'use strict';const VERSION='participant-flow-1',TRAINING='participant-training-1';
    const identity=run=>JSON.stringify([run.id,run.participant,run.createdAt]);
    const trainingKey=run=>O.KEY+'.participant-training.'+encodeURIComponent(run.id)+'.'+encodeURIComponent(run.participant);
    const responseKey=run=>R.key(run.participant)+'.run.'+encodeURIComponent(run.id);
    function profiles(run){const modes=[...new Set(run.trials.map(t=>t.mode))],out=[];for(const mode of modes){const trials=run.trials.filter(t=>t.type==='l6'&&t.mode===mode);for(const t of trials.length?trials:[{mode,variant:'A',style:'continuous'}]){const p={mode,variant:t.variant,style:t.style};if(!out.some(x=>JSON.stringify(x)===JSON.stringify(p)))out.push(p);}}return out;}
    function fresh(run){return {version:TRAINING,runId:run.id,participant:run.participant,identity:identity(run),tutorial:new T.Tutorial().save(),source:'participant-interface',updatedAt:null};}
    function validate(record,run){if(!record||record.version!==TRAINING||record.runId!==run.id||record.participant!==run.participant||record.identity!==identity(run))throw Error('練習記録の参加者と運用が一致しません。');return {...record,tutorial:new T.Tutorial(record.tutorial).save()};}
    function nextPractice(run,record){const t=new T.Tutorial(validate(record,run).tutorial);for(const p of profiles(run)){if(t.data.pending){if(!profiles(run).some(x=>JSON.stringify(x)===JSON.stringify(t.data.pending.profile)))throw Error('途中の練習条件が割付と一致しません。');return {profile:t.data.pending.profile,resume:true};}if(!t.commonComplete()||!t.methodComplete(p.mode)||!t.data.ledger.policies.includes(T.policyKey(p)))return {profile:p,resume:false};}return null;}
    const needsResponse=run=>run.trials.some(t=>t.responseVersion==='spatial-handle-map-2');
    function responseFinished(run,response){return !needsResponse(run)||!!response&&R.finished(R.validate(response,run.participant));}
    function evidence(run,record,response){record=validate(record,run);if(nextPractice(run,record)||!responseFinished(run,response))throw Error('この参加者の練習がまだ完了していません。');const t=record.tutorial;
        const verified=(id,mode=null)=>t.history.some(h=>h.step===id&&h.tutorialVersion===T.VERSION&&(!mode||h.mode===mode));
        if(!T.COMMON.every(id=>verified(id))||!profiles(run).every(p=>[...T.METHODS[p.mode],'normal-aids'].every(id=>verified(id,p.mode))))throw Error('本人の実操作による達成記録が不足しています。');
        return {source:'participant-guided-20',version:T.VERSION,flowVersion:VERSION,participant:run.participant,runId:run.id,identity:identity(run),at:Date.now(),ledger:t.ledger,profiles:profiles(run),trainingKey:trainingKey(run),historyHash:O.hash(JSON.stringify(t.history)),responsePractice:needsResponse(run)?{version:response.version,responseVersion:response.responseVersion,key:responseKey(run),completed:response.completed,historyHash:O.hash(JSON.stringify(response.history))}:null};
    }
    function decision(run,record=null,response=null){if(!run)return {stage:'unprepared'};O.validateProtocol(run);if(!run.participantFlow||run.participantFlow.version!==VERSION||run.participantFlow.identity!==identity(run))return {stage:'introduction'};
        if(!run.training){record=record||fresh(run);const practice=nextPractice(run,record);if(practice)return {stage:'tutorial',...practice};if(!responseFinished(run,response))return {stage:'response'};evidence(run,record,response);return {stage:'training-ready'};}
        if(run.training.source==='participant-guided-20'&&(run.training.identity!==identity(run)||run.training.version!==T.VERSION||!profiles(run).every(p=>run.training.profiles?.some(x=>JSON.stringify(x)===JSON.stringify(p)))))throw Error('確認済みの練習と現在の条件が一致しません。実験者に確認してください。');
        const review=O.reviewDue(run);if(review)return {stage:'review',review};const trial=O.next(run);if(trial)return {stage:'trial',trial};if(run.trials.some(t=>!run.results[t.id]))throw Error('次の課題を決定できません。');return {stage:'done'};
    }
    function link(file,run,extra={}){return file+'?'+new URLSearchParams({flow:run.id,...extra}).toString();}
    function route(run,state){if(state.stage==='tutorial')return link('index.html',run);if(state.stage==='response')return link('response_practice.html',run);if(state.stage==='trial')return link(state.trial.type==='l6'?'l6.html':'battery.html',run,{run:run.id,trial:state.trial.id});return link('participant.html',run);}
    return {VERSION,TRAINING,identity,trainingKey,responseKey,profiles,fresh,validate,nextPractice,needsResponse,responseFinished,evidence,decision,link,route};
});
