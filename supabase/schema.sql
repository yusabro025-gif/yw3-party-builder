-- 妖怪ウォッチ3 パーティ編成：「みんなのパーティ」（投稿）のためのデータベース
--
-- 使い方：Supabase の SQL Editor に、このファイルを全部貼り付けて「Run」を押す。
-- 何回実行しても大丈夫（すでにある表は作り直さず、関数と権限だけ新しくする）。
--
-- しくみ
--   ・投稿は public.posts に入る。誰でも読める（hidden = true の行は見えない）
--   ・書き込みは create_post / update_post / delete_post / like_post / unlike_post / rate_post / unrate_post / report_post の関数を通すだけ。表へ直接は書けない
--   ・編集：投稿したときの合言葉（サイトが自動で作り、投稿したブラウザだけが覚えている）が合えば、update_post で中身を置きかえられる
--     いいね・評価・コメントは残し、posts.updated_at に編集した時刻を入れる。非表示（hidden）の投稿は編集できない
--   ・削除用の合言葉・連投の記録・いいね／評価／通報の記録は private スキーマに置く（サイトからは見えない）
--   ・IPアドレスはそのまま残さない。秘密の値と混ぜたハッシュにする（連投の記録は1日で消す）
--   ・いいね：同じ接続元は1つの投稿に1回まで。posts.like_count に数を持つ（人気順に使う）
--   ・評価：1〜5の星（整数）。同じ接続元は1つの投稿に1つ（つけ直すと置きかわる）。posts.rating_counts に星ごとの数を持つ
--     （[1]＝星1の数 … [5]＝星5の数。平均はサイトで計算する。評価の高い順の並べ替えは作らない）
--   ・通報：同じ接続元は1つの投稿に1回まで。ちがう3人から通報されると、自動で hidden になる
--   ・コメント：public.comments に入る（1〜300文字・リンク不可）。書き込みは create_comment / delete_comment / report_comment だけ
--     消せるのは、書いたブラウザ（コメントの合言葉）と、投稿した人（投稿の合言葉）。ちがう3人から通報されると hidden
--     posts.comment_count に見えているコメントの数を持つ（トリガーで自動。Table Editor で hidden を変えても合う）
--   ・管理：Table Editor で posts / comments の行を消すか、hidden にチェックを入れて隠す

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
alter table public.posts add column if not exists like_count int not null default 0;  -- いいねの数
create index if not exists posts_like_count_idx on public.posts (like_count desc, created_at desc);
alter table public.posts add column if not exists rating_counts int[] not null default '{0,0,0,0,0}';  -- 星1〜5それぞれの数
alter table public.posts add column if not exists updated_at timestamptz;  -- 投稿した人が最後に編集した時刻（編集していなければ空）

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

create table if not exists private.post_likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  who text not null,                           -- 接続元のハッシュ
  at timestamptz not null default now(),
  primary key (post_id, who)
);
create index if not exists post_likes_who_idx on private.post_likes (who, at);
create table if not exists private.post_ratings (
  post_id uuid not null references public.posts (id) on delete cascade,
  who text not null,                           -- 接続元のハッシュ
  stars smallint not null check (stars between 1 and 5),
  at timestamptz not null default now(),
  primary key (post_id, who)
);
create index if not exists post_ratings_who_idx on private.post_ratings (who, at);
create table if not exists private.post_reports (
  post_id uuid not null references public.posts (id) on delete cascade,
  who text not null,                           -- 接続元のハッシュ
  at timestamptz not null default now(),
  reason text not null,                        -- 通報の理由
  primary key (post_id, who)
);
create index if not exists post_reports_who_idx on private.post_reports (who, at);
create table if not exists private.post_edits (
  post_id uuid not null references public.posts (id) on delete cascade,
  at timestamptz not null default now()        -- 編集した時刻（回数の制限に使う。1日で消す）
);
create index if not exists post_edits_post_idx on private.post_edits (post_id, at);
create index if not exists post_edits_at_idx on private.post_edits (at);

alter table private.post_keys enable row level security;
alter table private.post_log enable row level security;
alter table private.config enable row level security;
alter table private.post_likes enable row level security;
alter table private.post_ratings enable row level security;
alter table private.post_reports enable row level security;
alter table private.post_edits enable row level security;
revoke all on all tables in schema private from public, anon, authenticated;

-- 接続元のハッシュ（IPアドレスそのものは残さない）。Cloudflare が付ける cf-connecting-ip を優先する
create or replace function private.client_who()
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_headers json := nullif(current_setting('request.headers', true), '')::json;
  v_ip text;
begin
  v_ip := coalesce(v_headers ->> 'cf-connecting-ip', btrim(split_part(v_headers ->> 'x-forwarded-for', ',', 1)), '');
  return (select encode(extensions.digest(v_ip || ':' || c.salt, 'sha256'), 'hex') from private.config c where c.id = 1);
end;
$$;
revoke all on function private.client_who() from public, anon, authenticated;

-- ============================================================
-- パーティのデータを確かめて、絞り込み用の値を取り出す（create_post と update_post で同じ決まりを使う）
-- ============================================================
create or replace function private.parse_party(
  p_party jsonb,
  p_formations text[],
  out o_name text,
  out o_genre text,
  out o_author text,
  out o_ids int[],
  out o_forms text[]
)
language plpgsql
set search_path = ''
as $$
begin
  o_forms := coalesce(p_formations, '{}');
  if p_party is null or jsonb_typeof(p_party) <> 'object' then
    raise exception 'パーティのデータの形が正しくありません' using errcode = '22023';
  end if;
  if octet_length(p_party::text) > 16000 then
    raise exception 'パーティのデータが大きすぎます（メモを短くしてください）' using errcode = '22023';
  end if;

  o_name := btrim(coalesce(p_party ->> 'n', ''));
  o_genre := btrim(coalesce(p_party ->> 'g', ''));
  o_author := btrim(coalesce(p_party ->> 'a', ''));
  if char_length(o_name) < 1 or char_length(o_name) > 60 then
    raise exception 'パーティ名は1〜60文字にしてください' using errcode = '22023';
  end if;
  if char_length(o_genre) > 30 or char_length(o_author) > 30 then
    raise exception 'ジャンルと作った人は30文字までにしてください' using errcode = '22023';
  end if;

  if jsonb_typeof(p_party -> 'm') is distinct from 'array' or jsonb_array_length(p_party -> 'm') <> 6 then
    raise exception 'パーティは6枠で送ってください' using errcode = '22023';
  end if;
  select coalesce(array_agg((e ->> 0)::int order by o), '{}')
    into o_ids
    from jsonb_array_elements(p_party -> 'm') with ordinality as t (e, o)
   where jsonb_typeof(e) = 'array'
     and jsonb_typeof(e -> 0) = 'number';
  if cardinality(o_ids) < 1 then
    raise exception '妖怪を1体以上入れてください' using errcode = '22023';
  end if;

  if cardinality(o_forms) > 2 or exists (
    select 1 from unnest(o_forms) as f
     where f is null
        or f !~ '^(真・)?(イサマシ|フシギ|ゴーケツ|プリチー|ポカポカ|ウスラカゲ|ブキミー|ニョロロン)の陣$'
  ) then
    raise exception '陣のデータが正しくありません' using errcode = '22023';
  end if;
end;
$$;
revoke all on function private.parse_party(jsonb, text[]) from public, anon, authenticated;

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
  v_forms text[];
  v_who text := private.client_who();
  v_id uuid;
begin
  select q.o_name, q.o_genre, q.o_author, q.o_ids, q.o_forms
    into v_name, v_genre, v_author, v_ids, v_forms
    from private.parse_party(p_party, p_formations) as q;

  if p_delete_key is null or char_length(p_delete_key) < 6 or char_length(p_delete_key) > 64 then
    raise exception '削除用の合言葉は6〜64文字にしてください' using errcode = '22023';
  end if;

  -- 連投の制限：同じ人（IPのハッシュ）は10分に3件・1日に20件まで。全体で1時間に300件まで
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

-- ============================================================
-- 自分の投稿を編集する（合言葉＝投稿したブラウザが覚えている鍵が合えば、中身を置きかえる）
--   いいね・星の評価・コメント・投稿した日時はそのまま。updated_at に編集した時刻を入れる
--   通報で非表示（hidden）になった投稿は編集できない。1つの投稿につき1日20回まで、全体で1時間600回まで
-- 返り値：編集した時刻
-- ============================================================
create or replace function public.update_post(p_id uuid, p_delete_key text, p_party jsonb, p_formations text[])
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hidden boolean;
  v_hash text;
  v_name text;
  v_genre text;
  v_author text;
  v_ids int[];
  v_forms text[];
  v_at timestamptz := now();
begin
  select p.hidden into v_hidden from public.posts p where p.id = p_id for update;
  if not found then
    raise exception 'この投稿は見つかりませんでした（削除されたのかもしれません）' using errcode = 'P0001';
  end if;
  select k.key_hash into v_hash from private.post_keys k where k.post_id = p_id;
  if p_delete_key is null or v_hash is null or extensions.crypt(p_delete_key, v_hash) <> v_hash then
    raise exception 'この投稿を編集できるのは、投稿したブラウザだけです' using errcode = 'P0001';
  end if;
  if v_hidden then
    raise exception 'この投稿は非表示になっているため、編集できません' using errcode = 'P0001';
  end if;

  select q.o_name, q.o_genre, q.o_author, q.o_ids, q.o_forms
    into v_name, v_genre, v_author, v_ids, v_forms
    from private.parse_party(p_party, p_formations) as q;

  delete from private.post_edits where at < now() - interval '1 day';
  if (select count(*) from private.post_edits e where e.post_id = p_id) >= 20 then
    raise exception 'この投稿は今日たくさん編集されました。明日また編集してください' using errcode = 'P0001';
  end if;
  if (select count(*) from private.post_edits e where e.at > now() - interval '1 hour') >= 600 then
    raise exception 'いま編集が混み合っています。しばらく待ってから試してください' using errcode = 'P0001';
  end if;

  update public.posts p
     set name = v_name, genre = v_genre, author = v_author, yokai_ids = v_ids, formations = v_forms,
         party = p_party, updated_at = v_at
   where p.id = p_id;
  insert into private.post_edits (post_id, at) values (p_id, v_at);
  return v_at;
end;
$$;

-- ============================================================
-- いいね（返り値：いいねの数）
--   同じ接続元は1つの投稿に1回まで。1時間に100件まで
-- ============================================================
create or replace function public.like_post(p_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_who text := private.client_who();
  v_n int;
  v_count int;
begin
  if not exists (select 1 from public.posts p where p.id = p_id and not p.hidden) then
    raise exception 'この投稿は見つかりませんでした（削除されたのかもしれません）' using errcode = 'P0001';
  end if;
  if (select count(*) from private.post_likes l where l.who = v_who and l.at > now() - interval '1 hour') >= 100 then
    raise exception 'いいねが続いています。しばらく待ってからにしてください' using errcode = 'P0001';
  end if;
  insert into private.post_likes (post_id, who) values (p_id, v_who) on conflict do nothing;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    update public.posts p set like_count = p.like_count + 1 where p.id = p_id returning p.like_count into v_count;
  else
    select p.like_count into v_count from public.posts p where p.id = p_id;
  end if;
  return v_count;
end;
$$;

-- いいねを取り消す（返り値：いいねの数）
create or replace function public.unlike_post(p_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_who text := private.client_who();
  v_n int;
  v_count int;
begin
  delete from private.post_likes l where l.post_id = p_id and l.who = v_who;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    update public.posts p set like_count = greatest(0, p.like_count - 1) where p.id = p_id returning p.like_count into v_count;
  else
    select p.like_count into v_count from public.posts p where p.id = p_id;
  end if;
  return coalesce(v_count, 0);
end;
$$;

-- ============================================================
-- 星の評価（返り値：星1〜5それぞれの数）
--   星は1〜5の整数。同じ接続元は1つの投稿に1つで、つけ直すと置きかわる。1時間に100件まで
-- ============================================================
create or replace function public.rate_post(p_id uuid, p_stars int)
returns int[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_who text := private.client_who();
  v_counts int[];
  v_old smallint;
begin
  if p_stars is null or p_stars < 1 or p_stars > 5 then
    raise exception '評価は星1〜5で選んでください' using errcode = '22023';
  end if;
  -- 同じ投稿への評価が同時に来ても数がずれないよう、投稿の行を押さえてから数える
  select p.rating_counts into v_counts from public.posts p where p.id = p_id and not p.hidden for update;
  if not found then
    raise exception 'この投稿は見つかりませんでした（削除されたのかもしれません）' using errcode = 'P0001';
  end if;
  if (select count(*) from private.post_ratings r where r.who = v_who and r.at > now() - interval '1 hour') >= 100 then
    raise exception '評価が続いています。しばらく待ってからにしてください' using errcode = 'P0001';
  end if;
  select r.stars into v_old from private.post_ratings r where r.post_id = p_id and r.who = v_who;
  if v_old = p_stars then
    return v_counts;
  end if;
  if v_old is null then
    insert into private.post_ratings (post_id, who, stars) values (p_id, v_who, p_stars);
  else
    update private.post_ratings r set stars = p_stars, at = now() where r.post_id = p_id and r.who = v_who;
    v_counts[v_old] := greatest(0, v_counts[v_old] - 1);
  end if;
  v_counts[p_stars] := v_counts[p_stars] + 1;
  update public.posts p set rating_counts = v_counts where p.id = p_id;
  return v_counts;
end;
$$;

-- 評価を取り消す（返り値：星1〜5それぞれの数）
create or replace function public.unrate_post(p_id uuid)
returns int[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_who text := private.client_who();
  v_counts int[];
  v_old smallint;
begin
  select p.rating_counts into v_counts from public.posts p where p.id = p_id for update;
  if not found then
    return '{0,0,0,0,0}';
  end if;
  delete from private.post_ratings r where r.post_id = p_id and r.who = v_who returning r.stars into v_old;
  if v_old is not null then
    v_counts[v_old] := greatest(0, v_counts[v_old] - 1);
    update public.posts p set rating_counts = v_counts where p.id = p_id;
  end if;
  return v_counts;
end;
$$;

-- ============================================================
-- 通報（返り値：新しく受け付けたら true、同じ接続元からの2回目なら false）
--   理由は1〜300文字。1日に20件まで。ちがう3人から通報されたら、自動で hidden にする
-- ============================================================
create or replace function public.report_post(p_id uuid, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_who text := private.client_who();
  v_reason text := btrim(coalesce(p_reason, ''));
  v_n int;
begin
  if char_length(v_reason) < 1 or char_length(v_reason) > 300 then
    raise exception '通報の理由は1〜300文字にしてください' using errcode = '22023';
  end if;
  if not exists (select 1 from public.posts p where p.id = p_id) then
    raise exception 'この投稿は見つかりませんでした（削除されたのかもしれません）' using errcode = 'P0001';
  end if;
  if (select count(*) from private.post_reports r where r.who = v_who and r.at > now() - interval '1 day') >= 20 then
    raise exception '通報が続いています。しばらく待ってからにしてください' using errcode = 'P0001';
  end if;
  insert into private.post_reports (post_id, who, reason) values (p_id, v_who, v_reason) on conflict do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    return false;
  end if;
  if (select count(*) from private.post_reports r where r.post_id = p_id) >= 3 then
    update public.posts p set hidden = true where p.id = p_id;
  end if;
  return true;
end;
$$;

-- ============================================================
-- 確認用：接続元の情報がどの見出しで届いているか（IPアドレスそのものは返さない）
-- ============================================================
create or replace function public.debug_ip_source()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  h json := nullif(current_setting('request.headers', true), '')::json;
  xff text[] := string_to_array(h ->> 'x-forwarded-for', ',');
begin
  return format('cf-connecting-ip:%s / x-forwarded-for:%s件 / 先頭がcfと同じ:%s',
    case when h ->> 'cf-connecting-ip' is null then 'なし' else 'あり' end,
    coalesce(array_length(xff, 1), 0),
    case when h ->> 'cf-connecting-ip' is null or xff is null then '―'
         when btrim(xff[1]) = h ->> 'cf-connecting-ip' then 'はい' else 'いいえ' end);
end;
$$;

-- ============================================================
-- コメント
--   本文は1〜300文字・改行9回まで・リンク（URL）は書けない。名前は30文字まで
--   同じ人は10分に5件・1日に50件まで。全体で1時間に200件まで。1つの投稿に100件まで
-- ============================================================
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  author text not null default '',             -- 書いた人（空なら名無し）
  body text not null,                          -- 本文
  hidden boolean not null default false        -- 管理用：true にすると見えなくなる
);
create index if not exists comments_post_idx on public.comments (post_id, created_at desc);
alter table public.posts add column if not exists comment_count int not null default 0;  -- 見えているコメントの数

alter table public.comments enable row level security;
drop policy if exists "comments_read" on public.comments;
create policy "comments_read" on public.comments for select to anon, authenticated
  using (not hidden and exists (select 1 from public.posts p where p.id = post_id and not p.hidden));
revoke all on table public.comments from anon, authenticated;
grant select on table public.comments to anon, authenticated;

create table if not exists private.comment_keys (
  comment_id uuid primary key references public.comments (id) on delete cascade,
  who text not null,                           -- 書いた接続元のハッシュ（同じ人の荒らしをまとめて隠すため）
  key_hash text not null                       -- 削除用の合言葉（bcrypt のハッシュ）
);
create index if not exists comment_keys_who_idx on private.comment_keys (who);
create table if not exists private.comment_log (
  at timestamptz not null default now(),
  who text not null
);
create index if not exists comment_log_at_idx on private.comment_log (at);
create index if not exists comment_log_who_idx on private.comment_log (who, at);
create table if not exists private.comment_reports (
  comment_id uuid not null references public.comments (id) on delete cascade,
  who text not null,
  at timestamptz not null default now(),
  reason text not null,
  primary key (comment_id, who)
);
create index if not exists comment_reports_who_idx on private.comment_reports (who, at);
alter table private.comment_keys enable row level security;
alter table private.comment_log enable row level security;
alter table private.comment_reports enable row level security;
revoke all on table private.comment_keys, private.comment_log, private.comment_reports from public, anon, authenticated;

-- 見えているコメントの数を posts.comment_count に合わせる（書き込み・削除・hidden の切りかえのたび）
create or replace function private.comment_count_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_d int;
  v_post uuid;
begin
  if tg_op = 'INSERT' then
    v_d := case when new.hidden then 0 else 1 end;
    v_post := new.post_id;
  elsif tg_op = 'DELETE' then
    v_d := case when old.hidden then 0 else -1 end;
    v_post := old.post_id;
  else
    v_d := (case when new.hidden then 0 else 1 end) - (case when old.hidden then 0 else 1 end);
    v_post := new.post_id;
  end if;
  if v_d <> 0 then
    update public.posts p set comment_count = greatest(0, p.comment_count + v_d) where p.id = v_post;
  end if;
  return null;
end;
$$;
revoke all on function private.comment_count_sync() from public, anon, authenticated;
create or replace trigger comments_count_sync
  after insert or delete or update of hidden on public.comments
  for each row execute function private.comment_count_sync();

-- コメントを書く（返り値：書いたコメント）
create or replace function public.create_comment(p_post_id uuid, p_author text, p_body text, p_delete_key text)
returns public.comments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_who text := private.client_who();
  v_author text := btrim(coalesce(p_author, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_count int;
  v_row public.comments;
begin
  if char_length(v_body) < 1 or char_length(v_body) > 300 then
    raise exception 'コメントは1〜300文字にしてください' using errcode = '22023';
  end if;
  if char_length(v_author) > 30 then
    raise exception '名前は30文字までにしてください' using errcode = '22023';
  end if;
  if array_length(string_to_array(v_body, E'\n'), 1) > 10 then
    raise exception '改行は9回までにしてください' using errcode = '22023';
  end if;
  if v_body ~* '(https?://|www\.|[a-z0-9-]+\.[a-z]{2,}/)' or v_author ~* '(https?://|www\.|[a-z0-9-]+\.[a-z]{2,}/)' then
    raise exception 'コメントにリンク（URL）は書けません' using errcode = '22023';
  end if;
  if p_delete_key is null or char_length(p_delete_key) < 6 or char_length(p_delete_key) > 64 then
    raise exception '削除用の合言葉は6〜64文字にしてください' using errcode = '22023';
  end if;
  select p.comment_count into v_count from public.posts p where p.id = p_post_id and not p.hidden;
  if not found then
    raise exception 'この投稿は見つかりませんでした（削除されたのかもしれません）' using errcode = 'P0001';
  end if;
  if v_count >= 100 then
    raise exception 'この投稿へのコメントは100件までです' using errcode = 'P0001';
  end if;

  delete from private.comment_log where at < now() - interval '1 day';
  if (select count(*) from private.comment_log l where l.who = v_who and l.at > now() - interval '10 minutes') >= 5
     or (select count(*) from private.comment_log l where l.who = v_who) >= 50 then
    raise exception 'コメントが続いています。しばらく待ってから書いてください' using errcode = 'P0001';
  end if;
  if (select count(*) from private.comment_log l where l.at > now() - interval '1 hour') >= 200 then
    raise exception 'いまコメントが混み合っています。しばらく待ってから書いてください' using errcode = 'P0001';
  end if;

  insert into public.comments (post_id, author, body) values (p_post_id, v_author, v_body) returning * into v_row;
  insert into private.comment_keys (comment_id, who, key_hash)
  values (v_row.id, v_who, extensions.crypt(p_delete_key, extensions.gen_salt('bf', 8)));
  insert into private.comment_log (who) values (v_who);
  return v_row;
end;
$$;

-- コメントを消す（コメントの合言葉か、投稿の合言葉が合えば消して true）
create or replace function public.delete_comment(p_id uuid, p_delete_key text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_post uuid;
  v_post_hash text;
begin
  if p_id is null or p_delete_key is null then
    return false;
  end if;
  select k.key_hash, c.post_id into v_hash, v_post
    from private.comment_keys k join public.comments c on c.id = k.comment_id
    where k.comment_id = p_id;
  if v_post is null then
    return false;
  end if;
  select pk.key_hash into v_post_hash from private.post_keys pk where pk.post_id = v_post;
  if extensions.crypt(p_delete_key, v_hash) = v_hash
     or (v_post_hash is not null and extensions.crypt(p_delete_key, v_post_hash) = v_post_hash) then
    delete from public.comments c where c.id = p_id;
    return true;
  end if;
  return false;
end;
$$;

-- コメントを通報する（返り値：新しく受け付けたら true）。1日に20件まで。ちがう3人で hidden
create or replace function public.report_comment(p_id uuid, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_who text := private.client_who();
  v_reason text := btrim(coalesce(p_reason, ''));
  v_n int;
begin
  if char_length(v_reason) < 1 or char_length(v_reason) > 300 then
    raise exception '通報の理由は1〜300文字にしてください' using errcode = '22023';
  end if;
  if not exists (select 1 from public.comments c where c.id = p_id) then
    raise exception 'このコメントは見つかりませんでした（削除されたのかもしれません）' using errcode = 'P0001';
  end if;
  if (select count(*) from private.comment_reports r where r.who = v_who and r.at > now() - interval '1 day') >= 20 then
    raise exception '通報が続いています。しばらく待ってからにしてください' using errcode = 'P0001';
  end if;
  insert into private.comment_reports (comment_id, who, reason) values (p_id, v_who, v_reason) on conflict do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    return false;
  end if;
  if (select count(*) from private.comment_reports r where r.comment_id = p_id) >= 3 then
    update public.comments c set hidden = true where c.id = p_id;
  end if;
  return true;
end;
$$;

revoke all on function public.create_post(jsonb, text[], text) from public, anon, authenticated;
revoke all on function public.delete_post(uuid, text) from public, anon, authenticated;
grant execute on function public.create_post(jsonb, text[], text) to anon, authenticated;
grant execute on function public.delete_post(uuid, text) to anon, authenticated;
revoke all on function public.update_post(uuid, text, jsonb, text[]) from public, anon, authenticated;
grant execute on function public.update_post(uuid, text, jsonb, text[]) to anon, authenticated;
revoke all on function public.like_post(uuid) from public, anon, authenticated;
revoke all on function public.unlike_post(uuid) from public, anon, authenticated;
revoke all on function public.rate_post(uuid, int) from public, anon, authenticated;
revoke all on function public.unrate_post(uuid) from public, anon, authenticated;
revoke all on function public.report_post(uuid, text) from public, anon, authenticated;
revoke all on function public.debug_ip_source() from public, anon, authenticated;
grant execute on function public.like_post(uuid) to anon, authenticated;
grant execute on function public.unlike_post(uuid) to anon, authenticated;
grant execute on function public.rate_post(uuid, int) to anon, authenticated;
grant execute on function public.unrate_post(uuid) to anon, authenticated;
grant execute on function public.report_post(uuid, text) to anon, authenticated;
grant execute on function public.debug_ip_source() to anon, authenticated;
revoke all on function public.create_comment(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.delete_comment(uuid, text) from public, anon, authenticated;
revoke all on function public.report_comment(uuid, text) from public, anon, authenticated;
grant execute on function public.create_comment(uuid, text, text, text) to anon, authenticated;
grant execute on function public.delete_comment(uuid, text) to anon, authenticated;
grant execute on function public.report_comment(uuid, text) to anon, authenticated;

-- サイトから見える形を、すぐ新しくする
notify pgrst, 'reload schema';
