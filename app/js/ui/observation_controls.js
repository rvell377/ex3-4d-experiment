(function(root){
    'use strict';
    const VERSION='observation-controls-1';
    class Controls{
        constructor({host,viewport,enabled=()=>!document.hidden,release=()=>{},change=()=>{},faceHost=null,zoomIn=null,zoomOut=null,reset=null}){
            Object.assign(this,{host,viewport,enabled,release,change});this.target='body';
            host.classList.add('observation-controls');
            const label=document.createElement('label');label.textContent='ドラッグする対象';
            this.select=document.createElement('select');this.select.setAttribute('aria-label','ドラッグする対象');this.select.dataset.observationTarget='';
            for(const[value,text]of [['body','歩く・見回す'],['outer','外側モニターを観察']]){const o=document.createElement('option');o.value=value;o.textContent=text;this.select.append(o);}label.append(this.select);host.append(label);
            this.note=document.createElement('p');this.note.className='note';this.note.setAttribute('role','status');host.append(this.note);
            this.select.onchange=()=>{if(!this.enabled()){this.refresh();return;}this.release();this.target=this.select.value;this.refresh();this.change('target',this.snapshot());};
            this.buttons=[];const faces=faceHost||document.createElement('div');if(!faceHost){faces.className='button-row';host.append(faces);}faces.setAttribute('aria-label','外側から見る面');
            for(const face of root.V3Screens.FACES){const b=document.createElement('button');b.type='button';b.dataset.face=face.id;b.textContent=face.label;b.onclick=()=>this.act('face',v=>v.snapFace(face.id),{face:face.id});faces.append(b);this.buttons.push(b);}
            const actions=document.createElement('div');actions.className='button-row';
            const button=(existing,text,reason,fn)=>{const b=existing||document.createElement('button');b.type='button';b.dataset.observationAction=reason;b.textContent=text;b.onclick=()=>this.act(reason,fn);if(!existing)actions.append(b);this.buttons.push(b);return b;};
            button(zoomIn,'像を拡大','zoom',v=>v.zoomDisplay(-140));button(zoomOut,'像を縮小','zoom',v=>v.zoomDisplay(140));button(reset,'外側を俯瞰へ戻す','reset',v=>v.setObservationPreset('overview'));if(actions.children.length)host.append(actions);this.refresh();
            window.addEventListener('blur',()=>this.release());document.addEventListener('visibilitychange',()=>{this.release();this.refresh();});
        }
        isOuter(button=0,event={}){return event.ctrlKey||event.metaKey||button===2||this.target==='outer';}
        act(reason,fn,data={}){if(!this.enabled())return false;const v=this.viewport();if(!v)return false;this.release();fn(v);this.refresh();this.change(reason,{...data,...this.snapshot()});return true;}
        refresh(){const enabled=!!this.enabled(),v=this.viewport();this.select.value=this.target;this.select.disabled=!enabled;for(const b of this.buttons){b.disabled=!enabled;if(b.dataset.face)b.setAttribute('aria-pressed',String(v?.observer.state.face===b.dataset.face));}this.note.textContent=(!enabled?'外側観察は現在使えません。':this.target==='outer'?'左ドラッグ：外側回転。歩行と身体回転は停止中。':'左ドラッグ：身体の見回し。Ctrl＋左ドラッグ／右ドラッグ：立体表示だけを回転。Shift＋左ドラッグ：4D方向転換。')+' 外側の操作では身体や移動方向は変わりません。';}
        snapshot(){return {version:VERSION,target:this.target};}
        restore(s){if(s!==undefined&&s!==null&&(s.version!==VERSION||!['body','outer'].includes(s.target)))throw Error('Invalid observation controls');this.release();this.target=s?.target||'body';this.refresh();}
    }
    root.V3ObservationControls={VERSION,Controls};
})(globalThis);
