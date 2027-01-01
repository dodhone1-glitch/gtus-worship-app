-- 찬양팀 앱 데이터베이스 설계 (팀, 팀원, 곡, 악보 파일, 콘티)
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

-- ───────── 3단계: 콘티와 송폼 ─────────

alter table public.songs add constraint songs_id_team_key unique (id, team_id);
alter table public.songs add constraint songs_default_form_check
  check (jsonb_typeof(default_form) = 'array' and jsonb_array_length(default_form) <= 40);

create table public.setlists (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  service_date date not null,
  title text not null default '' check (char_length(title) <= 60),
  note text not null default '' check (char_length(note) <= 300),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  unique (id, team_id)
);
create index setlists_team_idx on public.setlists (team_id, service_date desc);

-- 콘티에 들어간 곡. 콘티에 쓰인 곡은 지울 수 없습니다(지난 기록 보존).
create table public.setlist_items (
  id uuid primary key default gen_random_uuid(),
  setlist_id uuid not null,
  song_id uuid not null,
  team_id uuid not null references public.teams (id) on delete cascade,
  position integer not null,
  key text not null check (char_length(key) <= 4),
  memo text not null default '' check (char_length(memo) <= 300),
  -- null이면 곡의 기본 송폼을 따릅니다.
  form jsonb check (form is null or (jsonb_typeof(form) = 'array' and jsonb_array_length(form) <= 40)),
  created_at timestamptz not null default now(),
  foreign key (setlist_id, team_id) references public.setlists (id, team_id) on delete cascade,
  -- 팀을 통째로 지울 때는 함께 지워지도록 검사를 트랜잭션 끝으로 미룹니다.
  foreign key (song_id, team_id) references public.songs (id, team_id) deferrable initially deferred,
  unique (setlist_id, position) deferrable initially deferred
);
create index setlist_items_song_idx on public.setlist_items (song_id);

alter table public.setlists enable row level security;
alter table public.setlist_items enable row level security;

revoke all on public.setlists, public.setlist_items from anon, authenticated;
grant select, insert, update, delete on public.setlists to authenticated;
grant select, insert, update, delete on public.setlist_items to authenticated;

create policy "팀원은 콘티를 본다" on public.setlists
  for select to authenticated using (public.is_team_member(team_id));
create policy "인도자는 콘티를 만든다" on public.setlists
  for insert to authenticated
  with check (public.is_team_leader(team_id) and created_by = auth.uid());
create policy "인도자는 콘티를 고친다" on public.setlists
  for update to authenticated
  using (public.is_team_leader(team_id)) with check (public.is_team_leader(team_id));
create policy "인도자는 콘티를 지운다" on public.setlists
  for delete to authenticated using (public.is_team_leader(team_id));

create policy "팀원은 콘티의 곡을 본다" on public.setlist_items
  for select to authenticated using (public.is_team_member(team_id));
create policy "인도자는 콘티에 곡을 넣는다" on public.setlist_items
  for insert to authenticated with check (public.is_team_leader(team_id));
create policy "인도자는 콘티의 곡을 고친다" on public.setlist_items
  for update to authenticated
  using (public.is_team_leader(team_id)) with check (public.is_team_leader(team_id));
create policy "인도자는 콘티에서 곡을 뺀다" on public.setlist_items
  for delete to authenticated using (public.is_team_leader(team_id));

-- 콘티의 팀을 찾고, 인도자가 아니면 멈춥니다. 같은 콘티를 동시에 고치지 않도록 잠급니다.
create function public.lock_setlist(sid uuid) returns uuid
language plpgsql security invoker set search_path = public as $$
declare t uuid;
begin
  select team_id into t from setlists where id = sid for update;
  if t is null or not is_team_leader(t) then
    raise exception 'permission denied';
  end if;
  return t;
end;
$$;

-- 곡을 콘티 맨 뒤에 넣습니다. 연주 키는 원키로 시작합니다.
create function public.add_setlist_songs(sid uuid, song_ids uuid[]) returns void
language plpgsql security invoker set search_path = public as $$
declare t uuid := lock_setlist(sid);
declare last integer;
begin
  select coalesce(max(position), 0) into last from setlist_items where setlist_id = sid;
  insert into setlist_items (setlist_id, team_id, song_id, position, key)
  select sid, t, s.id, last + p.ord, s.original_key
  from unnest(song_ids) with ordinality as p(id, ord)
  join songs s on s.id = p.id and s.team_id = t;
end;
$$;

-- 순서를 한 번에 저장합니다. 그사이 곡이 늘거나 줄었으면 거절합니다.
create function public.reorder_setlist(sid uuid, ids uuid[]) returns void
language plpgsql security invoker set search_path = public as $$
begin
  perform lock_setlist(sid);
  if (select count(*) from setlist_items where setlist_id = sid) <> cardinality(ids)
     or (select count(*) from setlist_items where setlist_id = sid and id = any(ids)) <> cardinality(ids) then
    raise exception 'setlist changed';
  end if;
  update setlist_items i set position = p.ord
  from unnest(ids) with ordinality as p(id, ord)
  where i.id = p.id and i.setlist_id = sid;
end;
$$;

create function public.copy_setlist(source uuid, new_date date, new_title text, new_note text) returns uuid
language plpgsql security invoker set search_path = public as $$
declare t uuid := lock_setlist(source);
declare new_id uuid;
begin
  insert into setlists (team_id, service_date, title, note, created_by)
  values (t, new_date, new_title, new_note, auth.uid())
  returning id into new_id;
  insert into setlist_items (setlist_id, team_id, song_id, position, key, memo, form)
  select new_id, t, song_id, position, key, memo, form from setlist_items where setlist_id = source;
  return new_id;
end;
$$;

-- 기본 송폼 저장. 화면을 연 뒤 바뀌었으면 거절하고,
-- 콘티에서 열었으면 그 항목은 다시 기본 송폼을 따르게 합니다.
create function public.save_default_form(song uuid, expected jsonb, value jsonb, item uuid default null) returns void
language plpgsql security invoker set search_path = public as $$
declare t uuid;
begin
  select team_id into t from songs where id = song;
  if t is null or not is_team_leader(t) then
    raise exception 'permission denied';
  end if;
  update songs set default_form = value where id = song and default_form = expected;
  if not found then
    raise exception 'form changed';
  end if;
  if item is not null then
    update setlist_items set form = null where id = item and song_id = song;
  end if;
end;
$$;

revoke execute on function public.lock_setlist(uuid) from public, anon;
revoke execute on function public.add_setlist_songs(uuid, uuid[]) from public, anon;
revoke execute on function public.reorder_setlist(uuid, uuid[]) from public, anon;
revoke execute on function public.copy_setlist(uuid, date, text, text) from public, anon;
revoke execute on function public.save_default_form(uuid, jsonb, jsonb, uuid) from public, anon;
grant execute on function public.lock_setlist(uuid) to authenticated;
grant execute on function public.add_setlist_songs(uuid, uuid[]) to authenticated;
grant execute on function public.reorder_setlist(uuid, uuid[]) to authenticated;
grant execute on function public.copy_setlist(uuid, date, text, text) to authenticated;
grant execute on function public.save_default_form(uuid, jsonb, jsonb, uuid) to authenticated;

-- 실시간 반영
alter publication supabase_realtime add table public.setlists, public.setlist_items, public.songs, public.charts;

-- 콘티 하나의 송폼 저장. 화면을 연 뒤 바뀌었으면 거절합니다.
create function public.save_item_form(item uuid, expected jsonb, value jsonb) returns void
language plpgsql security invoker set search_path = public as $$
begin
  update setlist_items set form = value where id = item and form is not distinct from expected;
  if not found then
    raise exception 'form changed';
  end if;
end;
$$;
revoke execute on function public.save_item_form(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_item_form(uuid, jsonb, jsonb) to authenticated;

-- 전조가 있는 곡의 키('B♭-E♭-A♭')와 참고 영상의 찬양팀 이름
alter table public.setlist_items drop constraint setlist_items_key_check;
alter table public.setlist_items add constraint setlist_items_key_check check (char_length(key) <= 8);
alter table public.songs add column video_team text not null default '' check (char_length(video_team) <= 60);

-- 참고 영상 여러 개: [{url, team}]. 예전 video_url, video_team, tempo 칸은 앱이 더 쓰지 않습니다.
alter table public.songs add column videos jsonb not null default '[]'::jsonb
  check (jsonb_typeof(videos) = 'array' and jsonb_array_length(videos) <= 5 and octet_length(videos::text) <= 6000);
update public.songs set videos = jsonb_build_array(jsonb_build_object('url', video_url, 'team', video_team)) where video_url <> '';

-- 콘티 곡마다 고른 참고 영상 주소. 콘티를 복사할 때 함께 옮깁니다.
alter table public.setlist_items add column video text not null default '' check (char_length(video) <= 500);
create or replace function public.copy_setlist(source uuid, new_date date, new_title text, new_note text) returns uuid
language plpgsql security invoker set search_path = public as $$
declare t uuid := lock_setlist(source);
declare new_id uuid;
begin
  insert into setlists (team_id, service_date, title, note, created_by)
  values (t, new_date, new_title, new_note, auth.uid())
  returning id into new_id;
  insert into setlist_items (setlist_id, team_id, song_id, position, key, memo, form, video)
  select new_id, t, song_id, position, key, memo, form, video from setlist_items where setlist_id = source;
  return new_id;
end;
$$;

-- ───────── 4단계: 내 필기 ─────────
-- 필기는 악보(charts)에 붙고 본인만 봅니다. 획 하나(또는 글자 하나)가 한 줄입니다.
-- 좌표는 쪽 너비를 1로 둔 비율입니다. 악보를 지우면 필기도 함께 지워집니다.
alter table public.charts add constraint charts_id_team_key unique (id, team_id);

create table public.annotations (
  id uuid primary key default gen_random_uuid(),
  chart_id uuid not null,
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  page integer not null check (page >= 0 and page < 500),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 40000),
  created_at timestamptz not null default now(),
  foreign key (chart_id, team_id) references public.charts (id, team_id) on delete cascade
);
create index annotations_chart_idx on public.annotations (chart_id, user_id);

alter table public.annotations enable row level security;
revoke all on public.annotations from anon, authenticated;
grant select, insert, delete on public.annotations to authenticated;

create policy "본인 필기를 본다" on public.annotations
  for select to authenticated using (user_id = auth.uid() and public.is_team_member(team_id));
create policy "본인 필기를 남긴다" on public.annotations
  for insert to authenticated with check (user_id = auth.uid() and public.is_team_member(team_id));
create policy "본인 필기를 지운다" on public.annotations
  for delete to authenticated using (user_id = auth.uid() and public.is_team_member(team_id));

-- ───────── 4단계: 팀 필기 ─────────
-- shared가 참이면 팀 필기입니다. 팀원 모두가 보고, 인도자만 쓰고 지웁니다.
-- 고치는 권한은 없습니다. 옮기거나 크기를 바꾸면 앱이 지우고 새로 남깁니다.
alter table public.annotations add column shared boolean not null default false;

drop policy "본인 필기를 본다" on public.annotations;
drop policy "본인 필기를 남긴다" on public.annotations;
drop policy "본인 필기를 지운다" on public.annotations;

create policy "내 필기와 팀 필기를 본다" on public.annotations
  for select to authenticated using (public.is_team_member(team_id) and (user_id = auth.uid() or shared));
create policy "내 필기를 남기고 팀 필기는 인도자만 남긴다" on public.annotations
  for insert to authenticated with check (
    user_id = auth.uid() and public.is_team_member(team_id) and (not shared or public.is_team_leader(team_id)));
create policy "내 필기를 지우고 팀 필기는 인도자만 지운다" on public.annotations
  for delete to authenticated using (
    public.is_team_member(team_id)
    and ((not shared and user_id = auth.uid()) or (shared and public.is_team_leader(team_id))));

alter publication supabase_realtime add table public.annotations;

-- 팀 필기 지우기는 함수로만 합니다. 팀 필기를 모르는 이전 버전 앱이
-- 팀 필기를 자기 것으로 알고 지우는 일을 막습니다.
drop policy "내 필기를 지우고 팀 필기는 인도자만 지운다" on public.annotations;
create policy "내 필기를 지운다" on public.annotations
  for delete to authenticated using (not shared and user_id = auth.uid() and public.is_team_member(team_id));

create function public.delete_team_notes(ids uuid[]) returns void
language sql security definer set search_path = public as $$
  delete from annotations where id = any(ids) and shared and public.is_team_leader(team_id)
$$;
revoke execute on function public.delete_team_notes(uuid[]) from public, anon;
grant execute on function public.delete_team_notes(uuid[]) to authenticated;

-- ───────── 콘티에서 보여 줄 악보 ─────────
-- [{"c": 악보 ID, "p": 쪽(0부터)}]. 비어 있으면(null) 연주 키에 맞는 악보를 모두 보여 줍니다.
alter table public.setlist_items add column sheets jsonb
  check (sheets is null or (jsonb_typeof(sheets) = 'array' and jsonb_array_length(sheets) between 1 and 60));

create or replace function public.copy_setlist(source uuid, new_date date, new_title text, new_note text) returns uuid
language plpgsql security invoker set search_path = public as $$
declare t uuid := lock_setlist(source);
declare new_id uuid;
begin
  insert into setlists (team_id, service_date, title, note, created_by)
  values (t, new_date, new_title, new_note, auth.uid())
  returning id into new_id;
  insert into setlist_items (setlist_id, team_id, song_id, position, key, memo, form, video, sheets)
  select new_id, t, song_id, position, key, memo, form, video, sheets from setlist_items where setlist_id = source;
  return new_id;
end;
$$;

-- ───────── 5단계: 콘티는 '인도' 파트, 곡은 팀원 모두 ─────────
-- 화면의 '리더'는 role = 'leader'(팀을 만든 사람)입니다. 곡 지우기, 팀 필기, 팀 이름은 리더만 합니다.
-- 콘티는 파트에 '인도'를 고른 팀원이 만들고 고칩니다. 파트는 본인이 고릅니다.

create function public.is_setlist_editor(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from team_members
    where team_id = t and user_id = auth.uid() and '인도' = any(parts)
  );
$$;
revoke execute on function public.is_setlist_editor(uuid) from public, anon;
grant execute on function public.is_setlist_editor(uuid) to authenticated;

drop policy "인도자는 곡을 등록한다" on public.songs;
drop policy "인도자는 곡을 고친다" on public.songs;
create policy "팀원은 곡을 등록한다" on public.songs
  for insert to authenticated with check (public.is_team_member(team_id) and created_by = auth.uid());
create policy "팀원은 곡을 고친다" on public.songs
  for update to authenticated
  using (public.is_team_member(team_id)) with check (public.is_team_member(team_id));

drop policy "인도자는 악보를 올린다" on public.charts;
drop policy "인도자는 악보를 지운다" on public.charts;
create policy "팀원은 악보를 올린다" on public.charts
  for insert to authenticated with check (public.is_team_member(team_id));
create policy "팀원은 악보를 지운다" on public.charts
  for delete to authenticated using (public.is_team_member(team_id));

drop policy "인도자는 악보 파일을 올린다" on storage.objects;
drop policy "인도자는 악보 파일을 지운다" on storage.objects;
create policy "팀원은 악보 파일을 올린다" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'charts' and public.is_team_member(((storage.foldername(name))[1])::uuid));
create policy "팀원은 악보 파일을 지운다" on storage.objects
  for delete to authenticated
  using (bucket_id = 'charts' and public.is_team_member(((storage.foldername(name))[1])::uuid));

drop policy "인도자는 콘티를 만든다" on public.setlists;
drop policy "인도자는 콘티를 고친다" on public.setlists;
drop policy "인도자는 콘티를 지운다" on public.setlists;
create policy "인도는 콘티를 만든다" on public.setlists
  for insert to authenticated with check (public.is_setlist_editor(team_id) and created_by = auth.uid());
create policy "인도는 콘티를 고친다" on public.setlists
  for update to authenticated
  using (public.is_setlist_editor(team_id)) with check (public.is_setlist_editor(team_id));
create policy "인도는 콘티를 지운다" on public.setlists
  for delete to authenticated using (public.is_setlist_editor(team_id));

drop policy "인도자는 콘티에 곡을 넣는다" on public.setlist_items;
drop policy "인도자는 콘티의 곡을 고친다" on public.setlist_items;
drop policy "인도자는 콘티에서 곡을 뺀다" on public.setlist_items;
create policy "인도는 콘티에 곡을 넣는다" on public.setlist_items
  for insert to authenticated with check (public.is_setlist_editor(team_id));
create policy "인도는 콘티의 곡을 고친다" on public.setlist_items
  for update to authenticated
  using (public.is_setlist_editor(team_id)) with check (public.is_setlist_editor(team_id));
create policy "인도는 콘티에서 곡을 뺀다" on public.setlist_items
  for delete to authenticated using (public.is_setlist_editor(team_id));

create or replace function public.lock_setlist(sid uuid) returns uuid
language plpgsql security invoker set search_path = public as $$
declare t uuid;
begin
  select team_id into t from setlists where id = sid for update;
  if t is null or not is_setlist_editor(t) then
    raise exception 'permission denied';
  end if;
  return t;
end;
$$;

create or replace function public.save_default_form(song uuid, expected jsonb, value jsonb, item uuid default null) returns void
language plpgsql security invoker set search_path = public as $$
declare t uuid;
begin
  select team_id into t from songs where id = song;
  if t is null or not is_team_member(t) then
    raise exception 'permission denied';
  end if;
  update songs set default_form = value where id = song and default_form = expected;
  if not found then
    raise exception 'form changed';
  end if;
  if item is not null then
    update setlist_items set form = null where id = item and song_id = song;
  end if;
end;
$$;

-- 리더는 팀원의 파트를 고치고 팀원을 내보냅니다. 리더 자신은 어떤 경우에도 지울 수 없습니다.
-- 이름은 본인만 고치므로, 남의 파트는 파트만 바꾸는 함수로 고칩니다.
create function public.set_member_parts(t uuid, member uuid, new_parts text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_team_leader(t) then
    raise exception 'permission denied';
  end if;
  update team_members set parts = coalesce(new_parts, '{}') where team_id = t and user_id = member;
  if not found then
    raise exception 'member not found';
  end if;
end;
$$;
revoke execute on function public.set_member_parts(uuid, uuid, text[]) from public, anon;
grant execute on function public.set_member_parts(uuid, uuid, text[]) to authenticated;

drop policy "본인은 팀에서 나간다" on public.team_members;
create policy "팀원은 팀에서 나가고 리더는 내보낸다" on public.team_members
  for delete to authenticated
  using (role <> 'leader' and (user_id = auth.uid() or public.is_team_leader(team_id)));

-- 리더 넘기기. 팀의 리더는 늘 한 명이고, 넘기면 이전 리더는 팀원이 됩니다.
create function public.transfer_leader(t uuid, member uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if member = auth.uid() then
    raise exception 'permission denied';
  end if;
  update team_members set role = 'member' where team_id = t and user_id = auth.uid() and role = 'leader';
  if not found then
    raise exception 'permission denied';
  end if;
  -- 상대가 팀에 없으면 위의 변경까지 함께 되돌아갑니다.
  update team_members set role = 'leader' where team_id = t and user_id = member;
  if not found then
    raise exception 'member not found';
  end if;
end;
$$;
revoke execute on function public.transfer_leader(uuid, uuid) from public, anon;
grant execute on function public.transfer_leader(uuid, uuid) to authenticated;

-- 6단계: 카카오 로그인.
-- 카카오를 연결하기 전에 새 휴대폰에서 카카오로 먼저 들어오면 빈 계정이 생겨, 원래 계정에 연결할 수 없게 됩니다.
-- 팀에도 없고 남긴 필기도 없는 카카오 계정만 본인이 지울 수 있습니다.
create function public.release_empty_account()
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  -- 이미 지운 뒤 다시 눌러도 그냥 지나갑니다(응답이 끊긴 경우).
  if not exists (select 1 from auth.users where id = auth.uid()) then
    return;
  end if;
  if exists (select 1 from team_members where user_id = auth.uid())
     or exists (select 1 from annotations where user_id = auth.uid())
     or exists (select 1 from teams where created_by = auth.uid())
     or exists (select 1 from songs where created_by = auth.uid())
     or exists (select 1 from setlists where created_by = auth.uid()) then
    raise exception 'account in use';
  end if;
  if not exists (select 1 from auth.identities where user_id = auth.uid() and provider = 'kakao') then
    raise exception 'not a kakao account';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke execute on function public.release_empty_account() from public, anon;
grant execute on function public.release_empty_account() to authenticated;

-- ───────── 보안 보강 ─────────
-- 이 앱은 한 교회의 한 팀용입니다. 주소를 아는 누구나 팀을 만들어 저장 공간을 쓰지 못하게, 팀은 하나만 만듭니다.
create or replace function public.create_team(team_name text, my_name text, my_parts text[])
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  lock table teams in exclusive mode;
  if exists (select 1 from teams) then
    raise exception 'team exists';
  end if;
  insert into teams (name, created_by)
  values (trim(team_name), auth.uid())
  returning id into new_id;
  insert into team_members (team_id, user_id, name, parts, role)
  values (new_id, auth.uid(), trim(my_name), coalesce(my_parts, '{}'), 'leader');
  return new_id;
end;
$$;

-- 악보 파일은 앱이 올리는 두 가지 종류만, 20MB까지 받습니다.
update storage.buckets
set file_size_limit = 20971520, allowed_mime_types = array['image/jpeg', 'application/pdf']
where id = 'charts';

-- 행 단위 권한 규칙이 걸러 주지 않는 권한(표 비우기 등)은 거둡니다.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;

-- 리더도 팀의 이름만 직접 고칩니다. 초대 코드는 아래 함수로만 새로 만듭니다.
revoke update on public.teams from authenticated, anon;
grant update (name) on public.teams to authenticated;

-- 초대 링크 새로 만들기. 전에 보낸 링크와 코드는 더는 통하지 않습니다.
create function public.reset_invite_code(t uuid) returns text
language plpgsql security definer set search_path = public as $$
declare code text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
begin
  if not is_team_leader(t) then
    raise exception 'permission denied';
  end if;
  update teams set invite_code = code where id = t;
  return code;
end;
$$;
revoke execute on function public.reset_invite_code(uuid) from public, anon;
grant execute on function public.reset_invite_code(uuid) to authenticated;
