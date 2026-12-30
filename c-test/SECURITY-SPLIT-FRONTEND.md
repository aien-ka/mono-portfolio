# Cloudflare Pages 公開用・編集用のフロント分離
本番未反映。既存app.jsを共通のデザインソースとして、二種の独立した配布物を生成する。コード・UIの変更は認証導線と接続先のみ。作品画像やCSSを複製ビルドへ含める。
## ビルド
リポジトリルートで Node.js 24、`npm ci --prefix c-test/backend --ignore-scripts`。続いて `node c-test/build-split.mjs public` または `node c-test/build-split.mjs editor`（両方は all）。出力先はそれぞれ `c-test/dist/public`、`c-test/dist/editor`。既存出力ディレクトリへの上書きは拒否するのでクリーンなビルド環境で実行。CI artifactは隔離試験用。
- 公開用：公開画像・作品・ABOUT/CONTACT/SHOP、フィルターとモーダル。管理・ログイン・QRライブラリを配布しない。同一オリジンの /api にGETのみ、Cookie/Authorizationなしで接続。
- 編集用：空のDBではテスト用サンプルを自動登録しない。すでに保存されたデータは削除しない。既存の一括画像追加、並べ替え、クレジット、下書き保存、公開、管理者MFAを保持。旧Sites APIのURLは使用せず、同一オリジンの /api へ接続する。別のブラウザセッションキーを使用し再ログインする。Accessセッション切れは通信エラーとして扱い、編集中の自動リロードは行わない。
## Pages設定（まだ反映しない）
2つの別Pagesプロジェクトを使用。現行のAccess設定済み編集プロジェクトと新公開プロジェクト。Gitリポジトリのルートを指定。公開用ビルドコマンド `npm ci --prefix c-test/backend --ignore-scripts && node c-test/build-split.mjs public`、出力 `c-test/dist/public`。編集用は public を editor に置き換える。Node.js 24、編集Workerに nodejs_compat を設定。ビルドで生成する _worker.js（Pages advanced mode）と _routes.json が全パスを処理する。
- 公開：DB/BUCKETバインディング、PUBLIC_API_ORIGINとPUBLIC_FRONTEND_ORIGINは同一の公開HTTPSオリジン（末尾の / なし）。認証secret不要。正式公開までindexのnoindexを保持。
- 編集：SECURITY-ACCESS-BOUNDARY.md記載の既存認証用secret、DB/BUCKET、EDITOR_ORIGIN、ACCESS_TEAM_DOMAIN、ACCESS_AUD、ACCESS_EMAILS。Accessの保護対象は編集ドメイン全体、 /api/* を含む。静的ファイルも署名検証する。別ホスト名・プレビューURLは許可しない。旧認証ドメインに紐づくパスキーは再登録が必要。
- ログアウトは従来のアプリセッションを失効する。Cloudflare Access セッションも終了する場合はAccessの公式ログアウトURLを使用（同一チームの他アプリにも影響するため自動遷移しない）。実際の半端なセッションや認証切れ、失効動作を本番切替前に確認。
- Pages単体で既存の通知Cronが使えると仮定しない。別Workerによる通知キュー配送と監視のバインディングを検証してから切り替える。
- 追加の配備ガード: PORTFOLIO_PUBLIC_ENABLED / PORTFOLIO_EDITOR_ENABLED は未設定または0で閉鎖。1でのみ利用可能。検証用DB/R2以外と接続する前に所有者承認を得る。配備・閉鎖確認は SECURITY-DEPLOYMENT.md を参照。
## リリースゲート
互換用の旧 c-test/index.html と app.js、従来のWorkerは残す。本番の旧エントリ、旧Sites APIやプレビュー経路を停止/保護しなければ分離は未完成。既存データの暗号化バックアップと復元、Cloudflare実JWT、Accessポリシー、両サイトの実ホスト、実機、通知、キャッシュ、別端末での公開反映を確認。元サイトの運用を変更する前に所有者が承認すること。
参考: https://developers.cloudflare.com/pages/functions/advanced-mode/
