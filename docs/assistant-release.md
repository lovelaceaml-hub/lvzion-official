# Little Assistant: release steps for Anthony

Little Assistant is the chat helper across lvz.app ("Always here to lend a little help."). The server and its screens shipped to lvz.app with PR #125 on December 11, 2026, switched off. Steps 1 and 2 below are still to do; step 3 is a redeploy after step 2. Nothing is deleted at any step.

## Before you start

- Done: PR #125 is merged into `main` and deployed (December 11, 2026).
- An AI key: an Anthropic API key for the lvz.app project. A key with a monthly spend limit is safest. Each member can ask 30 questions a day, and it uses the low-cost Haiku model by default.

## 1. Apply the database change

The change is migration `supabase/migrations/20261211120000_duty_assistant.sql`. It adds four private tables (chats, messages, proposals and daily question counts) and the functions that use them. It changes no existing table.

1. In Supabase project `otecqlkqirncotytbfns`, open the SQL editor and run this read-only check. It should return 0 rows:
   ```sql
   select relname from pg_class where relname like 'assistant_%';
   ```
2. Apply the migration (the agent can do this with the Supabase tool after your yes, or paste the file into the SQL editor and run it once).
   Right after it, apply `supabase/migrations/20261216120000_assistant_release_cap.sql` (PR #131). It caps give-backs at 3 a day so a member cannot reset the 30-a-day limit by calling the give-back directly. It needs the tables from the first migration, so it must come second.
3. Read back. Expect 4 tables, all `t`, and the cap column (`select column_name from information_schema.columns where table_schema='app_private' and table_name='assistant_daily_usage' and column_name='released';` returns one row):
   ```sql
   select relname, relrowsecurity from pg_class where relname like 'assistant_%' and relkind='r' order by 1;
   ```
4. Record both in `docs/HOSTED-MIGRATION-LEDGER.json` (move them from `unapplied_repository_migrations` into `entries` with the hosted version and date).

## 2. Add the settings in Vercel (project `lvzion-official`, Production)

| Name | Value | Notes |
|---|---|---|
| `ANTHROPIC_API_KEY` | your key | Mark it **Sensitive**. Never put it in Git or chat. |
| `LVZ_ASSISTANT_ENABLED` | `true` | The on/off switch. Set it to `false` to turn Little Assistant off at once. |
| `LVZ_ASSISTANT_MODEL` | leave empty | Optional. The default is `claude-haiku-5-5`. |

Worship Duty still follows its own switch (`LVZ_WORSHIP_DUTY_ENABLED`); Contacts follows its module status in the app. Little Assistant only offers the apps that are switched on.

## 3. Deploy

Deploy the merged `main` to production in the usual way (automatic deploys stay off). Keep the current deployment as the rollback.

## 4. Smoke test (about 5 minutes, on your phone)

1. Signed out, open `https://lvz.app/api/assistant/chats`. Expect 401.
2. Signed in, open Little Assistant. The welcome screen shows "What can I help with?".
3. Ask "When am I serving?". You get an answer, and the count of questions left drops by 1.
4. Ask for a small change you are allowed to make, for example "Mark me unavailable next Tuesday". A Yes/No card appears. Tap **No**: "Okay, I did not save it." and nothing changes in the app.
5. Ask again and tap **Yes**: "Done: …". Check the change in the app, then undo it there.
6. Open the history. Today's chat is under recent.
7. Optional: with an ordinary member's account, ask for a change only a leader can make. Little Assistant should say who can do it and show no Yes/No card.

## Turning it off

Set `LVZ_ASSISTANT_ENABLED=false` in Vercel and redeploy (or restore the previous deployment). The chat tables stay and nothing is lost.

## What was checked before release

- Unit and database tests with fictional data:
  - permissions for every app area (outsider, member, and a role that is not allowed)
  - Yes/No: nothing runs before Yes, and No runs nothing
  - the 30-a-day limit and its reset at midnight Los Angeles time
  - the 3-day recent list and the archive
- The migration applied cleanly to a fresh PostgreSQL 16 database after every earlier repository migration.
- Typecheck and production build.
- Full suite before release: `npm test` 590/590 and the full browser suite 218 passed, 0 failed.
- Not yet done:
  - a real AI call
  - a real signed-in transaction on lvz.app

