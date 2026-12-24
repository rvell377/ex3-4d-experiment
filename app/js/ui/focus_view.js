(function(){
    'use strict';
    const host=document.querySelector('.tutorial-workspace')||document.querySelector('.workspace')||document.querySelector('main');
    if(!host)return;
    host.classList.add('focus-host');
    const button=document.createElement('button');button.type='button';button.id='focus-view-toggle';button.textContent='操作画面を全画面に';button.setAttribute('aria-pressed','false');host.prepend(button);
    const scene=document.querySelector('.battery-stimulus')||document.querySelector('#viewer')||document.querySelector('#canvas-shell');
    if(scene){
        const only=document.createElement('button');only.type='button';only.id='scene-only-toggle';only.textContent='観察画面だけを表示';only.setAttribute('aria-pressed','false');host.prepend(only);
        const setOnly=value=>{document.body.classList.toggle('scene-only',value);only.textContent=value?'回答・操作パネルへ戻る（Esc）':'観察画面だけを表示';only.setAttribute('aria-pressed',String(value));window.dispatchEvent(new Event('resize'));if(value)scene.querySelector('canvas')?.focus();};
        const update=()=>{const phase=document.body.dataset.taskPhase;only.disabled=!!scene.closest('[hidden]')||['setup','done','aborted','paused'].includes(phase)||document.body.dataset.taskPaused==='true';if(only.disabled&&document.body.classList.contains('scene-only'))setOnly(false);};
        new MutationObserver(update).observe(document.body,{subtree:true,attributes:true,attributeFilter:['hidden','data-task-phase','data-task-paused']});update();
        only.onclick=()=>setOnly(!document.body.classList.contains('scene-only'));document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('scene-only'))setOnly(false);});
        const status=document.getElementById('runtime-status');if(status)new MutationObserver(()=>{if(/保存を停止|復元できません/.test(status.textContent))setOnly(false);}).observe(status,{subtree:true,childList:true,characterData:true});
    }
    let active=false;
    function sync(value){active=value;host.classList.toggle('focus-expanded',value);document.body.classList.toggle('focus-view-active',value);button.textContent=value?'全画面を終了':'操作画面を全画面に';button.setAttribute('aria-pressed',String(value));window.dispatchEvent(new Event('resize'));if(value){const c=host.querySelector('#world, #l6-world, #battery-main');if(c)setTimeout(()=>c.focus(),60);}}
    button.addEventListener('click',async()=>{
        if(active){if(document.fullscreenElement===host)await document.exitFullscreen();sync(false);}
        else {sync(true);try{if(host.requestFullscreen)await host.requestFullscreen();}catch{ /* Keep the in-page expanded view when fullscreen is unavailable. */ }}
    });
    document.addEventListener('fullscreenchange',()=>sync(document.fullscreenElement===host));
    document.addEventListener('keydown',event=>{if(event.key==='Escape'&&active&&!document.fullscreenElement){sync(false);event.preventDefault();}});
})();
