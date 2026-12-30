# P0 Stage 4 — security notifications and audit
Status: isolated candidate. No production migration or real email delivery authorized.
## Design
- Security changes (initial MFA binding, recovery, recovery-code rotation, passkey addition/removal, viewer-password change) write an event and 2 recipient-slot messages in the **same SQLite transaction** via migration 0003. Recovery/password/secret/credential contents are not copied into the event.
- Fixed server configuration: SECURITY_NOTIFY_EMAIL_1, SECURITY_NOTIFY_EMAIL_2 (distinct), SECURITY_NOTIFY_FROM, and SECURITY_EMAIL (Cloudflare Email Service send_email binding).
- Two independently delivered messages (no CC/BCC), no authentication secrets, no links to login forms, fixed event description and UTC time. A successful binding response confirms provider acceptance, **not inbox receipt**.
- Scheduled retry (production cron every 5 minutes) plus best-effort immediate processing via waitUntil for security-change routes. Lease + claim ownership protects concurrent jobs. Each destination has independent exponential backoff capped at one hour. Unconfigured transport leaves rows pending. At-least-once delivery; provider success followed by crash before database acknowledgement can cause a duplicate, identified by event number.
- Authentication denials/throttling are aggregated by fixed route and minute; no raw request, IP, email, password, key, token, OTP or recovery code. Normal security events and delivered outbox records retained 90 days; undelivered messages and their events retained until successful delivery. Retention policy subject to owner approval. No public monitoring endpoint.
- No new runtime dependency or paid service. The existing deployment host's email binding and cron support must be confirmed; never assume it is available.
## Production checklist (NO-GO until completed)
1. Owner chooses two private inboxes; do not reuse the public CONTACT address without explicit authorization. Verify both inboxes using the email service's destination-verification process. Confirm sender/domain and allowlist both recipients in binding. Use server-side configuration only; do not commit addresses or keys.
2. Confirm no additional paid service/plan is required and hosting supports the binding and scheduled trigger (*/5 * * * *). Confirm delivery system limits.
3. Back up DB + image bucket; test migration/restore in isolation. Apply schema in order (0001, 0002, 0003), then deploy matching Worker/front.
4. Use a dedicated test notification at the verified destinations with owner approval; verify **actual receipt** at both inboxes. Establish restricted operator monitoring: pending outbox count and oldest age, alert on pending >15 min. Confirm backup/restore and incident response.
5. Do not enable production MFA enforcement or disclose publicly until the owner enrolls, saves recovery codes offline, successfully tests actual recovery and passkey on their devices, and the remaining P0 gates are passed. Drain pending notifications before changing configured recipients. Verify new recipients before switching.
## Standards
NIST SP 800-63B-4 §4.2, §4.6, OWASP MFA Cheat Sheet, Cloudflare Email Service Workers API. This is a component implementation, not certification or an AAL2 conformity declaration.
- https://pages.nist.gov/800-63-4/sp800-63b.html
- https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html
- https://developers.cloudflare.com/email-service/api/send-emails/workers-api/
