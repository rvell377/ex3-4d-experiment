(function(root){
    'use strict';
    root.attachBatteryRuntime=function(api){
        const $=id=>document.getElementById(id);const runtime=new V3Runtime.Runtime('battery',{
            capture:()=>api.capture(),restore:data=>api.restore(data),result:()=>api.result(),suspend:()=>api.pause('storage-conflict'),disable:()=>{$('battery-start').disabled=true;},
            assign:trial=>{for(const [id,value]of [['battery-kind',trial.kind],['battery-split',trial.split],['battery-mode',trial.mode],['battery-count',trial.count],['battery-seed',trial.seed]]){if($(id).tagName==='SELECT'&&![...$(id).options].some(o=>o.value===String(value)))$(id).add(new Option(String(value),String(value)));$(id).value=value;$(id).disabled=true;}},
        });
        const button=document.createElement('button');button.id='battery-pause';button.textContent='一時停止／再開';button.onclick=()=>api.togglePause();runtime.host.querySelector('.button-row').prepend(button);
        runtime.readyPromise=runtime.ready();return runtime;
    };
})(globalThis);
