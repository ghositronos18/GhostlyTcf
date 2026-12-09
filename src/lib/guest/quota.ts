export type GuestListeningReadingState = {
  consumedModule: "listening" | "reading" | null;
  consumedTestId: string | null;
  attemptStatus: "in_progress" | "completed" | null;
};

export function checkGuestListeningReadingStart(
  state: GuestListeningReadingState,
  module: "listening" | "reading",
  testId: string,
): "allowed" | "resumed" | "trial_limit_reached" {
  if (!state.consumedModule) return "allowed";
  if (state.consumedModule !== module) return "trial_limit_reached";
  if (state.consumedTestId !== testId) return "trial_limit_reached";
  if (state.attemptStatus === "in_progress") return "resumed";
  if (state.attemptStatus === "completed") return "trial_limit_reached";
  return "trial_limit_reached";
}
