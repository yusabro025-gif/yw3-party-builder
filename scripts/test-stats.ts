// ステータス計算が、ゲームの画面の数値と合うかを確かめる。
// 数値は、ゆうさぶろうさんのステータス画像（Lv60）から読んだもの。
// 使い方: npm test
import { readFileSync } from "node:fs";
import { IV_AVERAGE, clubBonus, clubFromBonus, computeStats, guessIv, ivProblem, statRanges, withEquip } from "../src/lib/stats.ts";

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
// そうび（うでわなど）の数値がステータスに足されるか
interface E { name: string; bonus: number[] }
const equipment: E[] = JSON.parse(readFileSync(new URL("../src/data/equipment.json", import.meta.url), "utf8"));
const eq = (name: string) => {
  const e = equipment.find((v) => v.name === name);
  if (!e) throw new Error(`データに無い: ${name}`);
  return [0, ...e.bonus];
};
const check = (label: string, ok: boolean) => {
  if (!ok) failed++;
  console.log(`${ok ? "OK " : "NG "} ${label}`);
};
{
  const y = find("太陽神エンマ");
  const base = { level: 60, ageRank: 0, sports: clubBonus([0, 5, 0, 0]) };
  const iv = guessIv(y, base, cases[0].shown).combos[0];
  const plain = computeStats(y, base, iv);
  for (const name of ["神話のうでわ", "神話のゆびわ", "伝説のおまもり", "鬼神のバッジ"]) {
    const b = eq(name);
    const got = computeStats(y, { ...base, equip: b }, iv);
    check(`そうび ${name}：${plain.join("/")} → ${got.join("/")}`, got.every((v, i) => v === plain[i] + b[i]) && b.some(Boolean));
    // そうびを付けた画面の数値からでも、同じ個体値が求まる
    const g = guessIv(y, { ...base, equip: b }, got);
    check(`そうび ${name} を付けた数値から個体値を逆算`, g.combos.some((c) => c.join() === iv.join()));
  }
  // 2つ付けたら両方足す
  const two = eq("神話のうでわ").map((v, i) => v + eq("太陽のうでわ")[i]);
  const got2 = computeStats(y, { ...base, equip: two }, iv);
  check(`そうび2つ（神話のうでわ＋太陽のうでわ）でちから ${plain[1]} → ${got2[1]}`, got2[1] === plain[1] + 65 + 30);
  // 個体値が無いときの幅にも足す
  const r0 = statRanges(y, base);
  const r1 = statRanges(y, { ...base, equip: eq("神話のうでわ") });
  check(`幅にもそうびを足す（ちから ${r0[1].join("〜")} → ${r1[1].join("〜")}）`, r1[1][0] === r0[1][0] + 65 && r1[3][1] === r0[3][1]);
}
check("1より下にはしない", withEquip(30, -40) === 1 && withEquip(30, 0) === 30 && withEquip(30, 5) === 35);
check(`平均の個体値 ${IV_AVERAGE.join("/")} は合計40`, ivProblem(IV_AVERAGE) === null);

if (failed) {
  console.error(`${failed}件が合いませんでした`);
  process.exit(1);
}
console.log("全部一致");
