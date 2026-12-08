# GhostlyTCF — Payment Architecture (Flutterwave Cameroon XAF)

**Document Version:** 1.0  
**Date:** 7 December 2026  
**Target Market:** Cameroon (`CM`), Currency: `XAF` (Central African CFA Franc — zero decimal minor units)

---

## 1. Business Model & Product Catalogue

GhostlyTCF strictly avoids recurring subscriptions. All products are stored authoritatively in `public.products`:

| Product Code | Display Name | Initial Price (`amount_minor`) | Currency | Product Type | Quantity / Entitlement |
|---|---|---:|---|---|---|
| `unique_bank_unlock` | Unique Questions — Permanent Unlock | `3000` | `XAF` | `entitlement` | Permanent `unique_bank_unlock` |
| `ai_token_pack_5` | AI Speaking Pack (5 Credits) | `1000` | `XAF` | `ai_credits` | `+5` AI speaking credits |
| `ai_token_pack_15` | AI Speaking Pack (15 Credits) | `2500` | `XAF` | `ai_credits` | `+15` AI speaking credits |

> [!IMPORTANT]
> Prices are loaded **exclusively from `public.products` on the server**. The client submits only `{ productCode, paymentMethod, network?, phoneNumber? }`.

---

## 2. Supported Payment Methods & API Flows

Before implementation, verify merchant account activation in the Flutterwave Dashboard for Cameroon (`CM`, `XAF`):
1. **MTN Mobile Money Cameroon:** `payment_method = 'mobilemoneyxaf'`, `network = 'MTN'`
2. **Orange Money Cameroon:** `payment_method = 'mobilemoneyxaf'`, `network = 'ORANGEMONEY'`
3. **Visa / Mastercard:** `payment_method = 'card'` (via Flutterwave Standard Hosted Checkout)

### Why Two Distinct Initiation Flows
As noted in PRD §9.2, Cameroon Mobile Money and Card payments follow different authorization mechanics:
- **Mobile Money (`mobilemoneyxaf`):** Direct mobile-money charge (`POST /v3/charges?type=mobile_money_franco` — *verify exact v3 vs v4 endpoint parameter name against live Flutterwave sandbox docs during Phase 5, passing `country: "CM"`, `currency: "XAF"`, `network: "MTN" | "ORANGEMONEY"`, `phone_number`, `email`, `tx_ref`, `amount`*). Customer receives an asynchronous USSD/PIN push prompt on their handset; final status arrives via webhook.
  - *Note on `payment_options` in Hosted Checkout:* If using Flutterwave Standard Hosted Checkout (`POST /v3/payments`) as a unified fallback or for cards, `payment_options` uses `mobilemoneyxaf,card` (NOT `mobilemoneyfranco`).
- **Card (`Visa` / `Mastercard`):** `POST /v3/payments` (Flutterwave Standard Checkout) with `currency: "XAF"`, `payment_options: "card"`, `redirect_url: "${APP_URL}/dashboard/payments/callback"`. Customer completes 3DS on Flutterwave's hosted PCI-DSS page and returns to the callback page.

---

## 3. End-to-End Payment & Fulfilment Sequence

```mermaid
sequenceDiagram
    actor Student
    participant UI as Checkout Modal
    participant API as Next.js Server (/api/payments/*)
    participant DB as PostgreSQL (Supabase)
    participant FLW as Flutterwave API

    Student->>UI: Selects product & payment method (MTN / Orange / Card)
    UI->>API: POST /api/payments/initiate
    API->>DB: Verify auth user; load active product price from `products`
    API->>DB: Insert `orders` (pending) + `transactions` (pending, unique `tx_ref`)
    API->>FLW: Initiate Charge (MoMo) OR Standard Checkout (Card)
    FLW-->>API: Provider tx_id / charge reference / checkout link
    API->>DB: Update `transactions.provider_transaction_id` & safe metadata
    API-->>UI: Return USSD pending prompt OR redirect to `checkoutUrl`

    Note over Student,FLW: Student authorizes on phone (USSD) or completes 3DS card page

    par Primary Signal: Webhook
        FLW->>API: POST /api/webhooks/flutterwave (headers: verif-hash / flutterwave-signature)
        API->>API: Timing-safe verify signature against FLW_WEBHOOK_SECRET_HASH
        API->>DB: Log `webhook_events`
        API->>FLW: GET /v3/transactions/{id}/verify (Authoritative Server Check)
        FLW-->>API: Verified status, amount, currency, tx_ref, customer
        API->>API: Assert status=='successful' && currency=='XAF' && amount==expected && tx_ref matches
        API->>DB: RPC fulfill_transaction_atomic(...) [SELECT FOR UPDATE]
        DB-->>API: Status -> successful; grant entitlement OR credit +5/+15
        API-->>FLW: 200 OK
    and Fallback Recovery: Status Polling / Callback
        UI->>API: GET /api/payments/status?tx_ref=...
        API->>DB: Check transaction status
        opt Still pending > 10s
            API->>FLW: GET /v3/transactions/verify_by_reference?tx_ref=...
            opt Verified successful
                API->>DB: RPC fulfill_transaction_atomic(...)
            end
        end
        API-->>UI: { status: "pending" | "successful" | "failed" }
    end
```

---

## 4. Transaction Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> pending: POST /api/payments/initiate
    pending --> successful: Webhook + FLW Verify API confirm match\n[fulfill_transaction_atomic()]
    pending --> failed: Webhook/Verify confirms failed
    pending --> cancelled: Customer cancels or provider expires
    successful --> refunded: Chargeback / Refund webhook\n(revoke entitlement or adjust credits + audit log)
    failed --> [*]
    cancelled --> [*]
    refunded --> [*]
```

### Idempotency & Invariants
1. **Fulfil Once:** `fulfill_transaction_atomic` locks the `transactions` row with `FOR UPDATE`. Only `status = 'pending'` transitions to `'successful'`.
2. **Unique Constraints:**
   - `transactions.tx_ref` is `UNIQUE`.
   - `transactions.provider_transaction_id` is `UNIQUE`.
   - `entitlements.source_transaction_id` is `UNIQUE` and `uq_active_user_entitlement` prevents duplicate active `unique_bank_unlock` rows.
   - `ai_credit_ledger.idempotency_key` (`'tx:' || transaction_id`) prevents duplicate credit grants.
3. **Never Fulfil on Redirect:** `/dashboard/payments/callback` displays *"Verifying payment..."* and polls `GET /api/payments/status?tx_ref=...`. Query parameters from Flutterwave (`?status=successful`) are ignored as authorization proof.
4. **Reconciliation Sweep:** `scripts/reconcile-payments.ts` (and `/api/admin/payments/reconcile`) queries `transactions WHERE status = 'pending' AND created_at < NOW() - INTERVAL '5 minutes'`, checks Flutterwave `/verify_by_reference`, and either fulfills missed webhooks or marks expired abandoned checkouts (`> 24 hours`) as `cancelled`.

---

## 5. Phone Number & Network Validation Rules (Cameroon)
- Normalize Cameroon MSISDN input to `+237` + 9 digits (`^(\+?237)?6[5-9]\d{7}$` — verify current Cameroon 9-digit mobile prefixes `65x`–`69x` for MTN `67`/`68`/`650-654` and Orange `69`/`655-659`, allowing user-selected network override in case of number portability!).
- **Key UX Rule:** Because Cameroon supports Mobile Number Portability (MNP) or dual-SIM confusion, let the student explicitly pick **MTN Mobile Money** or **Orange Money** rather than hard-rejecting prefixes — only validate valid 9-digit Cameroon mobile length (`6XXXXXXXX`) and format `2376XXXXXXXX`!

---

## 6. Test-Mode & Live-Readiness Checklist
1. Confirm merchant KYC, Cameroon `XAF` currency, `MTN`, `ORANGEMONEY`, and `card` activation on live Flutterwave account.
2. Run sandbox tests in Flutterwave Test Mode using test MoMo numbers and test cards:
   - Successful MTN MoMo payment → webhook verified → entitlement/credits granted once.
   - Successful Orange Money payment → webhook verified → granted once.
   - Successful Card payment → 3DS redirect + webhook → granted once.
   - Duplicate webhook replay → `200 OK`, zero duplicate grants.
   - Tampered amount/currency in mocked verify response → rejected, stays `pending`/`failed`.
   - Delayed webhook → `GET /api/payments/status` reconciliation recovers fulfilment cleanly.
3. Configure production webhook URL `https://<domain>/api/webhooks/flutterwave` and strong 32-byte `FLW_WEBHOOK_SECRET_HASH`.
