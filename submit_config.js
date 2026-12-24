// Experiment 3 (ex3) データ送信・利用規約設定
// Google Apps Script (GAS) をデプロイした後、endpointUrl に発行された URL を貼り付けてください。
window.EX3_SUBMIT_CONFIG = {
  termsVersion: 'ex3-terms-2026-12-24-v1',
  // 例: 'https://script.google.com/macros/s/AKfycb.../exec'
  // 空文字のままだと「自動送信は未設定」として手動 JSON ダウンロード案内を表示します。
  endpointUrl: 'https://script.google.com/macros/s/AKfycbzNlhLMc-_CZp34JnZ2Kx-tCYcRQXA73VyAT4VqKP6xQcCLgJjrpi91wasHAds4hIQ_BQ/exec',
  // GAS 側 (Code.gs) の APP_TOKEN と一致させる簡易スパム対策トークン
  appToken: 'ex3-public-v1',
  contactLabel: 'rvell377（GitHub: https://github.com/rvell377/ex3-4d-experiment）',
  maxPayloadBytes: 4 * 1024 * 1024
};
