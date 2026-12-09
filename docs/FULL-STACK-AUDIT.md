# Full-Stack Audit

Audit date: 2026-12-09

| Tech | Old | New / audited | Fixed? |
|---|---:|---:|---|
| Node.js runtime | v26.12.1 local | Recommended Node.js 24 LTS (`.nvmrc`) | Yes — project metadata/doc added; local runtime was not changed |
| npm | 12.2.1 | 12.2.1 stable | Yes |
| Next.js | 16.5.1 | 16.5.1 stable | Yes — migrated deprecated `middleware.ts` convention to `proxy.ts` |
| React / React DOM | 19.3.1 / 19.3.1 | 19.3.1 / 19.3.1 stable | Yes — strict hook effects fixed |
| TypeScript | 5.9.3 → 6.0.3 available in working tree | 6.0.3 | Yes — strict typecheck passes |
| Tailwind CSS / PostCSS | 4.3.5 / 4.3.5 + 8.5.34 | 4.3.5 / 4.3.5 + 8.5.34 stable | Yes — Tailwind 4 config retained |
| @supabase/supabase-js | 2.120.0 | 2.120.0 stable | Yes — new environment API naming enforced |
| @supabase/ssr | 0.12.7 | 0.12.7 stable | Yes |
| Zod | 4.6.7 | 4.6.7 stable | Yes |
| Vitest | 5.1.2 | 5.1.2 stable | Yes |
| ESLint | 10.16.0 | 10.16.0 stable | Yes — flat config repaired; lint passes |
| Lucide React | 1.88.0 | 1.89.0 | Yes |
| @types/node | 22.15.3 | 24.19.4 (Node 24) | Yes |
| @types/react / react-dom | 19.1.2 / 19.1.2 | 19.3.3 / 19.3.0 | Yes |
| tsx | 4.23.15 | 4.23.15 stable | Yes |

## Compatibility decisions

- TypeScript 7.0.2 is the newest registry release, but it exceeds the current Next.js/ESLint compatibility range, so TypeScript 6.0.3 is used as the latest compatible stable line.
- ESLint 10.16.0 is used with the flat config and Next.js 16.5.1; project lint passes.
- Node.js 24 LTS is the recommended project runtime. The local Node.js 26 runtime was not changed.
- Supabase server configuration uses `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY` only. Legacy `SERVICE_ROLE_KEY` / anon-key variable names were removed from active code and configuration examples.
- Tailwind remains on stable v4; no v3 fallback or beta package is used.
- No paid services or paid upgrade flags were introduced.

## Migration/API parity

Migration `005_guest_trial.sql` and API Route Handlers use the same RPC names:

- `create_guest_session`
- `guest_session_status`
- `consume_guest_listening_reading`
- `consume_guest_writing`
- `merge_guest_attempt`

The RPC parameter names in migration 005 match the route `p_*` calls. Apply migration 005 manually in Supabase SQL Editor only; `supabase db push` is not used.

## Environment requirements

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SECRET_KEY`
- `GUEST_TOKEN_SECRET` (at least 32 characters)

Secrets remain in `.env.local` and are never committed or logged. `.env.local` is gitignored and was not pushed.
