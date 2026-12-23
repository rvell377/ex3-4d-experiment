(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.V3Observation=api;})(globalThis,function(){
    'use strict';
    const VERSION='observation-1',MIN=6,MAX=30;
    const clone=x=>JSON.parse(JSON.stringify(x));
    const faces={front:[0,0],back:[Math.PI,0],left:[-Math.PI/2,0],right:[Math.PI/2,0],top:[0,Math.PI/2],bottom:[0,-Math.PI/2]};
    const initial=mode=>mode==='projection'?{kind:'overview',yaw:.55,pitch:.45,distance:14,face:null}:{kind:'walk',yaw:0,pitch:0,distance:12,face:null};
    function validate(s){if(!s||!['walk','overview','front','free','face'].includes(s.kind)||![s.yaw,s.pitch,s.distance].every(Number.isFinite)||Math.abs(s.pitch)>Math.PI/2+1e-8||s.distance<MIN||s.distance>MAX||s.face!==null&&!Object.hasOwn(faces,s.face)||s.target!==undefined&&(!Array.isArray(s.target)||s.target.length!==3||!s.target.every(Number.isFinite))||s.fov!==undefined&&(!Number.isFinite(s.fov)||s.fov<30||s.fov>90))throw Error('Invalid outer observation');return s;}
    class Observation{
        constructor(){this.resetAll();}
        resetAll(){this.states={projection:initial('projection'),slice:initial('slice')};this.mode='projection';}
        use(mode){if(!['projection','slice'].includes(mode))throw Error('Unknown observation mode');this.mode=mode;}
        get state(){return this.states[this.mode];}
        assign(s){this.states[this.mode]=validate({...this.state,...clone(s),kind:s.kind||'free',face:s.face||null});}
        preset(kind){if(!['walk','overview','front'].includes(kind))throw Error('Unknown observation preset');this.states[this.mode]=kind==='overview'?{kind,yaw:.55,pitch:.45,distance:14,face:null}:kind==='front'?{kind,yaw:0,pitch:0,distance:12,face:null}:{kind,yaw:0,pitch:0,distance:12,face:null};}
        reset(){this.states[this.mode]=initial(this.mode);}
        snap(face){if(!Object.hasOwn(faces,face))throw Error('Unknown observation face');const[yaw,pitch]=faces[face];this.states[this.mode]={...this.state,kind:'face',yaw,pitch,face};}
        rotate(dx,dy,view=null){if(![dx,dy].every(Number.isFinite))throw Error('Invalid observation drag');if(this.state.kind==='walk'&&view){const d=view.target.map((v,i)=>view.position[i]-v),length=Math.hypot(...d),distance=8,target=view.position.map((v,i)=>v-d[i]/length*distance);this.states[this.mode]={kind:'free',yaw:Math.atan2(d[0],d[2]),pitch:Math.asin(d[1]/length),distance,face:null,target,fov:view.fov};}const s=this.state;s.kind='free';s.face=null;s.yaw+=dx*.006;s.pitch=Math.max(-Math.PI/2,Math.min(Math.PI/2,s.pitch+dy*.006));}
        zoom(delta,view=null){if(!Number.isFinite(delta))throw Error('Invalid observation zoom');const s=this.state;if(s.kind==='walk'){if(view)this.rotate(0,0,view);else this.preset('front');}this.state.distance=Math.max(MIN,Math.min(MAX,this.state.distance*Math.exp(Math.max(-1,Math.min(1,delta*.001)))));}
        snapshot(){return {version:VERSION,mode:this.mode,states:clone(this.states)};}
        restore(saved){if(saved?.version!==VERSION||!['projection','slice'].includes(saved.mode))throw Error('Unknown observation snapshot');const states={};for(const m of ['projection','slice'])states[m]=clone(validate(saved.states?.[m]));this.states=states;this.mode=saved.mode;}
    }
    function solve(state,settings,pitch=0){validate(state);
        if(state.kind==='walk'){
            const d=settings.mode==='projection'?settings.viewerDistance:0;
            return {position:[0,0,d],target:[0,Math.sin(pitch)*4,d-Math.cos(pitch)*4],up:[0,1,0],fov:72};
        }
        const cp=Math.cos(state.pitch),target=state.target||[0,0,-3],distance=state.distance;
        return {position:[target[0]+distance*Math.sin(state.yaw)*cp,target[1]+distance*Math.sin(state.pitch),target[2]+distance*Math.cos(state.yaw)*cp],target,up:[-Math.sin(state.yaw)*Math.sin(state.pitch),cp,-Math.cos(state.yaw)*Math.sin(state.pitch)],fov:state.fov||48};
    }
    function solveReviewReference(state,settings,pitch=0){
        const distance=settings.mode==='projection'?settings.viewerDistance:0,target=[0,Math.sin(pitch)*4,distance-Math.cos(pitch)*4],y=-4*Math.sin(pitch),z=4*Math.cos(pitch),py=y*Math.cos(state.pitch)-z*Math.sin(state.pitch),pz=y*Math.sin(state.pitch)+z*Math.cos(state.pitch);
        return {position:[target[0]+pz*Math.sin(state.yaw),target[1]+py,target[2]+pz*Math.cos(state.yaw)],target,up:[0,1,0],fov:72};
    }
    return {VERSION,Observation,initial,validate,solve,solveReviewReference,MIN,MAX};
});
