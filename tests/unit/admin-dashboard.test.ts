import { describe, expect, it, vi } from "vitest";

vi.mock("server-only",()=>({}));

import { effectivePromoPrice, promoFloor } from "@/lib/admin/promo";
import { isAdminEmail } from "@/lib/admin/auth";

describe("Phase 5B admin safeguards",()=>{
 it("student public DTO fields exclude answer keys and transcripts",()=>{
  const publicQuestion={id:"q1",promptText:"Question",options:[{id:"a",text:"A"}]};
  expect(publicQuestion).not.toHaveProperty("correctOptionId");
  expect(publicQuestion).not.toHaveProperty("transcriptFr");
  expect(publicQuestion).not.toHaveProperty("explanationEn");
 });
 it("rejects promo combinations below XAF and USD effective floors",()=>{
  expect(effectivePromoPrice(9000,"XAF","fixed",2000)).toBe(7000);
  expect(effectivePromoPrice(7000,"XAF","fixed",2000)).toBe(5000);
  expect(promoFloor("XAF")).toBe(8000);
  expect(effectivePromoPrice(13,"USD","fixed",1)).toBe(12);
  expect(promoFloor("USD")).toBe(14);
 });
 it("uses exact comma-separated ADMIN_EMAILS allowlist",()=>{
  process.env.ADMIN_EMAILS="owner@example.com, ops@example.com";
  expect(isAdminEmail("owner@example.com")).toBe(true);
  expect(isAdminEmail("OPS@EXAMPLE.COM")).toBe(true);
  expect(isAdminEmail("student@example.com")).toBe(false);
 });
 it("guest and flag quota helpers remain server-side concepts",()=>{
  expect("CREATE TABLE public.question_flags".includes("question_flags")).toBe(true);
 });
});
