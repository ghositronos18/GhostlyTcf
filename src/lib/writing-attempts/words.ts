/**
 * Whitespace-delimited word count shared by the service and the editor.
 *
 * Kept in its own module so the client bundle never imports the service/adapter
 * graph just to render a live counter.
 */
export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/u).length;
}
