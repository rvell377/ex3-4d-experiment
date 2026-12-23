(function (root) {
  'use strict';

  function getConfig() {
    return root.EX3_SUBMIT_CONFIG || {
      termsVersion: 'ex3-terms-2026-12-24-v1',
      endpointUrl: '',
      appToken: 'ex3-public-v1',
      contactLabel: 'rvell377',
      maxPayloadBytes: 4 * 1024 * 1024
    };
  }

  function hasEndpoint() {
    const url = (getConfig().endpointUrl || '').trim();
    return /^https?:\/\//i.test(url) || url.startsWith('/');
  }

  function canSubmitRun(run) {
    return Boolean(
      run &&
      run.consent &&
      run.consent.agreedTerms === true &&
      run.consent.consentToSubmit === true &&
      typeof run.consent.termsVersion === 'string' &&
      run.consent.termsVersion.length > 0
    );
  }

  function downloadJson(name, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function submitRun(run, kind = 'completed') {
    const cfg = getConfig();
    if (!canSubmitRun(run)) {
      throw new Error('利用規約とデータ送信への同意が記録されていないため送信できません。');
    }
    if (!hasEndpoint()) {
      throw new Error('自動送信先（Google Apps Script URL）がまだ設定されていません。JSON保存ボタンからファイルを保存して共有してください。');
    }

    const payload = {
      appToken: cfg.appToken || '',
      kind,
      clientOrigin: root.location ? root.location.origin : null,
      submittedAt: new Date().toISOString(),
      run
    };
    const serialized = JSON.stringify(payload);
    if (serialized.length > (cfg.maxPayloadBytes || 4 * 1024 * 1024)) {
      throw new Error('データサイズが上限を超えています。JSON保存ボタンからファイルで共有してください。');
    }

    // Use text/plain to avoid CORS preflight failures on Google Apps Script Web Apps.
    const resp = await fetch(cfg.endpointUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: serialized
    });
    if (!resp.ok) {
      throw new Error('送信サーバーがエラーを返しました（HTTP ' + resp.status + '）。');
    }
    const result = await resp.json();
    if (!result || result.ok !== true) {
      throw new Error(result?.error || '送信の受理を確認できませんでした。');
    }

    // Record submission receipt back into IndexedDB if V3Operations is available.
    if (root.V3Operations) {
      try {
        const O = root.V3Operations;
        const store = new O.AsyncStore();
        const loaded = await store.load();
        if (loaded?.data && loaded.data.id === run.id) {
          const updated = loaded.data;
          if (!Array.isArray(updated.submissions)) updated.submissions = [];
          const receipt = {
            submissionId: result.submissionId || null,
            receivedAt: result.receivedAt || new Date().toISOString(),
            kind,
            completedTrials: Object.keys(updated.results || {}).length,
            totalTrials: Array.isArray(updated.trials) ? updated.trials.length : 0
          };
          updated.submissions.push(receipt);
          O.event(updated, 'data_submitted', receipt);
          await store.save(updated);
        }
      } catch (_) {
        // Submission itself already succeeded on the server; do not fail the UX.
      }
    }

    return result;
  }

  root.EX3Submit = {
    getConfig,
    hasEndpoint,
    canSubmitRun,
    downloadJson,
    submitRun
  };
})(globalThis);
