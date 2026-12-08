# GhostlyTCF — Product Requirements Document
## TCF Canada Exam Preparation Progressive Web App

**Document version:** 1.1 (reviewed and revised)  
**Date:** 7 December 2026  
**Status:** Ready for technical planning; provider configuration must be validated before implementation  
**Product:** GhostlyTCF  
**Primary reference:** https://fuck-tcf.xyz/  
**Initial examination scope:** TCF Canada  
**Future expansion:** Other TCF variants, TEF, DELF and DALF

---

## 0. Review summary

The original PRD has a strong and coherent MVP direction: free Listening, Reading and Writing practice after account creation; a guest trial; a permanent one-time unlock for a deduplicated question bank; and optional pay-as-you-go AI Speaking feedback.

The following changes are important before development:

1. **Flutterwave payment option identifier:** For Cameroon XAF mobile money, use the current Flutterwave Francophone Africa flow and verify the exact request format for the selected API. Current documentation identifies Cameroon networks as `MTN` and `ORANGEMONEY`, with the mobile-money payment method represented as `mobilemoneyxaf`. Do not assume `mobilemoneyfranco` is the correct `payment_options` value.
2. **Gemini model:** Do not hardcode `gemini-2.5-flash`. Google model availability changes, and current December 2026 information indicates that Gemini 2.5 Flash is no longer an appropriate default for a new project. Make the model configurable and select a currently available audio-capable model after a live API test.
3. **Payment fulfilment:** A webhook must not grant value based only on its payload. Verify the webhook signature, then verify the transaction directly with Flutterwave and compare the merchant reference, amount, currency, customer/order association and successful status.
4. **Database completeness:** The original schema has no writing-attempt table, no durable guest-session model, no entitlement/order table, and insufficient fields for reliable payment reconciliation and idempotency.
5. **Answer-key protection:** Do not expose correct answers, transcripts, explanations or model answers in client-downloaded JSON before the student submits an answer. Keep answer keys server-side and return explanations only when the reveal rules permit them.
6. **AI token safety:** Prevent two simultaneous requests from spending the same final token. Use an atomic reservation/consumption mechanism and restore the token if evaluation fails.
7. **PWA completeness:** `app/manifest.ts` does not by itself implement offline behaviour or an install prompt. Define the service worker, cache strategy, update flow and platform-specific install guidance.
8. **Scope clarity:** This PRD defines the first release as **TCF Canada**. The data model should be extensible, but TEF, DELF and DALF should not silently become MVP acceptance requirements.

The core business principle is retained: **no mandatory recurring subscription**. Core Listening, Reading and Writing practice remains free after account creation. Optional paid products are one-time purchases or prepaid AI credits.

### Current external implementation references

- Flutterwave Mobile Money: https://developer.flutterwave.com/docs/collections-inflow/mobile-money
- Flutterwave Payment Methods: https://developer.flutterwave.com/docs/collections-inflow/payment-methods
- Flutterwave Webhooks: https://developer.flutterwave.com/docs/webhooks
- Flutterwave Transaction Verification: https://developer.flutterwave.com/docs/transaction-verification
- Gemini API documentation: https://ai.google.dev/gemini-api/docs
- Supabase Row Level Security: https://supabase.com/docs/guides/database/postgres/row-level-security
- Supabase API keys: https://supabase.com/docs/guides/getting-started/api-keys

Provider capabilities, model availability, pricing, eligibility and API parameters must be rechecked during implementation. Documentation and provider account settings can change.

---

# 1. Product goal

Build **GhostlyTCF**, a fast, accessible, dark-mode-first TCF Canada exam preparation Progressive Web App (PWA).

GhostlyTCF should let visitors try one practice session as a guest. After the guest trial, students can create a free account to access unlimited core Listening, Reading and Writing practice, detailed post-answer explanations, and cloud-synchronised progress.

Students may optionally purchase:

- A permanent one-time unlock for the deduplicated, CEFR-filtered Listening and Reading question bank.
- Prepaid AI Speaking evaluation credits.

The product must not require a monthly or annual subscription to use its core learning features.

## 1.1 Mission

Many examination preparation platforms are too expensive or require students to pay recurring monthly subscriptions simply to practise. GhostlyTCF exists to make quality TCF Canada preparation more affordable and accessible.

**Product promise:** Prepare for your French examination without expensive subscription pressure.

## 1.2 Product principles

1. A student account is free and does not expire.
2. Core Listening, Reading and Writing practice remains free and unlimited after account creation.
3. Learning history and progress are not deleted when a paid feature is unavailable or a purchase is exhausted.
4. Paid features use transparent one-time pricing or prepaid credits.
5. No automatic recurring charges.
6. Students must see the price and what they receive before confirming a purchase.
7. AI feedback is an educational estimate, not an official TCF result.
8. The platform must work well on mobile devices and slower connections.
9. Personal progress must be private and synchronised securely.
10. The application must be maintainable and inexpensive to operate.

---

# 2. MVP scope and non-goals

## 2.1 MVP scope

- TCF Canada preparation.
- Guest trial and free account creation.
- Listening practice.
- Reading practice.
- Writing prompt library.
- Post-answer explanations.
- User progress and cloud sync.
- One-time Unique Questions unlock.
- AI Speaking practice using prepaid credits.
- Flutterwave checkout for supported Cameroon mobile money and card methods.
- Responsive PWA experience.
- Basic administration/content workflow.
- Security, monitoring and automated tests.

## 2.2 Explicitly out of scope for MVP

- Mandatory subscriptions.
- TEF, DELF and DALF examination modules.
- Official examination registration or certificate issuance.
- Claims of affiliation with TCF examination authorities.
- Real-time conversational AI speaking.
- Native iOS/Android applications.
- Social feeds, leaderboards and public student profiles.
- Automatic AI-generated official examination scores.

The architecture should allow future examination families to be added without redesigning the entire database or test engine.

---

# 3. Target users and user journeys

## 3.1 Guest visitor

1. Opens GhostlyTCF without an account.
2. Chooses a permitted Listening or Reading practice session.
3. Completes one full practice session, or views up to three Writing prompts.
4. Sees the permitted result/preview.
5. Is invited to create a free account to continue and synchronise progress.
6. Guest progress is merged into the new account after successful authentication.

Guest access must not expose premium-only question content or answer keys prematurely.

## 3.2 Free registered student

1. Creates an account using email or Google.
2. Completes email verification if required by the configured authentication policy.
3. Selects a preparation goal.
4. Uses unlimited core Listening, Reading and Writing practice.
5. Reviews explanations and tracks progress.
6. Sees the Unique Questions preview and optional purchase.
7. Can open the Speaking simulator but must purchase/receive AI credits before requesting an AI evaluation.

## 3.3 Student who purchases Unique Questions

1. Opens Unique Questions.
2. Filters by Listening/Reading and CEFR level.
3. Sees the three-question preview per level.
4. Selects the permanent unlock.
5. Pays through an available payment method.
6. The server verifies payment.
7. The entitlement is activated permanently on the student's account.
8. The unlocked content remains available on future visits.

## 3.4 Student who purchases AI credits

1. Opens the Speaking simulator.
2. Selects Tâche 1, 2 or 3.
3. Reviews the credit cost before recording/submission.
4. Records and submits audio.
5. The server reserves one credit atomically.
6. The server sends the audio to the configured Gemini model.
7. On successful evaluation, the credit is consumed and feedback is saved.
8. On a recoverable or failed evaluation, the credit is released/refunded according to the transaction state.
9. The student can review previous speaking attempts.

---

# 4. Technology stack

The following is the preferred stack. Versions must be pinned to stable, mutually compatible releases when the repository is created.

## 4.1 Frontend and application

- Next.js App Router.
- React.
- TypeScript with strict type checking.
- Tailwind CSS.
- Accessible reusable UI components.
- Dark mode by default, with Light mode toggle.
- Responsive layouts for mobile, tablet and desktop.

## 4.2 PWA

- Next.js native Web App Manifest at `app/manifest.ts`.
- App icons in `public/icons`.
- A service worker for installability and selected offline caching.
- An install banner with Android/Chromium install prompt support where available.
- iOS Safari instructions for Add to Home Screen.
- Cache versioning and update handling.

A manifest alone is not a service worker. Implement and test both.

## 4.3 Backend, authentication and database

- Supabase PostgreSQL.
- Supabase Auth: email/password and Google OAuth.
- `@supabase/ssr` for Next.js server-side authentication.
- Supabase Row Level Security (RLS) on all user-owned tables.
- Supabase Storage or another configurable private object storage for recordings and uploaded media.

Use server-side route handlers/server actions for privileged operations.

## 4.4 Content

Initial exam content may be stored in version-controlled JSON files:

- `data/listening.json`
- `data/reading.json`
- `data/writing.json`
- `data/speaking.json`

Requirements:

- Validate content against TypeScript/Zod schemas during build or import.
- Assign stable IDs to tests, questions and prompts.
- Track content version and source/licensing metadata.
- Keep answer keys, transcripts, explanations and model answers out of public client bundles.
- Use server-only imports or a server-side content service to reveal protected material after the appropriate answer submission or entitlement check.
- Do not treat local JSON files as a complete content-management system. A future admin import/publishing workflow should be supported.

## 4.5 Payments

- Flutterwave API.
- XAF checkout for eligible Cameroon payment methods.
- MTN Mobile Money and Orange Money where enabled for the merchant account.
- Visa/Mastercard where enabled and supported.
- Server-side payment initiation, transaction verification and webhook processing.

## 4.6 AI Speaking

- Google Gemini API using the `@google/genai` SDK.
- Model name configured through a server-only environment variable, e.g. `GEMINI_MODEL`.
- Select a currently available model that supports the required audio input and structured text output.
- Do not hardcode a model name in multiple files.
- Test the chosen model with real sample audio before release.
- The API key must remain server-side.

`gemini-2.5-flash` is not the default for this new December 2026 project. Select a supported current model (for example, evaluate `gemini-3.5-flash-lite` or another currently available audio-capable model) and confirm its audio-input, structured-output, region, quota and pricing support before committing to it.

## 4.7 Audio recording

- Browser `MediaRecorder` API.
- Detect supported MIME types at runtime using `MediaRecorder.isTypeSupported`.
- Prefer a supported compressed format such as WebM/Opus where available.
- Handle browser differences; do not assume every browser produces MP4.
- Validate file type, file size and duration on the server.
- Define a maximum recording duration and maximum upload size in configuration.

---

# 5. Functional requirements

## 5.1 Listening practice

Each Listening test must support:

- Audio player.
- Play and pause.
- Playback speed: 0.75x, 1x and 1.25x.
- Progress indicator.
- Multiple-choice questions.
- Question navigation where appropriate.
- Answer selection and submission.
- Clear correct/incorrect status after submission.
- French transcript.
- English translation.
- Key sentence highlight.
- Plain-English explanation of why the answer is correct.
- Explanation of distractors where content is available.
- Key vocabulary list.
- Review of previous answers.

### Answer reveal rules

Before submission, the client must not receive the correct answer, transcript, explanation or other hidden answer metadata.

After submission, the server may return the explanation payload for that question. The client should not be able to obtain the answer key by downloading the original JSON file or inspecting a public API response.

## 5.2 Reading practice

Each Reading test must support:

- Reading passage.
- Multiple-choice questions.
- Responsive passage/question layout.
- Question navigation.
- Answer selection and submission.
- Correct/incorrect status.
- English explanation.
- Vocabulary support where available.
- Review of previous answers.

Use a split-screen layout on larger displays and a stacked layout on mobile.

Apply the same answer reveal and server-side answer-key protection rules as Listening.

## 5.3 Writing prompt library

Provide filterable tabs:

- Tâche 1.
- Tâche 2.
- Tâche 3.

Each prompt should support:

- Prompt/instructions.
- Word-count requirements.
- Relevant task guidance.
- Useful expressions/key phrases.
- Optional vocabulary.
- Collapsible model answer.
- Save/bookmark action.
- Search and filtering.

Guests may view up to three Writing prompts. Registered users may access the complete free Writing library.

Writing model answers must be clearly identified as learning examples, not guaranteed official responses.

The MVP includes a prompt library. If student submissions, draft saving or AI writing correction are added later, introduce a dedicated writing-attempt/submission model rather than storing this information in `test_attempts`.

## 5.4 Guest trial and account gate

- Guest users may complete one full Listening or Reading practice session, or view up to three Writing prompts.
- Guest progress is stored temporarily in localStorage.
- The guest gate appears after completion of the permitted session or when the guest attempts to start another.
- Modal copy: **"Create a Free Account to Continue & Save Your Progress."**
- Sign-in options: email/password and Google.
- After successful sign-in/sign-up, offer to merge eligible guest progress into the user's account.
- Guest data must be validated by the server before being persisted.
- Merge must be idempotent so refreshes/retries do not create duplicate attempts.
- Do not trust client-supplied scores or completion state without validating the test and answer data.
- Do not merge guest data into an account other than the account that just authenticated.

Use localStorage only for temporary guest state, not as the source of truth for authenticated progress.

## 5.5 Account and profile

Users can:

- Register and sign in.
- Sign out.
- Reset password.
- Connect Google OAuth where configured.
- View/update permitted profile fields.
- View purchase history.
- View AI credit balance.
- View learning progress.
- Request account deletion.

The server must derive the authenticated user ID from the verified Supabase session. Never accept a user ID from the browser as proof of identity.

---

# 6. PWA requirements

## 6.1 Manifest

Configure `app/manifest.ts` with:

- `name: "GhostlyTCF"`
- `short_name: "GhostlyTCF"`
- `display: "standalone"`
- Theme and background colours.
- Start URL.
- Scope.
- Suitable 192x192 and 512x512 icons, including maskable icon where appropriate.

## 6.2 Service worker and caching

Implement a service worker and define explicit caching rules.

- Cache the application shell and safe static assets.
- Cache public, non-sensitive content only when appropriate.
- Do not cache authenticated personal data or payment responses in shared caches.
- Do not cache answer keys or protected explanations in a way that bypasses access controls.
- Use network-first or appropriate revalidation for changing content.
- Provide offline messaging when an exercise requires network access.
- Version caches and remove obsolete caches on activation.
- Do not promise that all tests work offline unless the full offline attempt and later sync flow has been implemented and tested.

## 6.3 Install experience

- Android/Chromium: show a dismissible install banner when the browser exposes the install prompt.
- iOS Safari: show concise Add to Home Screen instructions.
- Do not repeatedly show the banner after dismissal.
- Do not claim installation succeeded until the platform confirms it.

---

# 7. Unique Questions drill mode

## 7.1 Content rules

Aggregate questions from Listening and Reading where `isDuplicate === false`.

Each question must have:

- Stable question ID.
- Module.
- CEFR level (`A1`–`C2`).
- Question content.
- Answer options.
- Correct answer.
- Explanation.
- Associated audio/passage metadata.
- Duplicate status.
- Content source/licensing metadata.

Deduplication must use a documented method. Prefer stable source IDs or reviewed canonical IDs; do not rely only on exact text matching because near-duplicate questions can differ slightly.

## 7.2 Filters

- Module: Listening or Reading.
- CEFR level: A1, A2, B1, B2, C1, C2.
- Optional search and difficulty filters.

## 7.3 Access policy

- Logged-in free users: three preview questions per CEFR level, subject to the configured preview rule.
- Full question bank: permanent entitlement after successful one-time purchase.
- Initial price: **3,000 XAF**, configurable through server-side product/pricing records.
- Entitlement must not expire.
- Entitlement must be linked to the authenticated user and recorded in the database.
- UI must clearly explain that this purchase is a one-time unlock.

Do not use a boolean profile field as the only proof of purchase. Use an entitlement/purchase record as the source of truth; a cached profile flag may be retained for convenience but must be reconciled against the entitlement record.

---

# 8. AI Speaking tutor

## 8.1 Speaking simulator

- Requires an authenticated account.
- Offers Tâche 1, Tâche 2 and Tâche 3 prompts.
- Displays task instructions.
- Uses configurable preparation and speaking timers (`prepSeconds`, `speakSeconds`).
- Records audio using MediaRecorder.
- Allows playback before submission where appropriate.
- Shows the credit cost before the student submits audio.
- Displays upload and evaluation progress.
- Saves completed attempts and feedback.

## 8.2 Evaluation endpoint

Suggested endpoint: `POST /api/speaking/evaluate`.

Server workflow:

1. Verify Supabase authentication.
2. Validate the task, prompt ID, file type, file size and recording duration.
3. Atomically reserve one AI credit for the authenticated user.
4. Load the relevant prompt and evaluation rubric from trusted server-side content.
5. Send the audio and evaluation instructions to the configured Gemini model.
6. Request structured JSON output using the model's supported structured-output feature.
7. Validate the returned object against a server-side schema.
8. Save the transcript, feedback and usage record.
9. Consume the reserved credit only after a valid successful evaluation is saved.
10. Release/refund the reserved credit if evaluation fails before successful completion.
11. Return the saved evaluation to the client.

Use a request idempotency key so retries do not create duplicate evaluations or charge multiple credits.

## 8.3 Evaluation criteria

Evaluate educationally relevant criteria:

- Fluency and coherence.
- Lexical range.
- Grammatical accuracy.
- Task relevance and fulfilment.
- Pronunciation/intelligibility, only where the model and audio quality support meaningful feedback.

The output may include:

- `transcript`
- `cefrEstimate` (`A1`–`C2`, where a defensible estimate is possible)
- `scores` for each criterion
- `strengths`
- `improvements`
- `correctedPhrasing`
- `suggestedPractice`

Scores are internal learning indicators, not official TCF scores. Clearly explain that AI cannot issue or guarantee an official TCF result.

## 8.4 Structured output validation

Use a strict schema on the server. Validate:

- Required fields.
- Allowed CEFR values.
- Numeric score bounds.
- String and array length limits.
- Empty or unintelligible audio cases.
- Model refusal or malformed output.
- Unsupported or uncertain evaluation.

Do not trust model output as executable instructions or as a database authorization decision.

## 8.5 AI credit accounting

- One successful evaluation consumes one credit unless the product configuration says otherwise.
- Credit balance must never become negative.
- Use an atomic database function/transaction or equivalent concurrency-safe operation.
- Prevent concurrent requests from spending the same credit.
- Failed evaluations release the reservation.
- Record every credit addition, reservation, consumption, release and adjustment in an immutable ledger.
- Admin adjustments require an audit-log entry.

## 8.6 Privacy and retention

- Inform users that recordings are processed by a third-party AI provider.
- Define a retention period for raw audio.
- Prefer deleting raw audio after evaluation unless the student explicitly chooses to save it.
- Protect any saved recordings with private storage and short-lived signed URLs.
- Provide a deletion path for speaking attempts and associated audio, subject to legal/operational retention requirements.

---

# 9. Payments and monetisation

## 9.1 Business model

GhostlyTCF does not require a subscription.

Core Listening, Reading and Writing remain free after account creation.

Optional purchases:

| Product | Initial price | Access |
|---|---:|---|
| Unique Questions permanent unlock | 3,000 XAF | Permanent entitlement |
| AI Speaking pack | 1,000 XAF | 5 credits |
| AI Speaking pack | 2,500 XAF | 15 credits |

All prices must be configurable on the server. Never trust a price supplied by the client.

## 9.2 Payment methods

Initial target market: Cameroon.

Evaluate and enable, subject to the merchant account's actual Flutterwave eligibility:

- MTN Mobile Money Cameroon.
- Orange Money Cameroon.
- Visa.
- Mastercard.

Currency: XAF.

Flutterwave's current Francophone Africa mobile-money documentation lists Cameroon (`CM`, XAF) and the networks `MTN` and `ORANGEMONEY`. The payment integration must follow the current API's required `network`, `country`, `phone_number`, `currency`, `amount`, `email` and `tx_ref` fields where applicable.

Do not assume a generic payment option named `mobilemoneyfranco` is valid. Current Flutterwave documentation uses `mobilemoneyxaf` for Francophone Central Africa in the payment-method configuration. Confirm the precise endpoint and parameter combination for the chosen checkout/charge flow.

Card and mobile-money flows may have different initiation and customer-authorisation steps. Implement the flow documented for each method rather than forcing all methods into one request shape.

## 9.3 Server-side pricing catalogue

Create server-side product records for:

- `unique_bank_unlock`
- `ai_token_pack_5`
- `ai_token_pack_15`

Each product has:

- Stable product code.
- Display name.
- Amount in XAF.
- Currency.
- Entitlement/credit quantity.
- Active/inactive status.
- Version or effective date.

The client sends only a product code and selected payment method. The server loads the authoritative amount and fulfilment rules.

## 9.4 Checkout initiation

Suggested endpoint: `POST /api/payments/initiate`.

1. Verify authenticated user.
2. Validate product code and payment method.
3. Load amount/currency/fulfilment from the server-side catalogue.
4. Generate a cryptographically random unique transaction reference.
5. Create a pending order and payment transaction.
6. Initiate the correct Flutterwave flow.
7. Store provider transaction/charge identifiers and safe response metadata.
8. Return only the required checkout/authorisation details to the client.

For mobile money, collect and validate the customer's phone number and required network. Do not assume the customer has completed payment when the charge is merely initiated.

## 9.5 Webhook and transaction verification

Suggested endpoint: `POST /api/webhooks/flutterwave`.

Required sequence:

1. Read the raw request as required by the verification method.
2. Verify the Flutterwave webhook signature/secret hash using the currently documented mechanism.
3. Reject missing or invalid signatures.
4. Parse the event and identify the provider transaction.
5. Fetch/verify the transaction directly through Flutterwave's verification API.
6. Compare:
   - Provider transaction ID.
   - Merchant `tx_ref`.
   - Expected product/order.
   - Expected amount.
   - Currency (`XAF`).
   - Successful provider status.
   - Correct order/customer association.
7. Lock or atomically update the pending transaction.
8. Fulfil only once.
9. Record provider payload metadata safely, excluding unnecessary sensitive data.
10. Return the required successful acknowledgement to Flutterwave.

A webhook payload alone is not proof of payment.

## 9.6 Idempotency and fulfilment

- A transaction can be fulfilled only once.
- Duplicate webhook delivery must not grant duplicate credits or entitlements.
- Use a database transaction/atomic function to update payment status and fulfil the product.
- Unique Questions purchase creates a permanent entitlement record.
- AI pack purchase creates a credit-ledger entry and updates the materialised balance safely.
- Only a verified pending transaction may be fulfilled.
- A failed or cancelled transaction must not grant access.
- Reconciliation jobs/admin tools should identify transactions stuck in pending state.

## 9.7 Payment status and customer experience

Support:
- Pending.
- Successful.
- Failed.
- Cancelled/expired where the provider reports it.
- Refunded/reversed where supported.

The return/redirect page must not activate purchases based on query parameters. It should show a pending state while the server checks the transaction. The webhook is the primary fulfilment signal; a secure server-side verification/reconciliation path may recover delayed or missed webhooks.

---

# 10. Database design

The original four-table schema is not sufficient for the complete requirements. Use migrations and the following logical tables.

## 10.1 `profiles`

- `id` UUID primary key, references `auth.users(id)`.
- `email` text.
- `phone_number` text nullable.
- `preferred_language` text default `en`.
- `created_at` timestamptz.
- `updated_at` timestamptz.

Do not store payment entitlement truth only in profile booleans.

## 10.2 `test_attempts`

- `id` UUID primary key.
- `user_id` UUID nullable for guest-origin attempts after validated merge; final persisted records should be associated with an authenticated user.
- `module` enum: `listening`, `reading`.
- `test_id` text.
- `content_version` text.
- `score` integer.
- `total_questions` integer.
- `cefr_estimate` text nullable.
- `answers` JSONB or normalised answer rows, according to query needs.
- `completed_at` timestamptz.
- `created_at` timestamptz.
- `guest_attempt_key` text nullable, unique where appropriate for idempotent merge.

Validate score bounds and total question count.

## 10.3 `writing_views` or `writing_attempts`

For the MVP prompt library, track prompt views/bookmarks only if needed. If writing submissions are supported, create:

- `id`
- `user_id`
- `prompt_id`
- `response_text`
- `word_count`
- `submitted_at`
- `feedback_json` nullable
- `created_at`

Do not overload `test_attempts` with writing submissions.

## 10.4 `speaking_attempts`

- `id` UUID primary key.
- `user_id` UUID FK.
- `tache` smallint constrained to 1, 2 or 3.
- `prompt_id` text.
- `transcript` text.
- `feedback_json` JSONB.
- `model_id` text.
- `tokens_used` integer.
- `audio_storage_path` text nullable.
- `status` enum: `processing`, `successful`, `failed`.
- `idempotency_key` text.
- `created_at` timestamptz.

Add a unique constraint on the user/idempotency key combination.

## 10.5 `products`

- `id`
- `code` unique.
- `name`
- `amount_minor` integer.
- `currency` text.
- `product_type`
- `quantity` integer nullable.
- `is_active`
- `created_at`
- `updated_at`

Store XAF amounts as integer units; do not use floating-point arithmetic.

## 10.6 `orders`

- `id`
- `user_id`
- `product_id`
- `amount_minor`
- `currency`
- `status`
- `created_at`
- `updated_at`

## 10.7 `transactions`

- `id` UUID primary key.
- `order_id` UUID FK.
- `user_id` UUID FK.
- `tx_ref` text unique.
- `provider` text.
- `provider_transaction_id` text nullable, unique where available.
- `payment_method` text.
- `network` text nullable.
- `amount_minor` integer.
- `currency` text.
- `status` enum: `pending`, `successful`, `failed`, `cancelled`, `refunded`.
- `verified_at` timestamptz nullable.
- `provider_response` JSONB nullable, sanitised.
- `created_at`
- `updated_at`

## 10.8 `entitlements`

- `id`
- `user_id`
- `entitlement_code` (e.g. `unique_bank_unlock`).
- `source_transaction_id`
- `granted_at`
- `revoked_at` nullable.
- Unique constraint preventing duplicate active grants for the same user and entitlement.

## 10.9 `ai_credit_ledger`

- `id`
- `user_id`
- `event_type`: `purchase`, `reserve`, `consume`, `release`, `admin_adjustment`.
- `amount` integer (signed or explicitly modelled as delta).
- `speaking_attempt_id` nullable.
- `transaction_id` nullable.
- `idempotency_key` unique where applicable.
- `created_at`.

A `profiles.ai_token_balance` materialised balance may be retained for quick display, but the ledger is the auditable source of truth. Update balance and ledger atomically.

## 10.10 `guest_progress_merges`

- `id`
- `user_id`
- `guest_session_id`
- `merge_status`
- `merged_at`
- Unique constraint on the guest session merge key.

## 10.11 Optional supporting tables

- `bookmarks`
- `notifications`
- `audit_logs`
- `content_versions`
- `webhook_events`
- `admin_roles`

Use foreign keys, indexes, check constraints and database migrations.

---

# 11. Security and access control

## 11.1 Secrets

Never expose these values to the browser:

- `GEMINI_API_KEY`
- `FLW_SECRET_KEY`
- `FLW_WEBHOOK_SECRET_HASH`
- Supabase secret/service-role key
- Any database password or private storage credential

Only public Supabase project URL and publishable key may be exposed to the client.

Never commit `.env.local` or secrets to source control.

## 11.2 Supabase RLS

Enable RLS on all exposed tables.

Minimum policies:

- A user can read/update only their own permitted profile fields.
- A user can read only their own attempts, speaking records, orders, transactions, credits and entitlements.
- A user cannot directly mark a transaction successful.
- A user cannot directly grant themselves an entitlement or credits.
- Public/guest users can read only intentionally public content.
- Protected answer keys and premium content are returned through server-authorised endpoints.
- Admin access is based on a trusted server-controlled role/claim or role table, never user-editable metadata alone.

Use a server-only privileged Supabase client for payment fulfilment and other trusted operations. Keep it separate from the user's session client.

## 11.3 API protections

- Validate all input with a schema.
- Rate-limit authentication, guest attempts, payment initiation and AI evaluation.
- Enforce request size and audio duration limits.
- Use secure cookies/session handling.
- Protect against CSRF where applicable.
- Use safe error messages that do not leak secrets.
- Validate all file uploads.
- Add audit logging for privileged actions.
- Use database constraints as well as application validation.

---

# 12. Administration and content operations

The first release needs a safe way to maintain content and pricing.

Minimum admin capabilities:

- Import and validate JSON content.
- Preview tests and explanations.
- Publish/unpublish content versions.
- Mark duplicates and canonical questions.
- Manage CEFR labels.
- Update product prices and active status.
- View payment status and reconciliation issues.
- View AI usage and credit ledger.
- Adjust credits with a reason and audit entry.

If a full admin UI is deferred, document a secure, repeatable CLI/import workflow. Do not edit production content manually in a way that cannot be reproduced.

---

# 13. Accessibility, performance and reliability

- Mobile-first responsive design.
- Keyboard-accessible controls.
- Visible focus states.
- Sufficient colour contrast.
- Clear audio controls and labels.
- Loading, empty, offline and error states.
- Optimised audio delivery.
- Lazy-load non-critical assets.
- Paginate large question lists.
- Avoid unnecessary client JavaScript.
- Use appropriate database indexes.
- Monitor API errors and payment failures.
- Back up the database and test restoration.

The app should remain usable on slower mobile networks common in the target market.

---

# 14. Analytics and product measurement

Collect privacy-conscious product metrics:

- Guest-to-account conversion.
- Registration completion.
- Listening/Reading session completion.
- Question accuracy.
- Return usage.
- Writing prompt engagement.
- Unique Questions purchase conversion.
- AI credit purchase and consumption.
- Payment success/failure by method.
- Speaking evaluation failure rate.

Do not collect more personal data than needed. Do not expose one student's learning analytics to another student.

---

# 15. Environment variables

Example names only; actual values must be configured securely in the deployment environment.

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=

SUPABASE_SECRET_KEY=

FLW_PUBLIC_KEY=
FLW_SECRET_KEY=
FLW_WEBHOOK_SECRET_HASH=

GEMINI_API_KEY=
GEMINI_MODEL=

APP_URL=
```

Do not prefix private keys with `NEXT_PUBLIC_`.

Use the current Supabase secret-key format where available. If a legacy service-role key is used, keep it server-side and never expose it.

---

# 16. Testing requirements

## 16.1 Unit tests

- Content schema validation.
- Question deduplication.
- CEFR filtering.
- Score calculation.
- Guest eligibility rules.
- Pricing lookup.
- Credit balance calculations.
- Evaluation output validation.

## 16.2 Integration tests

- Supabase authentication.
- RLS allow/deny policies.
- Guest progress merge.
- Answer reveal endpoint.
- Unique Questions entitlement checks.
- AI credit reservation/consumption/release.
- Flutterwave initiation.
- Webhook signature validation.
- Transaction verification.
- Idempotent payment fulfilment.

## 16.3 End-to-end tests

- Guest completes one practice session and is gated on the next.
- Guest creates an account and progress is merged exactly once.
- Registered user completes unlimited core practice.
- Answer explanations are hidden before submission and shown afterward.
- Free user sees the Unique Questions preview.
- Successful one-time payment unlocks the bank.
- Duplicate webhook does not duplicate fulfilment.
- Failed payment grants no entitlement or credits.
- AI evaluation consumes exactly one credit on success.
- Failed AI evaluation does not permanently consume a credit.
- Mobile PWA install experience is usable.
- Dark and Light themes work.

Use Flutterwave test mode and test credentials before live payments. Never test live payments with real customer funds during development.

---

# 17. Acceptance criteria / Definition of Done

The MVP is ready only when:

1. Guest users can complete the permitted trial.
2. The guest gate appears at the correct point.
3. Guest progress merges into the authenticated account exactly once.
4. Registered students can use Listening, Reading and Writing without recurring payment.
5. Correct answers and hidden explanations are not exposed before submission.
6. Listening playback speed controls work on supported browsers.
7. Writing prompt filters and model answer reveal work.
8. Progress syncs across authenticated sessions/devices.
9. Unique Questions filters work for Listening/Reading and A1–C2.
10. Three preview questions per level are enforced server-side.
11. A verified one-time payment grants permanent Unique Questions access exactly once.
12. Speaking recording works on supported browsers.
13. The selected Gemini model successfully processes supported audio and returns schema-valid feedback.
14. AI credits cannot become negative or be double-spent.
15. Failed AI evaluations release reserved credits correctly.
16. Flutterwave supports the configured Cameroon payment methods on the actual merchant account.
17. Webhooks are signature-checked and transactions are independently verified.
18. Amount, currency, reference, status and order are matched before fulfilment.
19. Duplicate webhooks cannot duplicate entitlements or credits.
20. RLS tests demonstrate that users cannot access each other's private data.
21. No private key is exposed in client bundles or source control.
22. PWA manifest, service worker, install banner and cache rules are tested.
23. Mobile and desktop layouts pass QA.
24. Critical security and end-to-end tests pass.
25. Deployment and rollback instructions are documented.

---

# 18. Development phases

## Phase 1 — Foundation

- Create Next.js application.
- Configure TypeScript, Tailwind and UI system.
- Configure Supabase.
- Implement authentication and RLS.
- Create database migrations.
- Build public pages and student dashboard shell.

## Phase 2 — Core free practice

- Build content schemas and import validation.
- Implement Listening.
- Implement Reading.
- Implement Writing prompt library.
- Implement answer reveal endpoints.
- Implement test attempts and progress.

## Phase 3 — Guest experience and sync

- Implement guest session.
- Implement one-session gate.
- Implement local progress.
- Implement secure idempotent account merge.

## Phase 4 — Unique Questions

- Implement canonical question IDs and deduplication.
- Implement CEFR/module filters.
- Implement preview rules.
- Implement entitlement checks.

## Phase 5 — Payments

- Confirm Flutterwave merchant eligibility and Cameroon payment methods.
- Implement product catalogue.
- Implement checkout initiation.
- Implement webhook verification and transaction verification.
- Implement idempotent fulfilment.
- Test MTN, Orange and card flows that are enabled for the account.

## Phase 6 — AI Speaking

- Implement recorder and upload validation.
- Select and test current Gemini model.
- Implement evaluation schema.
- Implement atomic credit reservation and ledger.
- Implement speaking history and privacy controls.

## Phase 7 — PWA and polish

- Implement manifest and icons.
- Implement service worker and safe caching.
- Implement install banner.
- Test mobile, offline and update behaviour.
- Complete accessibility and performance review.

## Phase 8 — QA and release

- Run unit, integration and end-to-end tests.
- Review RLS and security.
- Verify payment reconciliation.
- Verify backups and restoration.
- Complete UI/UX review.
- Prepare production environment.
- Deploy only after explicit owner approval.

---

# 19. AI coding-agent instructions

Treat this PRD as the source of truth for the MVP.

Before writing application code:

1. Inspect the existing repository and report its current state.
2. Review this PRD and identify unresolved implementation decisions.
3. Verify current Flutterwave Cameroon API requirements and merchant eligibility.
4. Verify the current Gemini model's audio and structured-output support.
5. Produce the architecture, database ERD and API contract.
6. Define the folder structure and implementation milestones.
7. Identify security-sensitive routes and data flows.
8. Obtain approval for the implementation plan before large-scale implementation.

Development rules:

- Build in small, testable phases.
- Do not implement the entire application as one large component.
- Do not replace real functionality with mock data in production.
- Do not expose answer keys or private credentials.
- Do not trust client-side payment status, score, user ID, price or credit balance.
- Do not grant purchases before server-side verification.
- Do not add mandatory subscriptions.
- Do not deploy without explicit owner approval.
- Keep implementation notes, test reports and security findings in the repository.
- The UI/UX reviewer must issue an `APPROVED` report for completed interface phases.
- The QA reviewer must verify acceptance criteria.
- The security reviewer must document findings and confirm critical issues are fixed.

---

# 20. Final product definition

GhostlyTCF is a TCF Canada preparation PWA built around affordability and access.

Its foundation is:

- One free guest practice experience.
- Free account creation.
- Unlimited free Listening, Reading and Writing practice after registration.
- Detailed educational explanations.
- Cloud progress synchronisation.
- Optional permanent one-time Unique Questions unlock.
- Optional prepaid AI Speaking evaluations.
- Local Cameroon mobile money and supported international card payments.
- No mandatory recurring subscription.

The first release must deliver a reliable TCF Canada experience. The architecture should make it possible to expand to other TCF variants, TEF, DELF and DALF in future releases without compromising the original affordability mission.

**Definition of complete:** The product is not complete merely because the interface looks finished. Core flows must work end-to-end, data must be protected, payment fulfilment must be verified and idempotent, AI credit accounting must be correct, and acceptance tests must pass.
