import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkGuestListeningReadingStart } from "@/lib/guest/quota";

describe("guest Listening/Reading retake quota", () => {
  it("guest retake after consumed returns trial_limit_reached", () => {
    const result = checkGuestListeningReadingStart(
      {
        consumedModule: "reading",
        consumedTestId: "reading-test-1",
        attemptStatus: "completed",
      },
      "reading",
      "reading-test-1",
    );

    expect(result).toBe("trial_limit_reached");
  });

  it("gate create-account CTA opens signup mode and preserves progress next path", () => {
    const source = readFileSync("src/components/practice/GuestGateModal.tsx", "utf8");
    expect(source).toContain("/signin?mode=signup&next=/dashboard/progress");
    expect(source).toContain("Create Free Account");
    expect(source).toContain("/signin?mode=signin&next=/dashboard/progress");
    expect(source).toContain("Sign In");
  });

  it("completed Listening and Reading runners render the gate", () => {
    const listening = readFileSync("src/components/listening/ListeningRunner.tsx", "utf8");
    const reading = readFileSync("src/components/reading/ReadingRunner.tsx", "utf8");
    expect(listening).toContain("<GuestGateModal open={gateOpen} onClose={closeGate} />");
    expect(reading).toContain("<GuestGateModal open={gateOpen} onClose={closeGate} />");
  });

  it("allows refreshing and resuming the same in-progress guest attempt", () => {
    const result = checkGuestListeningReadingStart(
      {
        consumedModule: "reading",
        consumedTestId: "reading-test-1",
        attemptStatus: "in_progress",
      },
      "reading",
      "reading-test-1",
    );

    expect(result).toBe("resumed");
  });
});
