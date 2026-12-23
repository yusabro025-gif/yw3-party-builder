// 共有URL：パーティの中身を圧縮して URL の # 以降に入れる（サーバー不要）。
// 将来、投稿データベースを足すときも、この compact 形式をそのまま送れる。
import type { Party } from "../types";
import { sanitizeParty } from "./party";
import { hasPositions } from "./position";

interface Compact {
  v: 1 | 2; // 1: スポクラを補正の数値で持つ（初期の形）、2: 段階で持つ
  n: string; // 名前
  g: string; // ジャンル
  a: string; // 作者
  m: unknown[][]; // メンバー
  i?: (number | null)[]; // メイン3体の初期位置（1〜9）。1体も決めていなければ付けない
  s: string; // 得意
  w: string; // 苦手
  o: string; // メモ
}

export function toCompact(p: Party): Compact {
  return {
    v: 2,
    n: p.name,
    g: p.genre,
    a: p.author,
    m: p.members.map((m) => [
      m.yokaiId,
      m.level,
      m.ageRank,
      m.iv,
      m.club,
      m.equips,
      m.custom ? [m.custom.skill, m.custom.technique, m.custom.soultimate, m.custom.tribe, m.custom.style, m.custom.stats] : null,
      m.note,
    ]),
    ...(hasPositions(p.positions) ? { i: p.positions } : {}),
    s: p.strong,
    w: p.weak,
    o: p.memo,
  };
}

export function fromCompact(c: unknown): Party {
  const r = (c && typeof c === "object" ? c : {}) as Partial<Compact>;
  const members = (Array.isArray(r.m) ? r.m : []).map((x) => {
    const a = Array.isArray(x) ? x : [];
    const cu = Array.isArray(a[6]) ? a[6] : null;
    return {
      yokaiId: a[0],
      level: a[1],
      ageRank: a[2],
      iv: a[3],
      ...(r.v === 1 ? { sports: a[4] } : { club: a[4] }),
      equips: a[5],
      custom: cu ? { skill: cu[0], technique: cu[1], soultimate: cu[2], tribe: cu[3], style: cu[4], stats: cu[5] } : undefined,
      note: a[7],
    };
  });
  return sanitizeParty({ name: r.n, genre: r.g, author: r.a, members, positions: r.i, strong: r.s, weak: r.w, memo: r.o });
}

const toB64Url = (bytes: Uint8Array) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64Url = (s: string) => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encodeParty(p: Party): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(toCompact(p)));
  return toB64Url(await pipe(json, new CompressionStream("deflate-raw")));
}

export async function decodeParty(code: string): Promise<Party> {
  if (code.length > 20000) throw new Error("共有コードが長すぎます");
  const bytes = await pipe(fromB64Url(code), new DecompressionStream("deflate-raw"));
  if (bytes.length > 200000) throw new Error("共有コードが大きすぎます");
  return fromCompact(JSON.parse(new TextDecoder().decode(bytes)));
}

export async function shareUrl(p: Party): Promise<string> {
  const base = location.href.split("#")[0];
  return `${base}#p=${await encodeParty(p)}`;
}

export function codeFromHash(hash = location.hash): string | null {
  const m = /^#p=([A-Za-z0-9_-]+)$/.exec(hash);
  return m ? m[1] : null;
}
