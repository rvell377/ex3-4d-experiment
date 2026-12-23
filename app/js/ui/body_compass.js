(function(root,factory){const node=typeof module==='object'&&module.exports;const api=factory(node?require('../core/contracts.js'):root.V3Contracts,node?require('../core/rotation4d.js'):root.V3Rotation);if(node)module.exports=api;else root.V3BodyCompass=api;})(globalThis,function(C,R){
    'use strict';const VERSION='body-compass-training-1',names={r:'右 r',u:'上 u',f:'前 f',n:'追加 n'},colors={r:'#8ac8ff',u:'#93d7b0',f:'#ffd479',n:'#d8a5ff'};
    function model(frame){R.validate(R.frameMatrix(frame));return {version:VERSION,scope:'training-only',axes:['r','u','f','n'].map(id=>({id,label:names[id],components:C.AXES.map(a=>frame[id][a])}))};}
    class Compass{
        constructor(host){this.host=host;host.classList.add('body-compass');host.innerHTML='<h3>身体の向き <small>練習用</small></h3><canvas aria-label="身体の前・右・追加方向と世界XZWの対応"></canvas><p class="note">外側のカメラを回しても、この身体の向きは変わりません。上 u は世界＋Y。追加 n は回転すると世界W以外も向きます。</p><div class="compass-components"></div>';this.canvas=host.querySelector('canvas');this.ctx=this.canvas.getContext('2d');this.rows=host.querySelector('.compass-components');}
        update(frame){
            const data=model(frame),ctx=this.ctx,w=300,h=160;
            this.canvas.width=w;this.canvas.height=h;
            ctx.clearRect(0,0,w,h);ctx.fillStyle='#101b2a';ctx.fillRect(0,0,w,h);
            const cx=150,cy=78,radius=58;
            const project=v=>({x:cx+(v.x*.82-v.z*.56)*radius,y:cy+(v.x*.28+v.z*.40-v.w*.84)*radius,depth:v.x*.50+v.z*.72+v.w*.54});
            const sphereGrad=ctx.createRadialGradient(cx-radius*.28,cy-radius*.28,radius*.08,cx,cy,radius);
            sphereGrad.addColorStop(0,'rgba(72,114,162,0.34)');
            sphereGrad.addColorStop(0.65,'rgba(24,42,66,0.48)');
            sphereGrad.addColorStop(1,'rgba(10,18,30,0.82)');
            ctx.beginPath();ctx.arc(cx,cy,radius,0,Math.PI*2);ctx.fillStyle=sphereGrad;ctx.fill();
            ctx.strokeStyle='rgba(138,176,214,0.36)';ctx.lineWidth=1.2;ctx.stroke();
            const traceRing=(pointAt,steps=36)=>{ctx.beginPath();for(let i=0;i<=steps;i++){const a=i/steps*Math.PI*2,p=project(pointAt(Math.cos(a),Math.sin(a)));if(i===0)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y);}ctx.closePath();};
            traceRing((c,s)=>({x:c,y:0,z:s,w:0}));
            ctx.save();ctx.setLineDash([3,3]);ctx.strokeStyle='rgba(120,154,188,0.35)';ctx.lineWidth=1;ctx.stroke();ctx.restore();
            const rf=frame.r,ff=frame.f;
            traceRing((c,s)=>({x:rf.x*c+ff.x*s,y:0,z:rf.z*c+ff.z*s,w:rf.w*c+ff.w*s}));
            ctx.fillStyle='rgba(255,212,121,0.12)';ctx.fill();
            ctx.strokeStyle='rgba(255,212,121,0.34)';ctx.lineWidth=1;ctx.stroke();
            const scaleVec=(v,k)=>({x:v.x*k,y:v.y*k,z:v.z*k,w:v.w*k});
            for(const[id,v]of [['X',C.vec(1)],['Z',C.vec(0,0,1)],['W',C.vec(0,0,0,1)]]){
                const neg=project(scaleVec(v,-.92)),pos=project(scaleVec(v,.92));
                ctx.save();ctx.setLineDash([2,3]);ctx.strokeStyle='rgba(110,136,166,0.38)';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(neg.x,neg.y);ctx.stroke();ctx.restore();
                ctx.strokeStyle='rgba(126,154,186,0.58)';ctx.lineWidth=1.1;ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(pos.x,pos.y);ctx.stroke();
                ctx.fillStyle='#7f98b3';ctx.font='10px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
                ctx.fillText(id,cx+(pos.x-cx)*1.12,cy+(pos.y-cy)*1.12);
            }
            const segments=[];
            for(const id of ['r','f','n']){
                const v=frame[id];
                segments.push({id,positive:false,p:project(scaleVec(v,-.58)),color:colors[id],label:''});
                segments.push({id,positive:true,p:project(scaleVec(v,.94)),color:colors[id],label:names[id]});
            }
            segments.sort((a,b)=>a.p.depth-b.p.depth);
            for(const seg of segments){
                const {p,color,positive,label}=seg;
                ctx.save();
                if(!positive){
                    ctx.setLineDash([3,3]);ctx.globalAlpha=0.45;ctx.strokeStyle=color;ctx.lineWidth=1.5;
                    ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(p.x,p.y);ctx.stroke();
                    ctx.beginPath();ctx.arc(p.x,p.y,2.2,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
                }else{
                    const alpha=0.72+0.28*Math.max(0,Math.min(1,(p.depth+1)/2));
                    ctx.globalAlpha=alpha;ctx.strokeStyle=color;ctx.lineWidth=2.6;ctx.lineCap='round';
                    ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(p.x,p.y);ctx.stroke();
                    const tipR=4.2+(p.depth*.8);
                    ctx.beginPath();ctx.arc(p.x,p.y,Math.max(3,tipR),0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
                    ctx.beginPath();ctx.arc(p.x-1.2,p.y-1.2,1.3,0,Math.PI*2);ctx.fillStyle='rgba(255,255,255,0.75)';ctx.fill();
                    ctx.font='600 11px sans-serif';ctx.textAlign=p.x<cx-6?'right':'left';ctx.textBaseline='middle';
                    const lx=p.x+(p.x<cx-6?-7:7),ly=p.y+(p.y<cy-6?-5:5);
                    ctx.fillStyle='#0c1522';ctx.fillText(label,lx+1,ly+1);
                    ctx.fillStyle=color;ctx.fillText(label,lx,ly);
                }
                ctx.restore();
            }
            ctx.beginPath();ctx.arc(cx,cy,2.6,0,Math.PI*2);ctx.fillStyle='#dce9f7';ctx.fill();
            ctx.textAlign='left';ctx.textBaseline='alphabetic';
            ctx.fillStyle='#99aec6';ctx.font='11px sans-serif';ctx.fillText('固定の水平X/Z/W図・上uは＋Y',8,150);
            const text=data.axes.map(a=>a.label+'：'+C.AXES.map((id,i)=>id.toUpperCase()+' '+(a.components[i]>=0?'+':'')+a.components[i].toFixed(2)).join(' / '));
            this.rows.replaceChildren(...text.map((t,i)=>{const row=document.createElement('div');row.textContent=t;row.style.color=colors[data.axes[i].id];return row;}));this.canvas.setAttribute('aria-label',text.join('。'));this.data=data;return data;
        }
    }
    return {VERSION,model,Compass};
});
