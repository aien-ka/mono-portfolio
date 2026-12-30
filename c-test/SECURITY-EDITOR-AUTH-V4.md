# 編集サイト専用認証 v4（隔離実装・本番未反映）

- 編集用ドメインの入口で管理者メール＋パスワード＋TOTP、またはユーザー検証必須のパスキー。
- 初回設定は高エントロピーの BOOTSTRAP_PASSWORD と別の MFA_BOOTSTRAP_CODE を所有者に安全に配布。管理者専用メールは EDITOR_ADMIN_EMAIL に設定。既存 credentials がある場合は初回設定不可、既存の管理者パスワードから開始。
- editor_sessions テーブルは旧 viewer/admin セッションと分離。認証途中の password/passkey grant は5分、管理者は絶対6時間・アイドル30分。フロントに保持するトークンはメモリのみ（再読み込み時は再ログイン）。公開サイトのAccessトークンを管理APIに流用しない。
- 認証途中はカタログ、画像、アップロード、管理者設定を許可しない。旧閲覧ログイン、旧セットアップ、旧閲覧パスワード変更 API は編集Workerで404。
- 認証アプリの回復は管理者パスワード＋保存済み回復コード、新しいTOTP確認。成功後は旧世代の認証器・セッションを無効にして回復コードを再発行。通知は既存の2宛先outboxを再利用する（実配送の確認は本番前）。
- 編集用ホストと同一オリジンだけを許可。別名・プレビュー経路の拒否。PORTFOLIO_EDITOR_ENABLED=1 の時だけ利用可能。静的ログインシェルには作品データを含めない。
- 既存公開用フロント、c-test、main、本番DBは未変更。旧隔離版public-workerは匿名公開設計のため、公開側の配備スイッチはOFFを維持し、現行Cloudflare Accessによる公開サイトを移行する前にオリジン認証を改修する。
- 追加マイグレーション 0004_editor_sessions.sql を隔離D1へ適用。実際の編集ドメイン、管理者メール、各シークレット、通知配送、データ復元、旧直結経路の閉鎖は別途確認・承認。
- 旧ドメインで作られたパスキーは新しいRP IDに移行できない。TOTPから再登録する。
- テスト：node c-test/backend/tests/editor-auth.test.mjs、npm ci --prefix c-test/backend --ignore-scripts、node c-test/backend/tests/editor-passkey.test.mjs。実ブラウザ・端末・Cloudflare配備試験は別途実施。
