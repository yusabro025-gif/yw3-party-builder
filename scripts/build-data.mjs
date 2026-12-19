// data-src/togenyan/・data-src/gamepedia/・data-src/gamee/ の元データから src/data/*.json を作る。
// 使い方: npm run data
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { RANGE_NAMES } from "../src/lib/range.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (f) => readFileSync(join(root, "data-src", "togenyan", f), "utf8");
const out = (f, data) => {
  writeFileSync(join(root, "src", "data", f), JSON.stringify(data, null, 1) + "\n");
  console.log(`書き出し: src/data/${f}（${Array.isArray(data) ? data.length : Object.keys(data).length}件）`);
};

// ---- HTML の表を読む（ふりがなの <rt> と <rp> は捨て、<br> は改行にする）
function cellText(html) {
  return html
    .replace(/<rp>.*?<\/rp>/gs, "")
    .replace(/<rt>.*?<\/rt>/gs, "")
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .split("\n")
    .map((s) => s.trim())
    .filter((s, i, a) => s !== "" || (i > 0 && i < a.length - 1))
    .join("\n")
    .trim();
}
function readTable(file) {
  const raw = src(file);
  const body = raw.slice(raw.indexOf("<tbody"));
  const rows = [...body.matchAll(/<tr>(.*?)<\/tr>/gs)].map((m) =>
    [...m[1].matchAll(/<td>(.*?)<\/td>/gs)].map((c) => cellText(c[1])),
  );
  return rows.filter((r) => r.length > 0);
}

// ---- 個体値チェッカーの種族値（MIT, togenyan）
const ivjs = src("ivChecker.js");
const start = ivjs.indexOf("yokaiData = [") + "yokaiData = ".length;
const end = ivjs.indexOf("];", start) + 1;
const ivData = JSON.parse(ivjs.slice(start, end));
console.log(`個体値チェッカー: ${ivData.length}件`);

// ---- 妖怪種族値一覧（技の名前つき）
const yokaiRows = readTable("YOKAI_latest.html");
console.log(`妖怪種族値一覧: ${yokaiRows.length}件`);
const listByNum = new Map();
for (const r of yokaiRows) {
  const [num, name, , ...rest] = r;
  const bs = rest.slice(0, 10).map(Number);
  const [attack, technique, inspirit, soultimate, skill] = rest.slice(10, 15);
  listByNum.set(Number(num), { num: Number(num), name, bsA: bs.slice(0, 5), bsB: bs.slice(5, 10), attack, technique, inspirit, soultimate, skill });
}

const norm = (s) => s.normalize("NFKC").replace(/\s/g, "");
const yokai = [];
let bossCount = 0;
const problems = [];
for (const d of ivData) {
  if (/（ボス）|\(ボス\)/.test(d.name)) {
    bossCount++;
    continue;
  }
  const l = listByNum.get(d.num);
  if (!l) {
    problems.push(`一覧に番号が無い: ${d.num} ${d.name}`);
    continue;
  }
  if (norm(l.name) !== norm(d.name)) problems.push(`名前が違う: ${d.num} チェッカー「${d.name}」／一覧「${l.name}」`);
  if (l.bsA.join() !== d.bsA.join() || l.bsB.join() !== d.bsB.join()) problems.push(`種族値が違う: ${d.num} ${d.name}`);
  yokai.push({
    id: d.num,
    name: d.name,
    kana: d.furigana,
    bsA: d.bsA,
    bsB: d.bsB,
    attack: l.attack,
    technique: l.technique,
    inspirit: l.inspirit,
    soultimate: l.soultimate,
    skill: l.skill,
  });
}
console.log(`ボスを除外: ${bossCount}件`);
const dupIds = yokai.filter((y, i) => yokai.findIndex((z) => z.id === y.id) !== i);
if (dupIds.length) problems.push(`番号の重複: ${dupIds.map((y) => y.id + y.name).join(", ")}`);
// ---- 攻略大百科（ランク・種族・とくい／ニガテ・装備枠・技の威力）。図鑑番号で結ぶ
// 取得: node scripts/fetch-gamepedia.mjs <フォルダ>。サイトの文章は使わず、ゲームの事実だけを持つ
const gpFile = join(root, "data-src", "gamepedia", "monsters.json");
const forms = new Map();
if (existsSync(gpFile)) {
  const gp = new Map(JSON.parse(readFileSync(gpFile, "utf8")).map((g) => [g.num, g]));
  const gpNorm = (s) => norm(s ?? "").replace(/[‐-]/g, "-").toLowerCase();
  let joined = 0;
  for (const y of yokai) {
    const g = gp.get(y.id);
    if (!g) {
      problems.push(`攻略大百科に無い: ${y.id} ${y.name}`);
      continue;
    }
    joined++;
    if (gpNorm(g.name) !== gpNorm(y.name)) {
      // ＵＳＡピョンの形態ちがいは「USAピョン(アメフト)」と書かれている
      const f = gpNorm(g.name).match(/^(.*)\((.+)\)$/);
      if (f && f[1] === gpNorm(y.name)) forms.set(y.id, f[2]);
      else problems.push(`名前が違う（攻略大百科）: ${y.id} ${y.name}／${g.name}`);
    }
    if (g.rank) y.rank = g.rank;
    if (g.tribe) y.tribe = g.tribe;
    if (g.equipSlots) y.equipSlots = g.equipSlots;
    else problems.push(`装備枠が無い: ${y.id} ${y.name}`);
    if (g.wait) y.wait = g.wait; // 移動待機時間（2026-12-19 にゆうさぶろうさんの希望で追加）
    else problems.push(`待機時間が無い: ${y.id} ${y.name}`);
    if (g.strong?.length) y.strong = g.strong;
    if (g.weak?.length) y.weak = g.weak;
    const moves = {};
    for (const k of ["attack", "technique", "soultimate"]) {
      const m = g[k];
      if (!m || m.power == null) continue;
      if (gpNorm(m.name) !== gpNorm(y[k])) {
        problems.push(`技の名前が違う（攻略大百科）: ${y.id} ${y.name} ${k} 「${y[k]}」／「${m.name}」`);
        continue;
      }
      moves[k] = { power: m.power, ...(m.hits ? { hits: m.hits } : {}), ...(m.element ? { element: m.element } : {}) };
    }
    if (Object.keys(moves).length) y.moves = moves;
  }
  // 攻略大百科とちがう装備枠（ゆうさぶろうさんから教わったもの）。図鑑番号 → 装備枠の数
  const EQUIP_SLOT_FIX = new Map([
    [638, 2], // ワルノリン（攻略大百科は1つ。2026-12-17 に「装備枠は2つ」と教わった）
  ]);
  for (const [id, n] of EQUIP_SLOT_FIX) {
    const y = yokai.find((z) => z.id === id);
    if (y) y.equipSlots = n;
    else problems.push(`装備枠を直す妖怪が無い: ${id}`);
  }
  console.log(`攻略大百科: ${gp.size}件のうち ${joined}件を結びつけた（装備枠2つ: ${yokai.filter((y) => y.equipSlots === 2).length}匹・待機時間 ${yokai.filter((y) => y.wait).length}匹）`);
} else {
  console.log("攻略大百科のデータ（data-src/gamepedia/monsters.json）が無いので、ランク・種族・装備枠は入れない");
}

// ---- ゲーム攻略情報 GAME-e（技レベル10の威力・必殺技の範囲）。図鑑番号で結ぶ
// 取得: node scripts/fetch-gamee.mjs <フォルダ>。画像と文章は使わず、数値と範囲の形だけを持つ
const geFile = join(root, "data-src", "gamee", "moves.json");
// GAME-e の範囲の画像（hani/01.gif〜12.gif）→ 3×3 の9文字（上の段＝後ろから順に、当たるマスが 1）
// hani/00.gif は空の図（回復・強化など、相手のマスを狙わないもの）、hani/99.gif は「？」の図（GAME-e でも不明）。どちらも入れない
const GE_RANGE_NONE = new Set([0, 99]);
// GAME-e のページが、サーバーに無い画像を指しているもの（2026-12-18 に確認。モ作・ハーモリー・にんぎょ・ダイナシー・Ｄ‐レックス・ドジラ）
const GE_RANGE_BROKEN = new Set([20, 30, 60, 73]);
const GE_RANGE = {
  1: "010010010", // 縦1列
  2: "000111111", // 前2列
  3: "000000111", // 前1列
  4: "101010101", // バツ字
  5: "111010010", // T字
  6: "111000000", // 後ろ1列
  7: "010111010", // 十字
  8: "010101010", // ひし形
  9: "111111000", // 後ろ2列
  10: "101101101", // 左右2列
  11: "100010001", // ななめ1列
  12: "100110011", // ななめ（階段）
};
// GAME-e の妖怪名の書き違い（図鑑番号 → GAME-e の書き方）
const GE_NAME_ALIAS = new Map([[668, "難蛇竜王"]]);
const MOVE_LABEL = { attack: "こうげき", technique: "ようじゅつ", soultimate: "ひっさつ" };
if (existsSync(geFile)) {
  const ge = new Map(JSON.parse(readFileSync(geFile, "utf8")).map((g) => [g.num, g]));
  const geNorm = (s) => norm(s ?? "").replace(/[‐-]/g, "-").toLowerCase();
  // 「15×5」→ { power: 15, hits: 5 }。「-」などの数でないものは null
  const pow = (s) => {
    const m = norm(s ?? "").match(/^(\d+)(?:[×xX*](\d+))?$/);
    return m ? { power: +m[1], hits: m[2] ? +m[2] : 1 } : null;
  };
  let joined = 0;
  let lv10 = 0;
  let ranges = 0;
  let noRange = 0;
  let nameDiff = 0;
  const broken = [];
  const powDiff = [];
  for (const y of yokai) {
    const g = ge.get(y.id);
    if (!g) {
      if (y.id <= 690) problems.push(`GAME-e に無い: ${y.id} ${y.name}`);
      continue;
    }
    // ＵＳＡピョンの形態ちがいは「USAピョン（アメフトスタイル）」と書かれている
    const gn = geNorm(g.name);
    if (gn !== geNorm(y.name) && !gn.startsWith(geNorm(y.name) + "(") && GE_NAME_ALIAS.get(y.id) !== g.name) {
      problems.push(`名前が違う（GAME-e）: ${y.id} ${y.name}／${g.name}`);
      continue;
    }
    joined++;
    // 技名は GAME-e の書き違いが多い（「キラー鉱泉」など）ので、同じ妖怪の同じ枠の技として扱う。
    // その代わり、Lv10 の威力は「Lv1 の威力が攻略大百科と同じ」ときだけ使う
    for (const k of ["attack", "technique", "soultimate"]) {
      const m = g[k];
      const cur = y.moves?.[k];
      if (!m || !cur) continue;
      if (geNorm(m.name) !== geNorm(y[k])) nameDiff++;
      const p1 = pow(m.lv1);
      const p10 = pow(m.lv10);
      if (!p1 && !p10) continue;
      if (!p1 || p1.power !== cur.power || p1.hits !== (cur.hits ?? 1) || (p10 && p10.hits !== p1.hits)) {
        powDiff.push(`${y.name} ${MOVE_LABEL[k]} ${cur.power}${(cur.hits ?? 1) > 1 ? "×" + cur.hits : ""}／${m.lv1}（Lv10 ${m.lv10}）`);
        continue;
      }
      if (!p10) continue;
      cur.power10 = p10.power;
      lv10++;
    }
    const r = g.soultimate?.range;
    if (r == null || GE_RANGE_NONE.has(r)) noRange++;
    else if (GE_RANGE_BROKEN.has(r)) broken.push(`${y.name}(${r})`);
    else if (!GE_RANGE[r]) problems.push(`知らない範囲の画像: ${y.id} ${y.name} hani/${r}`);
    else {
      y.range = GE_RANGE[r];
      ranges++;
    }
  }
  console.log(`GAME-e: ${ge.size}件のうち ${joined}件を結びつけた（Lv10の威力 ${lv10}件・必殺技の範囲 ${ranges}匹・範囲の図が空か「？」か無し ${noRange}匹・技名の書き方ちがい ${nameDiff}件）`);
  console.log(`  範囲の画像が GAME-e に無い ${broken.length}匹（範囲は入れない）: ${broken.join("、")}`);
  console.log(`  Lv1 の威力が攻略大百科とちがう・GAME-e に Lv1 が無い ${powDiff.length}件（ここでは Lv10 を入れない。ひっさつは下で埋める。攻略大百科／GAME-e）:\n    ${powDiff.join("\n    ")}`);
} else {
  console.log("GAME-e のデータ（data-src/gamee/moves.json）が無いので、Lv10の威力と必殺技の範囲は入れない");
}

// ---- ゆうさぶろうさんから教わった、ひっさつの範囲と Lv10 の威力（ゲームで確かめたもの。GAME-e より優先する）
// 2026-12-18：GAME-e に無い 691〜698 番の7匹（ネコ２世は教わっていない）と、GAME-e とちがう・載っていない4匹
// おれリュウはゲームの画面の画像（技レベル王冠・いりょく240）から範囲を読んだ。威力は GAME-e の Lv10 と同じ
const TAUGHT_SOULT = [
  { id: 691, name: "インディ・Ｊ", range: "縦1列", power10: 315 },
  { id: 692, name: "Ｍｒ．スコップ", range: "縦1列", power10: 285 },
  { id: 693, name: "ゾン・ビー・Ｃ", range: "バツ字", power10: 24, hits: 10 },
  { id: 695, name: "クレクレパトラ", range: "後ろ2列", power10: 200 },
  { id: 696, name: "ヤマトボケル", range: "前2列", power10: 285 },
  { id: 697, name: "エルドラゴーン", range: "縦1列", power10: 345 },
  { id: 698, name: "日ノ鳥", range: "後ろ2列", power10: 300 },
  { id: 241, name: "たびガッパ", range: "ななめ1列" }, // GAME-e は空の図
  { id: 242, name: "なみガッパ", range: "ななめ1列" }, // GAME-e は空の図
  { id: 663, name: "ズラビス", range: "後ろ2列" }, // GAME-e は前2列
  { id: 569, name: "おれリュウ", range: "ななめ（階段）", power10: 240 }, // GAME-e は空の図
  { id: 592, name: "コマさんＪ", range: "後ろ1列" }, // GAME-e は空の図
  { id: 636, name: "Ｔコマさん", range: "後ろ1列", power10: 300 }, // GAME-e は前1列・Lv10 は「-」
  { id: 646, name: "ダークコマー", range: "後ろ1列", power10: 300 }, // GAME-e は前1列・Lv10 は「-」
  { id: 255, name: "コマさん孫策", range: "後ろ1列" }, // GAME-e は空の図
  { id: 635, name: "Ｔジバニャン", range: "前2列" }, // GAME-e は後ろ2列
  { id: 620, name: "ヒーローニャン", range: "前2列" }, // GAME-e は後ろ2列
  { id: 246, name: "ジバニャン劉備", range: "前2列" }, // GAME-e は空の図
  { id: 660, name: "パンドラ", range: "後ろ2列" }, // 2026-12-19。GAME-e は前2列
  { id: 561, name: "ホリュウ", range: "前2列" }, // 2026-12-19。GAME-e は後ろ2列
  { id: 680, name: "ちょうちんお化け", range: "後ろ2列" }, // 2026-12-19。GAME-e は前2列
  { id: 662, name: "ニャステト", range: "前2列" }, // 2026-12-19。GAME-e は後ろ2列
  { id: 667, name: "自慢ハッタン", range: "前2列" }, // 2026-12-19。GAME-e は後ろ2列
  { id: 278, name: "メロンニャン", range: "前2列" }, // 2026-12-19。GAME-e は後ろ2列
  { id: 293, name: "マイティードッグ", range: "後ろ2列" }, // 2026-12-19。GAME-e と同じ（ゲームで確かめて「そのまま」と教わった）
];
{
  const maskOf = Object.fromEntries(Object.entries(RANGE_NAMES).map(([mask, name]) => [name, mask]));
  const changed = [];
  for (const t of TAUGHT_SOULT) {
    const y = yokai.find((z) => z.id === t.id);
    if (!y || y.name !== t.name) {
      problems.push(`教わった範囲・威力の妖怪が見つからない: ${t.id} ${t.name}`);
      continue;
    }
    const mask = maskOf[t.range];
    if (!mask) {
      problems.push(`教わった範囲の呼び方が range.ts に無い: ${t.name} ${t.range}`);
      continue;
    }
    if (y.range && y.range !== mask) changed.push(`${t.name} 範囲 ${RANGE_NAMES[y.range]}→${t.range}`);
    y.range = mask;
    if (t.power10 == null) continue;
    const cur = y.moves?.soultimate;
    if (!cur || (cur.hits ?? 1) !== (t.hits ?? 1)) {
      problems.push(`教わった威力の回数が合わない: ${t.name}（攻略大百科 ${cur ? `×${cur.hits ?? 1}` : "なし"}／教わった ×${t.hits ?? 1}）`);
      continue;
    }
    if (cur.power10 != null && cur.power10 !== t.power10) changed.push(`${t.name} Lv10の威力 ${cur.power10}→${t.power10}`);
    cur.power10 = t.power10;
  }
  console.log(`教わった値: ${TAUGHT_SOULT.length}匹（ひっさつの範囲・Lv10の威力）${changed.length ? `。GAME-e から変えたもの: ${changed.join("、")}` : ""}`);
}

// ---- ひっさつの Lv10 の威力が分からないものを埋める（2026-12-18 にゆうさぶろうさんの了承：「同じ攻撃回数の類似の技があれば寄せてよい」）
// 1. GAME-e にその技の Lv10 があり、回数も同じ → そのまま使う（Lv1 が攻略大百科とちがう・GAME-e に Lv1 が無いため、上では入れなかったもの）
// 2. それ以外は「推定」（power10Guess）：Lv1 の威力・回数・技の種類（ダメージ／回復／吸収など。GAME-e の属性から）が同じひっさつの
//    Lv10 を数え、いちばん多い値が2件以上・75%以上なら使う。種類が分からない（GAME-e に無い）ものと、
//    Lv1 や回数が GAME-e と攻略大百科でちがう（どちらが正しいか分からない）ものは推定しない
if (existsSync(geFile)) {
  const ge = new Map(JSON.parse(readFileSync(geFile, "utf8")).map((g) => [g.num, g]));
  const pow = (s) => {
    const m = norm(s ?? "").match(/^(\d+)(?:[×xX*](\d+))?$/);
    return m ? { power: +m[1], hits: m[2] ? +m[2] : 1 } : null;
  };
  const kindOf = (y) => {
    const a = ge.get(y.id)?.soultimate?.attr;
    if (!a) return null;
    return /^(物理攻撃|特殊攻撃|[火水雷土氷風]属性)$/.test(a) ? "ダメージ" : a;
  };
  const keyOf = (y) => {
    const s = y.moves.soultimate;
    return `${s.power}×${s.hits ?? 1}・${kindOf(y)}`;
  };
  // 推定のもとにするのは、GAME-e か教わった Lv10 だけ（推定した値は使わない）
  const known = new Map();
  for (const y of yokai) {
    if (y.moves?.soultimate?.power10 == null || !kindOf(y)) continue;
    const k = keyOf(y);
    if (!known.has(k)) known.set(k, []);
    known.get(k).push(y.moves.soultimate.power10);
  }
  const fromGe = [];
  const guessed = [];
  const skipped = [];
  for (const y of yokai) {
    const s = y.moves?.soultimate;
    if (!s || s.power10 != null || y.name === "マッサラニャン") continue; // マイニャンのひっさつは選んだものなので埋めない
    const g = ge.get(y.id)?.soultimate;
    const p1 = pow(g?.lv1);
    const p10 = pow(g?.lv10);
    const hits = s.hits ?? 1;
    if (p10 && p10.hits === hits && (!p1 || p1.hits === hits)) {
      s.power10 = p10.power;
      fromGe.push(`${y.name} ${p10.power}`);
      continue;
    }
    if (p1 && (p1.power !== s.power || p1.hits !== hits)) {
      skipped.push(`${y.name}（Lv1 が攻略大百科 ${s.power}${hits > 1 ? "×" + hits : ""}／GAME-e ${g.lv1}）`);
      continue;
    }
    const refs = kindOf(y) ? (known.get(keyOf(y)) ?? []) : [];
    const count = new Map();
    for (const v of refs) count.set(v, (count.get(v) ?? 0) + 1);
    const [top, n] = [...count].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
    if (top != null && n >= 2 && n / refs.length >= 0.75) {
      s.power10 = top;
      s.power10Guess = true;
      guessed.push(`${y.name} ${s.power}→${top}`);
    } else {
      skipped.push(`${y.name}（${kindOf(y) ? `似た技 ${refs.length}件` : "技の種類が分からない"}）`);
    }
  }
  console.log(`ひっさつの Lv10 を埋めた: GAME-e の Lv10 ${fromGe.length}件（${fromGe.join("、")}）・推定 ${guessed.length}件`);
  console.log(`  推定: ${guessed.join("、")}`);
  console.log(`  埋めなかった ${skipped.length}件: ${skipped.join("、")}`);
}

// 同じ名前の妖怪（ＵＳＡピョンの形態ちがい）は、形態名（無ければスキル名）で見分ける
const nameCount = new Map();
for (const y of yokai) nameCount.set(y.name, (nameCount.get(y.name) ?? 0) + 1);
for (const y of yokai) {
  if (nameCount.get(y.name) <= 1) continue;
  if (forms.has(y.id)) y.variant = forms.get(y.id);
  else if (!forms.size) y.variant = y.skill;
}
const dupLabels = yokai.filter((y, i) => yokai.findIndex((z) => z.name === y.name && z.variant === y.variant) !== i);
if (dupLabels.length) problems.push(`見分けられない同名: ${dupLabels.map((y) => y.id + y.name).join(", ")}`);

// ---- スキル（名前 → 説明）
const skills = {};
for (const [name, desc] of readTable("ABILITY_latest.html")) {
  if (!name) continue;
  if (skills[name] && skills[name] !== desc) {
    if (!skills[name].includes(desc)) skills[name] += "\n／" + desc;
  } else skills[name] = desc;
}
const noSkill = yokai.filter((y) => y.skill && !skills[y.skill]);
if (noSkill.length) problems.push(`スキル説明が見つからない: ${noSkill.length}件（例: ${noSkill.slice(0, 5).map((y) => y.name + "=" + y.skill).join(", ")}）`);

// ---- そうび
const equipment = readTable("EQUIPMENT_latest.html")
  .filter((r) => r[0])
  .map(([name, desc, effect, effect2, str, spr, def, spd]) => ({
    name,
    desc: [desc, effect, effect2].filter(Boolean).join("\n"),
    bonus: [Number(str) || 0, Number(spr) || 0, Number(def) || 0, Number(spd) || 0],
  }));

// ---- こん（同じ名前は1つにまとめる）
const souls = [];
const soulSeen = new Map();
for (const [name, desc, effect, effect2] of readTable("SOUL_latest.html")) {
  if (!name) continue;
  const text = [desc, effect, effect2].filter(Boolean).join("\n");
  if (soulSeen.has(name)) {
    const s = soulSeen.get(name);
    if (s.desc !== text && !s.desc.includes(text)) s.desc += "\n／" + text;
    continue;
  }
  const s = { name, desc: text };
  soulSeen.set(name, s);
  souls.push(s);
}
// 対戦勢の通称で探せるように、効果の説明からタグを付ける（表示はゲーム内の名前のまま）
const soulTags = [
  ["我慢", /ＨＰ１で耐える/],
  ["果実", /気絶したとき味方全員のＨＰを/],
  ["怨念", /怨みで/],
  ["妖術軽減", /妖術で受けるダメージが/],
  ["山田", /ＨＰが減るほど妖術で/],
  ["無敵", /^むてき魂$/],
  ["隠密", /^おんみつ魂$/],
];
for (const s of souls) {
  const flat = s.desc.replace(/\s/g, "");
  const tags = soulTags.filter(([, re]) => re.test(flat) || re.test(s.name)).map(([t]) => t);
  if (tags.length) s.tags = tags;
}
console.log("魂のタグ: " + soulTags.map(([t]) => `${t}=${souls.filter((s) => s.tags?.includes(t)).length}件`).join(" "));

// ---- マイニャンの能力の型（ニャン輩）
const nyanFile = join(root, "data-src", "gamepedia", "nyanpai.json");
const nyanpai = existsSync(nyanFile) ? JSON.parse(readFileSync(nyanFile, "utf8")) : [];

out("yokai.json", yokai);
out("nyanpai.json", nyanpai);
out("skills.json", skills);
out("equipment.json", equipment);
out("souls.json", souls);
console.log(problems.length ? `\n要確認 ${problems.length}件:\n- ` + problems.join("\n- ") : "\n食い違いなし");
