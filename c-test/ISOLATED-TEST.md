# P0 隔離試験（Stage 3）
本番のGitHub Pages・D1・R2・資格情報には接続しない。
- QR：MITのqrcode-generatorを固定コミット83b7e8fe3fddd3b0368dbafd6ce56995bd25e3c8から同梱。端末内Canvas描画、外部サービスへの秘密の送信なし。手動登録キーも残す。
- CI：Node 24、Wrangler/Workerd（ローカルD1/R2）、Playwright Chromium/WebKit。独立したランダムな試験資格情報を使用。署名は実際のSimpleWebAuthnライブラリで検証。
- 検証：スマホ幅390px、QRコードを機械デコードし登録秘密と一致、管理者初回登録、復旧、旧回復コードの失効、Chromium仮想認証器の実WebAuthn登録・認証、横スクロールなし、外部通信なし。
- 実機Safari/Chrome、実際のホスト環境、所有者自身の登録と復旧、復旧時所有者通知は引き続き公開前TODO。
- GitHub Actionsの標準ランナーを使用し、新しい外部有料サービスは追加しない。
