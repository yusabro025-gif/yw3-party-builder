// data-src/togenyan/ と data-src/gamepedia/ の元データから src/data/*.json を作る。
// 使い方: npm run data
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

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
  console.log(`攻略大百科: ${gp.size}件のうち ${joined}件を結びつけた（装備枠2つ: ${yokai.filter((y) => y.equipSlots === 2).length}匹）`);
} else {
  console.log("攻略大百科のデータ（data-src/gamepedia/monsters.json）が無いので、ランク・種族・装備枠は入れない");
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
