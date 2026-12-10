# Phase 5B Admin Verification Checklist

## Environment

- Set `ADMIN_EMAILS` in Vercel to the comma-separated owner email allowlist.
- Apply `supabase/migrations/006_admin_dashboard.sql` once in Supabase SQL Editor.
- Do not run `supabase db push`.

## Access

- Open `/admin` signed out → 404.
- Open `/admin` signed in as a non-allowlisted user → 404.
- Open `/admin` as `ADMIN_EMAILS` owner → overview loads.
- Verify `/admin/*` API requests from non-admin return 404, never 403/metadata.

## Questions

- Draft questions remain unavailable to students.
- Publish one Draft → Published and confirm exactly one audit row.
- Unpublish/Archive from the API and confirm audit row.
- Import a JSON batch of at most 200 items; confirm each row is Draft.
- Reject import batches missing `correct_option_id` or with more than 200 items.
- Download JSON export; answer keys exist only in this admin download.
- Student question payload contains no answer-key/transcript/explanation fields before reveal.

## Flags

- Submit 3 flags in one hour → fourth request returns `429 flag_rate_limited`.
- Open `/admin/flags`, filter open/resolved/dismissed, and open a linked question editor.

## Users

- Search with exact email or exact user ID only.
- Block and unblock a test account, confirm audit rows.
- Delete test accounts only through a separate confirmed Supabase/Auth workflow.

## Payments

- Filter ledger by status, method, and promo code.
- Pending re-check is manual only; no polling or cron exists.
- XAF effective price below 8000 is rejected.
- USD effective price below $14 is rejected.

## AI usage

- `/admin/ai-usage` loads compact summaries only.
- Verify request IDs accompany error states.
- No prompt text or audio blobs are returned in the page or API.

## Settings

- Toggle guest trial and signup through the admin API.
- Confirm audit rows for both settings toggles.
- Confirm `ADMIN_EMAILS` remains environment-managed and is not editable in UI.
