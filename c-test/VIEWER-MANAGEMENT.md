# 閲覧者管理 (隔離実装)
設定 → 閲覧者管理。既存のCloudflare AccessメールOTP、編集者認証を変更しない。
    
## 有効化（隔離環境から）
1. 編集用D1に未適用の `backend/0011_viewer_management.sql` のみ適用する（バックアップ後）。旧DBの初期化は不要。
2. Cloudflare Zero Trustで試験用の独立した自己ホスト型Accessアプリと再利用可能Allowポリシーを用意。対象の単一ホスト全パス、個別メールのみ、Require/Excludeなし、他アプリと共有しない。OTPのみを選ぶ。公開ドメイン本番用設定は試験完了後に別途承認。
3. Cloudflare APIトークンを該当アカウント限定で発行。候補権限は Access: Policies Write と Access: Apps Read（実際の権限名/usage APIの読み取り動作を確認し、必要時に Access: Apps and Policies Read を使用）。トークンはCloudflare側ではポリシー単位に絞れない場合がある。トークンをチャット、GitHub、ブラウザに貼らない。
4. 編集用Pagesの環境変数に設定する。すべてText、トークンのみSecret。
    
| 名前 | 値 |
| --- | --- |
| VIEWER_MANAGEMENT_ENABLED | 0（試験時のみ1） |
| VIEWER_CF_ACCOUNT_ID | アカウントID（32桁） |
| VIEWER_CF_APP_ID | 対象AccessアプリのUUID（AUDではない） |
| VIEWER_CF_POLICY_ID | 対象の再利用可能ポリシーUUID |
| VIEWER_PUBLIC_HOST | 対象ホストのみ、https://なし・パスなし |
| VIEWER_CF_API_TOKEN | Secret・限定APIトークン |

5. 再デプロイし、機能を有効化後に再取得できることを確認。別アプリに再利用されている場合やAPI応答が想定外の場合は更新を拒否する。実APIの返却フィールド・セッション期間表記が異なる場合は安全側で拒否するため、実環境に合わせた検証が必要。
    
## 安全設計
- Cloudflareの個別メール許可のみ変更。アプリ本体は更新しない。ポリシーのGET・usage・アプリGETを検証し、対象以外や共有ポリシーを拒否。
- API変更の都度、管理者再認証から発行した対象操作・メール・一覧revision・セッションに紐づく2分の一回限りgrantを消費。永続ロックと回数制限。手動変更との競合は最新スナップショットの照合で検出するが、CloudflareのPUTには条件付き更新の保証がないため最後のGETからPUTまでの外部競合は完全には排除できない。並行して手動更新しない。
- PUT結果不明時は再GETで一致確認、再PUTはしない。監査イベントは操作種別と管理者ID、時刻、成否のみ（メール・秘密情報なし）。
- 削除は新規認証の許可を取り消す。既発行JWTの即時失効は保証しない。実環境で許可・未許可・削除後のOTP、既存セッション、公開API/画像の迂回不可を検証する。
- 無効化は VIEWER_MANAGEMENT_ENABLED=0 と再デプロイ。トークンを失効し、必要ならダッシュボードで手動管理。登録済みメールは残る。
    
参考: https://developers.cloudflare.com/api/zero-trust/access/policies/usage/methods/get/ ・ https://developers.cloudflare.com/api/zero-trust/access/policies/methods/update/ ・ https://developers.cloudflare.com/api/zero-trust/access/applications/methods/get/

## 依存関係のセキュリティ
2026-12-31: Wrangler 4.177.0 → Miniflare 5.20261217.1 → ws 8.23.1 に起因するHighの監査指摘3件を確認。Miniflare配下のwsのみを8.23.4へ固定（npm overrides）。Wranglerのダウングレードや監査除外は行わない。lockfileはnpmで生成した差分に準拠。開発依存関係も含めたnpm auditをCIの必須検査とする。将来のWrangler更新時は上流の修正を確認し、不要になったoverrideを削除して全試験を再実行する。

## Pages デプロイ時の確認
- 編集用 Pages は CMS を含む `feature/cms-ui-update-20261231` を対象にする。旧 GitHub Pages の UI 専用コミットでは `c-test/backend/package-lock.json` が存在しないため、`npm ci` が失敗する。
- ビルドコマンドは `npm ci --prefix c-test/backend --ignore-scripts && node c-test/build-split.mjs editor`、出力先は `c-test/dist/editor`。失敗した旧コミットを再試行せず、対象ブランチの新しいデプロイを確認する。
- 接続試験開始前は `VIEWER_MANAGEMENT_ENABLED=0` を維持し、既存の管理者認証・D1/R2・公開サイトの有効化設定を変更しない。
