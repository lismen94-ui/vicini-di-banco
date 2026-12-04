-- =====================================================================
-- Vicini di Banco – primi dati (da lanciare DOPO schema.sql)
-- Cambia i nomi tra apici con quelli veri, poi Run.
-- =====================================================================

-- 1) La scuola
insert into public.schools (name, city)
values ('Scuola dell''infanzia [NOME]', 'Francavilla al Mare');

-- 2) Le classi (il codice va scritto in MAIUSCOLO, senza spazi)
insert into public.classes (school_id, name, join_code)
select id, 'Sezione A', 'GIRASOLE-A' from public.schools where name = 'Scuola dell''infanzia [NOME]';
insert into public.classes (school_id, name, join_code)
select id, 'Sezione B', 'GIRASOLE-B' from public.schools where name = 'Scuola dell''infanzia [NOME]';

-- 3) I primi inviti "di partenza" (uno per ogni genitore che fai entrare tu).
--    Ognuno vale una volta sola. Il risultato mostra i codici da dare.
insert into public.invites (class_id, expires_at)
select id, now() + interval '30 days' from public.classes, generate_series(1, 3)
where join_code = 'GIRASOLE-A'
returning token, (select join_code from public.classes c where c.id = class_id) as codice_classe;

-- 4) Dopo che TU ti sei iscritto dall'app, diventa amministratore:
-- update public.profiles set role = 'admin'
-- where id = (select id from auth.users where email = 'LA-TUA-EMAIL');

-- Utile: vedere gli account sospesi e rimetterli attivi
-- select p.display_name, p.status, count(r.*) as segnalazioni
-- from public.profiles p left join public.reports r on r.reported_id = p.id
-- group by p.id order by segnalazioni desc;
-- update public.profiles set status = 'active' where display_name = '...';
