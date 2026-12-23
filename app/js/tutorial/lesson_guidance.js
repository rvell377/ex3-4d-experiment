(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.V3LessonGuidance=api;})(globalThis,function(){
    'use strict';
    const VERSION='stepwise-guidance-1';
    const purposes={
        walk:'キーで自分が移動し、ドラッグで見る方向を変えられることを覚えます。',
        extra:'前後左右とは別の方向へも移動できることを、門へ渡って確かめます。',
        rotate:'向きを変えると、Wで進む方向も変わることを確かめます。',
        jump:'Spaceで跳び、足場へ着地できることを覚えます。',fall:'床を外れても安全な場所へ戻れることを体験します。',
        camera:'自分に対する眼の位置と、像を外から眺める向きが別の操作だと確かめます。',
        confirm:'見えているだけでは到着ではありません。近づいてから訪問を確定します。',
        'mini-route':'覚えた移動と訪問確認を、自分で組み合わせます。',
        'mini-question':'移動した道を思い出し、出発点へ帰る方向を考えます。',
        'policy-check':'一度止まってから、追加方向へ動く操作を覚えます。',
        'projection-scale':'同じ門でも、追加方向の距離が変わると見える大きさが変わることを確かめます。',
        'projection-clip':'画面から消えても物体は残っています。自分の場所と、眼が映す範囲の違いを確かめます。',
        'slice-appear':'スライスは薄い切り口です。移動すると門が現れたり消えたりすることを確かめます。',
        'slice-rotate':'歩かずに切り口の向きを変えても、見える形が変わることを確かめます。',
        'projection-screens':'中央の像を箱の面に写した補助の影を試します。通常の練習では影はOFFです。',
        'slice-surface':'線は形の輪郭、塗られた部分は切り口の面であることを見分けます。',
        'observation-controls':'自分を動かさずに、表示された像だけを見やすく眺め直します。',
        'body-controls':'自分の向きを変える操作と、像だけを回す操作を区別します。',
        'outer-drag':'ドラッグする対象を選び、自分を動かさず像だけを回します。',
        compass:'追加方向は自分の向きと一緒に変わることを確認します。',
        'normal-aids':'最後に案内を外して、覚えた移動を自分で使います。'
    };
    const instructions={
        walk:[['W','画面をクリックし、Wを押して白い印へ歩いてください。'],['左ドラッグ：横','キーを離し、図を左ドラッグして左右を見回してください。A/Dでは左右へ歩けます。'],['左ドラッグ：縦','図を左ドラッグして上下を見回してください。'],['W / A / S / D','白い印へ近づいて止まってください。向きが分からなくなったら「向きを初期化」を押します。']],
        extra:[['E','Eで前後左右とは別の方向へ進み、橙の門へ渡ってください。'],['E / Q','橙の門のそばで止まってください。行き過ぎたらQで戻れます。'],['Enter','到着しました。Enterで門Bへの訪問を確定してください。']],
        rotate:[['Shift＋左ドラッグ','Shiftを押しながら横へドラッグし、進む向きを変えてください。'],['W','キーとマウスを離してからWで歩き、新しい前方を確かめてください。'],['W / S','白い印のそばで止まってください。']],
        jump:[['Space','Spaceを一度押して跳んでください。'],['キーを離す','足場に着地するまで待ってください。']],
        fall:[['E','Eを押して床の端を越えてください。この練習では落ちてかまいません。'],['キーを離す','安全な足場に戻るのを待ってください。']],
        camera:[['C','Cを押し、眼を後ろへ移してください。'],['C','もう一度Cを押し、眼を元へ戻してください。'],['右ドラッグ','右ドラッグで像だけを外から回して見てください。']],
        confirm:[['W','青い灯台Aに近づいてください。'],['Enter','Enterで到着を確定してください。']],
        'mini-route':[['W / D','紫のT塔Cへ歩いてください。'],['Enter','Enterで到着を確定してください。']],
        'projection-screens':[['影OFF → ON','「6面の影」をOFFにしてからONにしてください。'],['6方向のボタン','手前・奥・左・右・上・下から同じ像を見てください。'],['外側を俯瞰へ戻す','外側の観察を俯瞰へ戻してください。'],['選択肢で回答','影が何を表すか答えてください。']],
        'slice-surface':[['輪郭OFF → ON','輪郭をOFFにして面を見てから、ONに戻してください。'],['選択肢で回答','塗られた部分が何を表すか答えてください。']],
        'observation-controls':[['外側の観察','「斜め俯瞰」と「モニター正面」を順に選んでください。'],['像を拡大','ズームを一度試してください。'],['外側の観察','「身体基準の正面」に戻してください。'],['この項目をやり直す','歩いて位置を変えた場合は、やり直して像の観察だけを試してください。'],['選択肢で回答','何が変わったか答えてください。']],
        'body-controls':[['＋角度 → −角度','＋90°と−90°を順に試してください。'],['身体基底のプリセット','「標準：法線W」に戻してください。'],['この項目をやり直す','歩いた場合は、やり直して向きだけを変えてください。'],['選択肢で回答','何が変わったか答えてください。']],
        'outer-drag':[['ドラッグする対象','「外側モニターを観察」を選んでください。'],['左ドラッグ','図を左ドラッグし、像だけを回してください。'],['ドラッグする対象','「歩く・見回す」に戻してください。'],['この項目をやり直す','自分を動かした場合は、やり直してください。'],['選択肢で回答','何が変わったか答えてください。']],
        compass:[['Shift＋左ドラッグ','その場で向きを変え、紫の線も変わることを見てください。'],['向きを初期化','向きを初期化して元へ戻してください。'],['この項目をやり直す','歩いた場合は、やり直してください。'],['選択肢で回答','紫の追加方向が何に従うか答えてください。']],
        'normal-aids':[['足元補助OFF → D / W','足元補助と深度色がOFFであることを確認し、右へ1単位、前へ0.7単位ほど歩いてください。'],['D / A / W / S','案内なしで移動先を確かめ、そこで止まってください。']]
    };
    function model(t){if(!t.active)return null;const step=t.step,id=step.id,s=t.stats||{},requirements=t.requirements||[],index=requirements.findIndex(r=>!r.done),done=requirements.filter(r=>r.done).map(r=>r.label);let current=Math.max(0,index),total=requirements.length,action=instructions[id]?.[current]||['画面の案内に沿って操作',requirements[current]?.label||step.text],goal=step.goal||null,kind='move',label='移動先',compare=false;
        const near=t.nearGoal===true;
        if(['projection-scale','projection-clip','slice-appear'].includes(id)){
            const clip=id==='projection-clip',departed=id==='projection-scale'?s.away:(s.sequence||0)>=2;
            current=clip&&!s.overlapRejected?0:!departed?(clip?1:0):!near?(clip?2:1):(clip?3:2);total=clip?4:3;
            if(clip&&current===0){action=['Enter','見えている門をEnterで確認してください。まだ到着していないことを確かめます。'];goal=null;kind='observe';}
            else if(!departed){action=['E',id==='projection-scale'?'Eで約1単位進み、橙の門が大きく見えるか観察してください。':id==='slice-appear'?'Eで進み、橙の門が切り口に現れるところを見てください。':'Eで約1単位進み、橙の門が画面から消えるところを見てください。'];goal=null;kind='observe';}
            else if(!near){action=['Q',id==='projection-scale'?'変化を確かめました。Qで白い「戻る場所」へ戻ってください。':'出現・消失を確かめました。Qで白い「戻る場所」へ戻ってください。'];goal=step.goal;label='戻る場所';}
            else{action=['選択肢で回答','操作して見えた変化について答えてください。'];goal=null;kind='answer';}compare=id==='projection-scale';
        }else if(id==='slice-rotate'){
            const turned=(s.sequence||0)>=2;current=!turned?0:(s.sequence||0)<3?1:2;total=3;action=!turned?['Shift＋左ドラッグ','歩かずに横へドラッグし、門が切り口から消えるところを見てください。']:current===1?['向きを初期化','向きを初期化して、門が再び現れることを確認してください。']:['選択肢で回答','切り口を回したときの変化を答えてください。'];goal=null;kind='observe';
        }else if(id==='walk'&&[1,2].includes(current)){goal=null;kind='look';}
        if(t.ready){action=['次へ','できました。「次へ」で次の練習に進みます。'];goal=null;kind='done';current=total;}
        const landmark=kind==='observe'?(id==='slice-rotate'?'x-site':'w-site'):null;
        return {version:VERSION,purpose:purposes[id]||step.title,current,total,keys:action[0],instruction:action[1],done,goal,kind,label,landmark,compare,phaseKey:id+':'+current,ready:t.ready};
    }
    return {VERSION,model,purposes};
});
