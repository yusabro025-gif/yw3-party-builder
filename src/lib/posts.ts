// 「みんなのパーティ」：Supabase の Data API（PostgREST）を直接呼ぶ。
// 書き込みは create_post / delete_post の2つの関数だけ（supabase/schema.sql）。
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
  /** 共有URLと同じ形（fromCompact で読む） */
  party: unknown;
}

export class PostError extends Error {}

const COLUMNS = "id,created_at,name,genre,author,yokai_ids,formations,party";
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
}

export async function listPosts(f: PostFilter, offset = 0): Promise<{ rows: PostRow[]; more: boolean }> {
  const q = new URLSearchParams({ select: COLUMNS, order: "created_at.desc", limit: String(PAGE_SIZE + 1), offset: String(offset) });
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

export async function deletePost(id: string, deleteKey: string): Promise<boolean> {
  const ok = await call("rpc/delete_post", { method: "POST", body: JSON.stringify({ p_id: id, p_delete_key: deleteKey }) });
  return ok === true;
}

/** 削除用の合言葉を作る（まぎらわしい文字は使わない） */
export function randomKey(len = 8): string {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  const buf = crypto.getRandomValues(new Uint32Array(len));
  return Array.from(buf, (n) => chars[n % chars.length]).join("");
}

// ---- このブラウザで投稿したもの（削除用の合言葉を覚えておく）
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

export function postDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}
