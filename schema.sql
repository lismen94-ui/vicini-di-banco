-- =====================================================================
-- Vicini di Banco – schema del database (Supabase / PostgreSQL)
-- Da incollare in Supabase: SQL Editor → New query → Run.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- TABELLE
-- ---------------------------------------------------------------------

create table public.schools (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  city        text not null,
  created_at  timestamptz not null default now()
);

create table public.classes (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  name        text not null,
  join_code   text not null unique check (join_code = upper(join_code)),
  created_at  timestamptz not null default now()
);

create table public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  display_name  text not null check (char_length(display_name) between 2 and 40),
  class_id      uuid not null references public.classes(id),
  invited_by    uuid references public.profiles(id) on delete set null,
  role          text not null default 'member' check (role in ('member', 'referente', 'admin')),
  status        text not null default 'active' check (status in ('active', 'suspended')),
  created_at    timestamptz not null default now()
);

create table public.invites (
  token       text primary key default encode(gen_random_bytes(9), 'hex'),
  class_id    uuid not null references public.classes(id) on delete cascade,
  created_by  uuid references public.profiles(id) on delete cascade,
  used_by     uuid references public.profiles(id) on delete set null,
  used_at     timestamptz,
  expires_at  timestamptz not null default now() + interval '14 days',
  created_at  timestamptz not null default now()
);

create table public.posts (
  id          uuid primary key default gen_random_uuid(),
  author_id   uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind        text not null check (kind in ('cerco', 'presto', 'regalo')),
  title       text not null check (char_length(title) between 2 and 80),
  details     text check (details is null or char_length(details) <= 500),
  needed_by   text not null default 'settimana' check (needed_by in ('oggi', 'domani', 'settimana')),
  scope       text not null default 'scuola' check (scope in ('classe', 'scuola', 'citta')),
  class_id    uuid references public.classes(id) on delete cascade,
  school_id   uuid references public.schools(id) on delete cascade,
  city        text,
  status      text not null default 'aperto' check (status in ('aperto', 'chiuso')),
  created_at  timestamptz not null default now()
);
create index posts_feed_idx on public.posts (status, created_at desc);

create table public.park_checkins (
  id          uuid primary key default gen_random_uuid(),
  author_id   uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  place       text not null check (char_length(place) between 2 and 60),
  until       timestamptz not null,
  class_id    uuid references public.classes(id) on delete cascade,
  school_id   uuid references public.schools(id) on delete cascade,
  created_at  timestamptz not null default now()
);
create index park_active_idx on public.park_checkins (school_id, until);

create table public.replies (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.posts(id) on delete cascade,
  author_id   uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  message     text not null check (char_length(message) between 1 and 300),
  created_at  timestamptz not null default now()
);

create table public.reports (
  id           uuid primary key default gen_random_uuid(),
  reported_id  uuid not null references public.profiles(id) on delete cascade,
  reporter_id  uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  reason       text not null check (char_length(reason) between 3 and 300),
  created_at   timestamptz not null default now(),
  unique (reported_id, reporter_id),
  check (reported_id <> reporter_id)
);

-- ---------------------------------------------------------------------
-- FUNZIONI DI SUPPORTO (chi sono io?)
-- Restituiscono null se l'utente non è iscritto o è sospeso:
-- così un account sospeso non vede più niente.
-- ---------------------------------------------------------------------

create or replace function public.me_class() returns uuid
language sql stable security definer set search_path = public as $$
  select class_id from profiles where id = auth.uid() and status = 'active'
$$;

create or replace function public.me_school() returns uuid
language sql stable security definer set search_path = public as $$
  select c.school_id from profiles p join classes c on c.id = p.class_id
  where p.id = auth.uid() and p.status = 'active'
$$;

create or replace function public.me_city() returns text
language sql stable security definer set search_path = public as $$
  select s.city from profiles p
  join classes c on c.id = p.class_id
  join schools s on s.id = c.school_id
  where p.id = auth.uid() and p.status = 'active'
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from profiles where id = auth.uid()), false)
$$;

create or replace function public.is_referente_of(p_school uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p join classes c on c.id = p.class_id
    where p.id = auth.uid() and p.status = 'active'
      and p.role in ('referente', 'admin') and c.school_id = p_school
  )
$$;

-- ---------------------------------------------------------------------
-- TRIGGER: classe, scuola e città degli annunci li mette il database,
-- non l'app, così nessuno può pubblicare in una scuola non sua.
-- ---------------------------------------------------------------------

create or replace function public.fill_location() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.author_id := auth.uid();
  new.class_id  := me_class();
  new.school_id := me_school();
  if new.class_id is null then
    raise exception 'Account non attivo';
  end if;
  if tg_table_name = 'posts' then
    new.city := me_city();
  end if;
  return new;
end $$;

create trigger posts_fill before insert on public.posts
  for each row execute function public.fill_location();
create trigger park_fill before insert on public.park_checkins
  for each row execute function public.fill_location();

-- Su un annuncio esistente l'autore può cambiare solo lo stato (aperto/chiuso).
create or replace function public.posts_guard_update() returns trigger
language plpgsql as $$
begin
  new.author_id := old.author_id;
  new.class_id  := old.class_id;
  new.school_id := old.school_id;
  new.city      := old.city;
  new.created_at := old.created_at;
  return new;
end $$;
create trigger posts_guard before update on public.posts
  for each row execute function public.posts_guard_update();

-- Un utente può cambiare solo il proprio nome; ruolo, stato e classe li cambia l'admin.
create or replace function public.profiles_guard_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- pg_trigger_depth() > 1: modifica fatta dal database stesso (es. sospensione automatica)
  if not is_admin() and pg_trigger_depth() <= 1 then
    new.role       := old.role;
    new.status     := old.status;
    new.class_id   := old.class_id;
    new.invited_by := old.invited_by;
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.profiles_guard_update();

-- Tre segnalazioni da persone diverse → account sospeso in attesa di decisione.
create or replace function public.auto_suspend() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(distinct reporter_id) from reports where reported_id = new.reported_id) >= 3 then
    update profiles set status = 'suspended'
    where id = new.reported_id and role <> 'admin';
  end if;
  return new;
end $$;
create trigger reports_auto_suspend after insert on public.reports
  for each row execute function public.auto_suspend();

-- ---------------------------------------------------------------------
-- FUNZIONI CHIAMATE DALL'APP
-- ---------------------------------------------------------------------

-- Iscrizione: servono il codice della classe E un invito valido di quella classe.
create or replace function public.join_class(p_code text, p_token text, p_name text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_class  classes%rowtype;
  v_invite invites%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Devi prima accedere';
  end if;
  if exists (select 1 from profiles where id = auth.uid()) then
    raise exception 'Sei già iscritto';
  end if;

  select * into v_class from classes where join_code = upper(trim(p_code));
  if not found then
    raise exception 'Codice classe non valido';
  end if;

  select * into v_invite from invites
  where token = trim(p_token) and class_id = v_class.id
    and used_by is null and expires_at > now()
  for update;
  if not found then
    raise exception 'Invito non valido, già usato o scaduto';
  end if;

  insert into profiles (id, display_name, class_id, invited_by)
  values (auth.uid(), trim(p_name), v_class.id, v_invite.created_by);

  update invites set used_by = auth.uid(), used_at = now() where token = v_invite.token;
end $$;

-- Crea un invito per la propria classe. Restituisce token e codice classe per il link.
create or replace function public.create_invite()
returns table (token text, join_code text)
language plpgsql security definer set search_path = public as $$
declare
  v_class uuid := me_class();
  v_token text;
begin
  if v_class is null then
    raise exception 'Account non attivo';
  end if;
  if (select count(*) from invites i
      where i.created_by = auth.uid() and i.created_at > now() - interval '1 day') >= 10 then
    raise exception 'Hai già creato 10 inviti oggi';
  end if;
  insert into invites (class_id, created_by) values (v_class, auth.uid())
    returning invites.token into v_token;
  return query select v_token, c.join_code from classes c where c.id = v_class;
end $$;

-- I miei dati: nome, ruolo, stato, classe, scuola, città.
create or replace function public.my_context()
returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', p.id, 'name', p.display_name, 'role', p.role, 'status', p.status,
    'class', c.name, 'school', s.name, 'city', s.city
  )
  from profiles p
  join classes c on c.id = p.class_id
  join schools s on s.id = c.school_id
  where p.id = auth.uid()
$$;

-- ---------------------------------------------------------------------
-- SICUREZZA RIGA PER RIGA (RLS)
-- ---------------------------------------------------------------------

alter table public.schools       enable row level security;
alter table public.classes       enable row level security;
alter table public.profiles      enable row level security;
alter table public.invites       enable row level security;
alter table public.posts         enable row level security;
alter table public.park_checkins enable row level security;
alter table public.replies       enable row level security;
alter table public.reports       enable row level security;

-- Scuole e classi (con i codici) le vede solo l'admin.
create policy schools_admin on public.schools for all using (is_admin()) with check (is_admin());
create policy classes_admin on public.classes for all using (is_admin()) with check (is_admin());

-- Profili: vedo i nomi delle famiglie della mia città (servono per gli annunci).
create policy profiles_select on public.profiles for select using (
  id = auth.uid() or is_admin() or exists (
    select 1 from classes c join schools s on s.id = c.school_id
    where c.id = profiles.class_id and s.city = me_city()
  )
);
create policy profiles_update_self on public.profiles for update
  using (id = auth.uid() or is_admin()) with check (id = auth.uid() or is_admin());

-- Inviti: vedo solo quelli che ho creato io. Si creano con create_invite().
create policy invites_select on public.invites for select using (created_by = auth.uid() or is_admin());

-- Annunci: classe / scuola / città, a seconda di cosa ha scelto chi pubblica.
create policy posts_select on public.posts for select using (
  author_id = auth.uid() or is_admin() or (
    me_class() is not null and (
      (scope = 'classe' and class_id = me_class()) or
      (scope = 'scuola' and school_id = me_school()) or
      (scope = 'citta'  and city = me_city())
    )
  )
);
create policy posts_insert on public.posts for insert with check (me_class() is not null);
create policy posts_update on public.posts for update using (author_id = auth.uid() or is_admin());
create policy posts_delete on public.posts for delete using (author_id = auth.uid() or is_admin());

-- "Sono al parco": solo dentro la propria scuola, e solo finché non scade.
create policy park_select on public.park_checkins for select using (
  (school_id = me_school() and until > now()) or author_id = auth.uid()
);
create policy park_insert on public.park_checkins for insert with check (me_class() is not null);
create policy park_delete on public.park_checkins for delete using (author_id = auth.uid() or is_admin());

-- Risposte: le vede chi le scrive e chi ha pubblicato l'annuncio.
create policy replies_select on public.replies for select using (
  author_id = auth.uid()
  or exists (select 1 from posts p where p.id = replies.post_id and p.author_id = auth.uid())
);
create policy replies_insert on public.replies for insert with check (
  author_id = auth.uid() and me_class() is not null
  and exists (select 1 from posts p where p.id = replies.post_id and p.status = 'aperto')
);

-- Segnalazioni: le fa ogni iscritto, le leggono admin e referenti della scuola.
create policy reports_insert on public.reports for insert with check (
  reporter_id = auth.uid() and me_class() is not null
);
create policy reports_select on public.reports for select using (
  is_admin() or exists (
    select 1 from profiles p join classes c on c.id = p.class_id
    where p.id = reports.reported_id and is_referente_of(c.school_id)
  )
);

-- Le funzioni le può chiamare solo chi ha fatto l'accesso.
revoke execute on function public.join_class(text, text, text) from public, anon;
revoke execute on function public.create_invite() from public, anon;
revoke execute on function public.my_context() from public, anon;
grant execute on function public.join_class(text, text, text) to authenticated;
grant execute on function public.create_invite() to authenticated;
grant execute on function public.my_context() to authenticated;
