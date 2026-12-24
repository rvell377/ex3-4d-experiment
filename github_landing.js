(async function () {
  'use strict';
  const O = window.V3Operations;
  const F = window.V3ParticipantFlow;
  const R = window.V3ParticipantRegistry;
  const S = window.EX3Submit;
  const $ = id => document.getElementById(id);

  const cfg = S.getConfig();
  if ($('qs-terms-version')) $('qs-terms-version').textContent = cfg.termsVersion;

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

  function probeWebGL() {
    try {
      const c = document.createElement('canvas');
      const gl2 = c.getContext('webgl2');
      const gl = gl2 || c.getContext('webgl');
      if (!gl) return { supported: false, version: null, vendor: null, renderer: null, maxTextureSize: null, maxFragmentUniformVectors: null };
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const info = {
        supported: true,
        version: gl2 ? 'webgl2' : 'webgl1',
        vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
        renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
        maxFragmentUniformVectors: gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS)
      };
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return info;
    } catch (_) {
      return { supported: false, version: null, vendor: null, renderer: null, maxTextureSize: null, maxFragmentUniformVectors: null };
    }
  }

  function probeFrameTiming(samples = 16) {
    return new Promise(resolve => {
      const deltas = [];
      let prev = null;
      const timeout = setTimeout(() => resolve({ samples: deltas.length, meanMs: null, p95Ms: null, estimatedHz: null }), 1200);
      function tick(now) {
        if (prev != null) deltas.push(now - prev);
        prev = now;
        if (deltas.length >= samples) {
          clearTimeout(timeout);
          const sorted = deltas.slice().sort((a, b) => a - b);
          const meanMs = deltas.reduce((s, v) => s + v, 0) / deltas.length;
          const p95Ms = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
          const medianMs = sorted[Math.floor(sorted.length / 2)];
          resolve({
            samples: deltas.length,
            meanMs: Number(meanMs.toFixed(2)),
            p95Ms: Number(p95Ms.toFixed(2)),
            estimatedHz: medianMs > 0 ? Math.round(1000 / medianMs) : null
          });
          return;
        }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }

  async function collectDevicePerformance() {
    const webgl = probeWebGL();
    const raf = await probeFrameTiming(16);
    return {
      version: 'device-perf-1',
      measuredAt: new Date().toISOString(),
      cpuCores: typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : null,
      deviceMemoryGB: typeof navigator.deviceMemory === 'number' ? navigator.deviceMemory : null,
      maxTouchPoints: typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : null,
      platform: navigator.userAgentData?.platform || navigator.platform || null,
      screen: {
        width: screen.width,
        height: screen.height,
        dpr: window.devicePixelRatio || 1
      },
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight
      },
      webgl,
      raf
    };
  }

  let activeRun = null;

  async function refreshResume() {
    try {
      const store = new O.AsyncStore();
      const loaded = await store.load();
      activeRun = loaded?.data || null;
      const card = $('resume-card');
      const submitBtn = $('resume-submit');
      const submitStatus = $('resume-submit-status');
      if (!activeRun) {
        card.hidden = true;
        return;
      }
      const completed = Object.keys(activeRun.results || {}).length;
      const total = activeRun.trials?.length || 0;
      const done = total > 0 && completed >= total && !O.reviewDue(activeRun);
      const consent = activeRun.consent;
      const modeLabel = consent?.consentToSubmit === true
        ? 'データ送信あり'
        : consent?.agreedTerms === true
          ? 'ローカル体験のみ'
          : '同意未記録';

      $('resume-summary').textContent =
        `参加者コード：${activeRun.participant} ／ 進捗：${completed} / ${total} 試行（${modeLabel}）` +
        (done ? ' — 完了済み' : ' — 続きから再開できます');
      $('resume-open').textContent = done ? '終了画面を確認する' : '続きから再開する';

      const lastSub = Array.isArray(activeRun.submissions) ? activeRun.submissions.at(-1) : null;
      if (S.canSubmitRun(activeRun)) {
        if (S.hasEndpoint()) {
          submitBtn.hidden = false;
          submitBtn.disabled = false;
          submitBtn.textContent = done ? '結果を送信する（完了データ）' : 'ここまでの途中結果を送信する（任意）';
          submitStatus.textContent = lastSub
            ? `前回送信済み（受付ID：${lastSub.submissionId || '記録済み'}）。進捗が増えた場合は再送信できます。`
            : '';
        } else {
          submitBtn.hidden = true;
          submitStatus.textContent = '自動送信先 URL が未設定のため、「現在の記録を JSON 保存」からファイルを保存して共有してください。';
        }
      } else {
        submitBtn.hidden = true;
        submitStatus.textContent = consent?.agreedTerms === true
          ? 'ローカル体験モード（外部送信OFF）で進行中です。'
          : '';
      }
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
      S.downloadJson('experiment3-run-' + loaded.data.id + '.json', loaded.data);
    } catch (e) {
      $('resume-submit-status').textContent = 'JSON保存に失敗しました：' + e.message;
    }
  };

  $('resume-submit').onclick = async () => {
    const btn = $('resume-submit');
    const status = $('resume-submit-status');
    btn.disabled = true;
    status.textContent = '匿名データを送信しています…';
    try {
      const store = new O.AsyncStore();
      const run = (await store.load())?.data || activeRun;
      const completed = Object.keys(run.results || {}).length;
      const total = run.trials?.length || 0;
      const kind = total > 0 && completed >= total && !O.reviewDue(run) ? 'completed' : 'partial';
      const res = await S.submitRun(run, kind);
      await refreshResume();
      status.textContent = `送信が完了しました！受付ID：${res.submissionId}（参加者コード：${run.participant}）。ご協力ありがとうございます。`;
    } catch (err) {
      status.textContent = '送信できませんでした：' + err.message;
      btn.disabled = false;
    }
  };

  $('quickstart-form').onsubmit = async e => {
    e.preventDefault();
    const btn = $('qs-start');
    const status = $('qs-status');
    const agreedTerms = Boolean($('qs-agree-terms')?.checked);
    if (!agreedTerms) {
      status.textContent = '開始するには利用規約・プライバシーポリシーへの同意が必要です。';
      $('qs-agree-terms')?.focus();
      return;
    }
    const submitMode = document.querySelector('input[name="qs-submit-mode"]:checked')?.value || 'submit';
    const consentToSubmit = submitMode === 'submit';

    btn.disabled = true;
    status.textContent = 'セッションを準備しています…';
    try {
      const code = ($('qs-code').value || '').trim() || makeGuestCode();
      const courseValue = $('qs-count').value;
      const isLite = courseValue === 'lite';
      const count = courseValue === '2' ? 2 : 1;
      const order = $('qs-order').value;
      const cell = chooseCell(order);
      const allocationWave = Math.floor(Math.random() * 6);
      const devicePerformance = await collectDevicePerformance();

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
        projectionScreens: 'none',
        contact: false
      });
      if (isLite) {
        run.trials = run.trials
          .filter(t => t.type === 'l6' || ['position', 'distance', 'angle'].includes(t.kind))
          .map((t, idx) => ({ ...t, id: 'trial-' + idx }));
        run.protocol.coverage = 'lite-spatial-navigation-subset';
        run.protocol.omittedSeries = ['rotation', 'image', 'cells', 'fold', 'roll-predict', 'roll-reproduce'];
      }
      run.consent = {
        termsVersion: cfg.termsVersion,
        agreedTerms: true,
        consentToSubmit,
        agreedAt: new Date().toISOString(),
        clientEnvironment: {
          userAgent: navigator.userAgent,
          language: navigator.language || null,
          screen: { width: screen.width, height: screen.height, dpr: window.devicePixelRatio || 1 },
          viewport: { width: window.innerWidth, height: window.innerHeight }
        }
      };
      run.devicePerformance = devicePerformance;
      run.submissions = [];
      const isAdminSkip = code === '00000';
      if (isAdminSkip) {
        run.isAdminTest = true;
        run.training = {
          source: 'operator-exception',
          reason: 'admin-code-00000',
          skipped: ['操作チュートリアル', '課題別回答練習'],
          at: Date.now()
        };
      }
      O.event(run, 'created', {
        cell: run.cell,
        islandPool: run.islandPool,
        source: 'github-quickstart',
        courseMode: isLite ? 'lite' : 'full-' + count,
        orderPreference: order,
        termsVersion: cfg.termsVersion,
        consentToSubmit,
        adminSkip: isAdminSkip
      });
      if (isAdminSkip) {
        O.event(run, 'deviation_training_override', run.training);
      }
      O.validateProtocol(run);
      await freshStore.save(run);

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
