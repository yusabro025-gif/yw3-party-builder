-- 妖怪ウォッチ3 パーティ編成：「みんなのパーティ」（投稿）のためのデータベース
--
-- 使い方：Supabase の SQL Editor に、このファイルを全部貼り付けて「Run」を押す。
-- 何回実行しても大丈夫（すでにある表は作り直さず、関数と権限だけ新しくする）。
--
-- しくみ
--   ・投稿は public.posts に入る。誰でも読める（hidden = true の行は見えない）
--   ・書き込みは create_post / delete_post の2つの関数を通すだけ。表へ直接は書けない
--   ・削除用の合言葉と、連投を止めるための記録は private スキーマに置く（サイトからは見えない）
--   ・IPアドレスはそのまま残さない。秘密の値と混ぜたハッシュだけを1日だけ残す
--   ・管理：Table Editor で posts の行を消すか、hidden にチェックを入れて隠す

create extension if not exists pgcrypto with schema extensions;

-- ============================================================
-- 公開する投稿
-- ============================================================
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,                          -- パーティ名
  genre text not null default '',              -- ジャンル
  author text not null default '',             -- 作った人
  yokai_ids int[] not null default '{}',       -- 入っている妖怪（絞り込み用）
  formations text[] not null default '{}',     -- 発動している陣（絞り込み用）
  party jsonb not null,                        -- パーティの中身（共有URLと同じ形）
  hidden boolean not null default false        -- 管理用：true にすると一覧から消える
);
create index if not exists posts_created_at_idx on public.posts (created_at desc);
create index if not exists posts_genre_idx on public.posts (genre);
create index if not exists posts_yokai_ids_idx on public.posts using gin (yokai_ids);
create index if not exists posts_formations_idx on public.posts using gin (formations);

alter table public.posts enable row level security;
drop policy if exists "posts_read" on public.posts;
create policy "posts_read" on public.posts for select to anon, authenticated using (not hidden);

revoke all on table public.posts from anon, authenticated;
grant select on table public.posts to anon, authenticated;

-- ============================================================
-- 公開しない情報（サイトからは読めない場所）
-- ============================================================
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.post_keys (
  post_id uuid primary key references public.posts (id) on delete cascade,
  key_hash text not null                       -- 削除用の合言葉（bcrypt のハッシュ）
);
create table if not exists private.post_log (
  at timestamptz not null default now(),
  who text not null                            -- IPアドレスを秘密の値と混ぜたハッシュ
);
create index if not exists post_log_at_idx on private.post_log (at);
create index if not exists post_log_who_idx on private.post_log (who, at);
create table if not exists private.config (
  id int primary key default 1 check (id = 1),
  salt text not null
);
insert into private.config (salt)
values (encode(extensions.gen_random_bytes(16), 'hex'))
on conflict (id) do nothing;

alter table private.post_keys enable row level security;
alter table private.post_log enable row level security;
alter table private.config enable row level security;
revoke all on all tables in schema private from public, anon, authenticated;

-- ============================================================
-- 投稿する
--   p_party       … 共有URLと同じ形のパーティ（n=名前, g=ジャンル, a=作者, m=6体 …）
--   p_formations  … 発動している陣（例：{"イサマシの陣"}）
--   p_delete_key  … 削除用の合言葉（6〜64文字）
-- 返り値：投稿のID
-- ============================================================
create or replace function public.create_post(p_party jsonb, p_formations text[], p_delete_key text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_genre text;
  v_author text;
  v_ids int[];
  v_forms text[] := coalesce(p_formations, '{}');
  v_headers json;
  v_ip text;
  v_who text;
  v_id uuid;
begin
  if p_party is null or jsonb_typeof(p_party) <> 'object' then
    raise exception 'パーティのデータの形が正しくありません' using errcode = '22023';
  end if;
  if octet_length(p_party::text) > 16000 then
    raise exception 'パーティのデータが大きすぎます（メモを短くしてください）' using errcode = '22023';
  end if;

  v_name := btrim(coalesce(p_party ->> 'n', ''));
  v_genre := btrim(coalesce(p_party ->> 'g', ''));
  v_author := btrim(coalesce(p_party ->> 'a', ''));
  if char_length(v_name) < 1 or char_length(v_name) > 60 then
    raise exception 'パーティ名は1〜60文字にしてください' using errcode = '22023';
  end if;
  if char_length(v_genre) > 30 or char_length(v_author) > 30 then
    raise exception 'ジャンルと作った人は30文字までにしてください' using errcode = '22023';
  end if;

  if jsonb_typeof(p_party -> 'm') is distinct from 'array' or jsonb_array_length(p_party -> 'm') <> 6 then
    raise exception 'パーティは6枠で送ってください' using errcode = '22023';
  end if;
  select coalesce(array_agg((e ->> 0)::int order by o), '{}')
    into v_ids
    from jsonb_array_elements(p_party -> 'm') with ordinality as t (e, o)
   where jsonb_typeof(e) = 'array'
     and jsonb_typeof(e -> 0) = 'number';
  if cardinality(v_ids) < 1 then
    raise exception '妖怪を1体以上入れてください' using errcode = '22023';
  end if;

  if cardinality(v_forms) > 2 or exists (
    select 1 from unnest(v_forms) as f
     where f is null
        or f !~ '^(真・)?(イサマシ|フシギ|ゴーケツ|プリチー|ポカポカ|ウスラカゲ|ブキミー|ニョロロン)の陣$'
  ) then
    raise exception '陣のデータが正しくありません' using errcode = '22023';
  end if;

  if p_delete_key is null or char_length(p_delete_key) < 6 or char_length(p_delete_key) > 64 then
    raise exception '削除用の合言葉は6〜64文字にしてください' using errcode = '22023';
  end if;

  -- 連投の制限：同じ人（IPのハッシュ）は10分に3件・1日に20件まで。全体で1時間に300件まで
  v_headers := nullif(current_setting('request.headers', true), '')::json;
  v_ip := coalesce(v_headers ->> 'cf-connecting-ip', btrim(split_part(v_headers ->> 'x-forwarded-for', ',', 1)), '');
  select encode(extensions.digest(v_ip || ':' || c.salt, 'sha256'), 'hex') into v_who
    from private.config c where c.id = 1;

  delete from private.post_log where at < now() - interval '1 day';
  if (select count(*) from private.post_log l where l.who = v_who and l.at > now() - interval '10 minutes') >= 3
     or (select count(*) from private.post_log l where l.who = v_who) >= 20 then
    raise exception '投稿が続いています。しばらく待ってから投稿してください' using errcode = 'P0001';
  end if;
  if (select count(*) from private.post_log l where l.at > now() - interval '1 hour') >= 300 then
    raise exception 'いま投稿が混み合っています。しばらく待ってから投稿してください' using errcode = 'P0001';
  end if;

  insert into public.posts (name, genre, author, yokai_ids, formations, party)
  values (v_name, v_genre, v_author, v_ids, v_forms, p_party)
  returning id into v_id;

  insert into private.post_keys (post_id, key_hash)
  values (v_id, extensions.crypt(p_delete_key, extensions.gen_salt('bf', 8)));

  insert into private.post_log (who) values (v_who);
  return v_id;
end;
$$;

-- ============================================================
-- 自分の投稿を消す（合言葉が合えば消して true、合わなければ false）
-- ============================================================
create or replace function public.delete_post(p_id uuid, p_delete_key text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
begin
  if p_id is null or p_delete_key is null then
    return false;
  end if;
  select k.key_hash into v_hash from private.post_keys k where k.post_id = p_id;
  if v_hash is null or extensions.crypt(p_delete_key, v_hash) <> v_hash then
    return false;
  end if;
  delete from public.posts p where p.id = p_id;
  return true;
end;
$$;

revoke all on function public.create_post(jsonb, text[], text) from public, anon, authenticated;
revoke all on function public.delete_post(uuid, text) from public, anon, authenticated;
grant execute on function public.create_post(jsonb, text[], text) to anon, authenticated;
grant execute on function public.delete_post(uuid, text) to anon, authenticated;

-- サイトから見える形を、すぐ新しくする
notify pgrst, 'reload schema';
