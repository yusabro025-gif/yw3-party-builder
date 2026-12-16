// 妖怪を選ぶ欄の候補（編集画面と「みんなのパーティ」の絞り込みで使う）
import type { ComboOption } from "../components/Combo";
import { YOKAI, YOKAI_ALIASES, displayName } from "./data";

export const YOKAI_OPTIONS: ComboOption[] = YOKAI.map((y) => ({
  key: String(y.id),
  label: displayName(y),
  sub: [y.kana, y.rank && `ランク${y.rank}`, y.tribe].filter(Boolean).join("・"),
  search: [y.kana, ...(YOKAI_ALIASES[y.name] ?? [])],
}));
