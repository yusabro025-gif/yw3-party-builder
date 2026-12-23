import type { Member, MyNyanCustom, Party } from "../types";
import { fitEquips, yokaiById } from "./data";
import { noPositions, sanitizePositions } from "./position";
import { AGE_RANK_MAX, CLUB_MAX_TOTAL, IV_MAX, LEVEL_MAX, clubFromBonus } from "./stats";

export const MEMBER_COUNT = 6;
export const DEFAULT_LEVEL = 60;

export const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2);

export function newMember(): Member {
  return { yokaiId: null, level: DEFAULT_LEVEL, ageRank: 0, iv: null, club: [0, 0, 0, 0], equips: [""], note: "" };
}

export function newParty(name = "新しいパーティ"): Party {
  const now = Date.now();
  return {
    id: newId(),
    name,
    genre: "",
    author: "",
    members: Array.from({ length: MEMBER_COUNT }, newMember),
    positions: noPositions(),
    strong: "",
    weak: "",
    memo: "",
    createdAt: now,
    updatedAt: now,
  };
}

export function duplicateParty(p: Party): Party {
  const now = Date.now();
  return { ...structuredClone(p), id: newId(), name: p.name + "（コピー）", createdAt: now, updatedAt: now };
}

// ---- 外から来たデータ（共有URL・読み込んだファイル）を、安全な形に直す
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const int = (v: unknown, min: number, max: number, def: number) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
};
const ints5 = (v: unknown, min: number, max: number[] | number) =>
  [0, 1, 2, 3, 4].map((i) => int(Array.isArray(v) ? v[i] : 0, min, Array.isArray(max) ? max[i] : max, 0));

/** スポーツクラブの段階。古い形式（補正の数値 sports）なら段階に直す */
function sanitizeClub(r: Record<string, unknown>): number[] {
  if (Array.isArray(r.club)) {
    let left = CLUB_MAX_TOTAL;
    return [0, 1, 2, 3].map((i) => {
      const n = Math.min(left, int(r.club && (r.club as unknown[])[i], 0, CLUB_MAX_TOTAL, 0));
      left -= n;
      return n;
    });
  }
  if (Array.isArray(r.sports)) return clubFromBonus(ints5(r.sports, -99, 99)) ?? [0, 0, 0, 0];
  return [0, 0, 0, 0];
}

export function sanitizeMember(raw: unknown): Member {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const y = yokaiById(typeof r.yokaiId === "number" ? r.yokaiId : null);
  let iv: number[] | null = null;
  if (Array.isArray(r.iv)) {
    iv = ints5(r.iv, 0, IV_MAX);
    iv[0] -= iv[0] % 2;
  }
  const c = (r.custom && typeof r.custom === "object" ? r.custom : null) as Record<string, unknown> | null;
  const custom: MyNyanCustom | undefined = c
    ? {
        tribe: str(c.tribe, 20),
        style: str(c.style, 30),
        skill: str(c.skill, 40),
        technique: str(c.technique, 40),
        soultimate: str(c.soultimate, 40),
        stats: Array.isArray(c.stats) ? ints5(c.stats, 0, 9999) : null,
      }
    : undefined;
  const m: Member = {
    yokaiId: y ? y.id : null,
    level: int(r.level, 1, LEVEL_MAX, DEFAULT_LEVEL),
    ageRank: int(r.ageRank, 0, AGE_RANK_MAX, 0),
    iv,
    club: sanitizeClub(r),
    equips: Array.isArray(r.equips) ? r.equips.slice(0, 4).map((e) => str(e, 40)) : [""],
    custom,
    note: str(r.note, 200),
  };
  return fitEquips(m, y);
}

export function sanitizeParty(raw: unknown, keepId = false): Party {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const members = Array.isArray(r.members) ? r.members : [];
  const now = Date.now();
  return {
    id: keepId && typeof r.id === "string" && r.id.length <= 64 ? r.id : newId(),
    name: str(r.name, 60) || "名前のないパーティ",
    genre: str(r.genre, 30),
    author: str(r.author, 30),
    members: Array.from({ length: MEMBER_COUNT }, (_, i) => sanitizeMember(members[i])),
    positions: sanitizePositions(r.positions),
    strong: str(r.strong, 500),
    weak: str(r.weak, 500),
    memo: str(r.memo, 2000),
    createdAt: int(r.createdAt, 0, 8.64e15, now),
    updatedAt: int(r.updatedAt, 0, 8.64e15, now),
  };
}
