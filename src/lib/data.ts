import yokaiJson from "../data/yokai.json";
import soulsJson from "../data/souls.json";
import equipmentJson from "../data/equipment.json";
import skillsJson from "../data/skills.json";
import nyanpaiJson from "../data/nyanpai.json";
import type { Equipment, Member, MovePower, MyNyanCustom, NyanPai, Soul, Yokai } from "../types";
import { STAT_NAMES, computeStats, statInput, withEquip, type StatInput } from "./stats";

export const YOKAI: Yokai[] = yokaiJson as Yokai[];
export const SOULS: Soul[] = soulsJson as Soul[];
export const EQUIPMENT: Equipment[] = equipmentJson as Equipment[];
export const SKILL_DESC: Record<string, string> = skillsJson as Record<string, string>;
/** マイニャンの能力の型（ニャン輩）。攻略大百科から */
export const NYANPAI: NyanPai[] = nyanpaiJson as NyanPai[];

const byId = new Map(YOKAI.map((y) => [y.id, y]));
export const yokaiById = (id: number | null | undefined): Yokai | undefined => (id == null ? undefined : byId.get(id));

/** 表示名。同名の形態ちがい（ＵＳＡピョン）は形態名を添える */
export const displayName = (y: Yokai | undefined): string => (y ? (y.variant ? `${y.name}（${y.variant}）` : y.name) : "");

/** 対戦勢の通称（検索用）。表示はゲーム内の表記 */
export const YOKAI_ALIASES: Record<string, string[]> = {
  ばか頭巾: ["バカ頭巾", "ばかずきん"],
  日ノ鳥: ["日の鳥", "ひのとり"],
  マッサラニャン: ["マイニャン"],
};

/** マイニャン（データ上はマッサラニャン）。種族・能力の型・スキル・ようじゅつ・ひっさつを選べ（ユーザー確認済み）、ステータスは計算で出せない */
export const MYNYAN_NAME = "マッサラニャン";
export const isMyNyan = (y: Yokai | undefined) => y?.name === MYNYAN_NAME;
export const emptyCustom = (): MyNyanCustom => ({ tribe: "", style: "", skill: "", technique: "", soultimate: "", stats: null });

/** そうびを2つ持てる妖怪。攻略大百科のデータが無いときだけ使う（ゆうさぶろうさんから教わったもの） */
const TWO_EQUIP_FALLBACK = ["ばか頭巾", "獅子まる", "ドキ土器", "まんまミーラ"];

export function equipSlotCount(y: Yokai | undefined): number {
  if (!y) return 1;
  return y.equipSlots ?? (TWO_EQUIP_FALLBACK.includes(y.name) ? 2 : 1);
}

/** ランク（低い順）。アゲランクの秘宝1回で1つ上がる（口すべらし E→B は3回、まんまミーラ B→A は1回） */
export const RANKS = ["E", "D", "C", "B", "A", "S"];
export function currentRank(y: Yokai | undefined, ageRank: number): string | undefined {
  const i = y?.rank ? RANKS.indexOf(y.rank) : -1;
  return i < 0 ? undefined : RANKS[Math.min(RANKS.length - 1, i + ageRank)];
}

/** 種族（マイニャンは自分で選んだもの） */
export const TRIBES = ["イサマシ", "フシギ", "ゴーケツ", "プリチー", "ポカポカ", "ウスラカゲ", "ブキミー", "ニョロロン"];
export function tribeOf(m: Member, y: Yokai | undefined): string | undefined {
  return (isMyNyan(y) && m.custom?.tribe) || y?.tribe;
}

/** そうび（うでわ・ゆびわ・おまもり・バッジなど）で増える数値の合計（HP,ちから,ようりょく,まもり,すばやさ）。魂は入れない */
export function equipBonus(equips: string[]): number[] {
  const sum = [0, 0, 0, 0, 0];
  for (const name of equips) {
    const e = name ? EQUIPMENT.find((x) => x.name === name) : undefined;
    e?.bonus.forEach((v, i) => (sum[i + 1] += v));
  }
  return sum;
}

/** 計算に使う入力（レベル・アゲランク・スポーツクラブ・そうび） */
export function memberStatInput(m: Member): StatInput {
  return { ...statInput(m), equip: equipBonus(m.equips) };
}

/** 表に出すステータス。マイニャンは入れた数値（そうびを外したとき）にそうびのぶんを足す。ほかは個体値から計算。どちらも無ければ null */
export function memberStats(m: Member, y: Yokai | undefined): number[] | null {
  if (!y) return null;
  if (isMyNyan(y)) {
    const s = m.custom?.stats;
    if (!s) return null;
    const eq = equipBonus(m.equips);
    return s.map((v, i) => withEquip(v, eq[i]));
  }
  return m.iv ? computeStats(y, memberStatInput(m), m.iv) : null;
}

/** 技の威力の書き方（技レベル10のとき）：「威力105」「氷・威力105」「威力45×5」。
 *  似た技から寄せた値には「（推定）」、Lv10 が分からない技は Lv1 の値に「（Lv1）」を付ける。1回だけの「×1」は書かない */
export function powerText(p: MovePower | undefined): string {
  if (!p) return "";
  const hits = p.hits && p.hits > 1 ? `×${p.hits}` : "";
  const v = p.power10 != null ? `威力${p.power10}${hits}${p.power10Guess ? "（推定）" : ""}` : `威力${p.power}${hits}（Lv1）`;
  return [p.element, v].filter(Boolean).join("・");
}

/** 能力の型の書き方：「ちから−2・ようりょく+3・まもり−1・すばやさ+1」 */
export function profileText(profile: number[]): string {
  return profile
    .map((v, i) => (v ? `${STAT_NAMES[i + 1]}${v > 0 ? "+" : "−"}${Math.abs(v)}` : ""))
    .filter(Boolean)
    .join("・");
}

/** 妖怪を変えたときに、そうびの枠数を合わせる */
export function fitEquips(m: Member, y: Yokai | undefined): Member {
  const n = equipSlotCount(y);
  const equips = [...m.equips.slice(0, n)];
  while (equips.length < n) equips.push("");
  const custom = isMyNyan(y) ? (m.custom ?? emptyCustom()) : undefined;
  return { ...m, equips, custom };
}

const uniq = (a: string[]) => [...new Set(a.filter(Boolean))].sort((x, y) => x.localeCompare(y, "ja"));
export const ALL_SKILLS = uniq(YOKAI.map((y) => y.skill));
export const ALL_TECHNIQUES = uniq(YOKAI.map((y) => y.technique));
export const ALL_SOULTIMATES = uniq(YOKAI.map((y) => y.soultimate));

/** そうび欄の説明（魂かそうびの説明を探す） */
export function itemDesc(name: string): string | undefined {
  return SOULS.find((s) => s.name === name)?.desc ?? EQUIPMENT.find((e) => e.name === name)?.desc;
}

export const GENRE_SUGGESTIONS = ["時空犬", "必殺連射", "ごり押し", "チャージパ", "床パ", "トリベア", "怨念", "たこうらみ", "耐久"];
