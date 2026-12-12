# おえかきパラシュートづくり 応募LP（テルル入間）

GitHub Pages で公開する応募LPと、応募をGoogleスプレッドシートに自動で書き込む Google Apps Script（GAS）一式です。
構成はクリアバッグLPと同じで、**URLは1つだけ**（インフルエンサーA・B／店舗の出し分けなし）です。

```
index.html        … 応募LP本体（デザイン・フォーム・送信処理）
images/           … LP用画像（Driveのチラシ・つくり方・素材①②から作成）、ogp.jpg（SNSプレビュー用）
gas/Code.gs       … スプレッドシート側に貼るスクリプト
```

- 公開URL（予定）：`https://free-workshop.github.io/parachute/`
- 受付番号：**P＋ランダム4桁**（例：P4827）
- 応募はすべて **「応募一覧」シート1枚** に入ります。右側（P列〜）に **LPアクセス数・応募数・応募人数・応募率**、キャリア別・希望日時別の集計表が自動で表示されます。
- 同じ電話番号からの応募は「電話番号の重複」列に印が付き、行が黄色になります。

---

## 設置手順

### 1. スプレッドシートとGASを用意する
1. Googleドライブで新しいスプレッドシートを作成（例：パラシュート応募一覧）
2. メニュー **拡張機能 → Apps Script** を開く
3. 最初からある `コード.gs` の中身をすべて消し、`gas/Code.gs` の内容を貼り付けて保存
4. 関数 **`setup`** を選んで **実行** → 権限を許可
   - 「このアプリは確認されていません」と出たら「詳細 → （プロジェクト名）に移動」
5. 「応募一覧」シートと右側の集計表ができていればOK

### 2. ウェブアプリとして公開する
1. **デプロイ → 新しいデプロイ → 種類：ウェブアプリ**
2. 実行するユーザー：**自分**／アクセスできるユーザー：**全員** → デプロイ
3. 表示された **ウェブアプリのURL**（`https://script.google.com/macros/s/…/exec`）をコピー

### 3. LPにURLを設定する
`index.html` 下の方の `CONFIG` の `GAS_URL` に貼り付けます。

```js
GAS_URL: 'https://script.google.com/macros/s/xxxxxxxx/exec',
```

※ 空のままだと「テストモード」で動き、送信しても保存されません（完了画面に注意書きが出ます）。

### 4. GitHub Pages で公開する
1. アカウント free-workshop で新しいリポジトリ `parachute` を作成（**Public**）
2. このフォルダの中身（`index.html` / `.nojekyll` / `images/` / `gas/` / `README.md`）をアップロード
3. **Settings → Pages** → Source：Deploy from a branch／Branch：**main** / **/(root)** → Save
4. 1〜2分後、`https://free-workshop.github.io/parachute/` で表示されます
   - リポジトリ名を変えた場合は、`index.html` の `og:url` と `og:image` も合わせて書き換えてください

### 5. 本番前のテスト → リセット
1. 公開URLから1件テスト応募 → シートに P で始まる受付番号で入り、集計表の数字が増えることを確認
2. スプレッドシートのメニュー **応募フォーム → テストデータを消して本番を開始**

---

## よく変える設定

| 変えたいこと | 場所 |
|---|---|
| 応募締切（現在：12/18 23:59） | `index.html` の `CONFIG.DEADLINE` と `gas/Code.gs` の `DEADLINE`（両方そろえる） |
| 時間枠・日付 | `index.html` の `DAYS` / `TIMES` と `gas/Code.gs` の `DAYS` / `TIMES`（両方そろえる） |
| 携帯キャリアの選択肢 | `index.html` の `CARRIERS` と `gas/Code.gs` の `CARRIERS`（両方そろえる） |
| 受付番号の頭文字 | `index.html` の `CONFIG.RECEIPT_PREFIX` と `gas/Code.gs` の `RECEIPT_PREFIX` |
| 個人情報の取り扱い文 | `index.html` の「Q7 同意」部分 |

**Code.gs を書き換えたとき**は、**デプロイ → デプロイを管理 → 編集（鉛筆）→ バージョン：新バージョン → デプロイ** で反映してください（URLは変わりません）。
