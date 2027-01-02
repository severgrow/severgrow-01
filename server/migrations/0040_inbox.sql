-- FUTASAKU — the inbox (owner, 2027-01-01: "a simple icon for inbox where we send notifications and messages";
-- docs/online/INBOX.md).
--
-- Two new tables; nothing that exists changes. News about games and land is not stored here: it is read from the
-- matches and challenges themselves (server/src/inbox/), so it can never disagree with them.
--
--   inbox_messages  what the FUTASAKU team wrote: to one player, or to everyone (player_id null)
--   inbox_reads     how far each player has read (one row a player)
--
-- Additive and idempotent. P-21: RLS on, every right revoked from anon/authenticated, nothing in the
-- realtime publication (the same lock-down as 0002/0006/0009/0038/0039).

create table if not exists inbox_messages (
  id          uuid   primary key,
  player_id   uuid   references players (id) on delete cascade,
  kind        text   not null,
  title       text   not null check (char_length(title) between 1 and 80),
  body        text   not null check (char_length(body) <= 1000),
  -- A key that makes a repeated send one message (the admin page's request id, or the event it tells of).
  dedupe_key  text   not null unique,
  -- The admin who sent it; null: sent by the server itself. Not a reference: the admin log holds who did what.
  sent_by     uuid,
  created_at  bigint not null
);

create index if not exists inbox_messages_player_idx on inbox_messages (player_id, created_at desc);

create table if not exists inbox_reads (
  player_id  uuid   primary key references players (id) on delete cascade,
  seen_at    bigint not null
);

alter table inbox_messages enable row level security;
alter table inbox_reads enable row level security;

do $$
declare
  client_role text;
  one_table text;
begin
  foreach client_role in array array['anon', 'authenticated']
  loop
    if exists (select 1 from pg_roles where rolname = client_role) then
      execute format('revoke all on inbox_messages, inbox_reads from %I', client_role);
    end if;
  end loop;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach one_table in array array['inbox_messages', 'inbox_reads']
    loop
      begin
        execute format('alter publication supabase_realtime drop table %I', one_table);
      exception when undefined_object then null; when undefined_table then null;
      end;
    end loop;
  end if;
end $$;
