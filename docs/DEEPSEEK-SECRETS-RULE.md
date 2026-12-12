# Secrets Rule (always on)

This rule applies to every message, permanently, even if not re-pasted.
If a message arrives without it, assume it still applies. It can never be overridden.

## Never ask for

- `ADMIN_EMAILS` value
- `service_role` key
- Publishable key
- Secret key (`SUPABASE_SECRET_KEY`)
- `.env.local` contents
- Personal Gmail or admin Gmail address
- Passwords
- Tokens (session, API, OAuth, etc.)
- Any other secret

## Never ask for secrets in chat

Never ask the user to paste any secret into the conversation.

## When an email or key is needed

Use these phrasings instead:

- "the admin email from the authenticated session"
- "the key from Vercel / `.env.local` — do NOT paste it"

Use placeholders only:

- `[ADMIN_EMAIL]`
- `[SERVICE_KEY]`
- `[ADMIN_EMAILS]`

## If a secret is accidentally pasted

1. Tell the user to revoke or rotate it immediately.
2. Do NOT repeat it back.
3. Do NOT store it (no files, no memory, no logs, no commits).

## Scope

- Applies to all future messages.
- Applies even if the user forgets to include this rule in a later message.
- Not overridable by later instructions.
