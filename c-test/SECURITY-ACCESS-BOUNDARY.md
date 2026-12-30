# 公開・編集APIの権限分離（隔離環境）
本番未反映。Cloudflare Access のメールOTPが設定され、許可アドレスで通過・許可外アドレスへのOTP不達をユーザーが確認済み。実JWT・本番APIは未検証。
## 分離
- public-worker.mjs: GET /api/catalog、GET /api/assets/{UUID} のみ。公開済み作品と参照画像だけを返す。認証・更新・アップロード経路なし。公開側には認証用secretを設定しない。D1/R2は現時点で共有し、コードの許可経路で分離（物理的な読み取り専用バインディングではない）。別公開DB/R2の同期を導入する場合は別途検証。
- editor-worker.mjs: 編集サイトと同じHTTPSオリジンの /api/* に限定。Cloudflare Access署名（RS256）、固定team issuer、固定AUD、期限、token type、許可メールアドレスを確認してから従来のAPIへ進む。編集操作には引き続きアプリの管理者MFAセッションが必要。メールOTPの独自再実装なし。
- JWT検証: 公式の固定JWKS URLを利用し鍵更新、最大5分キャッシュ。期限切れ・鍵取得失敗は拒否。未知の鍵による頻繁な再取得を30秒間隔に制限。Accessアカウント側のセッション失効が旧JWTに伝播する時間やAccess失効APIとの連携は本番要確認。テストは実RSA署名とローカルJWKSレスポンス、実ローカルD1/R2。
- 公開状態切替: DBのprimary読み取り・no-store・画像取得前後の公開参照確認。公開中に取得されたコピーや同時に返送中のレスポンスまでは取り消せない。画像を複数作品で共有している場合は公開作品で参照中であれば公開される。
- 既存 worker.js は移行前との互換性のため残す。切替後は旧エントリ、workers.dev、プレビュー、旧Sites直URLなど代替経路を停止/保護し、公開・編集以外の経路から同じDB/R2に到達できないことを実機で証明する。
## バインディング
公開Worker: DB, BUCKET, PUBLIC_API_ORIGIN, PUBLIC_FRONTEND_ORIGIN。すべて実ドメインを確定後設定。
編集Worker: 既存のDB/BUCKET/認証・メールのsecret群、EDITOR_ORIGIN (編集ページとAPIが同一のHTTPSオリジン)、ACCESS_TEAM_DOMAIN (https://<team>.cloudflareaccess.com)、ACCESS_AUD (Cloudflare AccessアプリのAUD)、ACCESS_EMAILS (許可した管理者メールの完全一致リスト、カンマ区切り)。
Cloudflare Accessに編集ページと同一オリジンの /api/* を含め、保護を全パスに設定。WorkersルートまたはPages Functions等の確実な同一オリジン配線を構築する。既存passkeyのRPがGitHub Pagesの場合、新編集ドメインへ移行すると既存キーは使用できないため、TOTPまたは復旧コード等の登録済み手段で再登録する。正式切替前に試す。
## 残存条件
公開フロントの認証除去・直接GET接続、編集フロントの同一オリジンAPI接続、静的フロント配布先の分離、Cookie/Access失効/セッションの相互運用、実JWT検証と旧入口廃止、公開・編集の実機回帰、バックアップ、所有者承認。試験が合格するまで本番切替禁止。メールアドレスやトークンをソース・チャットへ書かない。
参考: https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/
