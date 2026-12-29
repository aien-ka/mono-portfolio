# C — Mobile swipe portfolio

スマホ向けの作品ポートフォリオです。ビルドや外部APIは不要です。

## 起動
`index.html` をブラウザで開くか、このディレクトリで `python -m http.server 8000` を実行してください。

## 内容の編集
- `content.js`: 作品データ、表示順、カテゴリ、個別作品の情報、イベント告知
- `storyEvent.active = false`: イベントがないときに告知枠を非表示
- `storyEvent.posterImage`: ポスター画像の相対パス。画像をこのディレクトリに入れて指定してください
- 実際のイベントは `storyEvent.demo = false` にし、タイトル・日付・説明を更新します
- `cWorkDetails`: 作品キーに対応する制作年・制作仕様・説明を設定
- `styles.css`: 見た目、`app.js`: 閲覧操作

掲載作品・制作情報・イベント告知はすべて試作用のサンプルです。公開前にご自身の作品・正式な情報へ差し替えてください。管理画面、決済、CMSは未実装です。
