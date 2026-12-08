/**
 * Content schema entrypoint.
 *
 * Kept as the stable import path (`@/lib/content/schemas`) so existing callers
 * keep working. The actual definitions live in two layers:
 *
 *   - `authoring.ts` — full content shape, including hidden answer material.
 *   - `public.ts`    — the only shapes allowed to cross to the client.
 *
 * Never import `authoring.ts` from a client component. Import `public.ts`
 * builders when you need to send data to the browser.
 */

export * from "./authoring";
export * from "./public";
