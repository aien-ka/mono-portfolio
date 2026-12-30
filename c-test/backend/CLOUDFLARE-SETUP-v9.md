# Cloudflare 移行チェックリスト v9
本番の設定を変える前に feature/cms-v9 の CI 合格・バックアップ・隔離環境の実測が必要。既存データを直接初期化しない。
## 1. 分離構成
- 編集: 専用 HTTPS ホスト（無料の pages.dev 可）、自前のパスワード＋TOTP / パスキー。Cloudflare Access は編集側では必須としない。GitHub のソースは引き続き編集可能。
- 閲覧: 別 HTTPS ホスト、Cloudflare Access の許可メール＋メール OTP。API/画像を含む全パスを保護。Access の JWT の署名・期限・iss・aud をサーバーでも検証。別ホストからの迂回は拒否。
- D1 とプライベート R2 は隔離用を用意し、確認後に本番資産と切り替える。R2 の r2.dev や公開カスタムドメインを有効化しない。
## 2. ビルド
`npm ci --prefix c-test/backend --ignore-scripts`
`node c-test/build-split.mjs all`
出力: c-test/dist/editor と c-test/dist/public。Advanced Mode の _worker.js と _routes.json を含む。編集 Worker は nodejs_compat フラグが必要。既存の互換日を維持し、対応を確認する。
SQL は 0000〜0010 の順（既存DBでは未適用のもののみ）。0010 は再認証用テーブルと古い未完了パスキー登録チャレンジの整理。旧サーバーは新 scrypt ハッシュ非対応のため、既存認証を共有する旧デプロイとの併用はしない。
## 3. 環境変数 / Secret
編集:
- DB / BUCKET: D1 / R2 bindings
- EDITOR_ORIGIN: 実際の編集 HTTPS origin、EDITOR_ADMIN_EMAIL: 管理者メール
- PORTFOLIO_EDITOR_ENABLED: 0 で準備、隔離試験時 1
- PASSKEY_ENABLED=1
- BOOTSTRAP_PASSWORD / MFA_BOOTSTRAP_CODE: 各32文字以上の独立したランダム値
- MFA_ENCRYPTION_KEY / PASSWORD_PEPPER / SESSION_SECRET: 独立した秘密値。既存 DB の場合は既存値を保持。MFA_ENCRYPTION_KEY は32バイト base64url。
- SECURITY_EMAIL: メール送信 binding、SECURITY_NOTIFY_EMAIL_1 / SECURITY_NOTIFY_EMAIL_2: 異なる管理者専用宛先、SECURITY_NOTIFY_FROM: 検証済み送信元。既存の通知サービスの利用条件を確認し、有料サービスは無断追加しない。
公開:
- DB / BUCKET: 同じ公開データを参照。R2 は非公開。
- PUBLIC_API_ORIGIN / PUBLIC_FRONTEND_ORIGIN: 実際の origin に合わせる
- PORTFOLIO_PUBLIC_ENABLED=0 で準備、隔離試験時 1
- PUBLIC_ACCESS_REQUIRED=1
- PUBLIC_ACCESS_TEAM_DOMAIN / PUBLIC_ACCESS_AUD: Cloudflare Zero Trust の実値
- PUBLIC_INDEXING_ENABLED=0
## 4. Cloudflare Access
既存 OTP 設定を活かす。公開側の自己ホストアプリで許可対象に管理者が指定したメールを登録、One-time PIN のみ利用する。編集ドメインと混同しない。公開ドメインの別名・プレビュー・API・画像への迂回も確認。
## 5. 合格条件（実環境）
- 編集: 初期登録、パスワード＋TOTP、パスキー、回復コード、重要操作の再認証、全端末ログアウト。scrypt の実際の CPU/メモリ使用を無料枠で測定し、失敗する場合は切り替えない。
- 公開: シークレットで許可メール OTP、未許可メール拒否、JWTなし/期限切れ/異なるaud拒否、API画像/代替ホスト直接アクセスの拒否。
- CMS: 作品・ページ下書き→公開→別端末、非公開画像拒否、復元、Chrome/Safari実機、2宛先への通知配信。
- バックアップを暗号化された保管先に保存し、復旧試験。既存デプロイのロールバック時は新ハッシュとの互換性を確認し、旧DBバックアップを用意。
- 全項目合格まで本番切替なし。OWASP ASVS等への正式な適合は独立した監査が必要。
