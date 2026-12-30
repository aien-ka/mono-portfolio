# Cloudflare Pages 配備チェックリスト (P0・本番未実施)
## 変更前 → 変更後
従来：GitHub Pages の c-test から外部Sites認証APIへ接続し、同じ画面に管理と閲覧を併設。実データは既存ホストのDB/R2に保持。
今回：公開・編集の2個別Pagesビルドに加え、各サイトは明示的に有効化するまで静的ファイルとAPIの両方を503（no-store）で閉じる。配備・バインディング設定・データ移行中に誤ってアクセスを許可しない。公開側には認証や画像投稿のコードを配布しない。画面のデザインは変更しない。
重要：新規CloudflareアカウントのD1/R2に既存Sitesの作品が自動移行されるわけではない。既存DB/R2の取得・隔離復元が未完了なら、本番への切替は禁止。
## Pages設定表
| 設定 | 公開プロジェクト | 編集プロジェクト |
|--|--|--|
| Git | aien-ka/mono-portfolio | 同左 |
| 検証候補ブランチ | security/p0-stage3（本番mainへ未マージ） | 同左 |
| ルートディレクトリ | リポジトリのルート | 同左 |
| Build command | npm ci --prefix c-test/backend --ignore-scripts && node c-test/build-split.mjs public | npm ci --prefix c-test/backend --ignore-scripts && node c-test/build-split.mjs editor |
| Build output | c-test/dist/public | c-test/dist/editor |
| NODE_VERSION | 24 | 24 |
| compatibility flag | 不要（公開Worker） | nodejs_compat |
| DB / BUCKET | 検証用D1 / 非公開R2 | 同じ検証用D1 / 非公開R2 |
| 有効化スイッチ | PORTFOLIO_PUBLIC_ENABLED=0 | PORTFOLIO_EDITOR_ENABLED=0 |
| URL | PUBLIC_API_ORIGIN, PUBLIC_FRONTEND_ORIGIN は同じHTTPSオリジン | EDITOR_ORIGIN=編集オリジン |
| Access | 公開版には不要（検証中の公開先はダミーデータのみ） | Access は編集ドメイン全体・/api/*を含む |
| 認証設定 | なし | ACCESS_TEAM_DOMAIN、ACCESS_AUD、ACCESS_EMAILS、既存認証secret |
実ID、URL、認証secretは設定画面または秘密管理機構で扱う。未確定URLを推測しない。
Cloudflare PagesのProduction/Preview変数とバインディングは別々に確認。保護されていないpreviewや別名からのアクセスを認めない。不要な自動previewを無効化する。設定変更・再デプロイは運用者承認後。
## 順序と停止条件
1. 既存編集用Pagesプロジェクト、公開用Pagesプロジェクトの有無とドメイン、Accessアプリ適用範囲、D1/R2所有アカウントを確認。既存サイト・GitHub main・DNSを変更しない。
2. 検証専用D1/R2を準備。公開R2ドメイン/r2.dev は無効のまま。データベースには 0000_initial.sql → 0001_sessions.sql → 0002_mfa.sql → 0003_security_notifications.sql を一度ずつ適用。空DBにテスト用サンプルは自動登録しない。
3. 隔離ブランチ候補のPagesをビルド・配置。両方の有効化スイッチは0（または未設定）。編集Accessは既存の許可メールに限定。外部の未認証者から公開側が503・編集側がAccess拒否または503となることを確認。
4. ダミーデータ専用環境で編集・公開の有効化スイッチを1として再デプロイ。実Access JWT、本人認証・MFA、画像追加・下書き・公開・削除、別端末による公開反映、旧入口からのアクセス拒否を確認。検証用公開サイトはダミーデータ以外を含めず、noindexを維持。
5. 本番データは別途明示的なメンテナンス承認後に既存ホストから暗号化取得し、別環境へ復元して照合。秘密管理と通知配送、復旧、実機試験を完了。実画像や非公開作品をダミー環境へ持ち込まない。
6. 最終承認後、実データのバインディングを各サイトへ接続。旧入口停止、実環境試験、公開スイッチONを整合させる。問題があれば新公開側をOFFにして復元済みバックアップと旧構成への切り戻し手順を実行（事前に検証済みであること）。
## 読み取り専用配備チェック
Node.jsから以下を実行（すべてHTTPSオリジン、末尾 / なし、実値は運用者が確認したもの）。
`node c-test/backend/deployment-probe-cli.mjs locked PUBLIC_ORIGIN EDITOR_ORIGIN ACCESS_TEAM_ORIGIN`
`node c-test/backend/deployment-probe-cli.mjs enabled PUBLIC_ORIGIN EDITOR_ORIGIN ACCESS_TEAM_ORIGIN`
GETのみ、Cookie・Authorizationなし、転送先へ追従しない。lockedは公開側503/no-store、匿名編集側拒否を確認。enabledは公開HTML/JS、公開カタログ、公開画像の取得とno-store、未認証編集API/静的ファイル、存在しない画像・管理用API公開の拒否を検証する。出力は件数と合否のみ、作品本文・画像・メール・トークンを出力しない。
このチェックは認証済み編集操作、個別の非公開画像ID対策、旧ホスト停止、Cloudflare Accessポリシーそのものの妥当性を保証しない。別の実機試験を行う。
参考: https://developers.cloudflare.com/pages/functions/bindings/ 、https://developers.cloudflare.com/pages/configuration/branch-build-controls/ 、https://developers.cloudflare.com/pages/functions/advanced-mode/
