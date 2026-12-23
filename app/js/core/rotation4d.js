(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./contracts.js'):root.V3Contracts);if(typeof module==='object'&&module.exports)module.exports=api;else root.V3Rotation=api;})(globalThis,function(C){
    'use strict';
    const VERSION='rotation-1',PLANES=['XY','XZ','XW','YZ','YW','ZW'];
    const identity=()=>Array.from({length:16},(_,i)=>i%5===0?1:0);
    const multiply=(a,b)=>Array.from({length:16},(_,k)=>{const r=Math.floor(k/4),c=k%4;return [0,1,2,3].reduce((s,j)=>s+a[r*4+j]*b[j*4+c],0);});
    const transpose=a=>Array.from({length:16},(_,k)=>a[(k%4)*4+Math.floor(k/4)]);
    function givens(plane,angle){if(!PLANES.includes(plane)||!Number.isFinite(angle))throw Error('Invalid 4D rotation');const a=C.AXES.indexOf(plane[0].toLowerCase()),b=C.AXES.indexOf(plane[1].toLowerCase()),m=identity(),c=Math.cos(angle),s=Math.sin(angle);m[a*4+a]=m[b*4+b]=c;m[a*4+b]=-s;m[b*4+a]=s;return m;}
    function apply(m,p){const x=p.x,y=p.y,z=p.z,w=p.w;return {x:m[0]*x+m[1]*y+m[2]*z+m[3]*w,y:m[4]*x+m[5]*y+m[6]*z+m[7]*w,z:m[8]*x+m[9]*y+m[10]*z+m[11]*w,w:m[12]*x+m[13]*y+m[14]*z+m[15]*w};}
    function determinant(m){if(!Array.isArray(m)||m.length!==16||!m.every(Number.isFinite))return NaN;const a=m.slice();let d=1;for(let i=0;i<4;i++){let pivot=i;for(let r=i+1;r<4;r++)if(Math.abs(a[r*4+i])>Math.abs(a[pivot*4+i]))pivot=r;if(Math.abs(a[pivot*4+i])<1e-12)return 0;if(pivot!==i){for(let j=0;j<4;j++)[a[i*4+j],a[pivot*4+j]]=[a[pivot*4+j],a[i*4+j]];d=-d;}const v=a[i*4+i];d*=v;for(let r=i+1;r<4;r++){const q=a[r*4+i]/v;for(let j=i;j<4;j++)a[r*4+j]-=q*a[i*4+j];}}return d;}
    function validate(m){if(!Array.isArray(m)||m.length!==16||!m.every(Number.isFinite)||Math.abs(determinant(m)-1)>1e-6)throw Error('Expected SO(4) matrix');const q=multiply(transpose(m),m);if(q.some((v,i)=>Math.abs(v-(i%5===0?1:0))>1e-6))throw Error('Nonorthogonal pose');return m;}
    function frameMatrix(frame){return C.AXES.flatMap(a=>['r','u','f','n'].map(k=>frame[k][a]));}
    function rotateFrame(frame,plane,degrees,reference='local'){
        if(!Number.isFinite(degrees)||Math.abs(degrees)>360||!['local','world'].includes(reference))throw Error('Invalid frame operation');
        const local={rf:['r','f'],rn:['r','n'],fn:['f','n']};
        if(reference==='local'){if(!local[plane])throw Error('Unknown local rotation');frame.rotate(...local[plane],degrees*Math.PI/180);}
        else{if(!['XZ','XW','ZW'].includes(plane))throw Error('Walking rotation must preserve Y');const m=givens(plane,degrees*Math.PI/180);for(const k of ['r','u','f','n'])frame[k]=apply(m,frame[k]);}
    }
    function presetFrame(frame,id){const map={standard:null,'normal-x':'XW','normal-z':'ZW'};if(!Object.hasOwn(map,id))throw Error('Unknown frame preset');frame.reset();if(map[id])rotateFrame(frame,map[id],90,'world');}
    function planeError(a,b,oriented=false){const u=C.length(a),v=C.length(b);if(u<1e-9||v<1e-9||!Number.isFinite(u*v))throw Error('Invalid normal');let d=C.dot(a,b)/(u*v);if(!oriented)d=Math.abs(d);return Math.acos(Math.max(-1,Math.min(1,d)))*180/Math.PI;}
    function poseError(a,b,symmetries=[identity()]){validate(a);validate(b);if(!Array.isArray(symmetries)||!symmetries.length)throw Error('Empty symmetry group');return Math.min(...symmetries.map(s=>{validate(s);const equivalent=multiply(b,s);return Math.hypot(...a.map((v,i)=>v-equivalent[i]))/Math.sqrt(8);}));}
    function stateContract(player,display,camera,observation,objectPose=null,objectPivot=null){return C.clone({version:'state-contract-1',worldPosition:player.position,velocity:player.velocity||C.vec(),bodyFrame:player.frame.snapshot(),inputAxes:{right:'r',forward:'f',extra:'n',up:'world +Y'},displayMode:display.mode,eye4D:camera.eye,bodyAnchor4D:camera.anchor,outerObservation:observation,objectPose:objectPose?validate(objectPose):null,objectPivot:objectPivot?C.finitePoint(objectPivot):null});}
    class ObjectPose{
        constructor(){this.matrix=identity();this.undoStack=[];this.redoStack=[];this.operations=[];}
        rotate(plane,degrees,reference='world'){if(!Number.isFinite(degrees)||Math.abs(degrees)>360||!['world','local'].includes(reference))throw Error('Invalid object operation');const r=givens(plane,degrees*Math.PI/180);this.undoStack.push({matrix:this.matrix.slice(),operations:C.clone(this.operations)});if(this.undoStack.length>100)this.undoStack.shift();this.redoStack=[];this.matrix=reference==='world'?multiply(r,this.matrix):multiply(this.matrix,r);validate(this.matrix);this.operations.push({plane,degrees,reference});}
        restoreFrom(stack,other){if(!stack.length)return false;other.push({matrix:this.matrix.slice(),operations:C.clone(this.operations)});const s=stack.pop();this.matrix=s.matrix;this.operations=s.operations;return true;}
        undo(){return this.restoreFrom(this.undoStack,this.redoStack);}
        redo(){return this.restoreFrom(this.redoStack,this.undoStack);}
        reset(){this.matrix=identity();this.operations=[];this.undoStack=[];this.redoStack=[];}
        snapshot(){return {version:VERSION,matrix:this.matrix.slice(),operations:C.clone(this.operations),canUndo:!!this.undoStack.length,canRedo:!!this.redoStack.length};}
    }
    return {VERSION,PLANES,identity,multiply,transpose,givens,apply,determinant,validate,frameMatrix,rotateFrame,presetFrame,planeError,poseError,stateContract,ObjectPose};
});
