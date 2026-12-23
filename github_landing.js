(async function () {
  'use strict';
  const O = window.V3Operations;
  const F = window.V3ParticipantFlow;
  const R = window.V3ParticipantRegistry;
  const $ = id => document.getElementById(id);

  function downloadJson(name, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function makeGuestCode() {
    const n = Math.floor(1000 + Math.random() * 9000);
    return 'guest-' + n;
  }

  function chooseCell(order) {
    const offset = Math.floor(Math.random() * 4);
    if (order === 'projection') return offset;
    if (order === 'slice') return 4 + offset;
    return Math.floor(Math.random() * 8);
  }

  let activeRun = null;

  async function refreshResume() {
    try {
      const store = new O.AsyncStore();
      const loaded = await store.load();
      activeRun = loaded?.data || null;
      const card = $('resume-card');
      if (!activeRun) {
        card.hidden = true;
        return;
      }
      const completed = Object.keys(activeRun.results || {}).length;
      const total = activeRun.trials?.length || 0;
      const done = total > 0 && completed >= total && !O.reviewDue(activeRun);
      $('resume-summary').textContent =
        `参加者コード：${activeRun.participant} ／ 進捗：${completed} / ${total} 試行` +
        (done ? '（完了済み・JSON保存できます）' : '（続きから再開できます）');
      $('resume-open').textContent = done ? '終了画面を確認する' : '続きから再開する';
      card.hidden = false;
    } catch (e) {
      $('resume-card').hidden = true;
    }
  }

  $('resume-export').onclick = async () => {
    try {
      const store = new O.AsyncStore();
      const loaded = await store.load();
      if (!loaded?.data) return;
      downloadJson('experiment3-run-' + loaded.data.id + '.json', loaded.data);
    } catch (e) {
      $('qs-status').textContent = 'JSON保存に失敗しました：' + e.message;
    }
  };

  $('quickstart-form').onsubmit = async e => {
    e.preventDefault();
    const btn = $('qs-start');
    const status = $('qs-status');
    btn.disabled = true;
    status.textContent = 'セッションを準備しています…';
    try {
      const code = ($('qs-code').value || '').trim() || makeGuestCode();
      const count = Number($('qs-count').value) === 2 ? 2 : 1;
      const order = $('qs-order').value;
      const cell = chooseCell(order);
      const allocationWave = Math.floor(Math.random() * 6);

      // Preserve any existing active run in the participant registry before creating a new one.
      const currentStore = new O.AsyncStore();
      const existing = await currentStore.load();
      if (existing?.data) {
        const raw = (await currentStore.rawBundle()).primary;
        const registry = new R.Registry();
        await registry.select(null, raw, currentStore.activation);
      }

      const freshStore = new O.AsyncStore();
      await freshStore.load();
      const run = O.plan({
        participant: code,
        cell,
        count,
        variant: 'A',
        islandPool: 'branching-1',
        responseVersion: 'spatial-handle-map-2',
        protocol: 'pilot-13',
        allocationWave,
        aidProfile: 'controlled',
        projectionScreens: 'six',
        contact: false
      });
      O.event(run, 'created', {
        cell: run.cell,
        islandPool: run.islandPool,
        source: 'github-quickstart',
        orderPreference: order
      });
      O.validateProtocol(run);
      await freshStore.save(run);

      // Mark participant code confirmed for seamless first-time entry into participant.html.
      sessionStorage.setItem('participant-confirmed', F.identity(run));
      location.assign('app/participant.html?flow=' + encodeURIComponent(run.id));
    } catch (err) {
      status.textContent = '開始できませんでした：' + err.message;
      btn.disabled = false;
    }
  };

  await refreshResume();
  window.addEventListener('pageshow', () => refreshResume());
})();
