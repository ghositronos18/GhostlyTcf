import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  getDashboardOverviewData,
  getPublicOverviewCounts,
  getPublishedTestsForModule,
  readLocalCatalogSummaries,
} from "@/lib/content/loader";

describe("local /data/*.json fallback when NEXT_PUBLIC_SUPABASE_URL is placeholder", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("falls back cleanly to /data/*.json and strips answer keys from public summaries", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://your-project-id.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_placeholder";

    const publicOverview = await getPublicOverviewCounts();
    expect(publicOverview.dataSource).toBe("local_json_fallback");
    expect(publicOverview.counts.listeningTests).toBeGreaterThan(0);
    expect(publicOverview.counts.readingTests).toBeGreaterThan(0);
    expect(publicOverview.counts.writingPrompts).toBe(3);
    expect(publicOverview.counts.speakingPrompts).toBe(3);
    expect(publicOverview.products.map((p) => p.code)).toContain("unique_bank_unlock");

    const dashboard = await getDashboardOverviewData({ userId: null, userEmail: null });
    expect(dashboard.dataSource).toBe("local_json_fallback");
    expect(dashboard.featuredTests.length).toBeGreaterThan(0);

    const serialized = JSON.stringify(dashboard);
    expect(serialized).not.toContain("correctOptionId");
    expect(serialized).not.toContain("transcriptFr");
    expect(serialized).not.toContain("explanationEn");
    expect(serialized).not.toContain("modelAnswerFr");

    const listening = await getPublishedTestsForModule("listening");
    expect(listening.dataSource).toBe("local_json_fallback");
    expect(listening.tests.length).toBeGreaterThan(0);
    expect(listening.tests.every((test) => test.module === "listening")).toBe(true);
    expect(JSON.stringify(listening)).not.toContain("correctOptionId");
  });

  it("returns local catalog summaries directly", async () => {
    const local = await readLocalCatalogSummaries();
    expect(local.featuredTests.every((t) => t.questionCount > 0)).toBe(true);
  });
});
