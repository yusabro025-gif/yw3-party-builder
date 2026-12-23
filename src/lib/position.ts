// メイン3体の初期位置。3×3 の盤面を、左上から右へ ①〜⑨ で数える（番号の振り方はゆうさぶろうさんの画像のとおり）
export const MAIN_COUNT = 3;
export const POSITION_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/** メイン1〜3の位置（1〜9）。決めていなければ null */
export type Positions = (number | null)[];

export const noPositions = (): Positions => Array.from({ length: MAIN_COUNT }, () => null);

export const posMark = (n: number | null | undefined) => (n ? "①②③④⑤⑥⑦⑧⑨"[n - 1] : "");

export const hasPositions = (ps: Positions) => ps.some((n) => n != null);

/** 外から来た値を安全な形に直す。1〜9 でないもの・同じ番号の2体目は「未設定」にする */
export function sanitizePositions(raw: unknown): Positions {
  const seen = new Set<number>();
  return noPositions().map((_, i) => {
    const n: unknown = Array.isArray(raw) ? raw[i] : null;
    if (typeof n !== "number" || !POSITION_NUMBERS.includes(n) || seen.has(n)) return null;
    seen.add(n);
    return n;
  });
}

/** メイン main の位置を pos にする（null で外す）。そこにほかのメインがいたら、位置を入れ替える */
export function setPosition(ps: Positions, main: number, pos: number | null): Positions {
  const other = pos == null ? -1 : ps.findIndex((n, i) => i !== main && n === pos);
  return ps.map((n, i) => (i === main ? pos : i === other ? ps[main] : n));
}

/** 6枠の a と b を入れ替えたときの位置。メインどうしなら位置も一緒に動かす（妖怪のいるマスは変わらない） */
export function swapPositions(ps: Positions, a: number, b: number): Positions {
  if (a >= MAIN_COUNT || b >= MAIN_COUNT) return ps;
  const next = [...ps];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}
