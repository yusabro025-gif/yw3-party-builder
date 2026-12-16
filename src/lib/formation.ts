// 陣形：同じ種族の妖怪が3体そろうと「〇〇の陣」、6体そろうと「真・〇〇の陣」が発動する（ゆうさぶろうさんから教わった）。
// 数えるのはパーティの6体（メイン・サブの両方）。マイニャンは自分で選んだ種族で数える。
import type { Member } from "../types";
import { tribeOf, yokaiById } from "./data";

/** 種族ごとの陣の効果：[ふつう, 真] */
export const FORMATION_EFFECTS: Record<string, [string, string]> = {
  イサマシ: ["ちからアップ", "ちから大アップ"],
  フシギ: ["ようりょくアップ", "ようりょく大アップ"],
  ゴーケツ: ["まもりアップ", "まもり大アップ"],
  プリチー: ["すばやさアップ", "すばやさ大アップ"],
  ポカポカ: ["回復量アップ", "回復量・大アップ"],
  ウスラカゲ: ["とりつき成功率アップ", "とりつき成功率・大アップ"],
  ブキミー: ["とりつき効果・一段階アップ", "とりつき効果・二段階アップ"],
  ニョロロン: ["とりつき回避率アップ", "とりつき回避率・大アップ"],
};
export const FORMATION_MIN = 3;
export const FORMATION_TRUE = 6;

export interface Formation {
  tribe: string;
  /** 何体そろっているか */
  count: number;
  /** 6体そろった「真」の陣か */
  isTrue: boolean;
  name: string;
  effect: string;
}

/** パーティの種族ごとの数 */
export function tribeCounts(members: Member[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const m of members) {
    const t = tribeOf(m, yokaiById(m.yokaiId));
    if (t) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return counts;
}

/** 発動している陣（3体＋3体なら2つ同時に発動する。ゆうさぶろうさんに確認済み） */
export function activeFormations(members: Member[]): Formation[] {
  const out: Formation[] = [];
  for (const [tribe, count] of tribeCounts(members)) {
    const eff = FORMATION_EFFECTS[tribe];
    if (!eff || count < FORMATION_MIN) continue;
    const isTrue = count >= FORMATION_TRUE;
    out.push({ tribe, count, isTrue, name: `${isTrue ? "真・" : ""}${tribe}の陣`, effect: eff[isTrue ? 1 : 0] });
  }
  return out.sort((a, b) => b.count - a.count);
}
