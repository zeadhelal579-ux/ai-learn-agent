-- Insert a first cohort and a single-use leader invite.
-- Replace the 64-character placeholder with the SHA-256 hex digest of a freshly generated 24-character invite code.
with cohort as (
  insert into public.cohorts (name) values ('دفعة هندسة الذكاء الاصطناعي') returning id
)
insert into public.invites (cohort_id, code_hash, max_uses, expires_at, invite_role)
select id, 'REPLACE_WITH_SHA256_HEX', 1, now() + interval '24 hours', 'leader' from cohort;
