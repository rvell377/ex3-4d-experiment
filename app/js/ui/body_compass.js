(function(root,factory){const node=typeof module==='object'&&module.exports;const api=factory(node?require('../core/contracts.js'):root.V3Contracts,node?require('../core/rotation4d.js'):root.V3Rotation);if(node)module.exports=api;else root.V3BodyCompass=api;})(globalThis,function(C,R){
    'use strict';const VERSION='body-compass-training-1',names={r:'右 r',u:'上 u',f:'前 f',n:'追加 n'},colors={r:'#8ac8ff',u:'#93d7b0',f:'#ffd479',n:'#d8a5ff'};
    function model(frame){R.validate(R.frameMatrix(frame));return {version:VERSION,scope:'training-only',axes:['r','u','f','n'].map(id=>({id,label:names[id],components:C.AXES.map(a=>frame[id][a])}))};}
    class Compass{
        constructor(host){
            this.host=host;this.lastFrame=null;
            host.classList.add('body-compass');
            host.innerHTML='<h3>身体の向き <small>練習用</small></h3><canvas aria-label="身体の前・右・追加方向と世界XZWの対応"></canvas><p class="note">外側のカメラを回しても、この身体の向きは変わりません。上 u は世界＋Y。追加 n は回転すると世界W以外も向きます。</p><div class="compass-components"></div>';
            this.canvas=host.querySelector('canvas');this.ctx=this.canvas.getContext('2d');this.rows=host.querySelector('.compass-components');
            if(typeof ResizeObserver==='function'){this.ro=new ResizeObserver(()=>{if(this.lastFrame)this.update(this.lastFrame);});this.ro.observe(this.canvas);}
        }
        update(frame){
            this.lastFrame=frame;
            const data=model(frame),ctx=this.ctx;
            const cssW=Math.max(240,Math.round(this.canvas.clientWidth||300));
            const cssH=180;
            const dpr=Math.min(window.devicePixelRatio||1,2);
            this.canvas.style.height=cssH+'px';
            if(this.canvas.width!==Math.round(cssW*dpr)||this.canvas.height!==Math.round(cssH*dpr)){
                this.canvas.width=Math.round(cssW*dpr);
                this.canvas.height=Math.round(cssH*dpr);
            }
            ctx.setTransform(dpr,0,0,dpr,0,0);
            ctx.clearRect(0,0,cssW,cssH);ctx.fillStyle='#101b2a';ctx.fillRect(0,0,cssW,cssH);
            const cx=cssW/2,cy=84,radius=Math.min(54,Math.floor(cssW*0.22));
            // Orthonormal 3D projection of horizontal world (X, Z, W) with W up.
            const yaw=-0.58,pitch=0.36,cosY=Math.cos(yaw),sinY=Math.sin(yaw),cosP=Math.cos(pitch),sinP=Math.sin(pitch);
            const project=v=>{
                const x1=v.x*cosY-v.z*sinY;
                const z1=v.x*sinY+v.z*cosY;
                return {
                    x:cx+x1*radius,
                    y:cy-(v.w*cosP-z1*sinP)*radius,
                    depth:v.w*sinP+z1*cosP
                };
            };
            const sphereGrad=ctx.createRadialGradient(cx-radius*.28,cy-radius*.28,radius*.08,cx,cy,radius);
            sphereGrad.addColorStop(0,'rgba(72,114,162,0.30)');
            sphereGrad.addColorStop(0.68,'rgba(24,42,66,0.46)');
            sphereGrad.addColorStop(1,'rgba(10,18,30,0.82)');
            ctx.beginPath();ctx.arc(cx,cy,radius,0,Math.PI*2);ctx.fillStyle=sphereGrad;ctx.fill();
            ctx.strokeStyle='rgba(138,176,214,0.38)';ctx.lineWidth=1.2;ctx.stroke();

            const traceRing=(pointAt,steps=48)=>{
                ctx.beginPath();
                for(let i=0;i<=steps;i++){
                    const a=i/steps*Math.PI*2,p=project(pointAt(Math.cos(a),Math.sin(a)));
                    if(i===0)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y);
                }
                ctx.closePath();
            };
            // World XZ equator ring (W = 0)
            traceRing((c,s)=>({x:c,y:0,z:s,w:0}));
            ctx.save();ctx.setLineDash([3,3]);ctx.strokeStyle='rgba(120,154,188,0.36)';ctx.lineWidth=1;ctx.stroke();ctx.restore();
            // Body r-f plane disc (always strictly inside the unit sphere)
            const rf=frame.r,ff=frame.f;
            traceRing((c,s)=>({x:rf.x*c+ff.x*s,y:0,z:rf.z*c+ff.z*s,w:rf.w*c+ff.w*s}));
            ctx.fillStyle='rgba(255,212,121,0.12)';ctx.fill();
            ctx.strokeStyle='rgba(255,212,121,0.34)';ctx.lineWidth=1;ctx.stroke();

            const scaleVec=(v,k)=>({x:v.x*k,y:v.y*k,z:v.z*k,w:v.w*k});
            const placedLabels=[];
            const drawPillLabel=(x,y,text,color,bg,align='center')=>{
                ctx.font='600 10.5px sans-serif';
                const tw=ctx.measureText(text).width,pw=tw+10,ph=16;
                let lx=align==='left'?x+pw/2:align==='right'?x-pw/2:x;
                let ly=y;
                lx=Math.max(pw/2+4,Math.min(cssW-pw/2-4,lx));
                ly=Math.max(ph/2+4,Math.min(cssH-22-ph/2,ly));
                for(let tries=0;tries<4;tries++){
                    const clash=placedLabels.find(b=>Math.abs(b.x-lx)<(b.w+pw)/2+2&&Math.abs(b.y-ly)<(b.h+ph)/2+1);
                    if(!clash)break;
                    ly+=ly>=cy?17:-17;
                    ly=Math.max(ph/2+4,Math.min(cssH-22-ph/2,ly));
                }
                placedLabels.push({x:lx,y:ly,w:pw,h:ph});
                ctx.save();
                ctx.fillStyle=bg;ctx.strokeStyle=color;ctx.lineWidth=1;
                ctx.beginPath();ctx.roundRect(lx-pw/2,ly-ph/2,pw,ph,5);ctx.fill();ctx.stroke();
                ctx.fillStyle=color;ctx.textAlign='center';ctx.textBaseline='middle';
                ctx.fillText(text,lx,ly+0.5);
                ctx.restore();
            };

            // World reference axes (+X, +Z, +W) placed at outer ring (1.18r)
            for(const[id,v]of [['+X',C.vec(1)],['+Z',C.vec(0,0,1)],['+W',C.vec(0,0,0,1)]]){
                const neg=project(scaleVec(v,-.92)),pos=project(scaleVec(v,1.0));
                ctx.save();ctx.setLineDash([2,3]);ctx.strokeStyle='rgba(110,136,166,0.34)';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(neg.x,neg.y);ctx.stroke();ctx.restore();
                ctx.strokeStyle='rgba(140,168,198,0.52)';ctx.lineWidth=1.1;ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(pos.x,pos.y);ctx.stroke();
                const ox=cx+(pos.x-cx)*1.24,oy=cy+(pos.y-cy)*1.24;
                ctx.save();ctx.font='600 10px sans-serif';ctx.fillStyle='#8aa3be';ctx.textAlign='center';ctx.textBaseline='middle';
                ctx.fillText(id,Math.max(12,Math.min(cssW-12,ox)),Math.max(10,Math.min(cssH-24,oy)));
                ctx.restore();
            }

            // Body axes (r, f, n) sorted by depth
            const segments=[];
            for(const id of ['r','f','n']){
                const v=frame[id];
                segments.push({id,positive:false,p:project(scaleVec(v,-.55)),color:colors[id],label:''});
                segments.push({id,positive:true,p:project(scaleVec(v,.88)),color:colors[id],label:names[id]});
            }
            segments.sort((a,b)=>a.p.depth-b.p.depth);
            for(const seg of segments){
                const {p,color,positive}=seg;
                ctx.save();
                if(!positive){
                    ctx.setLineDash([3,3]);ctx.globalAlpha=0.42;ctx.strokeStyle=color;ctx.lineWidth=1.4;
                    ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(p.x,p.y);ctx.stroke();
                    ctx.beginPath();ctx.arc(p.x,p.y,2.2,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
                }else{
                    const alpha=0.76+0.24*Math.max(0,Math.min(1,(p.depth+1)/2));
                    ctx.globalAlpha=alpha;ctx.strokeStyle=color;ctx.lineWidth=2.5;ctx.lineCap='round';
                    ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(p.x,p.y);ctx.stroke();
                    const tipR=4.0+(p.depth*.7);
                    ctx.beginPath();ctx.arc(p.x,p.y,Math.max(3,tipR),0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
                    ctx.beginPath();ctx.arc(p.x-1.1,p.y-1.1,1.2,0,Math.PI*2);ctx.fillStyle='rgba(255,255,255,0.8)';ctx.fill();
                }
                ctx.restore();
            }
            // Draw pill labels after all arrows so text is always crisp and readable
            for(const seg of segments.filter(s=>s.positive)){
                const dx=seg.p.x-cx,dy=seg.p.y-cy,len=Math.hypot(dx,dy)||1;
                const lx=seg.p.x+(dx/len)*16,ly=seg.p.y+(dy/len)*14;
                const align=dx<-14?'right':dx>14?'left':'center';
                drawPillLabel(lx,ly,seg.label,seg.color,'rgba(12,21,34,0.9)',align);
            }

            ctx.beginPath();ctx.arc(cx,cy,2.6,0,Math.PI*2);ctx.fillStyle='#dce9f7';ctx.fill();
            ctx.textAlign='left';ctx.textBaseline='alphabetic';
            ctx.fillStyle='#99aec6';ctx.font='11px sans-serif';ctx.fillText('固定の水平X/Z/W球・上uは＋Y',8,cssH-6);
            const text=data.axes.map(a=>a.label+'：'+C.AXES.map((id,i)=>id.toUpperCase()+' '+(a.components[i]>=0?'+':'')+a.components[i].toFixed(2)).join(' / '));
            this.rows.replaceChildren(...text.map((t,i)=>{const row=document.createElement('div');row.textContent=t;row.style.color=colors[data.axes[i].id];return row;}));this.canvas.setAttribute('aria-label',text.join('。'));this.data=data;return data;
        }
    }
    return {VERSION,model,Compass};
});
