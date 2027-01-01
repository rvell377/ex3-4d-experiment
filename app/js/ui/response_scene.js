(function(root){'use strict';class Scene{
 constructor(onChange){this.onChange=onChange;const $=id=>document.getElementById(id);this.$=$;this.canvas=$('practice-world');this.world=new V3World.BoxWorld4D(V3ResponseCourse.makeIsland());this.player=new V3Player.Player4D(this.world);this.settings={...V3Display.DEFAULTS,mode:'projection',contact:false};try{this.viewport=new V3Viewport.Viewport4D(this.canvas,{task:true});}catch(e){$('practice-scene-status').textContent='練習島の描画を開始できません：'+e.message;return;}
 this.compass=new V3BodyCompass.Compass($('practice-compass'));this.compass.host.querySelector('.note').append(' これは現在の身体の向きです。回答ハンドルの基準は、項目の開始時の向きに固定されています。');
 let frameRequest = 0, zoomTimer = 0;
 const requestDraw = () => {
   if (!frameRequest) frameRequest = requestAnimationFrame(() => {
     frameRequest = 0;
     render();
   });
 };
 const finishDrag = () => {
   if (!this.drag) return;
   this.drag = null;
   requestDraw();
 };
 const render=()=>{try{this.compass.update(this.player.frame);this.controls?.refresh();this.viewport.render(this.world,this.player,this.settings,Boolean(this.drag || zoomTimer));const kind=this.viewport.observer.state.kind;$('practice-observer').value=['overview','front','walk'].includes(kind)?kind:'custom';$('practice-scene-status').textContent=(this.settings.mode==='projection'?(this.settings.screens?'投影：中央像と6面の影':'投影：中央像（6面の影はOFF）'):'スライス：身体のr/u/f断面')+'。「ドラッグする対象」で外側観察と身体の見回しを切り替えます。nは身体の追加方向です。';}catch(e){$('practice-scene-status').textContent=e.message;}};this.render=render;
 $('practice-mode').onchange=()=>{this.settings.mode=$('practice-mode').value;render();onChange('method',this.snapshot());};$('practice-camera').onchange=()=>{this.settings.camera=$('practice-camera').value;render();onChange('eye',this.snapshot());};$('practice-observer').onchange=()=>{this.viewport.setObservationPreset($('practice-observer').value);render();onChange('observer',this.snapshot());};$('practice-frame-reset').onclick=()=>{this.player.frame.reset();render();onChange('frame-reset',this.snapshot());};
 this.controls=new V3ObservationControls.Controls({host:$('practice-outer-controls'),viewport:()=>this.viewport,release:finishDrag,change:(reason)=>{render();onChange('observer-'+reason,this.snapshot());}});
 this.canvas.oncontextmenu=e=>e.preventDefault();this.canvas.onpointerdown=e=>{if(![0,2].includes(e.button)||!this.controls.enabled())return;this.drag={x:e.clientX,y:e.clientY,outer:this.controls.isOuter(e.button,e)};this.canvas.focus();this.canvas.setPointerCapture(e.pointerId);};this.canvas.onpointermove=e=>{if(!this.drag)return;const dx=e.clientX-this.drag.x,dy=e.clientY-this.drag.y;if(this.drag.outer)this.viewport.rotateDisplay(dx,dy);else this.player.frame.look(dx,dy,e.shiftKey);this.drag.x=e.clientX;this.drag.y=e.clientY;requestDraw();};this.canvas.onpointerup=()=>{if(this.drag)onChange('look',this.snapshot());finishDrag();};this.canvas.onlostpointercapture=this.canvas.onpointercancel=this.canvas.onblur=finishDrag;this.canvas.onwheel=e=>{e.preventDefault();if(!this.controls.enabled())return;this.viewport.zoomDisplay(e.deltaY);
 clearTimeout(zoomTimer);
 zoomTimer = setTimeout(() => { zoomTimer = 0; requestDraw(); },150);
 requestDraw();
 onChange('zoom',this.snapshot());};this.canvas.addEventListener('webglcontextrestored',requestDraw);new ResizeObserver(()=>{if(!this.canvas.closest('[hidden]'))render();}).observe(this.canvas);
 }
 setLesson(id){this.lesson=id;this.drag=null;this.player.frame.reset();this.player.position=id==='self-location'?V3Contracts.vec(4,1,2,3):id?.startsWith('direction')?V3Contracts.vec(-4,0,0,0):V3Contracts.vec(4,0,2,0);this.player.grounded=true;this.render?.();}
 snapshot(){return {version:'response-scene-1',trainingAids:{compass:V3BodyCompass.VERSION,scope:'training-only'},trainingWorld:this.world.manifest.trainingVersion,mode:this.settings.mode,camera:this.settings.camera,frame:this.player.frame.snapshot(),observer:this.viewport?.observer.snapshot()||null,observationControls:this.controls?.snapshot()||null};}
 restore(s){if(s?.version!=='response-scene-1'||s.trainingWorld!==V3ResponseCourse.VERSION||!['projection','slice'].includes(s.mode)||!['fps','tps'].includes(s.camera))throw Error('Invalid practice scene');V3Rotation.validate(V3Rotation.frameMatrix(s.frame));if(!Number.isFinite(s.frame.pitch)||Math.abs(s.frame.pitch)>1.3)throw Error('Invalid practice pitch');Object.assign(this.settings,{mode:s.mode,camera:s.camera});Object.assign(this.player.frame,V3Contracts.clone(s.frame));this.viewport?.observer.restore(s.observer);this.controls?.restore(s.observationControls);this.$('practice-mode').value=s.mode;this.$('practice-camera').value=s.camera;this.render?.();}
}
root.V3ResponseScene={Scene};})(globalThis);
