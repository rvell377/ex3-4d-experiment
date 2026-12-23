# Google Apps Script (GAS) データ収集エンドポイント設定手順（約5分）

GitHub Pages 公開版から送信された匿名 JSON データを、ご自身の Google Drive と Google スプレッドシートへ自動保存するための設定手順です。

## 手順

1. **Apps Script プロジェクトを作成**
   - https://script.google.com/ を開き、左上の **「新しいプロジェクト」** をクリックします。
   - プロジェクト名を `ex3-data-collector` などに変更します。
2. **コードを貼り付け**
   - エディタに表示されている `Code.gs` の中身をすべて消し、同フォルダーの `Code.gs` の内容を貼り付けて保存（`Ctrl+S`）します。
   - （任意）スパム対策を強めたい場合は、`APP_TOKEN` の文字列を任意の値に変更してください（後述の `submit_config.js` にも同じ文字列を設定します）。
3. **ウェブアプリとしてデプロイ**
   - 右上の **「デプロイ」→「新しいデプロイ」** をクリック。
   - 種類の選択（歯車アイコン）から **「ウェブアプリ」** を選択。
   - 以下を設定して **「デプロイ」** をクリック：
     - **次のユーザーとして実行**: `自分`
     - **アクセスできるユーザー**: `全員`
   - 初回のみ Google のアクセス承認画面が出るので、自分のアカウントを選んで許可します（「このアプリは Google で確認されていません」が出たら「詳細」→「（安全ではないページ）に移動」→「許可」）。
4. **ウェブアプリ URL を `submit_config.js` に貼り付け**
   - 発行された `https://script.google.com/macros/s/.../exec` の URL をコピーします。
   - `sandbox_experiment_v3/portable/github/submit_config.js` の `endpointUrl: ''` に貼り付けます。
5. **再ビルドして GitHub へプッシュ**
   ```powershell
   powershell -ExecutionPolicy Bypass -File sandbox_experiment_v3\portable\build-github-ready.ps1
   cd ex3-github-ready; git add -A; git commit -m "Enable GAS data submission endpoint"; git push
   ```

## 保存先

初回送信時に、ご自身の Google Drive 直下に `ex3_collected_data` フォルダーが自動作成され、以下の2つが保存されます：
- **匿名 JSON ファイル**（1 送信 = 1 ファイル：`ex3_日時_参加者コード_runId_受付ID.json`）
- **要約スプレッドシート**（`ex3_submissions_summary`：受信日時・受付ID・完了試行数・JSON ファイルへのリンク一覧）
