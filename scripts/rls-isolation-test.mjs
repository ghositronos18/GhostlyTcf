#!/usr/bin/env node
/**
 * RLS isolation test — PRD acceptance criterion #20
 *
 * "RLS tests demonstrate users cannot access each other's private data."
 *
 * Creates two throwaway users (A and B) in the live Supabase project, seeds
 * private rows for B via the service-role key, then signs in as A and proves
 * A can neither read, update, nor delete B's data. Also re-checks that
 * anonymous users cannot reach private tables or content answer keys.
 *
 * Not part of `npm test`: it needs a live project and creates real users.
 * Run with:  npm run test:rls
 *
 * Exit codes: 0 = all passed, 1 = at least one failure, 2 = skipped.
 * Never prints emails, keys, or the connection URL.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

const ROOT = path.resolve(process.cwd());
const require = createRequire(path.join(ROOT, "package.json"));
const { createClient } = require("@supabase/supabase-js");

// ---------------------------------------------------------------------------
// env
// ---------------------------------------------------------------------------
async function loadEnv() {
  const env = { ...process.env };
  try {
    const raw = await readFile(path.join(ROOT, ".env.local"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
    }
  } catch {
    /* no .env.local — rely on process.env */
  }
  return env;
}

const PLACEHOLDER = /placeholder|your-project-id|example\.supabase\.co/i;

// ---------------------------------------------------------------------------
// assertion harness
// ---------------------------------------------------------------------------
const results = [];
const pass = (label, detail) => results.push({ ok: true, label, detail });
const fail = (label, detail) => results.push({ ok: false, label, detail });

const isDenied = (error) =>
  Boolean(error) && (error.code === "42501" || /permission denied/i.test(error.message ?? ""));

/**
 * Expect the query to be denied before reaching any rows (grant layer).
 * `alsoAccept` lists additional error codes that also prove the call is
 * unreachable — e.g. undefined_function when PostgREST cannot resolve a
 * signature, which still means the caller never executed anything.
 */
async function expectDenied(label, query, alsoAccept = []) {
  const { data, error } = await query;
  if (isDenied(error)) pass(label, `denied (${error.code ?? "42501"})`);
  else if (error && alsoAccept.includes(error.code))
    pass(label, `unreachable (${error.code}: ${error.message})`);
  else if (error) fail(label, `wrong error ${error.code}: ${error.message}`);
  else fail(label, `NOT DENIED — returned ${data?.length ?? 0} rows`);
}

/** Expect the query to succeed but be filtered to zero rows by RLS. */
async function expectNoRows(label, query) {
  const { data, error } = await query;
  if (error) fail(label, `unexpected error ${error.code}: ${error.message}`);
  else if ((data ?? []).length === 0) pass(label, "0 rows (RLS filtered)");
  else fail(label, `LEAKED ${data.length} row(s)`);
}

/** Expect a successful query returning exactly `n` rows. */
async function expectRows(label, query, n) {
  const { data, error } = await query;
  if (error) fail(label, `unexpected error ${error.code}: ${error.message}`);
  else if ((data ?? []).length === n) pass(label, `${n} row(s)`);
  else fail(label, `expected ${n}, got ${data?.length ?? 0}`);
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------
const env = await loadEnv();
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const publishable = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secret = env.SUPABASE_SECRET_KEY;

if (!url || !publishable || !secret || PLACEHOLDER.test(url) || PLACEHOLDER.test(secret)) {
  console.log("SKIP: Supabase is not configured (placeholder or missing values in .env.local).");
  console.log("      This test requires a live project. Exit code 2.");
  process.exit(2);
}

const origin = new URL(url).origin;
const ts = Date.now();
const password = `Rls!${ts}${Math.random().toString(36).slice(2, 10)}`;
const emailA = `rls-test-${ts}-a@example.com`;
const emailB = `rls-test-${ts}-b@example.com`;

const admin = createClient(origin, secret, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function userClient() {
  return createClient(origin, publishable, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

let userA = null;
let userB = null;
let fatal = null;
let seeded = { bookmarkId: null, orderId: null, attemptId: null, ledgerId: null };

async function cleanup() {
  // Orders and ai_credit_ledger use ON DELETE RESTRICT on user_id, so they
  // must be removed before the users. bookmarks/test_attempts cascade.
  try {
    if (userA || userB) {
      const ids = [userA?.id, userB?.id].filter(Boolean);
      if (ids.length) {
        await admin.from("ai_credit_ledger").delete().in("user_id", ids);
        await admin.from("orders").delete().in("user_id", ids);
      }
    }
    if (userA?.id) await admin.auth.admin.deleteUser(userA.id);
    if (userB?.id) await admin.auth.admin.deleteUser(userB.id);
    return true;
  } catch (e) {
    return e.message;
  }
}

console.log("RLS ISOLATION TEST");
console.log("=".repeat(64));
console.log(`project host : ${origin.replace(/^https:\/\//, "").replace(/\..*$/, "")}…(masked)`);
console.log("");

try {
  // ---- setup --------------------------------------------------------------
  const cA = await admin.auth.admin.createUser({ email: emailA, password, email_confirm: true });
  if (cA.error) throw new Error(`createUser A: ${cA.error.message}`);
  userA = cA.data.user;

  const cB = await admin.auth.admin.createUser({ email: emailB, password, email_confirm: true });
  if (cB.error) throw new Error(`createUser B: ${cB.error.message}`);
  userB = cB.data.user;

  if (!userA?.id || !userB?.id) throw new Error("createUser returned no id");
  pass("setup: created two users", "A + B");

  // Verify the signup trigger provisioned both.
  const { data: profRows } = await admin
    .from("profiles")
    .select("id")
    .in("id", [userA.id, userB.id]);
  if (profRows?.length === 2) pass("setup: handle_new_user fired for both", "2 profiles");
  else fail("setup: handle_new_user fired for both", `got ${profRows?.length ?? 0}/2`);

  // Seed private rows owned by B (service_role bypasses RLS).
  const { data: product } = await admin
    .from("products")
    .select("id, code, amount_minor")
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();
  if (!product) throw new Error("no active product found — run 003_seed_products.sql first");

  const ins = async (table, row) => {
    const { data, error } = await admin.from(table).insert(row).select("id").single();
    if (error) throw new Error(`seed ${table}: ${error.message}`);
    return data.id;
  };

  seeded.bookmarkId = await ins("bookmarks", {
    user_id: userB.id,
    item_type: "question",
    item_id: `rls-test-${ts}`,
  });
  seeded.orderId = await ins("orders", {
    user_id: userB.id,
    product_id: product.id,
    product_code: product.code,
    amount_minor: product.amount_minor,
  });
  seeded.attemptId = await ins("test_attempts", {
    user_id: userB.id,
    module: "listening",
    test_id: `rls-test-${ts}`,
    content_version: `rls-v1`,
    score: 5,
    total_questions: 10,
  });
  seeded.ledgerId = await ins("ai_credit_ledger", {
    user_id: userB.id,
    event_type: "admin_adjustment",
    delta: 5,
    idempotency_key: `rls-test-${ts}`,
  });
  await admin.from("ai_credit_balances").update({ balance: 3 }).eq("user_id", userB.id);
  pass("setup: seeded B's private rows", "bookmark, order, attempt, ledger, balance");

  // ---- sign in as A -------------------------------------------------------
  const a = userClient();
  const sA = await a.auth.signInWithPassword({ email: emailA, password });
  if (sA.error || !sA.data.session) throw new Error(`signIn A: ${sA.error?.message ?? "no session"}`);
  pass("setup: signed in as A", "session active");

  // ---- A must not read B ------------------------------------------------
  console.log("");
  console.log("-- A reading B's rows (expect 0 rows) --");
  await expectNoRows("A reads B's profile by id", a.from("profiles").select("id").eq("id", userB.id));
  await expectNoRows(
    "A reads B's bookmark by id",
    a.from("bookmarks").select("id").eq("id", seeded.bookmarkId),
  );
  await expectNoRows("A reads B's order by id", a.from("orders").select("id").eq("id", seeded.orderId));
  await expectNoRows(
    "A reads B's test attempt by id",
    a.from("test_attempts").select("id").eq("id", seeded.attemptId),
  );
  await expectNoRows(
    "A reads B's credit ledger by id",
    a.from("ai_credit_ledger").select("id").eq("id", seeded.ledgerId),
  );
  await expectNoRows(
    "A reads B's credit balance",
    a.from("ai_credit_balances").select("balance").eq("user_id", userB.id),
  );

  // ---- unfiltered reads must return only A's own rows --------------------
  console.log("");
  console.log("-- A's unfiltered reads (expect only own rows) --");
  await expectRows("A lists profiles -> only self", a.from("profiles").select("id"), 1);
  await expectRows("A lists bookmarks -> none of B's", a.from("bookmarks").select("id"), 0);
  await expectRows("A lists orders -> none of B's", a.from("orders").select("id"), 0);
  await expectRows("A lists test_attempts -> none of B's", a.from("test_attempts").select("id"), 0);

  // ---- A must not mutate B ----------------------------------------------
  console.log("");
  console.log("-- A mutating B's rows --");
  await expectNoRows(
    "A updates B's profile",
    a.from("profiles").update({ prep_goal: "hijacked" }).eq("id", userB.id).select("id"),
  );
  await expectNoRows(
    "A deletes B's bookmark",
    a.from("bookmarks").delete().eq("id", seeded.bookmarkId).select("id"),
  );
  // test_attempts has SELECT but no DELETE grant for `authenticated`, so this
  // is stopped at the grant layer rather than by RLS.
  await expectDenied(
    "A deletes B's test attempt (no DELETE grant)",
    a.from("test_attempts").delete().eq("id", seeded.attemptId).select("id"),
  );
  await expectDenied(
    "A inserts bookmark owned by B (WITH CHECK)",
    a.from("bookmarks").insert({ user_id: userB.id, item_type: "question", item_id: `x-${ts}` }).select("id"),
  );
  // prove B's bookmark actually survived the delete attempt
  const { data: stillThere } = await admin
    .from("bookmarks")
    .select("id")
    .eq("id", seeded.bookmarkId)
    .maybeSingle();
  if (stillThere) pass("B's bookmark survived A's delete", "row intact");
  else fail("B's bookmark survived A's delete", "ROW WAS DELETED");

  // ---- A's own rows still work ------------------------------------------
  console.log("");
  console.log("-- A's own operations (expect success) --");
  await expectRows("A reads own profile", a.from("profiles").select("id").eq("id", userA.id), 1);
  await expectRows(
    "A updates own prep_goal",
    a.from("profiles").update({ prep_goal: "ielts" }).eq("id", userA.id).select("id"),
    1,
  );
  await expectRows(
    "A inserts own bookmark",
    a.from("bookmarks").insert({ user_id: userA.id, item_type: "question", item_id: `own-${ts}` }).select("id"),
    1,
  );

  // ---- column-level grant on profiles -----------------------------------
  console.log("");
  console.log("-- profiles column-level restriction --");
  await expectDenied(
    "A cannot update own email column",
    a.from("profiles").update({ email: "attacker@example.com" }).eq("id", userA.id).select("id"),
  );

  // ---- content tables are server-only ------------------------------------
  console.log("");
  console.log("-- content answer keys (expect denied) --");
  await expectDenied("authenticated cannot read questions", a.from("questions").select("id").limit(1));
  await expectDenied("authenticated cannot read tests", a.from("tests").select("id").limit(1));
  await expectDenied("authenticated cannot read writing_prompts", a.from("writing_prompts").select("id").limit(1));

  // ---- internal tables ---------------------------------------------------
  await expectDenied("authenticated cannot read audit_logs", a.from("audit_logs").select("id").limit(1));
  await expectDenied("authenticated cannot read webhook_events", a.from("webhook_events").select("id").limit(1));

  // ---- service-only RPCs -------------------------------------------------
  console.log("");
  console.log("-- service-role-only RPCs (expect denied) --");
  await expectDenied(
    "authenticated cannot call reserve_speaking_credit",
    a.rpc("reserve_speaking_credit", {
      p_user_id: userA.id,
      p_prompt_id: "x",
      p_tache: 1,
      p_idempotency_key: `rpc-${ts}`,
    }),
    // 42883 / PGRST202: signature not resolvable for this role — still proves
    // the caller never reached the function body.
    ["42883", "PGRST202"],
  );

  // ---- anonymous ---------------------------------------------------------
  console.log("");
  console.log("-- anonymous (publishable key, no session) --");
  const anon = userClient();
  await expectRows("anon reads products catalogue", anon.from("products").select("code"), 3);
  await expectDenied("anon cannot read profiles", anon.from("profiles").select("id").limit(1));
  await expectDenied("anon cannot read questions", anon.from("questions").select("id").limit(1));
  await expectDenied("anon cannot read orders", anon.from("orders").select("id").limit(1));
} catch (e) {
  fatal = e;
} finally {
  // ---- cleanup -----------------------------------------------------------
  console.log("");
  const cleaned = await cleanup();
  if (cleaned === true) console.log("cleanup      : users and seeded rows removed");
  else console.log(`cleanup      : FAILED — ${cleaned}`);

  if (fatal) fail("fatal: test aborted before completion", fatal.message);

  // ---- report ------------------------------------------------------------
  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;

  console.log("");
  console.log("=".repeat(64));
  for (const r of results) {
    console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.label.padEnd(52)} ${r.detail}`);
  }
  console.log("=".repeat(64));
  console.log(`${passed} passed, ${failed} failed, ${results.length} checks`);
  process.exit(failed === 0 ? 0 : 1);
}
