-- 찬양팀 앱 데이터베이스 설계 (2단계: 팀, 팀원, 곡, 악보 파일)
-- Supabase 대시보드의 SQL Editor에 통째로 붙여 넣고 한 번 실행합니다.

-- ───────── 테이블 ─────────

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  invite_code text not null unique
    default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  parts text[] not null default '{}',
  role text not null default 'member' check (role in ('leader', 'member')),
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

create table public.songs (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  original_key text not null default 'C',
  tempo integer check (tempo between 20 and 300),
  meter text not null default '4/4',
  tags text[] not null default '{}',
  credit text not null default '',
  video_url text not null default '',
  default_form jsonb not null default '[]'::jsonb,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);
create index songs_team_idx on public.songs (team_id, title);

-- 악보 한 벌(같은 키의 사진 여러 장 또는 PDF 한 개)
create table public.charts (
  id uuid primary key default gen_random_uuid(),
  song_id uuid not null references public.songs (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  key text not null,
  kind text not null check (kind in ('image', 'pdf')),
  pages text[] not null,
  created_at timestamptz not null default now()
);
create index charts_song_idx on public.charts (song_id);

-- ───────── 권한 확인 함수 ─────────

create function public.is_team_member(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from team_members where team_id = t and user_id = auth.uid()
  );
$$;

create function public.is_team_leader(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from team_members
    where team_id = t and user_id = auth.uid() and role = 'leader'
  );
$$;

-- ───────── 팀 만들기와 초대 참여 ─────────

create function public.create_team(team_name text, my_name text, my_parts text[])
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  insert into teams (name, created_by)
  values (trim(team_name), auth.uid())
  returning id into new_id;
  insert into team_members (team_id, user_id, name, parts, role)
  values (new_id, auth.uid(), trim(my_name), coalesce(my_parts, '{}'), 'leader');
  return new_id;
end;
$$;

create function public.join_team(code text, my_name text, my_parts text[])
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  t uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  select id into t from teams where invite_code = code;
  if t is null then
    raise exception 'invalid invite code';
  end if;
  insert into team_members (team_id, user_id, name, parts)
  values (t, auth.uid(), trim(my_name), coalesce(my_parts, '{}'))
  on conflict (team_id, user_id)
  do update set name = excluded.name, parts = excluded.parts;
  return t;
end;
$$;

-- 초대 화면에 팀 이름을 보여 주기 위한 조회 (가입 전에도 호출 가능)
create function public.team_name_for_invite(code text) returns text
language sql stable security definer set search_path = public as $$
  select name from teams where invite_code = code;
$$;

revoke execute on function public.create_team(text, text, text[]) from public, anon;
revoke execute on function public.join_team(text, text, text[]) from public, anon;
grant execute on function public.create_team(text, text, text[]) to authenticated;
grant execute on function public.join_team(text, text, text[]) to authenticated;
grant execute on function public.team_name_for_invite(text) to anon, authenticated;

-- 권한 확인 함수는 로그인한 사용자만 부를 수 있게 제한
revoke execute on function public.is_team_member(uuid) from public, anon;
revoke execute on function public.is_team_leader(uuid) from public, anon;
grant execute on function public.is_team_member(uuid) to authenticated;
grant execute on function public.is_team_leader(uuid) to authenticated;

-- ───────── 행 단위 권한 규칙 ─────────
-- 읽기: 같은 팀원만. 곡과 악보 고치기: 인도자만. 내 이름과 파트: 본인만.

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.songs enable row level security;
alter table public.charts enable row level security;

create policy "팀원은 자기 팀을 본다" on public.teams
  for select to authenticated using (public.is_team_member(id));
create policy "인도자는 팀 이름을 고친다" on public.teams
  for update to authenticated
  using (public.is_team_leader(id)) with check (public.is_team_leader(id));

create policy "팀원은 팀원 목록을 본다" on public.team_members
  for select to authenticated using (public.is_team_member(team_id));
create policy "본인은 자기 정보를 고친다" on public.team_members
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "본인은 팀에서 나간다" on public.team_members
  for delete to authenticated using (user_id = auth.uid());

-- 팀원이 스스로 인도자가 되지 못하도록 이름과 파트만 고칠 수 있게 제한
revoke insert, update on public.team_members from authenticated, anon;
grant update (name, parts) on public.team_members to authenticated;
revoke insert on public.teams from authenticated, anon;

-- 새 프로젝트는 테이블 권한을 자동으로 주지 않으므로 필요한 만큼만 직접 줍니다.
-- 실제로 어떤 행을 다룰 수 있는지는 행 단위 권한 규칙이 다시 거릅니다.
grant usage on schema public to anon, authenticated;
grant select, update on public.teams to authenticated;
grant select, delete on public.team_members to authenticated;
grant select, insert, update, delete on public.songs to authenticated;
grant select, insert, delete on public.charts to authenticated;

create policy "팀원은 곡을 본다" on public.songs
  for select to authenticated using (public.is_team_member(team_id));
create policy "인도자는 곡을 등록한다" on public.songs
  for insert to authenticated
  with check (public.is_team_leader(team_id) and created_by = auth.uid());
create policy "인도자는 곡을 고친다" on public.songs
  for update to authenticated
  using (public.is_team_leader(team_id)) with check (public.is_team_leader(team_id));
create policy "인도자는 곡을 지운다" on public.songs
  for delete to authenticated using (public.is_team_leader(team_id));

create policy "팀원은 악보 목록을 본다" on public.charts
  for select to authenticated using (public.is_team_member(team_id));
create policy "인도자는 악보를 올린다" on public.charts
  for insert to authenticated with check (public.is_team_leader(team_id));
create policy "인도자는 악보를 지운다" on public.charts
  for delete to authenticated using (public.is_team_leader(team_id));

-- ───────── 악보 파일 저장 공간 ─────────
-- 비공개 저장 공간. 파일 경로는 "팀ID/곡ID/파일이름" 형식입니다.

insert into storage.buckets (id, name, public)
values ('charts', 'charts', false)
on conflict (id) do nothing;

create policy "팀원은 악보 파일을 연다" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'charts'
    and public.is_team_member(((storage.foldername(name))[1])::uuid)
  );
create policy "인도자는 악보 파일을 올린다" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'charts'
    and public.is_team_leader(((storage.foldername(name))[1])::uuid)
  );
create policy "인도자는 악보 파일을 지운다" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'charts'
    and public.is_team_leader(((storage.foldername(name))[1])::uuid)
  );
