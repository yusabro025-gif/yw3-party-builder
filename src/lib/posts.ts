// 「みんなのパーティ」：Supabase の Data API（PostgREST）を直接呼ぶ。
// 書き込みは create_post / update_post / delete_post / like_post / unlike_post / rate_post / unrate_post / report_post
// / create_comment / delete_comment / report_comment の関数だけ（supabase/schema.sql）。
import type { Party } from "../types";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "../config";
import { toCompact } from "./share";
import { activeFormations } from "./formation";

export interface PostRow {
  id: string;
  created_at: string;
  name: string;
  genre: string;
  author: string;
  yokai_ids: number[];
  formations: string[];
  /** いいねの数 */
  like_count: number;
  /** 星の評価の内訳：[星1の数, 星2の数, 星3の数, 星4の数, 星5の数]（いいねとは別） */
  rating_counts: number[];
  /** 見えているコメントの数 */
  comment_count: number;
  /** 投稿した人が最後に編集した時刻（編集していなければ null） */
  updated_at: string | null;
  /** 共有URLと同じ形（fromCompact で読む） */
  party: unknown;
}

export class PostError extends Error {}

const COLUMNS = "id,created_at,name,genre,author,yokai_ids,formations,like_count,rating_counts,comment_count,updated_at,party";
export const PAGE_SIZE = 24;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isPostId = (s: string) => UUID.test(s);

async function call(path: string, init: RequestInit = {}): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json", ...init.headers },
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new PostError("投稿のサーバーにつながりませんでした。時間をおいて、もう一度試してください");
  }
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    const err = (body && typeof body === "object" ? body : {}) as { code?: string; message?: string };
    if (err.code === "PGRST205" || err.code === "PGRST202") throw new PostError("投稿の準備がまだできていません（管理者の設定待ち）");
    // create_post / delete_post が出す、日本語の断りのメッセージ
    if ((err.code === "P0001" || err.code === "22023") && err.message) throw new PostError(err.message);
    throw new PostError("投稿のサーバーでエラーが起きました。時間をおいて、もう一度試してください");
  }
  return body;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
function toRow(v: unknown): PostRow | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  if (typeof r.id !== "string") return null;
  return {
    id: r.id,
    created_at: str(r.created_at),
    name: str(r.name),
    genre: str(r.genre),
    author: str(r.author),
    yokai_ids: Array.isArray(r.yokai_ids) ? r.yokai_ids.filter((x): x is number => typeof x === "number") : [],
    formations: Array.isArray(r.formations) ? r.formations.filter((x): x is string => typeof x === "string") : [],
    like_count: typeof r.like_count === "number" ? r.like_count : 0,
    rating_counts: toCounts(r.rating_counts),
    comment_count: typeof r.comment_count === "number" ? r.comment_count : 0,
    updated_at: typeof r.updated_at === "string" && r.updated_at ? r.updated_at : null,
    party: r.party,
  };
}
const toRows = (v: unknown) => (Array.isArray(v) ? v.map(toRow).filter((r): r is PostRow => r !== null) : []);

export interface PostFilter {
  genre?: string;
  yokaiId?: number | null;
  /** この種族の陣（ふつう・真のどちらでも） */
  tribe?: string;
  /** 自分の投稿だけ */
  ids?: string[];
  /** 並び順：新しい順（ふつう）か、いいねが多い順 */
  sort?: "new" | "popular";
}

export async function listPosts(f: PostFilter, offset = 0): Promise<{ rows: PostRow[]; more: boolean }> {
  const order = f.sort === "popular" ? "like_count.desc,created_at.desc" : "created_at.desc";
  const q = new URLSearchParams({ select: COLUMNS, order, limit: String(PAGE_SIZE + 1), offset: String(offset) });
  if (f.genre) q.set("genre", `eq.${f.genre}`);
  if (f.yokaiId != null) q.set("yokai_ids", `cs.{${Math.trunc(f.yokaiId)}}`);
  if (f.tribe) q.set("formations", `ov.{"${f.tribe}の陣","真・${f.tribe}の陣"}`);
  if (f.ids) {
    const ids = f.ids.filter(isPostId);
    if (!ids.length) return { rows: [], more: false };
    q.set("id", `in.(${ids.join(",")})`);
  }
  const rows = toRows(await call(`posts?${q}`));
  return { rows: rows.slice(0, PAGE_SIZE), more: rows.length > PAGE_SIZE };
}

export async function getPost(id: string): Promise<PostRow> {
  if (!isPostId(id)) throw new PostError("投稿のURLが正しくありません");
  const q = new URLSearchParams({ select: COLUMNS, id: `eq.${id}` });
  const row = toRows(await call(`posts?${q}`))[0];
  if (!row) throw new PostError("この投稿は見つかりませんでした（削除されたのかもしれません）");
  return row;
}

export async function createPost(p: Party, deleteKey: string): Promise<string> {
  const body = {
    p_party: toCompact(p),
    p_formations: activeFormations(p.members).map((f) => f.name),
    p_delete_key: deleteKey,
  };
  const id = await call("rpc/create_post", { method: "POST", body: JSON.stringify(body) });
  if (typeof id !== "string" || !isPostId(id)) throw new PostError("投稿できたか確かめられませんでした。一覧を見直してください");
  return id;
}

/** 自分の投稿を編集する（鍵が合えば中身を置きかえる）。返り値：編集した時刻 */
export async function updatePost(id: string, deleteKey: string, p: Party): Promise<string> {
  const body = {
    p_id: id,
    p_delete_key: deleteKey,
    p_party: toCompact(p),
    p_formations: activeFormations(p.members).map((f) => f.name),
  };
  const at = await call("rpc/update_post", { method: "POST", body: JSON.stringify(body) });
  if (typeof at !== "string") throw new PostError("更新できたか確かめられませんでした。投稿を開き直してください");
  return at;
}

export async function deletePost(id: string, deleteKey: string): Promise<boolean> {
  const ok = await call("rpc/delete_post", { method: "POST", body: JSON.stringify({ p_id: id, p_delete_key: deleteKey }) });
  return ok === true;
}

/** いいねする。返り値は、いいねの数 */
export async function likePost(id: string): Promise<number> {
  const n = await call("rpc/like_post", { method: "POST", body: JSON.stringify({ p_id: id }) });
  if (typeof n !== "number") throw new PostError("いいねできたか確かめられませんでした");
  return n;
}

/** いいねを取り消す。返り値は、いいねの数 */
export async function unlikePost(id: string): Promise<number> {
  const n = await call("rpc/unlike_post", { method: "POST", body: JSON.stringify({ p_id: id }) });
  if (typeof n !== "number") throw new PostError("取り消せたか確かめられませんでした");
  return n;
}

// ---- 星の評価（1〜5の整数。いいねとは別に数える。評価の高い順の並べ替えは作らない）
const toCounts = (v: unknown): number[] =>
  [0, 1, 2, 3, 4].map((i) => (Array.isArray(v) && typeof v[i] === "number" && v[i] > 0 ? Math.floor(v[i]) : 0));

/** 件数と平均（件数0なら平均は null） */
export function ratingSummary(counts: number[]): { total: number; avg: number | null } {
  const total = counts.reduce((a, b) => a + b, 0);
  const sum = counts.reduce((a, c, i) => a + c * (i + 1), 0);
  return { total, avg: total ? sum / total : null };
}

/** 平均を小数第1位まで（例 4.3）。件数0なら「―」 */
export const formatAvg = (avg: number | null) => (avg == null ? "―" : (Math.round(avg * 10) / 10).toFixed(1));

/** 星をつける（つけ直すと置きかわる）。返り値は内訳 */
export async function ratePost(id: string, stars: number): Promise<number[]> {
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new PostError("評価は星1〜5で選んでください");
  const c = await call("rpc/rate_post", { method: "POST", body: JSON.stringify({ p_id: id, p_stars: stars }) });
  if (!Array.isArray(c)) throw new PostError("評価できたか確かめられませんでした");
  return toCounts(c);
}

/** 評価を取り消す。返り値は内訳 */
export async function unratePost(id: string): Promise<number[]> {
  const c = await call("rpc/unrate_post", { method: "POST", body: JSON.stringify({ p_id: id }) });
  if (!Array.isArray(c)) throw new PostError("取り消せたか確かめられませんでした");
  return toCounts(c);
}

/** 通報する。新しく受け付けたら true、同じ接続元からの2回目なら false */
export async function reportPost(id: string, reason: string): Promise<boolean> {
  const ok = await call("rpc/report_post", { method: "POST", body: JSON.stringify({ p_id: id, p_reason: reason }) });
  return ok === true;
}

export const REPORT_REASONS = ["悪口・いやがらせ", "個人情報が書いてある", "妖怪ウォッチ3と関係ない内容・宣伝", "その他"];

/** 削除用の合言葉を作る（まぎらわしい文字は使わない） */
export function randomKey(len = 8): string {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  const buf = crypto.getRandomValues(new Uint32Array(len));
  return Array.from(buf, (n) => chars[n % chars.length]).join("");
}

// ---- このブラウザで投稿したもの（編集・削除用の鍵を覚えておく。鍵はサイトが自動で作り、画面には出さない）
const MINE_KEY = "yw3-party-builder.myposts.v1";
export interface MyPost {
  id: string;
  key: string;
  name: string;
  at: number;
}

export function loadMyPosts(): MyPost[] {
  try {
    const arr = JSON.parse(localStorage.getItem(MINE_KEY) ?? "[]");
    return Array.isArray(arr)
      ? arr.filter((x): x is MyPost => x && typeof x.id === "string" && isPostId(x.id) && typeof x.key === "string").slice(0, 300)
      : [];
  } catch {
    return [];
  }
}
function saveMyPosts(list: MyPost[]) {
  try {
    localStorage.setItem(MINE_KEY, JSON.stringify(list.slice(0, 300)));
  } catch {
    /* 保存できなくても投稿そのものは済んでいる */
  }
}
export const rememberMyPost = (p: MyPost) => saveMyPosts([p, ...loadMyPosts().filter((x) => x.id !== p.id)]);
export const forgetMyPost = (id: string) => saveMyPosts(loadMyPosts().filter((x) => x.id !== id));
export const myPostKey = (id: string) => loadMyPosts().find((x) => x.id === id)?.key;

/** 別のブラウザへ引き継ぐための鍵（投稿とコメント）。バックアップのファイルに入れる */
export interface MyKeys {
  posts: MyPost[];
  comments: Record<string, string>;
}
export const exportMyKeys = (): MyKeys => ({ posts: loadMyPosts(), comments: loadCommentKeys() });

/** ファイルの鍵を、このブラウザの鍵に足す（すでにあるものはそのまま）。返り値：新しく足した投稿の数 */
export function importMyKeys(v: unknown): number {
  if (!v || typeof v !== "object") return 0;
  const o = v as { posts?: unknown; comments?: unknown };
  const mine = loadMyPosts();
  const have = new Set(mine.map((x) => x.id));
  const add = (Array.isArray(o.posts) ? o.posts : [])
    .filter((x): x is MyPost => !!x && typeof x === "object" && typeof x.id === "string" && isPostId(x.id) && typeof x.key === "string" && x.key.length >= 6 && x.key.length <= 64)
    .filter((x) => !have.has(x.id) && (have.add(x.id), true))
    .map((x) => ({ id: x.id, key: x.key, name: typeof x.name === "string" ? x.name.slice(0, 60) : "", at: typeof x.at === "number" ? x.at : 0 }));
  if (add.length) saveMyPosts([...mine, ...add].sort((a, b) => b.at - a.at));
  if (o.comments && typeof o.comments === "object" && !Array.isArray(o.comments)) {
    const cur = loadCommentKeys();
    for (const [id, key] of Object.entries(o.comments as Record<string, unknown>)) {
      if (isPostId(id) && typeof key === "string" && key.length >= 6 && key.length <= 64 && !(id in cur)) setCommentKey(id, key);
    }
  }
  return add.length;
}

// ---- このブラウザで、いいね・通報したもの（ボタンの表示に使う）
const LIKED_KEY = "yw3-party-builder.liked.v1";
const REPORTED_KEY = "yw3-party-builder.reported.v1";
function loadIds(key: string): string[] {
  try {
    const arr = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string" && isPostId(x)).slice(0, 2000) : [];
  } catch {
    return [];
  }
}
function setId(key: string, id: string, on: boolean) {
  const rest = loadIds(key).filter((x) => x !== id);
  try {
    localStorage.setItem(key, JSON.stringify(on ? [id, ...rest].slice(0, 2000) : rest));
  } catch {
    /* 保存できなくても、サーバー側の記録は済んでいる */
  }
}
export const isLiked = (id: string) => loadIds(LIKED_KEY).includes(id);
export const setLiked = (id: string, on: boolean) => setId(LIKED_KEY, id, on);
export const isReported = (id: string) => loadIds(REPORTED_KEY).includes(id);
export const setReported = (id: string) => setId(REPORTED_KEY, id, true);

// このブラウザでつけた星（投稿ID → 1〜5）
const RATED_KEY = "yw3-party-builder.rated.v1";
function loadRated(): Record<string, number> {
  try {
    const o = JSON.parse(localStorage.getItem(RATED_KEY) ?? "{}");
    if (!o || typeof o !== "object" || Array.isArray(o)) return {};
    return Object.fromEntries(
      Object.entries(o).filter(([k, v]) => isPostId(k) && Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5),
    ) as Record<string, number>;
  } catch {
    return {};
  }
}
export const myRating = (id: string): number | null => loadRated()[id] ?? null;
export function setMyRating(id: string, stars: number | null) {
  const { [id]: _drop, ...rest } = loadRated();
  const next = stars ? { [id]: stars, ...rest } : rest;
  try {
    localStorage.setItem(RATED_KEY, JSON.stringify(Object.fromEntries(Object.entries(next).slice(0, 2000))));
  } catch {
    /* 保存できなくても、サーバー側の記録は済んでいる */
  }
}

export function postDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

// ---- コメント（public.comments）。本文は1〜300文字・改行9回まで・リンク不可（サーバーでも確かめる）
export interface CommentRow {
  id: string;
  post_id: string;
  created_at: string;
  author: string;
  body: string;
}
export const COMMENT_MAX = 300;
export const COMMENT_PAGE = 20;
const COMMENT_COLUMNS = "id,post_id,created_at,author,body";
/** サーバーと同じ「リンクに見える文字」 */
export const LINK_PATTERN = /(https?:\/\/|www\.|[a-z0-9-]+\.[a-z]{2,}\/)/i;

function toComment(v: unknown): CommentRow | null {
  const r = (Array.isArray(v) ? v[0] : v) as Record<string, unknown> | null;
  if (!r || typeof r.id !== "string" || !isPostId(r.id) || typeof r.body !== "string") return null;
  return {
    id: r.id,
    post_id: typeof r.post_id === "string" ? r.post_id : "",
    created_at: typeof r.created_at === "string" ? r.created_at : "",
    author: typeof r.author === "string" ? r.author : "",
    body: r.body,
  };
}

/** 新しい順に COMMENT_PAGE 件ずつ読む */
export async function listComments(postId: string, offset = 0): Promise<{ rows: CommentRow[]; more: boolean }> {
  const q = new URLSearchParams({
    select: COMMENT_COLUMNS,
    post_id: `eq.${postId}`,
    order: "created_at.desc",
    limit: String(COMMENT_PAGE + 1),
    offset: String(offset),
  });
  const data = await call(`comments?${q}`);
  const rows = (Array.isArray(data) ? data : []).map(toComment).filter((x): x is CommentRow => x !== null);
  return { rows: rows.slice(0, COMMENT_PAGE), more: rows.length > COMMENT_PAGE };
}

/** コメントを書く。消すための合言葉は自動で作って、このブラウザに覚えておく */
export async function createComment(postId: string, author: string, body: string): Promise<CommentRow> {
  const key = randomKey(10);
  const r = await call("rpc/create_comment", {
    method: "POST",
    body: JSON.stringify({ p_post_id: postId, p_author: author, p_body: body, p_delete_key: key }),
  });
  const row = toComment(r);
  if (!row) throw new PostError("書けたか確かめられませんでした。読み込み直して確かめてください");
  setCommentKey(row.id, key);
  return row;
}

/** コメントを消す（自分のコメントの合言葉か、投稿の合言葉） */
export async function deleteComment(id: string, key: string): Promise<boolean> {
  const ok = await call("rpc/delete_comment", { method: "POST", body: JSON.stringify({ p_id: id, p_delete_key: key }) });
  if (ok === true) setCommentKey(id, null);
  return ok === true;
}

/** コメントを通報する。新しく受け付けたら true */
export async function reportComment(id: string, reason: string): Promise<boolean> {
  const ok = await call("rpc/report_comment", { method: "POST", body: JSON.stringify({ p_id: id, p_reason: reason }) });
  return ok === true;
}

// このブラウザで書いたコメント（コメントID → 合言葉）
const MY_COMMENTS_KEY = "yw3-party-builder.mycomments.v1";
function loadCommentKeys(): Record<string, string> {
  try {
    const o = JSON.parse(localStorage.getItem(MY_COMMENTS_KEY) ?? "{}");
    if (!o || typeof o !== "object" || Array.isArray(o)) return {};
    return Object.fromEntries(Object.entries(o).filter(([k, v]) => isPostId(k) && typeof v === "string")) as Record<string, string>;
  } catch {
    return {};
  }
}
function setCommentKey(id: string, key: string | null) {
  const { [id]: _drop, ...rest } = loadCommentKeys();
  const next = key ? { [id]: key, ...rest } : rest;
  try {
    localStorage.setItem(MY_COMMENTS_KEY, JSON.stringify(Object.fromEntries(Object.entries(next).slice(0, 1000))));
  } catch {
    /* 保存できなくても、書き込みは済んでいる */
  }
}
export const myCommentKey = (id: string): string | undefined => loadCommentKeys()[id];

const REPORTED_COMMENTS_KEY = "yw3-party-builder.reportedcomments.v1";
export const isCommentReported = (id: string) => loadIds(REPORTED_COMMENTS_KEY).includes(id);
export const setCommentReported = (id: string) => setId(REPORTED_COMMENTS_KEY, id, true);

// 前に使った名前
const COMMENT_NAME_KEY = "yw3-party-builder.commentname.v1";
export function loadCommentName(): string {
  try {
    return (localStorage.getItem(COMMENT_NAME_KEY) ?? "").slice(0, 30);
  } catch {
    return "";
  }
}
export function saveCommentName(name: string) {
  try {
    localStorage.setItem(COMMENT_NAME_KEY, name.slice(0, 30));
  } catch {
    /* 覚えられなくてもかまわない */
  }
}

/** 例：2026/12/17 14:05 */
export function commentDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${postDate(iso)} ${hh}:${mm}`;
}
