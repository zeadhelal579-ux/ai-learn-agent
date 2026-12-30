begin;

create table public.cohorts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 100),
  created_at timestamptz not null default now()
);

create table public.memberships (
  cohort_id uuid not null references public.cohorts on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 70),
  role text not null check (role in ('student', 'leader')),
  joined_at timestamptz not null default now(),
  primary key (cohort_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.cohorts on delete cascade,
  code_hash text unique not null check (char_length(code_hash) = 64),
  max_uses integer not null check (max_uses between 1 and 100),
  uses integer not null default 0 check (uses >= 0 and uses <= max_uses),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index invites_cohort_idx on public.invites (cohort_id, created_at desc);

create table public.study_plans (
  cohort_id uuid not null,
  user_id uuid not null,
  version text not null,
  start_level text not null check (start_level in ('foundations', 'llm', 'agents')),
  goal text not null check (goal in ('foundations', 'llm', 'agents')),
  weekly_hours integer not null check (weekly_hours between 1 and 20),
  scores jsonb not null,
  created_at timestamptz not null default now(),
  primary key (cohort_id, user_id),
  foreign key (cohort_id, user_id) references public.memberships on delete cascade
);

create table public.lesson_attempts (
  id uuid primary key,
  cohort_id uuid not null,
  user_id uuid not null,
  lesson_id text not null,
  kind text not null check (kind in ('reading', 'quiz', 'project')),
  status text not null check (status in ('passed', 'failed', 'pending', 'changes')),
  score integer check (score between 0 and 100),
  project_text text check (char_length(project_text) between 40 and 2500),
  review_note text check (char_length(review_note) <= 800),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  foreign key (cohort_id, user_id) references public.study_plans on delete cascade
);
create index lesson_attempts_plan_idx on public.lesson_attempts (cohort_id, user_id, lesson_id, created_at desc);
create index lesson_attempts_reviews_idx on public.lesson_attempts (cohort_id, created_at) where kind = 'project' and status = 'pending';
create unique index pending_project_idx on public.lesson_attempts (cohort_id, user_id, lesson_id)
  where kind = 'project' and status = 'pending';

create table public.lesson_progress (
  cohort_id uuid not null,
  user_id uuid not null,
  lesson_id text not null,
  completed_at timestamptz not null default now(),
  primary key (cohort_id, user_id, lesson_id),
  foreign key (cohort_id, user_id) references public.study_plans on delete cascade
);

create table public.help_requests (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null,
  user_id uuid not null,
  lesson_id text not null,
  note text not null check (char_length(note) between 5 and 800),
  reply text check (char_length(reply) <= 800),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  foreign key (cohort_id, user_id) references public.memberships on delete cascade
);
create index help_cohort_idx on public.help_requests (cohort_id, created_at desc);
create index help_user_idx on public.help_requests (cohort_id, user_id, created_at desc);

create table public.ai_usage (
  usage_day date not null,
  scope text not null check (scope in ('global', 'cohort', 'user')),
  scope_key text not null,
  used integer not null default 0 check (used >= 0),
  primary key (usage_day, scope, scope_key)
);

create function public.track_join(
  p_user_id uuid, p_code_hash text, p_display_name text
) returns uuid language plpgsql set search_path = '' as $$
declare
  invitation public.invites;
begin
  select * into invitation from public.invites
    where code_hash = p_code_hash for update;
  if not found then return null; end if;

  if exists (select 1 from public.memberships where cohort_id = invitation.cohort_id and user_id = p_user_id) then
    return invitation.cohort_id;
  end if;
  if invitation.revoked_at is not null or invitation.expires_at <= now() or invitation.uses >= invitation.max_uses then
    return null;
  end if;

  insert into public.memberships (cohort_id, user_id, display_name, role)
    values (invitation.cohort_id, p_user_id, p_display_name, 'student')
    on conflict (cohort_id, user_id) do nothing;
  if found then
    update public.invites set uses = uses + 1 where id = invitation.id;
  end if;
  return invitation.cohort_id;
end;
$$;

create function public.track_record_attempt(
  p_id uuid, p_cohort uuid, p_user uuid, p_lesson text, p_kind text,
  p_status text, p_score integer, p_project text
) returns jsonb language plpgsql set search_path = '' as $$
declare
  attempt public.lesson_attempts;
begin
  perform 1 from public.study_plans where cohort_id = p_cohort and user_id = p_user for update;
  if not found then return null; end if;
  select * into attempt from public.lesson_attempts where id = p_id;
  if found then
    if attempt.cohort_id <> p_cohort or attempt.user_id <> p_user or attempt.lesson_id <> p_lesson then
      return jsonb_build_object('status', 'duplicate');
    end if;
    return jsonb_build_object('status', attempt.status, 'score', attempt.score);
  end if;
  if exists (select 1 from public.lesson_progress where cohort_id = p_cohort and user_id = p_user and lesson_id = p_lesson) then
    return jsonb_build_object('status', 'passed');
  end if;
  if p_kind = 'project' and exists (
      select 1 from public.lesson_attempts
      where cohort_id = p_cohort and user_id = p_user and lesson_id = p_lesson and kind = 'project' and status = 'pending'
  ) then
    return jsonb_build_object('status', 'pending');
  end if;
  insert into public.lesson_attempts (id, cohort_id, user_id, lesson_id, kind, status, score, project_text)
    values (p_id, p_cohort, p_user, p_lesson, p_kind, p_status, p_score, p_project)
    on conflict (id) do nothing;
  if not found then return jsonb_build_object('status', 'duplicate'); end if;
  if p_status = 'passed' then
    insert into public.lesson_progress (cohort_id, user_id, lesson_id) values (p_cohort, p_user, p_lesson)
      on conflict do nothing;
  end if;
  return jsonb_build_object('status', p_status, 'score', p_score);
end;
$$;

create function public.track_review_project(
  p_id uuid, p_cohort uuid, p_status text, p_note text
) returns boolean language plpgsql set search_path = '' as $$
declare
  attempt public.lesson_attempts;
begin
  if p_status is null or p_status not in ('passed', 'changes') then return false; end if;
  select * into attempt from public.lesson_attempts
    where id = p_id and cohort_id = p_cohort and kind = 'project';
  if not found then return false; end if;
  perform 1 from public.study_plans where cohort_id = p_cohort and user_id = attempt.user_id for update;
  if not found then return false; end if;
  update public.lesson_attempts set status = p_status, review_note = p_note, reviewed_at = now()
    where id = p_id and cohort_id = p_cohort and kind = 'project' and status = 'pending';
  if not found then return false; end if;
  if p_status = 'passed' then
    insert into public.lesson_progress (cohort_id, user_id, lesson_id)
      values (p_cohort, attempt.user_id, attempt.lesson_id) on conflict do nothing;
  end if;
  return true;
end;
$$;

create function public.track_reserve_ai(
  p_cohort uuid, p_user uuid, p_global_limit integer, p_cohort_limit integer, p_user_limit integer
) returns boolean language plpgsql set search_path = '' as $$
declare
  utc_day date := (now() at time zone 'UTC')::date;
  user_key text := p_cohort::text || '/' || p_user::text;
begin
  if least(p_global_limit, p_cohort_limit, p_user_limit) <= 0 then return false; end if;
  insert into public.ai_usage (usage_day, scope, scope_key) values (utc_day, 'global', '*') on conflict do nothing;
  perform 1 from public.ai_usage where usage_day = utc_day and scope = 'global' and scope_key = '*' for update;
  insert into public.ai_usage (usage_day, scope, scope_key)
    values (utc_day, 'cohort', p_cohort::text), (utc_day, 'user', user_key) on conflict do nothing;
  if exists (
    select 1 from public.ai_usage
    where usage_day = utc_day and (
      (scope = 'global' and scope_key = '*' and used >= p_global_limit)
      or (scope = 'cohort' and scope_key = p_cohort::text and used >= p_cohort_limit)
      or (scope = 'user' and scope_key = user_key and used >= p_user_limit)
    )
  ) then return false; end if;
  update public.ai_usage set used = used + 1
    where usage_day = utc_day and (
      (scope = 'global' and scope_key = '*')
      or (scope = 'cohort' and scope_key = p_cohort::text)
      or (scope = 'user' and scope_key = user_key)
    );
  return true;
end;
$$;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'cohorts', 'memberships', 'invites', 'study_plans', 'lesson_attempts', 'lesson_progress', 'help_requests', 'ai_usage'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on table public.%I from public, anon, authenticated', table_name);
    execute format('grant select, insert, update, delete on table public.%I to service_role', table_name);
  end loop;
end;
$$;

revoke all on function
  public.track_join(uuid,text,text),
  public.track_record_attempt(uuid,uuid,uuid,text,text,text,integer,text),
  public.track_review_project(uuid,uuid,text,text),
  public.track_reserve_ai(uuid,uuid,integer,integer,integer)
  from public, anon, authenticated;

grant execute on function
  public.track_join(uuid,text,text),
  public.track_record_attempt(uuid,uuid,uuid,text,text,text,integer,text),
  public.track_review_project(uuid,uuid,text,text),
  public.track_reserve_ai(uuid,uuid,integer,integer,integer)
  to service_role;

commit;
