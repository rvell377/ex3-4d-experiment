(function () {
  'use strict';
  const O = window.V3Operations;
  const S = window.EX3Submit;
  if (!O || !S) return;

  const panel = document.createElement('section');
  panel.id = 'github-submit-panel';
  panel.className = 'panel';
  panel.hidden = true;
  panel.style.marginTop = '16px';
  panel.innerHTML =
    '<h3>結果の送信と保存</h3>' +
    '<p id="gh-submit-desc"></p>' +
    '<div class="button-row">' +
      '<button id="gh-submit-btn" type="button">匿名データを送信する</button>' +
      '<button id="gh-download-btn" type="button">結果 JSON を保存する</button>' +
      '<a href="../index.html">トップページへ戻る</a>' +
    '</div>' +
    '<p id="gh-submit-status" role="status"></p>';

  const mainSection = document.querySelector('main .panel');
  if (mainSection) mainSection.after(panel);

  const introGuide = document.createElement('section');
  introGuide.id = 'github-intro-guide';
  introGuide.className = 'panel';
  introGuide.hidden = true;
  introGuide.style.marginTop = '14px';
  introGuide.innerHTML =
    '<h3>操作と見え方のひとことガイド</h3>' +
    '<ul style="line-height:1.85;font-size:14px;margin:8px 0 0;padding-left:20px">' +
      '<li><strong>移動</strong>：画面をクリックしてから <code>W/A/S/D</code>（前後左右）、<code>Q/E</code>（4つ目の追加方向）、<code>左ドラッグ</code>（見回し）、<code>Shift+左ドラッグ</code>（4D方向転換）。</li>' +
      '<li><strong>投影法</strong>：4D空間を透かして立体像で見ます（既定は中央像のみで見やすく表示）。</li>' +
      '<li><strong>スライス法</strong>：今の自分の4D位置を通る薄い断面だけを表示します。</li>' +
      '<li><strong>右ドラッグ／外側観察</strong>：身体を動かさずカメラだけ回せます。回すと操作主の位置も表示されます。</li>' +
    '</ul>';
  if (mainSection) mainSection.after(introGuide);

  let currentRun = null;

  async function refresh() {
    const title = document.getElementById('portal-title')?.textContent || '';
    introGuide.hidden = !['これから行うこと', '操作の練習'].includes(title);
    const isDone = title === 'すべての課題が終わりました';
    if (!isDone) {
      panel.hidden = true;
      return;
    }
    try {
      const store = new O.AsyncStore();
      currentRun = (await store.load())?.data || null;
      if (!currentRun) {
        panel.hidden = true;
        return;
      }
      panel.hidden = false;
      const btn = document.getElementById('gh-submit-btn');
      const desc = document.getElementById('gh-submit-desc');
      const status = document.getElementById('gh-submit-status');
      const lastSub = Array.isArray(currentRun.submissions) ? currentRun.submissions.at(-1) : null;

      if (!S.canSubmitRun(currentRun)) {
        btn.hidden = true;
        desc.textContent = '「ローカル体験のみ（送信なし）」または未同意のセッションのため、外部送信は行いません。必要に応じて手元へ JSON 保存できます。';
      } else if (!S.hasEndpoint()) {
        btn.hidden = true;
        desc.textContent = 'お疲れさまでした。現在自動送信先が未設定のため、「結果 JSON を保存する」からファイルを保存して担当者へ共有してください。';
      } else {
        btn.hidden = false;
        btn.disabled = false;
        desc.textContent = 'お疲れさまでした。同意いただいた匿名データ（個人識別情報は含まれません）を下のボタンから送信できます。';
        if (lastSub) {
          status.textContent = `送信済み（受付ID：${lastSub.submissionId || '記録済み'} ／ 参加者コード：${currentRun.participant}）。削除依頼の際はこの番号を控えてください。`;
        }
      }
    } catch (_) {
      panel.hidden = true;
    }
  }

  document.getElementById('gh-download-btn')?.addEventListener('click', async () => {
    try {
      const run = (await new O.AsyncStore().load())?.data || currentRun;
      if (run) S.downloadJson('experiment3-run-' + run.id + '.json', run);
    } catch (err) {
      document.getElementById('gh-submit-status').textContent = '保存に失敗しました：' + err.message;
    }
  });

  document.getElementById('gh-submit-btn')?.addEventListener('click', async () => {
    const btn = document.getElementById('gh-submit-btn');
    const status = document.getElementById('gh-submit-status');
    btn.disabled = true;
    status.textContent = '匿名データを送信しています…';
    try {
      const run = (await new O.AsyncStore().load())?.data || currentRun;
      const res = await S.submitRun(run, 'completed');
      status.textContent = `送信が完了しました！受付ID：${res.submissionId}（参加者コード：${run.participant}）。ご協力ありがとうございます。`;
    } catch (err) {
      status.textContent = '送信できませんでした：' + err.message;
      btn.disabled = false;
    }
  });

  const titleEl = document.getElementById('portal-title');
  if (titleEl) {
    new MutationObserver(() => refresh()).observe(titleEl, { childList: true, characterData: true, subtree: true });
  }
  setTimeout(refresh, 250);
})();
