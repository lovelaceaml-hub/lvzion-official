# Administrator authenticator pilot (test only)

The existing LVZ app uses server-side Supabase Auth sessions with HttpOnly cookies. It has no MFA enrollment, login challenge, or AAL2 authorization gate. Supabase's free TOTP option provides factor APIs; enabling a factor must not be confused with requiring AAL2 for administrative actions.

This optional test surface lives at `/settings/security`. It is disabled by default and cannot run with the production backend or on a production Vercel deployment. It requires the app's established local or isolated environment, `LVZ_TOTP_PILOT_ENABLED=true`, one verified test actor UUID via server-only `LVZ_TOTP_PILOT_ACTOR`, an active membership and the database-returned technical-admin permission. Use only a dedicated fictional account, never the sole production owner. No new paid branch, database, SMS, or third party is required to exercise the local synthetic checks.

## Exercise

1. In an already authorized isolated test environment, sign in normally with the fictional technical-admin account. On a different session confirm that an ordinary member and a signed-out visitor cannot use the page or API. Confirm production refuses the pilot even if the flag is accidentally present.
2. Request a setup key once, add it to an authenticator as a time-based entry, and verify a code. Check the session status for AAL2. Try a wrong code, confirm it does not authenticate, then try a fresh correct code. Never record the key, code, cookies, or raw Auth bodies.
3. Use a clean browser profile to sign in normally and confirm existing app access is unchanged. Then verify the existing factor through the pilot. Confirm error behavior on expired or lost-device codes.
4. Switch off the pilot and confirm regular sign-in still works. Disabling the flag hides the pilot only, not the factor. The pilot does not unenroll factors, send recovery emails, generate recovery codes, alter roles or add RLS enforcement.

## Recovery and release gates

If setup was abandoned, or the authenticator was lost, stop using that test factor. An authorized human operating the test project may remove only that isolated test factor after verifying the account and preserving evidence without secrets. Never automate removal from the production owner or substitute an ordinary password-reset email for second-factor recovery. A future production rollout needs a separately approved recovery runbook: two accountable operators with independently verified management access, a documented identity-check/factor-reset path, and a tested rollback that restores administrative access without weakening ordinary member controls.

No production opt-in, sign-in challenge requirement, or privileged AAL2 enforcement is implemented here. Before separately approving any production change: verify actual hosted TOTP enrollment/verification and recovery, verify signed-in route coverage and near-expiry session setup, agree on recovery ownership, stage the new config with an approved test administrator, and only then design archive/test coverage for server commands and any direct database access. Do not infer administrator protections merely because a pilot session reports AAL2. Do not ship or turn on enforcement as part of this candidate.

Sources: [Supabase authenticator (TOTP) guide](https://supabase.com/docs/guides/auth/auth-mfa/totp) and [Supabase MFA guide](https://supabase.com/docs/guides/auth/auth-mfa).
