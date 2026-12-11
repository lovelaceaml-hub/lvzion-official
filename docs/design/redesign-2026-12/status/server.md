# Little Assistant server: status

Branch `claude/lvz-assistant-server`. Newest on top.

## 2026-12-11 (release readiness)

**Done**
- Told the UI session (PR #125) about the tagline, the `kind` field on topics and the other additive changes since the original contract.
- New `tests/assistant-areas.test.ts` (32 tests): every app area's read and propose tools for an outsider (read refused, no proposal), a member (proposal; nothing runs before Yes, No runs nothing, Yes runs the module command once) and a role that is not allowed (the module refuses on Yes, recorded as failed). Also a Worship leader against a member for assignments, and the read-only areas.
- Migration `20261211120000_duty_assistant` applied cleanly to a fresh PostgreSQL 16 after every earlier repository migration (4 tables with row-level security, 19 functions). The Supabase CLI is not installed here; plain PostgreSQL 16 was used instead.
- `docs/assistant-release.md`: Anthony's step-by-step (apply the migration, add the AI key and switch in Vercel, deploy, smoke test, turning it off).
- Focused checks pass: all assistant tests, Worship Duty, Study Rooms and contracts tests, `npm run test:db`, typecheck and build. The repo has no lint script.

**Not run, on purpose**
- The full repository suite (`npm test`). Anthony's standing rule needs his own quoted approval for a full suite. The coordinator's relay did not include it.

**Next**
- Answer UI session questions. Nothing else is planned until Anthony decides on the release steps.

**Blockers (Anthony only)**
- Apply the migration to Supabase `otecqlkqirncotytbfns`.
- Add `ANTHROPIC_API_KEY` and `LVZ_ASSISTANT_ENABLED=true` in Vercel Production.
- Merge and deploy.

**Questions**
- None.
