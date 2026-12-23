# Experiment 3 (ex3) — 4D空間探索 体験・実験アプリ

ブラウザーだけで動作する4次元空間（XYZW）探索・認知実験アプリ **Experiment 3（ex3）** の、GitHub Pages 公開・初見体験向けの専用パッケージです。

インストールやサーバー構築は不要で、PC の Chrome / Edge からすぐに体験できます。

---

## はじめかた（体験する方向け）

1. 公開ページのトップ（`index.html`）を開きます。
2. **「コース A：練習から順番に体験する」** で、匿名の参加者コード（空欄なら自動生成）とボリュームを選び、**「練習からスタートする」** を押します。
   - まずは気軽に触ってみたい方は **「コース B：4Dの島を自由に歩く」** からそのまま遊べます。
3. 画面のガイドに従って、専用練習 → 回答練習 → 空間課題の順に進みます。
4. 終了後、トップページの **「現在の記録を JSON 保存」**（または `app/operations.html` の「全体JSON」「CSV一式」）から結果ファイルを保存して担当者へ共有してください。

### 基本操作（早見表）

| 操作 | 動き |
|---|---|
| `W` `A` `S` `D` | 前後左右に歩く |
| `Q` / `E` | 4次元目の追加方向（− / ＋）へ移動 |
| 左ドラッグ | 周囲を見回す |
| `Shift` + 左ドラッグ | 4D方向転換（前方と追加方向を回す） |
| 右ドラッグ / `Ctrl` + 左ドラッグ | 外側から画面を回して観察（操作主アバターも表示） |
| `Space` / `Enter` / `Esc` | ジャンプ ／ 目印の確認 ／ キー操作の解除 |

---

## GitHub Pages で公開する手順（管理者向け）

このフォルダーの中身をそのまま GitHub リポジトリへプッシュするだけで公開できます。

```bash
git init
git add .
git commit -m "Publish Experiment 3 (ex3) GitHub Pages edition"
git branch -M main
git remote add origin https://github.com/<ユーザー名>/<リポジトリ名>.git
git push -u origin main
```

1. GitHub リポジトリの **Settings → Pages** を開きます。
2. **Source** を `Deploy from a branch`、**Branch** を `main` / `/ (root)` に設定して **Save** を押します。
3. 数分後に `https://<ユーザー名>.github.io/<リポジトリ名>/` でトップページが開きます。

> `.nojekyll` を同梱しているため、静的ファイルがそのまま配信されます。

---

## ローカルで確認する手順

```bash
python -m http.server 8000
```

ブラウザーで `http://localhost:8000/` を開いてください。

---

## ディレクトリ構成

- `index.html` — 初見向けトップページ（クイックスタート・再開・操作早見表・個別リンク）
- `github_landing.css` / `github_landing.js` — トップページ用スタイル・自動割付＆再開スクリプト
- `.nojekyll` — GitHub Pages 用設定ファイル
- `app/` — Experiment 3 本体（`participant.html`, `index.html`, `battery.html`, `l6.html`, `operations.html`, `display_review.html`, `js/`, `css/`, `assets/`）

## データの扱いとプライバシー

- 回答・操作履歴はお使いのブラウザー内（IndexedDB / localStorage）にのみ保存され、外部サーバーへ自動送信されません。
- 氏名など個人を特定できる情報は入力しないでください。
- 本パッケージに参加者データや自動テストの生成物は含まれていません。
