(function(root,factory){const node=typeof module==='object'&&module.exports;const api=factory(node?require('../core/contracts.js'):root.V3Contracts,node?require('../core/rotation4d.js'):root.V3Rotation,node?require('../math/tesseract_die_4d.js').TesseractDie4D:root.TesseractDie4D);if(node)module.exports=api;else root.V3Battery=api;})(globalThis,function(C,R,Die){
    'use strict';
    const VERSION='battery-1',KINDS=['position','distance','angle','rotation','image','cells','fold','roll-predict','roll-reproduce'],DIRS=['+X','-X','+Z','-Z','+W','-W'],LABELS=['P','Q','R','S','T','U','V','H'];
    const names={position:'L1 · 位置',distance:'L2 · 距離',angle:'L3 · 角度',rotation:'L4 · 共通の4D姿勢',image:'L4 · 方式別の像予測',cells:'L5 · 胞配置',fold:'L5 · 折り畳み', 'roll-predict':'L5 · 転がし予測','roll-reproduce':'L5 · 転がし再現'};
    const layout=(matrix,labels)=>{const die=new Die({matrix:nested(matrix)});return JSON.stringify(labels.map((label,i)=>[label,die.getDirectionOfCell(i+1)]).sort((a,b)=>a[0]<b[0]?-1:1));};
    const flat=m=>m.flat(),nested=m=>[0,1,2,3].map(i=>m.slice(i*4,i*4+4)),diff=(a,b)=>Object.fromEntries(C.AXES.map(k=>[k,a[k]-b[k]]));
    const shuffle=(a,r)=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
    function hash(s){let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0).toString(16);}
    function spatialSignature(points){return points.flatMap((p,i)=>points.slice(i+1).map(q=>+C.distance(p,q).toFixed(6))).sort((a,b)=>a-b).join(',');}
    function makeNet(r){
        for(let attempt=0;attempt<500;attempt++){
            const nodes=[{p:[0,0,0],normal:[0,0,0,-1],basis:[[1,0,0,0],[0,1,0,0],[0,0,1,0]],parent:null}];
            for(let n=1;n<8;n++){
                const choices=[];
                nodes.forEach((node,parent)=>{for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){const p=node.p.map((v,i)=>v+(i===axis?sign:0)),normal=node.basis[axis].map(v=>v*sign);if(nodes.some(q=>q.normal.every((v,k)=>v===normal[k])||q.p.every((v,k)=>v===p[k])))continue;if(nodes.some((q,i)=>i!==parent&&q.p.reduce((s,v,k)=>s+Math.abs(v-p[k]),0)===1))continue;const basis=node.basis.map(v=>[...v]);basis[axis]=node.normal.map(v=>-v*sign);choices.push({p,normal,basis,parent});}});
                if(!choices.length)break;nodes.push(choices[Math.floor(r()*choices.length)]);
            }
            if(nodes.length===8)return nodes.map((n,i)=>({...n,label:LABELS[i]}));
        }throw Error('Cannot generate valid net');
    }
    function makePool(seed='experiment3-battery-1'){
        if(typeof seed!=='string'||!seed)throw Error('Seed required');const rng=C.random(seed),pool=[],seen=new Set(),netSeen=new Set(),geometries=new Set(),familyOwners=new Map();
        const int=n=>Math.floor(rng()*n),point=()=>C.vec(...Array.from({length:4},()=>int(9)-4));
        for(const kind of KINDS)for(const split of ['practice','assessment'])for(let index=0;index<12;index++){
            let item,key;for(let attempt=0;attempt<500;attempt++){
                item={kind,split,version:VERSION,methodSpecific:kind==='image'};
                if(['position','distance','angle'].includes(kind)){
                    item.points=[point(),point(),point()];if(C.distance(item.points[0],item.points[1])<1||C.distance(item.points[1],item.points[2])<1)continue;
                    item.metricSignature=spatialSignature(item.points);if(geometries.has(kind+':'+item.metricSignature))continue;
                }else if(['rotation','image'].includes(kind)){
                    item.shape={arms:split==='practice'?[1+int(2),2+int(2),1+int(2),1+int(2)]:[4+int(1),1+int(2),2+int(2),2+int(2)],width:.44+int(4)*.02};
                    item.initial=R.multiply(R.givens(R.PLANES[int(6)],Math.PI/8*(1+int(3))),R.givens(R.PLANES[int(6)],Math.PI/8*int(3)));
                    item.operations=[{plane:R.PLANES[int(6)],degrees:[-90,-45,45,90][int(4)]},{plane:R.PLANES[int(6)],degrees:[-90,45,90][int(3)]}];
                    item.target=item.operations.reduce((m,o)=>R.multiply(R.givens(o.plane,o.degrees*Math.PI/180),m),item.initial);item.offset=[-.15,0,.15][int(3)];
                }else if(kind==='fold'){
                    item.net=makeNet(rng);item.netSignature=spatialSignature(item.net.map(n=>C.vec(...n.p,0)));if(netSeen.has(item.netSignature))continue;
                    const labels=shuffle(LABELS,rng);item.net.forEach((n,i)=>n.label=labels[i]);item.query=int(8);
                }else{
                    item.labels=shuffle(LABELS,rng);item.initial=R.identity();for(let n=0;n<3+int(3);n++)item.initial=R.multiply(R.givens(R.PLANES[int(6)],Math.PI/2),item.initial).map(v=>Math.round(v));
                    item.sequence=Array.from({length:2+int(4)},()=>DIRS[int(6)]);item.query=1+int(8);
                    const die=new Die({matrix:nested(item.initial)});item.sequence.forEach(d=>die.roll(d));item.target={position:{...die.position},matrix:flat(die.matrix)};if(kind==='cells'){delete item.sequence;delete item.target;}if(kind.startsWith('roll'))delete item.query;item.layoutSignature=layout(item.initial,item.labels);
                }
                const relevant={...item};if(kind==='cells'){delete relevant.sequence;delete relevant.target;}if(kind.startsWith('roll'))delete relevant.query;if(kind==='roll-reproduce')delete relevant.sequence;key=JSON.stringify(Object.fromEntries(Object.entries(relevant).filter(([k])=>!['split','version'].includes(k))));
                if(kind==='cells')key=JSON.stringify({kind,layout:item.layoutSignature,query:item.labels[item.query-1]});if(kind==='roll-predict')key=JSON.stringify({kind,layout:item.layoutSignature,sequence:item.sequence});if(kind==='roll-reproduce')key=JSON.stringify({kind,layout:item.layoutSignature,targetLayout:layout(item.target.matrix,item.labels),position:item.target.position});
                item.familyId=kind+'-'+hash(kind==='fold'?item.netSignature:item.metricSignature||(['image','rotation'].includes(kind)?JSON.stringify({arms:[...item.shape.arms].sort(),width:item.shape.width}):item.layoutSignature));
                if(familyOwners.has(item.familyId)&&familyOwners.get(item.familyId)!==split)continue;
                if(!seen.has(key))break;item=null;
            }
            if(!item||!key||seen.has(key))throw Error('Pool exhausted');seen.add(key);if(item.metricSignature)geometries.add(kind+':'+item.metricSignature);if(item.netSignature)netSeen.add(item.netSignature);
            familyOwners.set(item.familyId,split);item.id=kind+'-'+split+'-'+index;pool.push(item);
        }
        const families=new Map();for(const item of pool){if(families.has(item.familyId)&&families.get(item.familyId)!==item.split)throw Error('Stimulus family crosses practice and assessment');families.set(item.familyId,item.split);}
        return pool;
    }
    function dieFor(item){return new Die({matrix:nested(item.initial)});}
    function expected(item){
        switch(item.kind){
            case 'position':return C.clone(item.points[2]);
            case 'distance':return C.distance(item.points[0],item.points[1]);
            case 'angle':{const a=diff(item.points[0],item.points[1]),b=diff(item.points[2],item.points[1]);return Math.acos(Math.max(-1,Math.min(1,C.dot(a,b)/(C.length(a)*C.length(b)))))*180/Math.PI;}
            case 'rotation':return item.target.slice();
            case 'cells':return item.labels[8-item.query];
            case 'fold':{const n=item.net[item.query];return item.net.find(q=>q.normal.every((v,k)=>v===-n.normal[k])).label;}
            case 'roll-predict':{const die=dieFor(item);item.sequence.forEach(d=>die.roll(d));return item.labels[die.getContactCell()-1];}
            case 'roll-reproduce':return C.clone(item.target);
            default:throw Error('Image answer belongs to the rendered method-specific set');
        }
    }
    function grade(item,answer){
        const truth=expected(item);if(answer==null)return {answered:false,correct:null,error:null};
        if(item.kind==='position'){C.finitePoint(answer);if(C.AXES.some(k=>Math.abs(answer[k])>1e6))throw Error('座標の絶対値は1000000以下にしてください。');const error=C.distance(answer,truth);return {answered:true,correct:error<.05,error,units:'world'};}
        if(['distance','angle'].includes(item.kind)){if(!Number.isFinite(answer))throw Error('Finite answer required');const error=Math.abs(answer-truth);return {answered:true,correct:error<(item.kind==='angle'?1:.05),error,units:item.kind==='angle'?'degrees':'world'};}
        if(item.kind==='rotation'){const error=R.poseError(answer,truth);return {answered:true,correct:error<1e-5,poseError:error,positionError:null};}
        if(item.kind==='roll-reproduce'){C.finitePoint(answer.position);R.validate(answer.matrix);const positionError=C.distance(answer.position,truth.position),poseError=R.poseError(answer.matrix,truth.matrix);return {answered:true,correct:positionError<1e-6&&poseError<1e-6,positionError,poseError};}
        if(!LABELS.includes(answer))throw Error('Unknown cell label');return {answered:true,correct:answer===truth,error:null};
    }
    class Session {
        constructor(pool,{kind,split,mode,count=6,offset=0,measurement=null,spatialDisplay='reference-1'}){if(!KINDS.includes(kind)||!['practice','assessment'].includes(split)||!['projection','slice'].includes(mode)||!Number.isInteger(count)||count<1||count>12||!Number.isInteger(offset)||offset<0||offset+count>12)throw Error('Invalid battery condition');if(!['position','distance','angle'].includes(kind))spatialDisplay='reference-1';if(!['reference-1','visual-1','world-2'].includes(spatialDisplay))throw Error('Invalid spatial display');this.condition={kind,split,mode,count,offset,spatialDisplay,...(measurement?{measurement:C.clone(measurement)}:{})};this.items=C.clone(pool.filter(i=>i.kind===kind&&i.split===split).slice(offset,offset+count));if(this.items.length!==count)throw Error('Missing items');this.index=0;this.rows=[];this.events=[];this.ended=false;this.started=performance.now();this.record('started',this.condition);}
        record(type,data={}){this.events.push({id:this.events.length+1,type,elapsedSeconds:((this.pausedAt??performance.now())-this.started)/1000,wallTime:new Date().toISOString(),data:C.clone(data)});}
        pause(reason='manual'){if(this.pausedAt==null&&!this.ended){this.pausedAt=performance.now();this.record('paused',{reason});}}
        resume(){if(this.pausedAt!=null){this.started+=performance.now()-this.pausedAt;this.pausedAt=null;this.record('resumed');}}
        current(){return this.ended?null:this.items[this.index];}
        submit(answer,imageGrade=null){if(this.pausedAt!=null)throw Error('再開してから回答してください。');const item=this.current();if(!item)throw Error('No active item');const evaluation=item.kind==='image'?imageGrade:grade(item,answer);if(!evaluation||typeof evaluation.answered!=='boolean')throw Error('Image grade required');const row={id:item.id,familyId:item.familyId,kind:item.kind,methodSpecific:item.methodSpecific,answer:C.clone(answer),evaluation:C.clone(evaluation)};this.rows.push(row);this.record('answered',row);this.index++;if(this.index===this.items.length){this.ended=true;this.outcome='completed';this.record('completed');}return this.condition.split==='practice'?C.clone(evaluation):null;}
        abort(){if(!this.ended){this.ended=true;this.outcome='aborted';this.record('aborted');}}
        result(){if(!this.ended)throw Error('Results withheld');return C.clone({version:VERSION,outcome:this.outcome,condition:this.condition,rows:this.rows,missingIds:this.items.slice(this.index).map(i=>i.id),items:this.items,events:this.events,combinedScore:null});}
    }
    return {VERSION,KINDS,names,DIRS,LABELS,makePool,makeNet,dieFor,expected,grade,Session,spatialSignature,nested,flat};
});
