(function(root,factory){const node=typeof module==='object'&&module.exports;const api=factory(node?require('../core/contracts.js'):root.V3Contracts,node?require('../core/rotation4d.js'):root.V3Rotation);if(node)module.exports=api;else root.V3Spatial=api;})(globalThis,function(C,R){
'use strict';const VERSION='spatial-handle-map-2',LEGACY='world-vector-map-1';
function reference(frame){R.validate(R.frameMatrix(frame));return C.clone(frame);}
function angles(a){if(!a||!['azimuth','elevation','extra'].every(k=>Number.isFinite(a[k]))||Math.abs(a.azimuth)>180||Math.abs(a.elevation)>90||Math.abs(a.extra)>90)throw Error('Invalid direction handle');return C.clone(a);}
function direction(frame,a){reference(frame);angles(a);const rad=Math.PI/180,A=a.azimuth*rad,E=a.elevation*rad,N=a.extra*rad,local={r:Math.cos(N)*Math.cos(E)*Math.sin(A),u:Math.cos(N)*Math.sin(E),f:Math.cos(N)*Math.cos(E)*Math.cos(A),n:Math.sin(N)};return Object.fromEntries(C.AXES.map(k=>[k,['r','u','f','n'].reduce((s,b)=>s+frame[b][k]*local[b],0)]));}
function point(p){if(p===null)return null;C.finitePoint(p);if(C.AXES.some(k=>Math.abs(p[k])>1e6))throw Error('Point out of range');return C.clone(p);}
class Draft{
 constructor(kind,frame=null){if(!['direction','point'].includes(kind))throw Error('Unknown response');this.kind=kind;this.reference=frame?reference(frame):null;this.value=kind==='direction'?{azimuth:0,elevation:0,extra:0}:null;this.touched=false;this.undo=[];this.redo=[];}
 validate(v){return this.kind==='direction'?angles(v):point(v);}
 set(v){v=this.validate(v);this.undo.push({value:C.clone(this.value),touched:this.touched});if(this.undo.length>100)this.undo.shift();this.redo=[];this.value=v;this.touched=true;}
 travel(from,to){if(!from.length)return;to.push({value:C.clone(this.value),touched:this.touched});Object.assign(this,from.pop());}
 back(){this.travel(this.undo,this.redo);} forward(){this.travel(this.redo,this.undo);}
 answer(){if(!this.touched||this.value===null)throw Error('回答を操作して指定してください。');return this.kind==='direction'?direction(this.reference,this.value):point(this.value);}
 snapshot(){return C.clone({version:VERSION,kind:this.kind,reference:this.reference,value:this.value,touched:this.touched,undo:this.undo,redo:this.redo});}
 restore(s){if(s?.version!==VERSION||s.kind!==this.kind||typeof s.touched!=='boolean'||!Array.isArray(s.undo)||!Array.isArray(s.redo)||s.undo.length>100||s.redo.length>100)throw Error('Invalid response draft');if(this.kind==='direction')reference(s.reference);this.validate(s.value);for(const h of [...s.undo,...s.redo]){this.validate(h.value);if(typeof h.touched!=='boolean')throw Error('Invalid history');}Object.assign(this,C.clone(s));return this;}
}
return {VERSION,LEGACY,reference,angles,direction,point,Draft};});
