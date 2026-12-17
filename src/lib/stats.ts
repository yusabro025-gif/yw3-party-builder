// 妖怪ウォッチ3 のステータス計算。
// 種族値と計算式は togenyan さんの「個体値チェッカー」（MIT License, Copyright 2016-2017 togenyan）による。
// ゲームと同じく単精度の浮動小数点で計算し、最後に一度だけ切り捨てる。

export const STAT_NAMES = ["HP", "ちから", "ようりょく", "まもり", "すばやさ"] as const;
export const IV_TOTAL = 40; // HP/2 + ちから + ようりょく + まもり + すばやさ = 40
export const IV_MAX = [80, 40, 40, 40, 40];
export const IV_STEP = [2, 1, 1, 1, 1]; // HPの個体値は2ずつ
/** 平均的な個体値。ゲームは40ポイントを5つのステータスに同じ確率で1つずつ振る（HPは1ポイントで2）ので、平均は HP16・ほか8 */
export const IV_AVERAGE = [16, 8, 8, 8, 8];
export const AGE_RANK_MAX = 5;
export const LEVEL_MAX = 99;

// スポーツクラブ：1段階で、選んだステータスが＋5、決まったほかの1つが−2。HPは上げられない。基本は合計5段階
/** 段階を上げられるステータス（STAT_NAMES の番号）：ちから・ようりょく・まもり・すばやさ */
export const CLUB_STATS = [1, 2, 3, 4] as const;
/** 上げたステータス → −2 になるステータス（ちから→まもり、ようりょく→すばやさ、まもり→すばやさ、すばやさ→まもり） */
export const CLUB_DOWN: Record<number, number> = { 1: 3, 2: 4, 3: 4, 4: 3 };
export const CLUB_PLUS = 5;
export const CLUB_MINUS = 2;
export const CLUB_MAX_TOTAL = 5;

/** スポーツクラブの段階（ちから・ようりょく・まもり・すばやさ）から、5つのステータスの補正を出す */
export function clubBonus(club: number[]): number[] {
  const b = [0, 0, 0, 0, 0];
  CLUB_STATS.forEach((s, i) => {
    const n = club[i] ?? 0;
    b[s] += CLUB_PLUS * n;
    b[CLUB_DOWN[s]] -= CLUB_MINUS * n;
  });
  return b;
}

/** 補正の数値から段階を求める（古い形式の保存データ用）。合わなければ null */
export function clubFromBonus(bonus: number[]): number[] | null {
  const want = [0, 1, 2, 3, 4].map((i) => bonus[i] ?? 0);
  for (let a = 0; a <= CLUB_MAX_TOTAL; a++)
    for (let b = 0; a + b <= CLUB_MAX_TOTAL; b++)
      for (let c = 0; a + b + c <= CLUB_MAX_TOTAL; c++)
        for (let d = 0; a + b + c + d <= CLUB_MAX_TOTAL; d++) {
          const got = clubBonus([a, b, c, d]);
          if (got.every((v, i) => v === want[i])) return [a, b, c, d];
        }
  return null;
}

/** メンバーの設定から、計算に使う入力を作る */
export function statInput(m: { level: number; ageRank: number; club: number[] }): StatInput {
  return { level: m.level, ageRank: m.ageRank, sports: clubBonus(m.club) };
}

const f32 = Math.fround;
const F1 = 0.010204081423580646514892578125; // 0x3C272F05
const F2 = 0.0050505050458014011383056640625; // 0x3BA57EB5
const F3 = 0.00999999977648258209228515625; // 0x3C23D70A

export interface BaseStats {
  bsA: number[];
  bsB: number[];
}

/** アゲランクの秘宝を使った回数ぶん、種族値を上げる（(100 + 6×回数)×種族値×0.01 + 0.5 を切り捨て） */
export function rankUpBase(bs: number, ageRank: number): number {
  let v = f32((100 + 6 * ageRank) * bs);
  v = f32(v * F3);
  v = f32(v + 0.5);
  return Math.floor(v);
}

/** 1つのステータスを計算する。personality は性格ボーナス（妖3では画像4匹とも 0 で一致） */
export function calcStat(level: number, iv: number, bsA: number, bsB: number, sports: number, personality = 0): number {
  const x0 = f32(F1 * (level - 1));
  const x1 = f32(bsA + x0 * (iv + bsB - bsA));
  const x2 = f32(f32(level * F2) + 1);
  const x3 = f32(f32(personality * x2) + sports);
  return Math.floor(f32(x1 + x3));
}

export interface StatInput {
  level: number;
  ageRank: number;
  sports: number[];
  /** うでわ・ゆびわなど、そうびで増える（減る）数値（HP,ちから,ようりょく,まもり,すばやさ）。無ければ 0 */
  equip?: number[];
}

/** そうびの数値を足す。計算したステータスにそのまま足す（1より下にはしない） */
export function withEquip(stat: number, equip: number): number {
  return equip ? Math.max(1, stat + equip) : stat;
}

function finalStat(input: StatInput, b: BaseStats, i: number, iv: number): number {
  return withEquip(calcStat(input.level, iv, b.bsA[i], b.bsB[i], input.sports[i] ?? 0), input.equip?.[i] ?? 0);
}

export function adjustedBase(y: BaseStats, ageRank: number): BaseStats {
  return { bsA: y.bsA.map((v) => rankUpBase(v, ageRank)), bsB: y.bsB.map((v) => rankUpBase(v, ageRank)) };
}

/** 個体値が分かっているときのステータス */
export function computeStats(y: BaseStats, input: StatInput, iv: number[]): number[] {
  const b = adjustedBase(y, input.ageRank);
  return [0, 1, 2, 3, 4].map((i) => finalStat(input, b, i, iv[i]));
}

/** 個体値が分からないときの幅（個体値0〜最大） */
export function statRanges(y: BaseStats, input: StatInput): [number, number][] {
  const b = adjustedBase(y, input.ageRank);
  return [0, 1, 2, 3, 4].map((i) => [finalStat(input, b, i, 0), finalStat(input, b, i, IV_MAX[i])]);
}

/** 個体値の合計（HPは半分で数える） */
export function ivPoints(iv: number[]): number {
  return iv[0] / 2 + iv[1] + iv[2] + iv[3] + iv[4];
}

export function ivProblem(iv: number[]): string | null {
  for (let i = 0; i < 5; i++) {
    if (!Number.isInteger(iv[i]) || iv[i] < 0 || iv[i] > IV_MAX[i]) return `${STAT_NAMES[i]}の個体値は0〜${IV_MAX[i]}です`;
  }
  if (iv[0] % 2 !== 0) return "HPの個体値は偶数です";
  const p = ivPoints(iv);
  if (p !== IV_TOTAL) return `個体値の合計（HPは半分）が${p}です。${IV_TOTAL}にしてください`;
  return null;
}

export interface IvGuess {
  /** ステータスごとに、その数値になる個体値の候補 */
  perStat: number[][];
  /** 合計が40になる組み合わせ（多すぎるときは先頭だけ） */
  combos: number[][];
  totalCombos: number;
}

/** 画面のステータスから個体値を逆算する（input.equip があれば、そのそうびを付けた画面の数値として扱う） */
export function guessIv(y: BaseStats, input: StatInput, shown: number[], limit = 50): IvGuess {
  const b = adjustedBase(y, input.ageRank);
  const perStat = [0, 1, 2, 3, 4].map((i) => {
    const out: number[] = [];
    for (let iv = 0; iv <= IV_MAX[i]; iv += IV_STEP[i]) {
      if (finalStat(input, b, i, iv) === shown[i]) out.push(iv);
    }
    return out;
  });
  const combos: number[][] = [];
  let total = 0;
  const walk = (i: number, acc: number[], pts: number) => {
    if (i === 5) {
      if (pts === IV_TOTAL) {
        total++;
        if (combos.length < limit) combos.push([...acc]);
      }
      return;
    }
    for (const v of perStat[i]) {
      const p = pts + (i === 0 ? v / 2 : v);
      if (p > IV_TOTAL) continue;
      acc.push(v);
      walk(i + 1, acc, p);
      acc.pop();
    }
  };
  walk(0, [], 0);
  return { perStat, combos, totalCombos: total };
}
