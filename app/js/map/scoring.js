(function(root,factory){const node=typeof module==='object'&&module.exports;const api=factory(node?require('../core/contracts.js'):root.V3Contracts,node?require('./answer.js'):root.V3Map);if(node)module.exports=api;else root.V3MapScore=api;})(globalThis,function(C,M){
    'use strict';
    const axes=['x','z','w'];
    function eigen(matrix){
        const a=matrix.map(r=>[...r]),n=a.length,v=Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>+(i===j)));
        for(let iter=0;iter<100;iter++){
            let p=0,q=1,max=0;for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(Math.abs(a[i][j])>max){max=Math.abs(a[i][j]);p=i;q=j;}
            if(max<1e-12)break;
            const angle=.5*Math.atan2(2*a[p][q],a[q][q]-a[p][p]),c=Math.cos(angle),s=Math.sin(angle);
            for(let i=0;i<n;i++){const x=a[i][p],y=a[i][q];a[i][p]=c*x-s*y;a[i][q]=s*x+c*y;}
            for(let j=0;j<n;j++){const x=a[p][j],y=a[q][j];a[p][j]=c*x-s*y;a[q][j]=s*x+c*y;}
            for(let i=0;i<n;i++){const x=v[i][p],y=v[i][q];v[i][p]=c*x-s*y;v[i][q]=s*x+c*y;}
        }
        return a.map((r,i)=>({value:r[i],vector:v.map(row=>row[i])})).sort((x,y)=>y.value-x.value);
    }
    const center=p=>{const mean=[0,1,2].map(k=>p.reduce((s,v)=>s+v[k],0)/p.length);return p.map(v=>v.map((x,k)=>x-mean[k]));};
    const energy=p=>p.reduce((s,v)=>s+v.reduce((t,x)=>t+x*x,0),0);
    function rank(p){const e=eigen([0,1,2].map(i=>[0,1,2].map(j=>p.reduce((s,v)=>s+v[i]*v[j],0))));return e.filter(x=>x.value>Math.max(1e-10,e[0].value*1e-8)).length;}
    function rigidRms(a,b){
        const s=[0,1,2].map(i=>[0,1,2].map(j=>a.reduce((sum,v,k)=>sum+v[i]*b[k][j],0))),[[xx,xy,xz],[yx,yy,yz],[zx,zy,zz]]=s;
        const q=eigen([[xx+yy+zz,yz-zy,zx-xz,xy-yx],[yz-zy,xx-yy-zz,xy+yx,zx+xz],[zx-xz,xy+yx,-xx+yy-zz,yz+zy],[xy-yx,zx+xz,yz+zy,-xx-yy+zz]])[0].vector;
        const [w,x,y,z]=q,r=[[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]];
        return Math.sqrt(a.reduce((sum,v,k)=>sum+r.reduce((t,row,i)=>t+(row.reduce((u,c,j)=>u+c*v[j],0)-b[k][i])**2,0),0)/a.length);
    }
    function score(manifest,answer){
        if(answer?.version!==M.VERSION||!answer.points||!Array.isArray(answer.edges))throw Error('Unknown map answer');
        const ids=manifest.landmarks.map(l=>l.id);if(Object.keys(answer.points).some(id=>!ids.includes(id)))throw Error('Unknown answer ID');
        const truth=manifest.landmarks,placed=truth.filter(l=>answer.points[l.id]!=null);placed.forEach(l=>C.finitePoint(answer.points[l.id]));
        const n=placed.length,missing=ids.filter(id=>answer.points[id]==null),a=center(placed.map(l=>axes.map(k=>answer.points[l.id][k]))),b=center(placed.map(l=>axes.map(k=>l.mapPoint[k])));
        const rankAnswer=n?rank(a):0,rankTruth=n?rank(b):0,valid=n>=4&&rankAnswer===3&&rankTruth===3;
        const scale=n&&energy(b)>1e-10?Math.sqrt(energy(a)/energy(b)):null;
        const relative=valid?rigidRms(a,b):null,normalized=valid&&scale>1e-10?rigidRms(a.map(v=>v.map(x=>x/scale)),b):null;
        const reflected=valid?rigidRms(a.map(v=>[-v[0],v[1],v[2]]),b):null;
        const dy=placed.map(l=>answer.points[l.id].y-l.mapPoint.y),meanY=n?dy.reduce((s,x)=>s+x,0)/n:0;
        const expected=new Set((manifest.routes||[]).map(r=>M.edge(r.from,r.to))),actual=new Set();
        for(const key of answer.edges){const pair=key.split('|');if(pair.length!==2||pair[0]===pair[1]||pair.some(id=>!ids.includes(id)))throw Error('Invalid connection');actual.add(M.edge(...pair));}
        const tp=[...actual].filter(e=>expected.has(e)).length,fp=actual.size-tp,fn=expected.size-tp,precision=actual.size?tp/actual.size:(expected.size?0:1),recall=expected.size?tp/expected.size:1;
        return {version:'map-score-1',units:'world',placement:{placed:n,total:ids.length,coverage:n/ids.length,missing,absoluteRms:n?Math.sqrt(placed.reduce((s,l)=>s+C.distance(answer.points[l.id],l.mapPoint)**2,0)/n):null,relativeRms:relative,scaleRatio:scale,scaleNormalizedRms:normalized,heightRms:n?Math.sqrt(dy.reduce((s,x)=>s+x*x,0)/n):null,heightOffset: n?meanY:null,relativeHeightRms:n?Math.sqrt(dy.reduce((s,x)=>s+(x-meanY)**2,0)/n):null,rankAnswer,rankTruth,alignmentValid:valid,reflectionSuspected:valid?reflected+1e-7<relative:null,alignmentReason:valid?'proper rotation + translation in XZW; Y independent':(n<4?'fewer than 4 placed landmarks':'degenerate XZW layout'),partial:missing.length>0},connection:{truePositive:tp,falsePositive:fp,falseNegative:fn,precision,recall,f1:precision+recall?2*precision*recall/(precision+recall):0,expected:[...expected].sort(),submitted:[...actual].sort()},combinedScore:null};
    }
    return {score,rigidRms};
});
