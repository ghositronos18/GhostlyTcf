/**
 * Publication validation reasons shared by the admin publish routes.
 *
 * The database RPC `publish_question_with_audit` (migration 007) is the source
 * of truth: it refuses to publish a Listening question with an empty
 * `audio_object_key` and returns this exact reason. The bulk route detects the
 * same condition up front so a batch reports an honest partial failure, and
 * uses this constant so the single-item and bulk paths never drift apart.
 */
export const LISTENING_AUDIO_MISSING_REASON = "Listening audio is missing.";
