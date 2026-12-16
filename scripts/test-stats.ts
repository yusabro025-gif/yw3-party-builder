// ステータス計算が、ゲームの画面の数値と合うかを確かめる。
// 数値は、ゆうさぶろうさんのステータス画像（Lv60）から読んだもの。
// 使い方: npm test
import { readFileSync } from "node:fs";
import { clubBonus, clubFromBonus, computeStats, guessIv } from "../src/lib/stats.ts";

interface Y { name: string; bsA: number[]; bsB: number[] }
const yokai: Y[] = JSON.parse(readFileSync(new URL("../src/data/yokai.json", import.meta.url), "utf8"));
const find = (name: string) => {
  const y = yokai.find((v) => v.name === name);
  if (!y) throw new Error(`データに無い: ${name}`);
  return y;
};

const cases = [
  // 名前, アゲランク回数, スポーツクラブの段階（ちから,ようりょく,まもり,すばやさ）, 画像に出ていた補正（HP,ちから,ようりょく,まもり,すばやさ）, 画面の数値
  { name: "太陽神エンマ", ageRank: 0, club: [0, 5, 0, 0], sports: [0, 0, 25, 0, -10], shown: [320, 169, 191, 141, 133] },
  { name: "口すべらし", ageRank: 3, club: [0, 5, 0, 0], sports: [0, 0, 25, 0, -10], shown: [244, 33, 139, 64, 133] },
  { name: "まんまミーラ", ageRank: 1, club: [5, 0, 0, 0], sports: [0, 25, 0, -10, 0], shown: [77, 223, 193, 61, 76] },
  { name: "黒鬼呂布", ageRank: 0, club: [3, 0, 2, 0], sports: [0, 15, 0, 4, -4], shown: [341, 189, 34, 170, 71] },
  { name: "時空神エンマ", ageRank: 0, club: [0, 5, 0, 0], sports: [0, 0, 25, 0, -10], shown: [308, 139, 210, 140, 188] },
];

let failed = 0;
for (const c of cases) {
  const y = find(c.name);
  // スポーツクラブの段階から出した補正が、画像の補正と同じか
  const bonus = clubBonus(c.club);
  if (bonus.join() !== c.sports.join() || clubFromBonus(c.sports)?.join() !== c.club.join()) {
    failed++;
    console.log(`NG  ${c.name}: スポーツクラブ ${JSON.stringify(c.club)} → ${JSON.stringify(bonus)}（画像は ${JSON.stringify(c.sports)}）`);
    continue;
  }
  const input = { level: 60, ageRank: c.ageRank, sports: bonus };
  const g = guessIv(y, input, c.shown);
  const ok = g.combos.length > 0 && g.combos.every((iv) => computeStats(y, input, iv).join() === c.shown.join());
  if (!ok) failed++;
  console.log(`${ok ? "OK " : "NG "} ${c.name}: スポクラ ${JSON.stringify(c.club)}・個体値の組み合わせ ${g.totalCombos}通り（例 ${JSON.stringify(g.combos[0] ?? null)}）`);
}
if (failed) {
  console.error(`${failed}件が合いませんでした`);
  process.exit(1);
}
console.log("全部一致");
