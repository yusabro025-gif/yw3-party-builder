// 妖怪の絞り込み（必殺範囲・種族・装備枠・得意属性）。データ（JSON）を読まないので、テスト（Node）からも使える
import type { Yokai } from "../types";

export interface YokaiFilter {
  /** 必殺技の範囲（3×3 の9文字。range.ts と同じ書き方）。"" は指定なし */
  range: string;
  /** 種族。"" は指定なし */
  tribe: string;
  /** そうびを持てる数（1か2）。0 は指定なし */
  slots: number;
  /** とくい属性（火・水・雷・土・氷・風）。"" は指定なし */
  strong: string;
}

export const NO_FILTER: YokaiFilter = { range: "", tribe: "", slots: 0, strong: "" };

/** 指定している条件の数 */
export const filterCount = (f: YokaiFilter): number => [f.range, f.tribe, f.slots, f.strong].filter(Boolean).length;

/** 条件が全部そろうか。範囲が分からない妖怪は、必殺範囲を指定すると外れる */
export function matchesFilter(y: Yokai, f: YokaiFilter): boolean {
  if (f.range && y.range !== f.range) return false;
  if (f.tribe && y.tribe !== f.tribe) return false;
  if (f.slots && (y.equipSlots ?? 1) !== f.slots) return false;
  if (f.strong && !(y.strong ?? []).includes(f.strong)) return false;
  return true;
}
