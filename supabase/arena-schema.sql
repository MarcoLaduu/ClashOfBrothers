-- Arena degli Amici: coppe, coda ranked, inviti e partite.
-- Va nello STESSO progetto Supabase del picchiaduro (WatchOut Bro Fighters), DOPO il suo schema.sql:
-- account Google, nome (profiles.username) e amici (friends) sono in comune tra i due giochi,
-- mentre coppe, coda, inviti e partite dell'Arena sono separati (tabelle arena_*).
--
-- Da incollare in Supabase > SQL Editor > New query > Run. Si puo' rieseguire senza perdere dati.
-- Come nel picchiaduro il browser non tocca mai le tabelle: passa solo dalle funzioni qui sotto.

-- ---------- tabelle ----------
create table if not exists public.arena_stats (
  id uuid primary key references public.profiles on delete cascade,
  trophies int not null default 0,
  wins int not null default 0,
  losses int not null default 0,
  last_seen timestamptz not null default now()
);

create table if not exists public.arena_queue (
  user_id uuid primary key references public.profiles on delete cascade,
  code text not null,
  joined_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);

-- host = chi ha creato la stanza (squadra 0), guest = chi e' entrato (squadra 1).
-- Ognuno dice chi ha vinto (0, 1, oppure -1 per il pareggio): se coincidono si assegnano le coppe.
create table if not exists public.arena_matches (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'queue',          -- queue | invite
  host uuid not null references public.profiles on delete cascade,
  guest uuid not null references public.profiles on delete cascade,
  code text,
  status text not null default 'open',         -- open | done | disputed | void
  report_host int,
  report_guest int,
  reported_at timestamptz,
  winner uuid,
  delta_host int,
  delta_guest int,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists arena_matches_host on public.arena_matches (host, status);
create index if not exists arena_matches_guest on public.arena_matches (guest, status);

create table if not exists public.arena_invites (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.profiles on delete cascade,
  to_id uuid not null references public.profiles on delete cascade,
  code text not null,
  status text not null default 'pending',      -- pending | accepted | declined | cancelled | expired
  match_id uuid references public.arena_matches on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists arena_invites_to on public.arena_invites (to_id, status);

alter table public.arena_stats enable row level security;
alter table public.arena_queue enable row level security;
alter table public.arena_matches enable row level security;
alter table public.arena_invites enable row level security;

-- ---------- regole ----------
-- coppe: +30 a chi vince, -20 a chi perde (mai sotto zero); pareggio: nessuna coppa
-- una partita dichiarata da uno solo dei due si chiude dopo 5 minuti (l'altro ha abbandonato)

-- utente collegato, con la sua riga di statistiche dell'Arena
create or replace function public._arena_me() returns uuid
language plpgsql security definer set search_path = public as $$
declare u uuid := _me();
begin
  insert into arena_stats (id) values (u) on conflict do nothing;
  return u;
end $$;

create or replace function public._arena_finish(mid uuid, wside int) returns void
language plpgsql security definer set search_path = public as $$
declare m arena_matches; w uuid; l uuid; dl int;
begin
  select * into m from arena_matches where id = mid for update;
  if not found or m.status <> 'open' then return; end if;
  if wside = -1 then
    update arena_matches set status = 'done', winner = null, delta_host = 0, delta_guest = 0, finished_at = now() where id = mid;
    return;
  end if;
  if wside = 0 then w := m.host; l := m.guest; else w := m.guest; l := m.host; end if;
  insert into arena_stats (id) values (w), (l) on conflict do nothing;
  select least(20, trophies) into dl from arena_stats where id = l;
  update arena_stats set trophies = trophies + 30, wins = wins + 1 where id = w;
  update arena_stats set trophies = trophies - dl, losses = losses + 1 where id = l;
  update arena_matches set status = 'done', winner = w, finished_at = now(),
    delta_host = case when w = m.host then 30 else -dl end,
    delta_guest = case when w = m.guest then 30 else -dl end
  where id = mid;
end $$;

create or replace function public._arena_tidy() returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in
    select id, coalesce(report_host, report_guest) as s from arena_matches
    where status = 'open' and (report_host is null) <> (report_guest is null)
      and reported_at < now() - interval '5 minutes'
  loop
    perform _arena_finish(r.id, r.s);
  end loop;
  update arena_matches set status = 'void'
    where status = 'open' and report_host is null and report_guest is null and created_at < now() - interval '30 minutes';
  delete from arena_queue where seen_at < now() - interval '15 seconds';
  update arena_invites set status = 'expired' where status = 'pending' and created_at < now() - interval '90 seconds';
end $$;

-- ---------- profilo ----------
create or replace function public.arena_heartbeat() returns json
language plpgsql security definer set search_path = public as $$
declare u uuid := _arena_me();
begin
  update arena_stats set last_seen = now() where id = u;
  perform _arena_tidy();
  return json_build_object(
    'profile', (select json_build_object('id', p.id, 'username', p.username, 'trophies', s.trophies, 'wins', s.wins, 'losses', s.losses)
                from profiles p join arena_stats s on s.id = p.id where p.id = u),
    'invites', coalesce((
      select json_agg(json_build_object('id', i.id, 'from', p.username, 'code', i.code) order by i.created_at desc)
      from arena_invites i join profiles p on p.id = i.from_id
      where i.to_id = u and i.status = 'pending'), '[]'::json),
    'requests', (select count(*) from friends where b = u and not accepted)
  );
end $$;

-- classifica dell'Arena (visibile anche senza accesso)
create or replace function public.arena_leaderboard() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x), '[]'::json) from (
    select p.username, s.trophies, s.wins, s.losses, (s.last_seen > now() - interval '20 seconds') as online
    from arena_stats s join profiles p on p.id = s.id
    where p.username is not null order by s.trophies desc, s.wins desc, lower(p.username) limit 1000
  ) x
$$;

-- amici (gli stessi del picchiaduro) con coppe e presenza dell'Arena
create or replace function public.arena_friend_list() returns json
language plpgsql security definer set search_path = public as $$
declare u uuid := _arena_me();
begin
  return coalesce((select json_agg(x order by x.status, x.online desc, lower(x.username)) from (
    select p.id, p.username, coalesce(s.trophies, 0) as trophies,
      coalesce(s.last_seen > now() - interval '20 seconds', false) as online,
      case when f.accepted then 'friend' when f.a = u then 'outgoing' else 'incoming' end as status
    from friends f join profiles p on p.id = case when f.a = u then f.b else f.a end
    left join arena_stats s on s.id = p.id
    where (f.a = u or f.b = u) and p.username is not null
  ) x), '[]'::json);
end $$;

-- ---------- coda ranked ----------
create or replace function public.arena_queue_join(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare u uuid := _arena_me(); o arena_queue; mid uuid;
begin
  if _name(u) is null then raise exception 'no_username'; end if;
  perform _arena_tidy();
  delete from arena_queue where user_id = u;
  select * into o from arena_queue where user_id <> u order by joined_at limit 1 for update skip locked;
  if found then
    delete from arena_queue where user_id = o.user_id;
    insert into arena_matches (kind, host, guest, code) values ('queue', o.user_id, u, o.code) returning id into mid;
    return json_build_object('match', mid, 'code', o.code, 'opp', _name(o.user_id), 'side', 1);
  end if;
  insert into arena_queue (user_id, code) values (u, upper(p_code));
  return json_build_object('waiting', true);
end $$;

create or replace function public.arena_queue_poll() returns json
language plpgsql security definer set search_path = public as $$
declare u uuid := _arena_me(); m arena_matches;
begin
  update arena_stats set last_seen = now() where id = u;
  update arena_queue set seen_at = now() where user_id = u;
  if found then return json_build_object('waiting', true); end if;
  select * into m from arena_matches where host = u and kind = 'queue' and status = 'open'
    and created_at > now() - interval '2 minutes' order by created_at desc limit 1;
  if not found then return json_build_object('gone', true); end if;
  return json_build_object('match', m.id, 'opp', _name(m.guest), 'side', 0);
end $$;

create or replace function public.arena_queue_leave() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from arena_queue where user_id = _arena_me();
end $$;

-- ---------- inviti tra amici ----------
create or replace function public.arena_invite_send(p_to uuid, p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare u uuid := _arena_me(); iid uuid;
begin
  if _name(u) is null then raise exception 'no_username'; end if;
  if not exists (select 1 from friends where accepted and ((a = u and b = p_to) or (a = p_to and b = u))) then
    raise exception 'not_friend';
  end if;
  perform _arena_tidy();
  update arena_invites set status = 'cancelled' where from_id = u and status = 'pending';
  insert into arena_invites (from_id, to_id, code) values (u, p_to, upper(p_code)) returning id into iid;
  return iid;
end $$;

create or replace function public.arena_invite_cancel() returns void
language plpgsql security definer set search_path = public as $$
begin
  update arena_invites set status = 'cancelled' where from_id = _arena_me() and status = 'pending';
end $$;

create or replace function public.arena_invite_status(p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare u uuid := _arena_me(); i arena_invites;
begin
  perform _arena_tidy();
  select * into i from arena_invites where id = p_id and from_id = u;
  if not found then return json_build_object('status', 'expired'); end if;
  return json_build_object('status', i.status, 'match', i.match_id);
end $$;

create or replace function public.arena_invite_respond(p_id uuid, p_accept boolean) returns json
language plpgsql security definer set search_path = public as $$
declare u uuid := _arena_me(); i arena_invites; mid uuid;
begin
  select * into i from arena_invites where id = p_id and to_id = u for update;
  if not found or i.status <> 'pending' or i.created_at < now() - interval '90 seconds' then
    return json_build_object('error', 'expired');
  end if;
  if not p_accept then
    update arena_invites set status = 'declined' where id = p_id;
    return json_build_object('ok', true);
  end if;
  insert into arena_matches (kind, host, guest, code) values ('invite', i.from_id, u, i.code) returning id into mid;
  update arena_invites set status = 'accepted', match_id = mid where id = p_id;
  return json_build_object('match', mid, 'code', i.code, 'opp', _name(i.from_id), 'side', 1);
end $$;

-- ---------- risultati ----------
create or replace function public._arena_match_info(mid uuid, u uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('status', m.status,
    'winner', case when m.winner is null then null when m.winner = m.host then 0 else 1 end,
    'delta', case when u = m.host then m.delta_host else m.delta_guest end,
    'trophies', (select trophies from arena_stats where id = u))
  from arena_matches m where m.id = mid
$$;

create or replace function public.arena_match_report(p_id uuid, p_winner int) returns json
language plpgsql security definer set search_path = public as $$
declare u uuid := _arena_me(); m arena_matches;
begin
  if p_winner not in (-1, 0, 1) then raise exception 'bad_winner'; end if;
  select * into m from arena_matches where id = p_id for update;
  if not found or (u <> m.host and u <> m.guest) then raise exception 'no_match'; end if;
  if m.status = 'open' then
    if u = m.host and m.report_host is null then
      update arena_matches set report_host = p_winner, reported_at = coalesce(reported_at, now()) where id = p_id;
    elsif u = m.guest and m.report_guest is null then
      update arena_matches set report_guest = p_winner, reported_at = coalesce(reported_at, now()) where id = p_id;
    end if;
    select * into m from arena_matches where id = p_id;
    if m.report_host is not null and m.report_guest is not null then
      if m.report_host = m.report_guest then perform _arena_finish(p_id, m.report_host);
      else update arena_matches set status = 'disputed', finished_at = now() where id = p_id;
      end if;
    end if;
  end if;
  return _arena_match_info(p_id, u);
end $$;

create or replace function public.arena_match_info(p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare u uuid := _arena_me();
begin
  perform _arena_tidy();
  if not exists (select 1 from arena_matches where id = p_id and (host = u or guest = u)) then raise exception 'no_match'; end if;
  return _arena_match_info(p_id, u);
end $$;

-- ---------- permessi ----------
revoke execute on function public._arena_me() from public, anon, authenticated;
revoke execute on function public._arena_finish(uuid, int) from public, anon, authenticated;
revoke execute on function public._arena_tidy() from public, anon, authenticated;
revoke execute on function public._arena_match_info(uuid, uuid) from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'arena_heartbeat()', 'arena_leaderboard()', 'arena_friend_list()',
    'arena_queue_join(text)', 'arena_queue_poll()', 'arena_queue_leave()',
    'arena_invite_send(uuid, text)', 'arena_invite_cancel()', 'arena_invite_status(uuid)', 'arena_invite_respond(uuid, boolean)',
    'arena_match_report(uuid, int)', 'arena_match_info(uuid)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
grant execute on function public.arena_leaderboard() to anon;
