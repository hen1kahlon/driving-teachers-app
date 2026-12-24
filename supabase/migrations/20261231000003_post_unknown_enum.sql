-- A new post state: "unknown". It is in its own file because a new enum value cannot be used in the transaction that adds it.
alter type public.post_status add value if not exists 'unknown';
