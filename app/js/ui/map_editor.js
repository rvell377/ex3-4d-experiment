(function(root){
    'use strict';
    class MapEditor {
        constructor(host,onEvent){
            this.host=host;this.onEvent=onEvent;this.view='xz';this.reference=null;this.score=null;
            host.innerHTML=`<p class="eyebrow">MAP WORKSPACE / PRACTICE ONLY</p><h2>記憶から地図を組み立てる</h2><p class="note">島の正解や現在地はここには表示しません。XZ・ZW・WXは同じ回答の別の面です。見えていない座標は変わりません。立体はXZW、Yは別の高さとして編集します。全体確認図を使った場合は記録に残ります。</p>
            <div class="button-row"><label>編集ビュー<select id="map-view"><option value="xz">XZ</option><option value="zw">ZW</option><option value="wx">WX</option><option value="3d">XZW 立体補助</option></select></label><label>平面での点の表示<select id="map-layer"><option value="all">省略軸が異なる点も表示</option><option value="selected">選択点と同じ省略座標のみ</option></select></label><label><input id="map-snap" type="checkbox" checked> 0.5単位に吸着</label><button id="map-undo">元に戻す</button><button id="map-redo">やり直す</button></div>
            <div id="map-palette" class="button-row" aria-label="目印を選択"></div><p id="map-selection" role="status"></p><canvas id="map-editor" height="360" tabindex="0" aria-label="地図編集。選んだ目印をクリックで配置、ドラッグで移動"></canvas>
            <form id="map-coordinates"><div class="button-row">${['x','z','w','y'].map(k=>`<label>${k.toUpperCase()}<input id="map-${k}" type="number" step="any" value="0" required></label>`).join('')}<button type="submit">座標を適用</button><button type="button" id="map-unplace">未配置へ戻す</button><button type="button" id="map-reference">この点を基準マークに</button></div></form>
            <div id="map-handles" class="button-row" hidden>${['x','z','w','y'].map(k=>`<button data-axis="${k}" data-sign="-1">${k.toUpperCase()} −</button><button data-axis="${k}" data-sign="1">${k.toUpperCase()} ＋</button>`).join('')}</div><p class="note">基準マークは座標を動かさず目印を付けます。立体補助の軸ボタンは、選択点の1軸だけを移動します（吸着時0.5、自由時0.1）。高さYも軸ボタンで変更できます。精密な値は座標欄で指定できます。</p>
            <h3>つながりを別に回答</h3><p class="note">直接歩いて行き来できる道を選びます。点が未配置でも接続は回答できます。</p><div id="map-connections" class="button-row"></div><button id="map-grade">現在の回答を採点</button><p class="note">採点後は接続の正解を表示します。採点を受けた回数も記録します。能力の総合点には換算しません。</p><div id="map-score" role="status"></div><button id="map-export">地図の回答と採点をJSON保存</button>`;
            this.canvas=host.querySelector('canvas');this.ctx=this.canvas.getContext('2d');const $=id=>host.querySelector('#'+id);this.$=$;
            $('map-view').onchange=()=>{this.view=$('map-view').value;this.onEvent('map_view_changed',{view:this.view});this.draw();};
            $('map-snap').onchange=()=>this.onEvent('map_snap_changed',{snap:$('map-snap').checked});
            $('map-layer').onchange=()=>{this.onEvent('map_layer_changed',{filter:$('map-layer').value,view:this.view});this.draw();};
            $('map-undo').onclick=()=>this.answer.undo();$('map-redo').onclick=()=>this.answer.redo();
            $('map-unplace').onclick=()=>this.answer.unplace(this.selected);
            $('map-reference').onclick=()=>{this.reference=this.selected;this.onEvent('map_reference_changed',{id:this.selected});this.refresh();};
            $('map-coordinates').onsubmit=e=>{e.preventDefault();const p=Object.fromEntries(['x','y','z','w'].map(k=>[k,Number($('map-'+k).value)]));if(Object.values(p).every(Number.isFinite))this.answer.place(this.selected,p);};
            for(const b of host.querySelectorAll('[data-axis]'))b.onclick=()=>{const p=this.answer.snapshot().points[this.selected];if(!p)return;const k=b.dataset.axis;p[k]+=Number(b.dataset.sign)*($('map-snap').checked?.5:.1);this.answer.place(this.selected,p);};
            $('map-grade').onclick=()=>{if(this.restricted)return;this.score=root.V3MapScore.score(this.manifest,this.answer.snapshot());this.gradedAnswer=this.answer.snapshot();this.gradeCount++;this.onEvent('map_graded',{gradeCount:this.gradeCount,answer:this.gradedAnswer,score:this.score});this.showScore();};
            $('map-export').onclick=()=>{if(this.restricted)return;const data=this.snapshot(),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='experiment3-map.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);this.onEvent('map_exported',{gradeCount:this.gradeCount});};
            this.canvas.onpointerdown=e=>{if(this.view==='3d')return;const p=this.pointer(e);this.preview=this.edited(p);this.drag=true;this.canvas.setPointerCapture(e.pointerId);this.draw();};
            this.canvas.onpointermove=e=>{if(this.drag){this.preview=this.edited(this.pointer(e));this.draw();}};
            this.canvas.onpointerup=e=>{if(!this.drag)return;const p=this.edited(this.pointer(e));this.drag=false;this.preview=null;this.answer.place(this.selected,p);};
            this.canvas.onpointercancel=()=>{this.drag=false;this.preview=null;this.draw();};
            new ResizeObserver(()=>{if(this.answer)this.draw();}).observe(this.canvas);
        }
        setWorld(manifest,force=false){
            this.host.hidden=manifest.id!=='loop-island';if(this.host.hidden)return;
            if(!force&&this.manifest?.id===manifest.id&&this.manifest.seed===manifest.seed)return;
            this.manifest=JSON.parse(JSON.stringify(manifest));this.reference=null;this.score=null;this.gradedAnswer=null;this.gradeCount=0;this.selected=manifest.landmarks[0].id;
            this.answer=new root.V3Map.Answer(manifest.landmarks.map(l=>l.id),(action,answer)=>{this.onEvent('map_answer_changed',{action,answer});this.refresh();});
            const palette=this.$('map-palette');palette.replaceChildren();
            for(const l of manifest.landmarks){const b=document.createElement('button');b.dataset.id=l.id;b.style.borderColor=l.color;b.onclick=()=>{this.selected=l.id;this.refresh();};palette.append(b);}
            const connections=this.$('map-connections');connections.replaceChildren();
            manifest.landmarks.forEach((a,i)=>manifest.landmarks.slice(i+1).forEach(b=>{const el=document.createElement('button');el.dataset.edge=root.V3Map.edge(a.id,b.id);el.textContent=a.id.toUpperCase()+'–'+b.id.toUpperCase();el.onclick=()=>this.answer.connect(a.id,b.id);connections.append(el);}));
            this.refresh();
        }
        setRestricted(value){this.restricted=Boolean(value);for(const id of ['map-grade','map-export']){this.$(id).hidden=this.restricted;this.$(id).disabled=this.restricted;}this.$('map-grade').nextElementSibling.hidden=this.restricted;this.$('map-score').hidden=this.restricted;}
        loadAnswer(state){root.V3MapScore.score(this.manifest,state);this.answer.state=root.V3Contracts.clone(state);this.answer.undoStack=[];this.answer.redoStack=[];this.score=null;this.gradedAnswer=null;this.gradeCount=0;this.refresh();}
        snapshot(){return this.manifest?root.V3Contracts.clone({version:root.V3Map.VERSION,worldId:this.manifest.id,worldVersion:this.manifest.version,seed:this.manifest.seed,answer:this.answer.snapshot(),view:this.view,layerFilter:this.$('map-layer').value,snap:this.$('map-snap').checked,reference:this.reference,gradeCount:this.gradeCount,lastGrade:this.score,gradedAnswer:this.gradedAnswer,gradeIsCurrent:JSON.stringify(this.gradedAnswer)===JSON.stringify(this.answer.snapshot())}):null;}
        refresh(){
            const state=this.answer.snapshot(),p=state.points[this.selected];
            for(const b of this.$('map-palette').children){b.textContent=this.manifest.landmarks.find(l=>l.id===b.dataset.id).name+(state.points[b.dataset.id]?' ✓':' · 未配置');b.setAttribute('aria-pressed',String(b.dataset.id===this.selected));}
            this.$('map-selection').textContent=this.selected.toUpperCase()+(p?'を編集中':'は未配置です。平面をクリックして配置します（未指定軸と高さの初期値は0）。');
            for(const k of ['x','y','z','w'])this.$('map-'+k).value=p?.[k]??0;
            for(const b of this.$('map-connections').children)b.setAttribute('aria-pressed',String(state.edges.includes(b.dataset.edge)));
            this.$('map-undo').disabled=!this.answer.undoStack.length;this.$('map-redo').disabled=!this.answer.redoStack.length;this.showScore();this.draw();
        }
        showScore(){
            const host=this.$('map-score');host.replaceChildren();if(!this.score)return;
            const s=this.score,p=s.placement,c=s.connection,f=n=>n==null?'算出対象外':n.toFixed(3);
            const alignment=p.alignmentValid?'XZWの移動・正回転を除外。高さは別評価':p.placed<4?'4点以上の配置が必要':'平面・直線・一点への退化により判定不可';
            const rows=[['配置数',`${p.placed}/${p.total}（未配置: ${p.missing.join(', ')||'なし'}）`],['絶対位置のRMS誤差',f(p.absoluteRms)],['平行移動・正回転を除いたXZW誤差',f(p.relativeRms)],['尺度比（回答／正解）',f(p.scaleRatio)],['尺度も正規化したXZW誤差',f(p.scaleNormalizedRms)],['高さYのRMS誤差',f(p.heightRms)],['高さの一定ずれを除いた誤差',f(p.relativeHeightRms)],['鏡映の疑い',p.reflectionSuspected==null?'判定不可':p.reflectionSuspected?'あり':'なし'],['相対配置の判定',alignment],['接続 Precision / Recall / F1',`${f(c.precision)} / ${f(c.recall)} / ${f(c.f1)}`],['余分／不足の接続',`${c.falsePositive} / ${c.falseNegative}`],['正しい直接接続',c.expected.join(', ')]];
            const note=document.createElement('p');note.textContent=`採点 ${this.gradeCount} 回目。`+(JSON.stringify(this.gradedAnswer)!==JSON.stringify(this.answer.snapshot())?'回答を変更しました。表示は前回の採点です。':'現在の回答の採点です。')+(p.partial?' 配置の誤差は配置済みの点だけです。未配置点を正解扱いにはしません。':'');host.append(note);
            const units=document.createElement('p');units.className='note';units.textContent='位置誤差はworld単位で、小さいほど一致します。接続F1は1で完全一致です。配置数と併せて確認してください。';host.append(units);
            const table=document.createElement('table');for(const [label,value]of rows){const tr=document.createElement('tr'),th=document.createElement('th'),td=document.createElement('td');th.textContent=label;td.textContent=value;tr.append(th,td);table.append(tr);}host.append(table);
        }
        edited(p){const point=this.answer.snapshot().points[this.selected]||{x:0,y:0,z:0,w:0};const [a,b]=this.view.split('');point[a]=p[0];point[b]=p[1];return point;}
        pointer(e){const r=this.canvas.getBoundingClientRect(),x=(e.clientX-r.left)*this.width/r.width,y=(e.clientY-r.top)*this.height/r.height;const values=[(x-this.ox)/this.scale,(this.oy-y)/this.scale];return values.map(v=>this.$('map-snap').checked?Math.round(v*2)/2:v);}
        draw(){
            if(!this.answer||this.host.hidden)return;const canvas=this.canvas,ctx=this.ctx,r=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);this.width=Math.max(r.width,200);this.height=360;canvas.width=this.width*dpr;canvas.height=360*dpr;ctx.scale(dpr,dpr);ctx.fillStyle='#101d30';ctx.fillRect(0,0,this.width,360);
            const state=this.answer.snapshot();if(this.preview)state.points[this.selected]=this.preview;
            const omitted=['x','z','w'].find(k=>!this.view.includes(k)),level=state.points[this.selected]?.[omitted]??0;
            const shown=id=>!!state.points[id]&&(this.view==='3d'||this.$('map-layer').value==='all'||Math.abs(state.points[id][omitted]-level)<1e-6);
            const points=Object.values(state.points).filter(Boolean),extent=Math.max(12,...points.flatMap(p=>['x','z','w'].map(k=>Math.abs(p[k])+2)));
            if(!this.drag){this.scale=Math.min((this.width-50)/(extent*2),(360-50)/(extent*2));this.ox=this.width/2;this.oy=180;}
            const projectBase=p=>[this.ox+(p.x-p.w*.55)*this.scale,this.oy-(p.z+p.w*.45)*this.scale];
            const yLift=p=>Math.max(-90,Math.min(90,p.y*this.scale*1.15));
            const project=p=>this.view==='3d'?(()=>{const b=projectBase(p);return [b[0],b[1]-yLift(p)];})():[this.ox+p[this.view[0]]*this.scale,this.oy-p[this.view[1]]*this.scale];
            const heightColor=y=>y>.05?'#ffd166':y<-.05?'#74c0fc':'#8faac5';
            const line=(a,b,color)=>{ctx.strokeStyle=color;ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();};
            if(this.view!=='3d')for(let n=-extent;n<=extent;n+=2){line([this.ox+n*this.scale,20],[this.ox+n*this.scale,340],'#23344d');line([20,this.oy+n*this.scale],[this.width-20,this.oy+n*this.scale],'#23344d');}
            for(const key of state.edges){const [a,b]=key.split('|');if(shown(a)&&shown(b))line(project(state.points[a]),project(state.points[b]),'#9ab6d0');}
            ctx.font='13px sans-serif';ctx.fillStyle='#b9cce0';ctx.fillText(this.view==='3d'?'XZW 立体補助 · 下の軸ボタンで編集':this.view.toUpperCase()+' · 右が '+this.view[0].toUpperCase()+'＋ / 上が '+this.view[1].toUpperCase()+'＋',12,18);
            for(const k of (this.view==='3d'?['x','z','w']:this.view.split(''))){const p={x:0,y:0,z:0,w:0};p[k]=3;line(project({x:0,y:0,z:0,w:0}),project(p),'#f4f0cd');const xy=project(p);ctx.fillText(k.toUpperCase(),xy[0]+4,xy[1]);}
            const labels=[];
            for(const l of [...this.manifest.landmarks].sort((a,b)=>(a.id===this.selected)-(b.id===this.selected))){const p=state.points[l.id];if(!shown(l.id))continue;const [x,y]=project(p),ring=heightColor(p.y);if(this.view==='3d'){const [bx,by]=projectBase(p);if(Math.abs(p.y)>.01){ctx.save();ctx.setLineDash([3,3]);ctx.lineWidth=1.2;ctx.strokeStyle=ring;ctx.globalAlpha=.72;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(bx,by);ctx.stroke();ctx.setLineDash([]);ctx.beginPath();ctx.ellipse(bx,by,5,2.2,0,0,Math.PI*2);ctx.stroke();ctx.restore();}}ctx.fillStyle=l.color;ctx.beginPath();ctx.arc(x,y,l.id===this.selected?7:4.5,0,Math.PI*2);ctx.fill();if(this.view==='3d'){ctx.save();ctx.strokeStyle=ring;ctx.lineWidth=l.id===this.selected?2.4:1.5;ctx.beginPath();ctx.arc(x,y,l.id===this.selected?9:6.5,0,Math.PI*2);ctx.stroke();ctx.restore();}let labelY=y-7;while(labels.some(q=>Math.abs(q[0]-x)<95&&Math.abs(q[1]-labelY)<14))labelY-=15;labels.push([x,labelY]);ctx.fillStyle=this.view==='3d'?ring:l.color;ctx.fillText(l.id.toUpperCase()+` Y=${p.y.toFixed(1)}`+(this.view==='3d'?'':` ${omitted.toUpperCase()}=${p[omitted].toFixed(2)}`)+(this.reference===l.id?' ★基準':''),x+10,labelY);}
            if(this.view==='3d'){ctx.font='11px sans-serif';ctx.fillStyle='#8faac5';ctx.fillText('Y=0 基準面 · 破線=高さ垂線（黄: Y>0 / 青: Y<0）',12,348);}
            this.$('map-handles').hidden=false;for(const b of this.host.querySelectorAll('[data-axis]'))b.hidden=this.view!=='3d'&&b.dataset.axis!=='y';
        }
    }
    root.V3MapEditor={MapEditor};
})(globalThis);
