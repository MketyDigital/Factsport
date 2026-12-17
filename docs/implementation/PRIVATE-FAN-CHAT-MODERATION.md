# Private Fan Chat moderation

Public chat displays only a generated pseudonym (e.g. Fan A1B2C3). The contact and visitor identifiers are private. Email validation checks syntax, not ownership. The email cannot authenticate a person; an email restriction can affect another person who owns that address. Prefer hiding a message and suspending the signed visitor first; block an email only after reviewing the abuse.

Only a privileged database operator can run the following queries, acting on behalf of a real, active Media administrator identified by their application user UUID. The existing mandatory moderator-attribution constraint remains intact; no public chat identity can execute moderation. Never expose these queries through the public Worker, the community login, the reader, Prediction or editorial roles.

```sql
-- Inspect the exact contact supplied with the selected message:
SELECT m.id, m.match_id, m.display_name, m.created_at,
       c.visitor_id, c.email
FROM public.media_match_chat_messages m
LEFT JOIN public.media_chat_message_contacts c ON c.message_id=m.id
WHERE m.id = '<message UUID>'::uuid;

-- One action at a time, with a genuine moderation reason:
SELECT public.moderate_media_chat_message('<active media_admin user UUID>'::uuid, '<message UUID>'::uuid, 'hide', 'Reason');
SELECT public.moderate_media_chat_message('<active media_admin user UUID>'::uuid, '<message UUID>'::uuid, 'suspend_visitor', 'Reason');
-- Optional after review:
SELECT public.moderate_media_chat_message('<active media_admin user UUID>'::uuid, '<message UUID>'::uuid, 'block_email', 'Reason');
-- Appeal:
SELECT public.moderate_media_chat_message('<active media_admin user UUID>'::uuid, '<message UUID>'::uuid, 'lift_email', 'Reason');
SELECT public.moderate_media_chat_message('<active media_admin user UUID>'::uuid, '<message UUID>'::uuid, 'restore_visitor', 'Reason');
```

Email blocking suspends the implicated visitor and denies new submissions with the same supplied email (case insensitive), including fresh cookies. Lifting an email block does not automatically restore the suspended visitor. No unverified email is treated as proof of identity. Rate limits and Turnstile remain enforced. Marketing consent is independent, private, and does not authorize any email send until suppression, consent withdrawal and lawful delivery are implemented. Do not export public-chat contact data for unrelated use.
