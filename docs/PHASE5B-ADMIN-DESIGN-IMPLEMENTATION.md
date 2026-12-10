# Phase 5B Implementation Notes

## Files created/changed

Key additions include `/admin` server-gated layouts and pages, admin API routes, migration `006_admin_dashboard.sql`, admin auth helpers, promo/flag safeguards, and verification documentation.

## Environment

- `ADMIN_EMAILS` is a comma-separated server environment allowlist; no UI editing is provided.
- Existing Supabase publishable/secret and guest secret variables remain unchanged.

## Safe defaults

- Unknown and non-admin `/admin` requests return 404.
- Questions without a status default to draft in migration 006.
- JSON import is capped at 200 and always lands as Draft.
- Promo effective prices are server-validated against 8000 XAF or $14 USD.
- Student flags are capped at 3/hour via the service-role RPC.
- Admin audit entries are created for high-impact publish/archive, block/unblock, settings, promo, and import/export actions.

## SQL

Apply `supabase/migrations/006_admin_dashboard.sql` manually in Supabase SQL Editor. It was not executed in this implementation run.
