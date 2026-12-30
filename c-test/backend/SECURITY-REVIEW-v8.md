# Security review v8 — release gate (2026-12-30)
Scope: isolated feature/cms-v8, dedicated editor and public Pages/Worker endpoints, existing D1/R2 data. No production configuration, secrets, Access policy, database or deployment was changed.

## Reference
- OWASP ASVS 5.0.0: https://asvs.owasp.org/
- Cloudflare Access JWT validation: https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/
- OWASP Password Storage Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html

## Decisions and checks
| Area | Code-level review / test |
|---|---|
| Public gateway | Require explicit deployment enable and access mode in both Pages and direct API. If Access is required, verify RS256, configured team issuer, application AUD, expiration, iat/nbf, identity sub and app type. Fetch keys only from configured Cloudflare team, bounded cache; reject missing or invalid JWT. JWT never grants admin permissions. |
| Editor | Dedicated origin and session table, exact API allowlist, pending password/passkey grants cannot access CMS, TOTP replay checks, hashed session tokens, idle and absolute expiry, logout; existing recovery / passkey tests retained. |
| Authorization | Published snapshots only; private asset reference checks and recheck after object acquisition. No admin mutation routes on public API. Legacy host must be retired or independently secured before real cutover. |
| Payloads | Bound streaming reads before full allocation, including requests without Content-Length; JSON media type, strict UTF-8/object format; image size/type/dimensions retained. |
| Browser | CSP on delivered documents (script self, frame-ancestors none, no object/worker, connect self), no MIME sniffing, HSTS, referrer/permissions controls. Inline CSS allowed for existing image styles. Editor responses no-store; protected public responses no-store/noindex. |
| Backups | Admin-only; contents restored as drafts; public snapshots and previous revisions unchanged on transaction failure. Unencrypted backup contains private data, protect stored copies. |
| Authentication changes | Existing recent MFA authentication window (5 min), factor/recovery checks and audit events. Explicit action-bound full reauthentication, active session inventory and global revoke require separate verification/improvement. |
| Cryptography | Existing PBKDF2-SHA256 100,000 iterations with salt and pepper; below current OWASP PBKDF2 recommendation. Before release, benchmark an upgraded KDF against actual Workers CPU/runtime limits and migrate without overwriting existing credential hashes. |
| Uploads | Existing structural/dimension checks are not a complete server-side pixel decoder. Hardened decoding / decompression limits and actual R2 isolation remain a release gate. |
| Supply chain | Pinned dependencies and CI; npm audit reported 0 known vulnerabilities at test time (not a guarantee of absence). External penetration test remains uncompleted. |
| Operations | D1/R2 real environment, Access policy/issuer/AUD, alternate hostname denial, security notification delivery to two approved addresses, restore rehearsal, device testing and production rollback remain unverified. |

## Deployment variables (public only)
- `PORTFOLIO_PUBLIC_ENABLED=1`: set only after gates pass.
- `PUBLIC_ACCESS_REQUIRED=1`: required for the previously agreed email OTP-protected viewing site.
- `PUBLIC_ACCESS_TEAM_DOMAIN=https://<team>.cloudflareaccess.com`: exact account issuer.
- `PUBLIC_ACCESS_AUD=<application 64-character AUD tag>`: take from the actual Access application; no guessed value.
- `PUBLIC_ACCESS_REQUIRED=0`: explicitly unauthenticated public mode, only if the owner chooses to remove Access later. Missing mode is rejected.
- Keep `PUBLIC_INDEXING_ENABLED=0` for restricted access; the application also forces noindex when Access is required.
- Verify root, API and assets under the same Access application, including a fresh browser, alternate hostnames, disallowed accounts, signed-token expiry and unauthorized requests.
- Do not paste actual tokens, passwords, recovery codes or cryptographic secrets into logs, source files or chat.

This is a focused code-level review and reproducible regression suite, not an ASVS certification or independent penetration test. Do not mark production safe until the unresolved gates above are closed.

## Reproducible results
GitHub Actions run: https://github.com/aien-ka/mono-portfolio/actions/runs/52759790555 (success)
- 43 authentication / size-boundary checks
- 32 Access boundary / response header checks (fixture RSA signatures, no production network)
- 177 CMS and isolation checks
- Dedicated passkey suite, split-build syntax checks, Chromium and WebKit full browser regression: pass
- npm audit: 0 reported vulnerabilities at run time
