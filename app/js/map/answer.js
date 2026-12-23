(function(root,factory){const node=typeof module==='object'&&module.exports;const api=factory(node?require('../core/contracts.js'):root.V3Contracts);if(node)module.exports=api;else root.V3Map=api;})(globalThis,function(C){
    'use strict';
    const VERSION='map-answer-1', edge=(a,b)=>[a,b].sort().join('|');
    class Answer {
        constructor(ids,onChange=()=>{}){if(new Set(ids).size!==ids.length||ids.some(id=>typeof id!=='string'||id.includes('|')))throw Error('Invalid map IDs');this.ids=[...ids];this.onChange=onChange;this.state={version:VERSION,points:Object.fromEntries(ids.map(id=>[id,null])),edges:[]};this.undoStack=[];this.redoStack=[];}
        commit(next,action){if(JSON.stringify(next)===JSON.stringify(this.state))return false;this.undoStack.push(C.clone(this.state));this.redoStack=[];this.state=C.clone(next);this.onChange(action,this.snapshot());return true;}
        check(id){if(!this.ids.includes(id))throw Error('Unknown landmark');}
        place(id,point){this.check(id);C.finitePoint(point);const next=this.snapshot();next.points[id]={...point};return this.commit(next,{type:'place',id});}
        unplace(id){this.check(id);const next=this.snapshot();next.points[id]=null;return this.commit(next,{type:'unplace',id});}
        connect(a,b){this.check(a);this.check(b);if(a===b)throw Error('Self connection');const key=edge(a,b),next=this.snapshot();next.edges=next.edges.includes(key)?next.edges.filter(e=>e!==key):[...next.edges,key].sort();return this.commit(next,{type:'connection',a,b});}
        undo(){if(!this.undoStack.length)return false;this.redoStack.push(this.snapshot());this.state=this.undoStack.pop();this.onChange({type:'undo'},this.snapshot());return true;}
        redo(){if(!this.redoStack.length)return false;this.undoStack.push(this.snapshot());this.state=this.redoStack.pop();this.onChange({type:'redo'},this.snapshot());return true;}
        snapshot(){return C.clone(this.state);}
    }
    return {VERSION,edge,Answer};
});
