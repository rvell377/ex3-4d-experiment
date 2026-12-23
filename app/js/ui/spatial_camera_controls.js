(function(root){'use strict';
 class Controls{
  constructor(canvas,host,camera,enabled,changed,viewport){this.viewport=viewport;this.canvas=canvas;this.camera=camera;this.enabled=enabled;this.changed=changed;this.keys=new Set();this.drag=null;this.lastExtraDragEnd=0;this.elapsed=0;this.cleanup=[];
   const on=(e,n,f)=>{e.addEventListener(n,f,{passive:false});this.cleanup.push(()=>e.removeEventListener(n,f));};
   canvas.tabIndex=0;canvas.setAttribute('aria-label','4D世界。WASD移動、Q/E追加方向、ドラッグで見回し');
   this.codes=['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','Space','ShiftLeft','ShiftRight'];
   on(canvas,'keydown',e=>{if(!this.enabled()||this.drag?.outer||e.ctrlKey||e.metaKey||!this.codes.includes(e.code))return;e.preventDefault();this.keys.add(e.code);});
   on(window,'keyup',e=>{if(this.keys.delete(e.code))this.changed('camera_move',camera.snapshot());});
   on(canvas,'blur',()=>this.release());on(window,'blur',()=>this.release());on(document,'visibilitychange',()=>{if(document.hidden)this.release();});
   on(canvas,'contextmenu',e=>e.preventDefault());
   on(canvas,'pointerdown',e=>{if(!this.enabled()||![0,2].includes(e.button))return;canvas.focus();canvas.setPointerCapture(e.pointerId);this.keys.clear();this.drag={x:e.clientX,y:e.clientY,outer:e.ctrlKey||e.metaKey||e.button===2,extra:e.shiftKey};});
   on(canvas,'pointermove',e=>{if(!this.drag||!this.enabled())return;if(this.drag.outer)this.viewport.rotateDisplay(e.clientX-this.drag.x,e.clientY-this.drag.y);else camera.look(e.clientX-this.drag.x,e.clientY-this.drag.y,this.drag.extra);this.drag.x=e.clientX;this.drag.y=e.clientY;this.changed(null);});
   for(const event of ['pointerup','pointercancel','lostpointercapture'])on(canvas,event,()=>{if(this.drag){if(this.drag.extra&&!this.drag.outer)this.lastExtraDragEnd=performance.now();this.changed(this.drag.outer?'outer_observation_changed':'camera_look',this.drag.outer?this.viewport.observer.snapshot():camera.snapshot());}this.drag=null;});
   on(canvas,'wheel',e=>{if(!this.enabled())return;e.preventDefault();this.viewport.zoomDisplay(e.deltaY);this.changed('outer_observation_zoom',this.viewport.observer.snapshot());});
   host.replaceChildren();const note=document.createElement('p');note.textContent='画面をクリックして操作：WASD 前後左右／Q・E 追加方向／Space 上昇／Shift 下降。左ドラッグで見回し、Shift＋左ドラッグで4D方向転換。Ctrl＋左ドラッグ／右ドラッグは立体表示だけを回転し、プレイヤーや移動方向は変わりません。ホイールは表示の拡大・縮小。対象は動かず、自分が移動します。';host.append(note);
   const row=document.createElement('div');row.className='button-row';host.append(row);
   const button=(label,action)=>{const b=document.createElement('button');b.type='button';b.textContent=label;row.append(b);on(b,'click',()=>{if(!this.enabled())return;this.release();action();this.changed('camera_control',camera.snapshot());});return b;};
   for(const [label,v]of [['前へ',[0,1,0,0]],['後ろへ',[0,-1,0,0]],['左へ',[-1,0,0,0]],['右へ',[1,0,0,0]],['追加−',[0,0,-1,0]],['追加＋',[0,0,1,0]],['上へ',[0,0,0,1]],['下へ',[0,0,0,-1]]]){const b=button(label,()=>camera.move(...v,1/6));b.dataset.cameraMove=label;}
   for(const [label,plane,angle]of [['4D左','rn',-15],['4D右','rn',15],['4D前','fn',15],['4D後','fn',-15]])button(label,()=>camera.turn(plane,angle));
   button('表示だけを正面へ戻す',()=>this.viewport.setObservationPreset('walk')).id='spatial-view-reset';
   button('開始位置・向きへ戻る',()=>camera.reset()).id='spatial-camera-reset';
   this.status=document.createElement('p');this.status.id='spatial-camera-status';this.status.className='note';host.append(this.status);this.refresh();
  }
  refresh(){const p=this.camera.position;this.status.textContent='プレイヤー基準位置 XYZW（目の高さ）：'+[p.x,p.y+1.5,p.z,p.w].map(v=>v.toFixed(1)).join(' / ')+'　移動範囲内を自由に観察できます。';}
  step(dt){if(!this.enabled()){this.release();return false;}const k=this.keys;if(this.drag?.outer)return false;if(!k.size)return false;const axis=(a,b)=>Number(k.has(a))-Number(k.has(b));const shiftDown=!this.drag&&(performance.now()-this.lastExtraDragEnd>=300)&&(k.has('ShiftLeft')||k.has('ShiftRight'));this.camera.move(axis('KeyD','KeyA'),axis('KeyW','KeyS'),axis('KeyE','KeyQ'),Number(k.has('Space'))-Number(shiftDown),Math.min(.05,Math.max(0,dt)));this.elapsed+=dt;if(this.elapsed>=.25){this.changed('camera_move',this.camera.snapshot());this.elapsed=0;}this.refresh();return true;}
  release(){if(this.drag?.extra&&!this.drag?.outer)this.lastExtraDragEnd=performance.now();if(this.keys.size)this.changed('camera_move',this.camera.snapshot());this.keys.clear();this.drag=null;}
  dispose(){this.release();this.cleanup.forEach(f=>f());}
 }
 root.V3SpatialCameraControls={Controls};
})(globalThis);
