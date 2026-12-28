(async function(){'use strict';const F=V3ParticipantFlow,O=V3Operations,$=id=>document.getElementById(id);let run,state,busy=false,activation;window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
 function fail(e){$('portal-status').textContent='続けられません。実験者に確認してください。 '+e.message;}
 async function mutate(change){if(await V3ParticipantRegistry.activation()!==activation)throw Error('参加者が切り替わりました。入口を開き直してください。');const store=new O.AsyncStore(),current=(await store.load())?.data;if(!current||F.identity(current)!==F.identity(run))throw Error('運用記録が変更されました。');await change(current);await store.save(current);run=current;}
 async function load(){activation=await V3ParticipantRegistry.activation();for(const id of ['portal-unprepared','portal-confirm','portal-review','portal-next'])$(id).hidden=true;$('portal-status').textContent='';run=(await new O.AsyncStore().load())?.data;const requested=new URLSearchParams(location.search).get('flow');if(!run){$('portal-title').textContent='実験者の準備をお待ちください';$('portal-text').textContent='まだ参加者の割り付けを作成していません。先に運用画面で準備してください。';$('portal-unprepared').hidden=false;return;}if(requested&&requested!==run.id)throw Error('この入口の運用記録は現在開けません。');$('portal-identity').textContent='参加者 '+run.participant;
 if(F.guided(run))switchButton.hidden=true;else switchButton.hidden=false;
 if(sessionStorage.getItem('participant-confirmed')!==F.identity(run)){$('portal-title').textContent='参加者コードを確認';$('portal-text').textContent='実験者から渡されたコードを入力してください。';$('portal-confirm').hidden=false;return;}
 const record=(await new O.AsyncStore(F.trainingKey(run)).load())?.data,response=(await new O.AsyncStore(F.responseKey(run)).load())?.data;state=F.decision(run,record,response);
 if(state.stage==='training-ready'){await mutate(r=>{if(F.decision(r,record,response).stage!=='training-ready')throw Error('進行が変わりました。');r.training=F.evidence(r,record,response);O.event(r,'participant_training_verified',{version:F.VERSION});});return load();}
 const titles={introduction:'これから行うこと',tutorial:'操作の練習','position-example':'見本で目印の位置を読む',response:'回答方法の練習',review:'休憩と体調の確認',trial:'次の課題',done:'すべての課題が終わりました'};$('portal-title').textContent=titles[state.stage];if(state.stage==='trial')$('portal-title').textContent='次の課題（'+(run.trials.findIndex(t=>t.id===state.trial.id)+1)+' / '+run.trials.length+'）';$('portal-text').textContent=state.stage==='introduction'?(run.training?.source==='operator-exception'?'今回は実験者の設定により操作チュートリアルと回答練習を省略します。体調の確認後、画面に示された課題を順に行います。途中で休憩・中断できます。困ったときは実験者を呼んでください。':'最初に専用の練習島で操作を覚え、回答方法を練習します。その後、画面に示された課題を順に行います。途中で休憩・中断できます。困ったときは実験者を呼んでください。'):state.stage==='tutorial'?(state.profile.mode==='projection'?'投影法':'スライス法')+'の操作を、画面の案内に沿って練習します。':state.stage==='response'?'方向・地図・現在地の回答を練習します。操作例を見た後、自分で操作してください。':state.stage==='review'?(state.review.atEnd?'終了時の体調を確認します。':'次の区切りに進む前に、休憩して体調を確認します。'):state.stage==='trial'?'説明を読んで取り組んでください。途中保存がある場合は停止状態から再開します。':'回答はこのブラウザーに保存しました。実験者に終了を知らせてください。';
 if(F.guided(run)){
     const descriptions={
         introduction:'まず島で歩き方を覚え、見本で目印の読み方を試します。そのあと、投影と断面の2つの見え方で位置・距離・角度を答え、島を探索します。途中で休憩したり、同じブラウザーで再開したりできます。',
         'position-example':'練習した見回しと移動を使って、緑の目印の位置を読みます。見本の画面で、色付きの目盛から数字を読み、回答欄に入れるところまで試せます。',
         response:'後半の島探索で使う、方向・地図・現在地の答え方を練習します。この後の最初の課題では、見本と同じように目印の位置を読みます。',
         done:run.consent?.consentToSubmit?'回答を保存しました。下の「匿名データを送信する」から提出できます。':'回答をこのブラウザーに保存しました。必要なら下のボタンからファイルに保存できます。'
     };
     const taskDescriptions={
         position:'緑の目印Cの位置を、見本と同じ色の目盛を使って答えます。',
         distance:'青の目印Aと橙の目印Bが、4次元空間でどれだけ離れているかを答えます。',
         angle:'橙の目印Bから青Aと緑Cへ伸びる2つの向きの間の角度を答えます。Bが角の頂点です。'
     };
     if(descriptions[state.stage])$('portal-text').textContent=descriptions[state.stage];
     if(state.stage==='trial')$('portal-text').textContent=taskDescriptions[state.trial.kind]||'島を歩いて目印を覚え、方向や地図、現在地を画面の案内に沿って答えます。';
 }
 $('portal-review').hidden=state.stage!=='review';$('portal-next').hidden=['review','done'].includes(state.stage);$('portal-next').textContent=state.stage==='introduction'?(run.training?.source==='operator-exception'?'説明を確認して試験へ':'説明を確認して練習へ'):state.stage==='trial'?'課題を開く':'練習を開く／再開';if(state.stage==='position-example')$('portal-next').textContent='目印の見本を開く';if(state.stage==='review')await mutate(r=>{if(O.reviewDue(r)?.key!==state.review.key)throw Error('確認の区切りが変わりました。');O.startBreak(r);});}
 async function act(fn){if(busy)return;busy=true;for(const b of document.querySelectorAll('button'))b.disabled=true;try{await fn();}catch(e){fail(e);}finally{busy=false;for(const b of document.querySelectorAll('button'))b.disabled=false;}}
 const switchButton=document.createElement('button');switchButton.id='portal-switch';switchButton.textContent='保存して参加者一覧へ';$('portal-status').after(switchButton);switchButton.onclick=()=>act(async()=>{if(run)await mutate(()=>{});const s=new O.AsyncStore();await s.load();await new V3ParticipantRegistry.Registry().select(null,(await s.rawBundle()).primary,activation);sessionStorage.removeItem('participant-confirmed');location.assign('operations.html');});
 $('portal-confirm').onsubmit=e=>{e.preventDefault();act(async()=>{if($('portal-code').value.trim()!==run.participant)throw Error('参加者コードが一致しません。');sessionStorage.setItem('participant-confirmed',F.identity(run));$('portal-confirm').hidden=true;await load();});};
 $('portal-next').onclick=()=>act(async()=>{if(state.stage==='introduction'){await mutate(r=>{r.participantFlow={version:F.VERSION,identity:F.identity(r),explainedAt:Date.now()};O.event(r,'participant_introduction_confirmed',{version:F.VERSION});});await load();}else location.assign(F.route(run,state));});
 $('portal-review').onsubmit=e=>{e.preventDefault();act(async()=>{const number=id=>$(id).value===''?null:Number($(id).value);await mutate(r=>{if(O.reviewDue(r)?.key!==state.review.key)throw Error('確認の区切りが変わりました。');O.review(r,{fatigue:number('portal-fatigue'),discomfort:number('portal-discomfort'),declined:$('portal-declined').checked,note:$('portal-note').value});});$('portal-review').reset();await load();});};$('portal-refresh').onclick=()=>act(load);await act(load);
})();
