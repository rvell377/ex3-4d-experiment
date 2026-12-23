/**
 * Experiment 3 (ex3) — Google Apps Script (GAS) 匿名データ受信エンドポイント
 *
 * 【機能】
 * - ブラウザーから POST (Content-Type: text/plain;charset=utf-8) で送られた匿名 JSON を検証
 * - 利用規約・送信同意 (consent.agreedTerms && consent.consentToSubmit) が無いデータは拒否
 * - Google Drive 内の専用フォルダー (ex3_collected_data) へ 1 送信 = 1 JSON ファイルとして保存
 * - 同フォルダー内の Google スプレッドシート (ex3_submissions_summary) へ要約行を自動追記
 */

const APP_TOKEN = 'ex3-public-v1'; // submit_config.js の appToken と一致させてください
const FOLDER_NAME = 'ex3_collected_data';
const SHEET_NAME = 'ex3_submissions_summary';
const MAX_BYTES = 4 * 1024 * 1024; // 4MB

function doGet() {
  return jsonResponse({ ok: true, service: 'ex3-collector', status: 'ready' });
}

function doPost(e) {
  try {
    const raw = e && e.postData && e.postData.contents ? String(e.postData.contents) : '';
    if (!raw) return jsonResponse({ ok: false, error: 'Empty body' });
    if (raw.length > MAX_BYTES) return jsonResponse({ ok: false, error: 'Payload too large' });

    const body = JSON.parse(raw);
    if (!body || body.appToken !== APP_TOKEN) {
      return jsonResponse({ ok: false, error: 'Invalid app token' });
    }

    const run = body.run;
    if (!run || typeof run !== 'object' || !run.id || !run.participant) {
      return jsonResponse({ ok: false, error: 'Invalid run payload' });
    }

    const consent = run.consent;
    if (!consent || consent.agreedTerms !== true || consent.consentToSubmit !== true || !consent.termsVersion) {
      return jsonResponse({ ok: false, error: 'Explicit terms and submission consent required' });
    }

    const receivedAt = new Date().toISOString();
    const submissionId = 'sub-' + Utilities.getUuid().slice(0, 8);
    const safeRunId = String(run.id).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64);
    const safeParticipant = String(run.participant).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 48);
    const stamp = Utilities.formatDate(new Date(), 'UTC', 'yyyyMMdd-HHmmss');
    const fileName = `ex3_${stamp}_${safeParticipant}_${safeRunId}_${submissionId}.json`;

    const folder = getOrCreateFolder_(FOLDER_NAME);
    const record = {
      submissionId,
      receivedAt,
      kind: body.kind || 'unknown',
      termsVersion: consent.termsVersion,
      clientOrigin: body.clientOrigin || null,
      run
    };

    const file = folder.createFile(fileName, JSON.stringify(record, null, 2), MimeType.PLAIN_TEXT);

    const completedCount = run.results ? Object.keys(run.results).length : 0;
    const totalCount = Array.isArray(run.trials) ? run.trials.length : 0;
    const perf = run.devicePerformance || {};
    const sheet = getOrCreateSheet_(folder, SHEET_NAME);
    sheet.appendRow([
      receivedAt,
      submissionId,
      body.kind || 'unknown',
      String(run.id),
      String(run.participant),
      String(consent.termsVersion),
      run.protocolVersion || '',
      completedCount,
      totalCount,
      perf.cpuCores != null ? perf.cpuCores : '',
      perf.deviceMemoryGB != null ? perf.deviceMemoryGB : '',
      perf.webgl && perf.webgl.renderer ? String(perf.webgl.renderer) : '',
      perf.raf && perf.raf.estimatedHz != null ? perf.raf.estimatedHz : '',
      fileName,
      file.getUrl()
    ]);

    return jsonResponse({
      ok: true,
      submissionId,
      receivedAt,
      fileName
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function getOrCreateFolder_(name) {
  const it = DriveApp.getFoldersByName(name);
  return it.hasNext() ? it.next() : DriveApp.createFolder(name);
}

function getOrCreateSheet_(folder, name) {
  const files = folder.getFilesByName(name);
  let ss;
  if (files.hasNext()) {
    ss = SpreadsheetApp.open(files.next());
  } else {
    ss = SpreadsheetApp.create(name);
    const ssFile = DriveApp.getFileById(ss.getId());
    folder.addFile(ssFile);
    DriveApp.getRootFolder().removeFile(ssFile);
    const sheet = ss.getSheets()[0];
    sheet.appendRow([
      'receivedAt',
      'submissionId',
      'kind',
      'runId',
      'participant',
      'termsVersion',
      'protocolVersion',
      'completedTrials',
      'totalTrials',
      'cpuCores',
      'deviceMemoryGB',
      'gpuRenderer',
      'rafEstimatedHz',
      'fileName',
      'fileUrl'
    ]);
  }
  return ss.getSheets()[0];
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
