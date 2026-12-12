/**
 * Browser-side resolver for private Listening audio.
 *
 * Recordings live in a private Storage bucket, so the player never receives a
 * permanent URL. It asks the server for a short-lived signed URL through
 * `/api/listening/audio-url`, which proves the caller owns the attempt and that
 * the object belongs to that attempt's Listening test version before signing.
 *
 * Failures are intentionally quiet: the player falls back to its "audio is
 * being prepared" card instead of surfacing storage internals.
 */

const AUDIO_URL_ENDPOINT = "/api/listening/audio-url";

export class ListeningAudioError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ListeningAudioError";
    this.code = code;
  }
}

export async function fetchListeningAudioUrl(
  attemptId: string,
  audioObjectKey: string,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(AUDIO_URL_ENDPOINT, {
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ attemptId, audioObjectKey }),
    });
  } catch {
    throw new ListeningAudioError(
      "network_error",
      "You appear to be offline. Check your connection and retry.",
    );
  }

  const body = (await response.json().catch(() => null)) as
    | { url?: unknown; error?: { code?: unknown; message?: unknown } }
    | null;

  if (!response.ok) {
    const code =
      typeof body?.error?.code === "string" ? body.error.code : "request_failed";
    const message =
      typeof body?.error?.message === "string"
        ? body.error.message
        : "Audio is temporarily unavailable.";
    throw new ListeningAudioError(code, message);
  }

  const url = body?.url;
  if (typeof url !== "string" || url.length === 0) {
    throw new ListeningAudioError(
      "invalid_response",
      "Audio is temporarily unavailable.",
    );
  }

  return url;
}
