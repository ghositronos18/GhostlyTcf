# GhostlyTCF — Technology & Cost Review (Free-First Architecture)

**Document Version:** 1.0  
**Date:** 7 December 2026  
**Objective:** Operate GhostlyTCF as close to **$0/month fixed overhead** as possible while staying legally compliant for commercial payments, protecting privacy, and supporting Cameroon 3G/4G performance.

---

## 1. Service-by-Service Cost & Tier Audit

| Component | PRD Stack | Free-Tier Reality & Limits | Risk / Bottleneck | Free-First Recommendation |
|---|---|---|---|---|
| **App Hosting** | Next.js App Router | **Vercel Hobby ($0):** 100 GB egress, 1M invocations, **prohibits commercial/monetized apps** in ToS. Vercel Pro is **$20/mo/seat (~12,400 XAF)**. | **ToS Violation** if charging XAF via Flutterwave on Vercel Hobby. | **Cloudflare Workers + OpenNext (`@opennextjs/cloudflare`)**: Free tier (100k Workers req/day, unlimited static Pages bandwidth) **allows commercial use**; paid Workers plan is only **$5/mo** if needed. Alternative: Railway/Fly.io/Hetzner VPS (~$4–5/mo). |
| **Database & Auth** | Supabase (PostgreSQL + Auth) | **Supabase Free ($0):** 500 MB DB, 50,000 MAU, 5 GB egress/mo, 1 GB Storage, 2 active projects, **auto-pauses after 7 days inactivity**, no automated daily backups/PITR. | 5 GB egress is blown immediately if audio is served from Supabase; 7-day pause affects quiet staging environments; no PITR means manual backups are mandatory. | Keep **Supabase Free** for MVP DB + Auth (50k MAU is huge!). Schedule automated GitHub Actions `pg_dump` nightly backups to private GitHub/R2. Upgrade to **Supabase Pro ($25/mo)** only once revenue comfortably covers it (>15–20 sales/mo). |
| **Exam Audio & Media Storage** | Supabase Storage or configurable object storage | **Supabase Storage Free:** 1 GB storage, 5 GB/mo egress shared with DB. 40 Listening tests (~1,560 clips) = ~0.5–1.5 GB; just ~5,000 test listens = >20 GB egress! | **Fastest cost & quota cliff in the entire PRD.** | **Cloudflare R2 ($0 Free Tier):** **10 GB storage/month, 1M Class A writes, 10M Class B reads, and ZERO ($0.00) egress fees forever.** Serve static exam audio via R2 public CDN custom domain; store opt-in speaking recordings in a private R2 bucket with presigned URLs + 30-day lifecycle deletion. |
| **AI Speaking Evaluation** | Google Gemini (`@google/genai`) | **Gemini Free Tier ($0):** Low RPM/RPD caps; **Google may review/use Free-tier inputs (student voice recordings) to improve products**. **Paid Tier:** Pay-as-you-go per 1M tokens (audio ~25–32 tokens/sec). | Free tier violates strict student privacy expectations (PRD §8.6) and hits RPM limits under concurrent bursts. | Use **Gemini Free Tier strictly for local dev/testing**, and enable **Paid Tier billing** for production (`GEMINI_MODEL` e.g. `gemini-3.5-flash-lite` or current Flash-Lite equivalent). Cost is **~$0.001–$0.004 (~0.6–2.5 XAF) per 3-minute evaluation** — billed purely per usage with **$0 fixed monthly fee**! |
| **Payments** | Flutterwave (Cameroon XAF) | No monthly fee. Per-transaction fees in Cameroon: **2.0% for MTN & Orange Money**; **4.8% for local & international cards**. Payouts: 1.0% to MoMo / 1,500 XAF to bank. | Bank payout flat fee (1,500 XAF) eats small withdrawals. | Retain Flutterwave (no free alternative supports MTN + Orange + Cards cleanly in CM). Accumulate balance and withdraw in batches (or MoMo payout at 1%) to minimize payout drag. |
| **Transactional Email** | Supabase Auth Emails (Verification, Reset) | **Supabase Built-in SMTP:** Strictly ~2–4 emails/hour for testing only; **not usable in production**. | New signups & password resets fail immediately after launch. | **Resend Free ($0):** 3,000 emails/mo (100/day) with DKIM/SPF on custom domain; OR **Brevo Free ($0):** 300 emails/day (~9,000/mo). Wire as Supabase Custom SMTP in Phase 1. |
| **Rate Limiting** | Serverless API protection (PRD §11.3) | In-memory `Map` fails across serverless isolates/workers. | Distributed abuse on `/api/guest/session` or `/api/speaking/evaluate`. | **Upstash Redis Free ($0):** 500,000 commands/mo (or Cloudflare Rate Limiting / Postgres lightweight bucket table). |
| **Error Monitoring** | Production monitoring (PRD §13) | None included in Next.js/Supabase free tiers. | Silent payment webhook or Gemini failures. | **Sentry Developer Free ($0):** 5,000 errors/mo + structured JSON logs in Cloudflare/host logs. |

---

## 2. Unit Economics & Margin Analysis (XAF & USD)

*Assumed reference exchange rate for planning estimates: `1 USD ≈ 600–620 XAF` (verify live FX at launch).*

| Product | Gross Price | Flutterwave Fee (MoMo 2% / Card 4.8%) | Est. Gemini Compute Cost | Net Contribution Margin |
|---|---:|---:|---:|---:|
| **Unique Questions Unlock** (`unique_bank_unlock`) | `3,000 XAF` | `60 XAF` (MoMo) / `144 XAF` (Card) | `0 XAF` | **`2,940 XAF` (98.0%)** / `2,856 XAF` (95.2%) |
| **AI Speaking 5-Pack** (`ai_token_pack_5`, 200 XAF/credit) | `1,000 XAF` | `20 XAF` (MoMo) / `48 XAF` (Card) | `~5–15 XAF` total (5 evals) | **`~965–975 XAF` (~97%)** / `~937–947 XAF` |
| **AI Speaking 15-Pack** (`ai_token_pack_15`, 166.7 XAF/credit) | `2,500 XAF` | `50 XAF` (MoMo) / `120 XAF` (Card) | `~15–45 XAF` total (15 evals) | **`~2,405–2,435 XAF` (~96%)** / `~2,335–2,365 XAF` |

> [!NOTE]
> Even if AI Speaking evaluations use a higher-tier Flash model or longer 4.5-minute Tâche 3 recordings (up to ~5–10 XAF per evaluation), the **gross margin remains >85%**, ensuring GhostlyTCF never loses money on credit usage.

---

## 3. Monthly Fixed Cost Scenarios

| Stage | Monthly Active Users (MAU) | Recommended Stack | Est. Monthly Fixed + Variable Infra Cost | Break-Even (at ~2,940 XAF net per Unique unlock) |
|---|---:|---|---:|---|
| **Stage 1: MVP Launch** | 0 – 1,500 MAU | Cloudflare Workers Free (`@opennextjs/cloudflare`) + Supabase Free + Cloudflare R2 Free + Resend/Brevo Free + Upstash Free + Gemini Paid (usage-only) + Domain (~$12/yr) | **~$1–$3 / month** (~600–1,800 XAF/mo) | **1 sale/month** |
| **Stage 2: Growth** | 1,500 – 15,000 MAU | Cloudflare Workers Paid ($5/mo) + Supabase Pro ($25/mo, PITR + 8 GB DB + 250 GB egress) + R2 ($0–$2) + Resend Free/Pro ($0–$20) | **~$30–$52 / month** (~18,600–32,000 XAF/mo) | **7–11 sales/month** |
| **Stage 3: Scale** | 15,000 – 50,000+ MAU | Cloudflare Workers Paid + Supabase Pro + R2 + Resend Pro + Sentry Team | **~$60–$120 / month** + variable Gemini usage | **20–40 sales/month** |

---

## 4. Key Cost Optimization Rules for Implementation

1. **Compress Exam Audio Before Upload:** Re-encode Listening MP3s to **48 kbps Opus (`.webm`/`.ogg`) or 64 kbps mono MP3** — reduces 1,560 clips from ~1.5 GB down to ~400–600 MB, cutting mobile load times on 3G networks by 3x and fitting comfortably inside R2's 10 GB free tier.
2. **Never Store Duplicate Question Content in `test_attempts`:** Store `{ "q_id": { "selected": "B", "isCorrect": true } }` instead of copying full passage/transcript strings into every user's attempt row — keeps average attempt size <1.5 KB so Supabase Free's 500 MB DB lasts for **100,000+ attempts**.
3. **Ephemeral Speaking Audio by Default:** Discard student voice recordings immediately after Gemini evaluation unless explicitly opted-in (with 30-day R2 lifecycle auto-deletion).
4. **Cloudflare R2 + Workers Over Vercel Hobby + Supabase Storage:** Eliminates both the Vercel Hobby commercial ToS conflict and the Supabase 5 GB egress bottleneck at **$0/month**.
