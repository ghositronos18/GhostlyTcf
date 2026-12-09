# Supabase — GhostlyTCF

Operational notes for the live Supabase project backing GhostlyTCF.

Everything here was learned the hard way during Phase 1. Read the **Three rules**
before touching the database.

---

## 1. Project facts

| Item | Value |
|---|---|
| Region | `eu-central-1` (Frankfurt) |
| Schema | `public` |
| Auth provider | Email + password (Google coded but **not** configured) |
| Tables | 20 |
| Migrations | 4 files, applied manually via SQL Editor |

Connection values live **only** in `.env.local` (gitignored):

```
NEXT_PUBLIC_SUPABASE_URL              https://<ref>.supabase.co   ← bare origin, no /rest/v1, no trailing slash
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY  sb_publishable_...           ← public, ships to the browser
SUPABASE_SECRET_KEY                   sb_secret_...                ← server-only, bypasses RLS
```

---

## 2. Three rules

### Rule 1 — Migrations are applied by hand, so never `supabase db push`

The files in `migrations/` were pasted into the dashboard SQL Editor. The CLI's
`supabase_migrations` history table therefore has **no record of them**. Running
`supabase db push` would try to replay `001` and abort on `type already exists`.

If you ever adopt the CLI, baseline the project first (`supabase migration repair`)
before pushing anything.

### Rule 2 — Every `CREATE TABLE` needs an explicit `GRANT`

This project does **not** auto-expose new tables to the API roles. RLS is not
enough: Postgres refuses the statement *before* RLS is consulted.

Symptom (the exact error that broke `/api/health`):

```
42501  permission denied for table products
hint: GRANT SELECT ON public.products TO service_role;
```

Rule of thumb:

```sql
grant usage on schema public to anon, authenticated, service_role;
grant select on public.<table> to authenticated;      -- what the policy implies
grant all    on public.<table> to service_role;       -- server code needs DML
```

Grant only what the RLS policy allows. `004_grants.sql` is the reference
implementation — copy its shape.

### Rule 3 — The secret key never gets a `NEXT_PUBLIC_` prefix

`SUPABASE_SECRET_KEY` bypasses RLS entirely. It is imported only through
`src/lib/supabase/admin.ts`, which begins with `import "server-only"` — a
build-time guard that fails the build if a client component ever pulls it in.

---

## 3. Apply order

Run **in order, exactly once**, in Dashboard → SQL Editor. Open each file in a
real editor (VS Code) and paste — PowerShell mangles UTF-8 and comment dashes.

| # | File | Creates | Expect |
|---|---|---|---|
| 1 | `202612070001_initial_schema.sql` | 20 tables, 7 enums, `handle_new_user()` trigger, indexes | *Success. No rows returned.* |
| 2 | `202612070002_rls_and_rpcs.sql` | RLS on all 20 tables, policies, `is_admin()`, 4 atomic RPCs | *Success. No rows returned.* |
| 3 | `202612070003_seed_products.sql` | 3 product rows | *Success. 3 rows affected.* |
| 4 | `202612070004_grants.sql` | Table privileges for `anon` / `authenticated` / `service_role` | *Success. No rows returned.* |
| 5 | `005_guest_trial.sql` | Guest trial quotas, IP check, guest merge RPCs, RPC-only RLS/grants | *Success. No rows returned.* |

`001` and `002` are **not** idempotent — re-running them fails on existing
types/policies. `004` **is** idempotent. Only re-run `004`.

---

## 4. Verification

### 4.1 Health endpoint

```powershell
npm run dev
Invoke-RestMethod http://localhost:3000/api/health | ConvertTo-Json
```

Expected:

```json
{ "ok": true, "mode": "supabase", "supabaseConfigured": true, "dbConnected": true }
```

`dbConnected: false` means the admin client could **not** `SELECT` from
`products`. Causes, in order of likelihood: grants missing (Rule 2), bad URL,
revoked secret key.

### 4.2 Row counts

```sql
select (select count(*) from information_schema.tables where table_schema = 'public') as tables,
       (select count(*) from public.products) as products,
       (select count(*) from pg_policies where schemaname = 'public') as policies;
```

Expected: `20 / 3 / ~20`.

### 4.3 RLS isolation

```powershell
npm run test:rls
```

Creates two throwaway users, proves neither can read or mutate the other's rows,
then deletes both. See §6.

---

## 5. Table map

| Group | Tables | `anon` | `authenticated` | `service_role` |
|---|---|---|---|---|
| Identity | `profiles` | — | SELECT, UPDATE 3 cols | ALL |
| | `admin_roles`, `ai_credit_balances` | — | SELECT (own) | ALL |
| Content (server-only) | `content_versions`, `tests`, `questions`, `writing_prompts`, `speaking_prompts` | — | — | ALL |
| Guest | `guest_sessions` | — | — | ALL |
| Learner data | `test_attempts`, `guest_progress_merges`, `speaking_attempts` | — | SELECT (own) | ALL |
| | `bookmarks` | — | SELECT/INSERT/DELETE (own) | ALL |
| Commerce | `products` | **SELECT** | SELECT | ALL |
| | `orders`, `transactions`, `entitlements`, `ai_credit_ledger` | — | SELECT (own) | ALL |
| Internal | `webhook_events`, `audit_logs` | — | — | ALL |

Content tables deliberately have **zero** SELECT policies: answer keys and model
answers must only reach the browser through server DTO endpoints, never via the
Supabase REST API.

`profiles` is special: the broad `UPDATE` grant is revoked and replaced by a
**column-level** grant on `phone_number`, `preferred_language`, `prep_goal`. If a
future migration re-grants `UPDATE` on the whole table, that restriction is lost.

---

## 6. RLS isolation test

`scripts/rls-isolation-test.mjs` proves acceptance criterion #20 (users cannot
read each other's private data). It is **not** part of `npm test` — it needs a
live project and creates real users.

```
npm run test:rls
```

Exit codes: `0` all pass · `1` at least one fail · `2` skipped (Supabase not
configured).

The script always attempts cleanup (delete both users and their dependent rows)
in a `finally` block. If it is killed mid-run, delete leftovers in
Authentication → Users.

---

## 7. Troubleshooting

| Error | Cause | Fix |
|---|---|---|
| `42501 permission denied for table X` | Missing GRANT (Rule 2) | Add grant in a migration |
| `PGRST125 Invalid path` | `NEXT_PUBLIC_SUPABASE_URL` includes `/rest/v1` | Use bare origin only |
| `401 Invalid API key` | Key revoked, rotated, or from another project | Re-copy from Project Settings → API Keys |
| `Email not confirmed` | Confirm email is ON and the link was not clicked | Click link, or toggle off for dev only |
| `Unsupported provider: provider is not enabled` | Google button clicked, provider disabled | Configure provider or hide button |
| `relation "public.products" does not exist` | Migrations 001–003 not applied | §3 |

---

## 8. Before production

- [ ] Turn **Confirm email** back ON (Authentication → Sign In / Providers).
- [ ] Configure real SMTP (Resend / Brevo / Postmark). The built-in sender is
      rate-limited and lands in spam.
- [ ] Rotate `SUPABASE_SECRET_KEY` if it has ever been pasted into a chat, log,
      or issue.
- [ ] Enable **leaked password protection** (Auth → Passwords) if available.
- [ ] Decide on Google OAuth: configure it, or hide the button.
- [ ] Review `profiles` column-level grants after any future `ALTER TABLE`.
