// ステータス計算が、ゲームの画面の数値と合うかを確かめる。
// 数値は、ゆうさぶろうさんのステータス画像（Lv60）から読んだもの。
// 使い方: npm test
import { readFileSync } from "node:fs";
import { IV_AVERAGE, clubBonus, clubFromBonus, computeStats, guessIv, ivProblem, statRanges, withEquip } from "../src/lib/stats.ts";
import { RANGE_NAMES } from "../src/lib/range.ts";
import { NO_FILTER, matchesFilter } from "../src/lib/yokaiFilter.ts";
import { sanitizePositions, setPosition, swapPositions } from "../src/lib/position.ts";
import { pagesVersion, renderPostPage, toPagePost } from "./post-pages.ts";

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

// 必殺技の範囲（GAME-e）。ゆうさぶろうさんに教わった5匹の読み方と合うか、どの図にも呼び方があるか
{
  const all = yokai as (Y & { range?: string })[];
  const taught: [string, string][] = [
    ["獅子まる", "前2列"],
    ["じめりんぼう", "後ろ2列"],
    ["総ナメ", "前1列"],
    ["コマさん", "後ろ1列"],
    ["枕返し", "縦1列"],
  ];
  for (const [name, want] of taught) {
    const r = find(name) && all.find((v) => v.name === name)?.range;
    check(`範囲 ${name}：${r ? RANGE_NAMES[r] : "なし"}（教わったのは${want}）`, !!r && RANGE_NAMES[r] === want);
  }
  // 2026-12-18 にゲームで確かめて教わった、ひっさつの範囲と Lv10 の威力（GAME-e に無い・ちがう・載っていないもの）
  const taught2: [string, string, number | null][] = [
    ["インディ・Ｊ", "縦1列", 315],
    ["Ｍｒ．スコップ", "縦1列", 285],
    ["ゾン・ビー・Ｃ", "バツ字", 24],
    ["クレクレパトラ", "後ろ2列", 200],
    ["ヤマトボケル", "前2列", 285],
    ["エルドラゴーン", "縦1列", 345],
    ["日ノ鳥", "後ろ2列", 300],
    ["たびガッパ", "ななめ1列", null],
    ["なみガッパ", "ななめ1列", null],
    ["ズラビス", "後ろ2列", null],
    ["おれリュウ", "ななめ（階段）", 240],
    ["コマさんＪ", "後ろ1列", null],
    ["Ｔコマさん", "後ろ1列", 300],
    ["ダークコマー", "後ろ1列", 300],
    ["コマさん孫策", "後ろ1列", null],
    ["Ｔジバニャン", "前2列", null],
    ["ヒーローニャン", "前2列", null],
    ["ジバニャン劉備", "前2列", null],
    ["パンドラ", "後ろ2列", null], // 2026-12-19
    ["ホリュウ", "前2列", null], // 2026-12-19
    ["ちょうちんお化け", "後ろ2列", null], // 2026-12-19
    ["ニャステト", "前2列", null], // 2026-12-19
    ["自慢ハッタン", "前2列", null], // 2026-12-19
    ["メロンニャン", "前2列", null], // 2026-12-19
    ["マイティードッグ", "後ろ2列", null], // 2026-12-19（GAME-e と同じ）
  ];
  for (const [name, want, p10] of taught2) {
    const v = all.find((z) => z.name === name) as (Y & { range?: string; moves?: { soultimate?: { power10?: number } } }) | undefined;
    const r = v?.range;
    const got = v?.moves?.soultimate?.power10;
    check(
      `教わった ${name}：範囲 ${r ? RANGE_NAMES[r] : "なし"}（${want}）${p10 != null ? `・ひっさつ Lv10 ${got ?? "なし"}（${p10}）` : ""}`,
      !!r && RANGE_NAMES[r] === want && (p10 == null || got === p10),
    );
  }
  // ひっさつの Lv10 を似た技から寄せたもの（推定）と、GAME-e の Lv10 をそのまま使ったもの
  type S = { power: number; hits?: number; power10?: number; power10Guess?: boolean };
  const soul = (name: string) => (all.find((z) => z.name === name) as unknown as { moves?: { soultimate?: S } } | undefined)?.moves?.soultimate;
  const sp = (name: string) => {
    const s = soul(name);
    return s ? `${s.power10 ?? "なし"}${s.power10Guess ? "（推定）" : ""}` : "技なし";
  };
  for (const [name, want] of [
    ["Ｔジバニャン", "45（推定）"], // ジバニャンの ひゃくれつ肉球（15×5 → 45×5）と同じ
    ["ヒーローニャン", "45（推定）"],
    ["ジバニャン劉備", "45"], // GAME-e の Lv10（45×5）
    ["エンマ大王", "240"], // GAME-e の Lv10
    ["Ｔコマさん", "300"], // 教わった値は推定にしない
    ["メカオロチ", "なし"], // Lv1 が攻略大百科 190／GAME-e 90 で分からないので、推定しない
  ] as const) {
    check(`ひっさつ Lv10 ${name}：${sp(name)}（${want}）`, sp(name) === want);
  }
  // 名前でなく1匹ずつ見る（ＵＳＡピョンは同じ名前が4匹いる）
  const guessedAll = all.map((z) => (z as unknown as { moves?: { soultimate?: S } }).moves?.soultimate).filter((s): s is S => !!s?.power10Guess);
  check(`推定した ${guessedAll.length}件は、どれも Lv1 より下がらない`, guessedAll.length > 0 && guessedAll.every((s) => s.power10! >= s.power));
  const withRange = all.filter((v) => v.range);
  const unnamed = withRange.filter((v) => !RANGE_NAMES[v.range!]);
  check(`範囲のある${withRange.length}匹すべての図に呼び方がある`, withRange.length > 0 && unnamed.length === 0);
}

// 妖怪の絞り込み（必殺範囲・種族・装備枠・得意属性）。条件は全部そろうものだけ
{
  const all = yokai as unknown as import("../src/types.ts").Yokai[];
  const mask = (name: string) => Object.keys(RANGE_NAMES).find((k) => RANGE_NAMES[k] === name)!;
  const names = (f: Partial<typeof NO_FILTER>) => all.filter((v) => matchesFilter(v, { ...NO_FILTER, ...f })).map((v) => v.name);
  const has = (f: Partial<typeof NO_FILTER>, name: string) => names(f).includes(name);
  check("絞り込み：条件なしなら全部出る", names({}).length === all.length);
  // 獅子まる：前2列・イサマシ・装備枠2つ・得意は氷（装備枠2つと前2列は、ゆうさぶろうさんから教わったもの）
  check("絞り込み：前2列・イサマシ・装備枠2つ・得意氷 に獅子まるが入る", has({ range: mask("前2列"), tribe: "イサマシ", slots: 2, strong: "氷" }, "獅子まる"));
  check("絞り込み：後ろ2列 に獅子まるは入らない", !has({ range: mask("後ろ2列") }, "獅子まる"));
  check("絞り込み：装備枠1つ に獅子まるは入らない", !has({ slots: 1 }, "獅子まる"));
  check("絞り込み：後ろ2列・ブキミー にじめりんぼうが入る", has({ range: mask("後ろ2列"), tribe: "ブキミー" }, "じめりんぼう"));
  const two = names({ slots: 2 });
  check(`絞り込み：装備枠2つ（${two.length}匹）に教わった4匹が入る`, ["ばか頭巾", "獅子まる", "ドキ土器", "まんまミーラ"].every((n) => two.includes(n)));
  // 範囲で絞ると、範囲の分かる妖怪だけが出る。範囲ごとの数を足すと、範囲のある妖怪の数になる
  const byRange = Object.keys(RANGE_NAMES).reduce((n, k) => n + names({ range: k }).length, 0);
  check(`絞り込み：範囲ごとの数の合計（${byRange}）＝範囲のある妖怪の数`, byRange === all.filter((v) => v.range).length);
}

// 移動待機時間（攻略大百科）。1本目の動画で話した2匹（じめりんぼう 待機4・ヒーローニャン 待機3）と合うか
{
  const all = yokai as unknown as import("../src/types.ts").Yokai[];
  const wait = (name: string) => all.find((v) => v.name === name)?.wait;
  for (const [name, want] of [
    ["じめりんぼう", 4],
    ["ヒーローニャン", 3],
  ] as const) {
    check(`待機時間 ${name}：${wait(name) ?? "なし"}（${want}）`, wait(name) === want);
  }
  const bad = all.filter((v) => !(Number.isInteger(v.wait) && v.wait! >= 1 && v.wait! <= 7)).map((v) => v.name);
  check(`待機時間：全員に 1〜7 の値がある（無い・おかしい ${bad.length}匹${bad.length ? `：${bad.slice(0, 5).join("、")}` : ""}）`, bad.length === 0);
}

// メイン3体の初期位置（①〜⑨）
{
  const eq = (label: string, got: unknown, want: unknown) => check(`初期位置：${label} ${JSON.stringify(got)}`, JSON.stringify(got) === JSON.stringify(want));
  eq("古いデータ（位置なし）は未設定になる", sanitizePositions(undefined), [null, null, null]);
  eq("1〜9でない値は未設定にする", sanitizePositions([0, 10, 3]), [null, null, 3]);
  eq("数でない値は未設定にする", sanitizePositions(["1", 2.5, {}]), [null, null, null]);
  eq("同じ番号の2体目は未設定にする", sanitizePositions([1, 1, 2]), [1, null, 2]);
  eq("4体目より後ろ（サブ）は持たない", sanitizePositions([1, 2, 3, 4]), [1, 2, 3]);
  eq("空いた番号に置く", setPosition([2, null, 6], 1, 5), [2, 5, 6]);
  eq("ほかのメインがいる番号に置くと入れ替わる", setPosition([2, 5, 6], 0, 6), [6, 5, 2]);
  eq("外す", setPosition([2, 5, 6], 1, null), [2, null, 6]);
  eq("メインどうしの並び替えは、位置も妖怪についていく", swapPositions([2, 5, 6], 0, 1), [5, 2, 6]);
  eq("メインとサブの入れ替えは、位置はそのまま", swapPositions([2, 5, 6], 0, 3), [2, 5, 6]);
}

// 投稿ごとのページ（Discord などのリンクの見出し）
{
  const id = "0b1c2d3e-0000-4000-8000-000000000001";
  const row = (o: object) => toPagePost({ id, name: "テストPT", genre: "時空犬", author: "作者", m: [[620], [246], [null], [660], [561], []], ...o })!;
  const page = renderPostPage(row({}));
  check("投稿のページ：見出しがパーティ名", page.includes('<meta property="og:title" content="テストPT" />') && page.includes("<title>テストPT</title>"));
  check("投稿のページ：説明にジャンル・作った人・メイン・サブ", page.includes('content="ジャンル：時空犬　作った人：作者\nメイン：ヒーローニャン・ジバニャン劉備\nサブ：パンドラ・ホリュウ"'));
  check("投稿のページ：サイト名は出さない", !page.includes("パーティ編成・データベース") && !page.includes("og:site_name"));
  check("投稿のページ：開いた人は投稿の画面へ移る", page.includes(`location.replace("../../#post=${id}")`));
  const evil = renderPostPage(row({ name: `"><script>alert(1)</script>`, author: "'&\u0000<b>" }));
  check("投稿のページ：名前に書かれたHTMLは働かない", !evil.includes("<script>alert") && !evil.includes("<b>") && (evil.match(/<script>/g) ?? []).length === 1);
  check("投稿のページ：IDがおかしい行は使わない", toPagePost({ id: "../../x", name: "a" }) === null && toPagePost(null) === null);
  const other = row({ id: "0b1c2d3e-0000-4000-8000-000000000002" });
  check("投稿のページ：並び順が違っても同じ目印", pagesVersion([row({}), other]) === pagesVersion([other, row({})]));
  check("投稿のページ：名前の変更・削除で目印が変わる", new Set([pagesVersion([row({}), other]), pagesVersion([row({ name: "改" }), other]), pagesVersion([other]), pagesVersion([])]).size === 4);
}

if (failed) {
  console.error(`${failed}件が合いませんでした`);
  process.exit(1);
}
console.log("全部一致");
