begin;

alter table public.invites add column invite_role text not null default 'student'
  check (invite_role in ('student', 'leader'));

create table public.account_recovery (
  user_id uuid primary key references auth.users on delete cascade,
  handle text unique not null check (handle ~ '^[a-z][a-z0-9_]{2,29}$'),
  code_hash text not null check (char_length(code_hash) = 64)
);
alter table public.account_recovery enable row level security;
revoke all on public.account_recovery from public, anon, authenticated;
grant select, insert, update, delete on public.account_recovery to service_role;

create or replace function public.track_join(
  p_user_id uuid, p_code_hash text, p_display_name text
) returns uuid language plpgsql set search_path = '' as $$
declare
  invitation public.invites;
begin
  select * into invitation from public.invites where code_hash = p_code_hash for update;
  if not found then return null; end if;

  if exists (select 1 from public.memberships where cohort_id = invitation.cohort_id and user_id = p_user_id) then
    return invitation.cohort_id;
  end if;
  if invitation.revoked_at is not null or invitation.expires_at <= now() or invitation.uses >= invitation.max_uses then
    return null;
  end if;

  insert into public.memberships (cohort_id, user_id, display_name, role)
    values (invitation.cohort_id, p_user_id, p_display_name, invitation.invite_role)
    on conflict (cohort_id, user_id) do nothing;
  if found then
    update public.invites set uses = uses + 1 where id = invitation.id;
  end if;
  return invitation.cohort_id;
end;
$$;

commit;
