(function(root,factory){const node=typeof module==='object'&&module.exports;const api=factory(node?require('../core/contracts'):root.V3Contracts,node?require('../core/frame4d'):root.V3Frame,node?require('../core/rotation4d'):root.V3Rotation);if(node)module.exports=api;else root.V3SpatialCamera=api;})(globalThis,function(C,F,R){
 'use strict';const VERSION='world-camera-1';
 class Camera{
  constructor(){this.frame=new F.Frame4D();this.reset();}
  reset(){this.position=C.vec(0,-1.5,-9,0);this.frame.reset();}
  move(right,forward,extra,up,seconds){if(![right,forward,extra,up,seconds].every(Number.isFinite)||seconds<0||seconds>1)throw Error('Invalid camera movement');const v=this.frame.movement(right,forward,extra);v.y=up;const norm=Math.max(1,C.length(v));for(const k of C.AXES)this.position[k]=Math.max(k==='y'?-5:-12,Math.min(k==='y'?10:12,this.position[k]+v[k]/norm*3*seconds));}
  look(dx,dy,extra){this.frame.look(dx,dy,extra);}
  turn(plane,degrees){R.rotateFrame(this.frame,plane,degrees,'local');}
  snapshot(){return {version:VERSION,position:{...this.position},frame:this.frame.snapshot()};}
  restore(s){if(s?.version!==VERSION)throw Error('Unknown spatial camera');C.finitePoint(s.position);if(C.AXES.some(k=>s.position[k]<(k==='y'?-5:-12)||s.position[k]>(k==='y'?10:12)))throw Error('Camera outside task world');R.validate(R.frameMatrix(s.frame));if(!Number.isFinite(s.frame.pitch)||Math.abs(s.frame.pitch)>1.3||C.distance(s.frame.u,C.vec(0,1,0))>1e-6)throw Error('Invalid camera frame');this.position=C.clone(s.position);Object.assign(this.frame,C.clone(s.frame));return this;}
 }
 return {VERSION,Camera};
});
