// 攻略大百科（youkai.gamepedia.jp）の妖怪一覧と妖怪ページから、ゲームの事実（数値・区分）だけを抜き出す。
// サイトの文章（説明文・攻略記事）は使わない。サーバーに負担をかけないよう、1ページずつ間をあけて取得する。
//
// 使い方: node scripts/fetch-gamepedia.mjs <HTMLを置くフォルダ>
//   取得済みのページは取り直さない。結果は data-src/gamepedia/monsters.json に書く。
//   OFFLINE=1 を付けると、取得済みのページだけで抜き出す（試すとき用）。
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const cache = process.argv[2];
if (!cache) {
  console.error("使い方: node scripts/fetch-gamepedia.mjs <HTMLを置くフォルダ>");
  process.exit(1);
}
const BASE = "https://youkai.gamepedia.jp/yw3/monsters";
const WAIT_MS = 1500;
const OUT = new URL(process.env.OFFLINE ? "../data-src/gamepedia/monsters.offline-test.json" : "../data-src/gamepedia/monsters.json", import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(`${cache}/list`, { recursive: true });
mkdirSync(`${cache}/detail`, { recursive: true });

async function get(url, file) {
  if (existsSync(file)) return readFileSync(file, "utf8");
  if (process.env.OFFLINE) return null;
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (res.status === 404) return null;
  if (res.status !== 200) throw new Error(`${url}: status ${res.status}`);
  const t = await res.text();
  writeFileSync(file, t);
  await sleep(WAIT_MS);
  return t;
}

// 1. 一覧（番号順、1ページ20匹）
const list = [];
for (let p = 1; p <= 60; p++) {
  const t = await get(p === 1 ? BASE : `${BASE}/page/${p}`, `${cache}/list/p${String(p).padStart(2, "0")}.html`);
  if (!t) break;
  const parts = t.split(/<a href="https:\/\/youkai\.gamepedia\.jp\/yw3\/monsters\/(\d+)">\s*<div class="media media-monster">/).slice(1);
  if (!parts.length) break;
  for (let i = 0; i < parts.length; i += 2) {
    const body = parts[i + 1].split('<div class="clearfix">')[0];
    const lab = (k) => [...body.matchAll(new RegExp(`label-${k} label-${k}-[^"]*">([^<]*)<`, "g"))].map((m) => m[1]);
    list.push({
      gid: +parts[i],
      num: +(body.match(/label-number">([^<]*)</)?.[1] ?? 0),
      name: body.match(/label-number">[^<]*<\/span>([^<]*)</)?.[1].trim() ?? "",
      tribe: lab("monster_species")[0] ?? null,
      rank: lab("monster_rank")[0] ?? null,
    });
  }
}
console.log("一覧", list.length, "匹");

// 2. 妖怪ページ
const text = (s) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const out = [];
let n = 0;
for (const it of list) {
  if (!it.num) continue; // 番号の無い妖怪（登場不明）は使わない
  const t = await get(`${BASE}/${it.gid}`, `${cache}/detail/${it.gid}.html`);
  if (++n % 50 === 0) console.log("妖怪ページ", n);
  if (!t) continue;
  // 通常バトルの能力だけ（バスターズTの能力より前）
  const start = t.indexOf("の能力</h3>");
  const end = t.indexOf("バスターズTでの能力");
  const sec = t.slice(start, end > start ? end : undefined);
  const head = t.slice(0, start);
  const slot = sec.match(/<th>装備枠<\/th>\s*<td>\s*(\d)つ/);
  const wait = sec.match(/<th>待機時間<\/th>\s*<td>\s*(\d+)\s*<\/td>/);
  const move = (label) => {
    const m = sec.match(new RegExp(`<small>${label}</small>\\s*(?:<a[^>]*>)?([^<]*)(?:</a>)?</h4>(.*?)(?:<hr|</div></div></div>)`, "s"));
    if (!m) return null;
    const power = m[2].match(/<small>(?:威力|いりょく)<\/small>\s*(?:<span class="label[^"]*">([^<]*)<\/span>\s*)?<b>(\d+)<\/b>(?:\s*x\s*(\d+))?/);
    return {
      name: text(m[1]),
      ...(power ? { element: power[1] ?? undefined, power: +power[2], hits: power[3] ? +power[3] : undefined } : {}),
    };
  };
  out.push({
    num: it.num,
    name: it.name,
    tribe: it.tribe,
    rank: it.rank,
    equipSlots: slot ? +slot[1] : null,
    wait: wait ? +wait[1] : null,
    strong: [...head.matchAll(/label-strong-([^"]+)"/g)].map((m) => m[1].trim()),
    weak: [...head.matchAll(/label-weak-([^"]+)"/g)].map((m) => m[1].trim()),
    attack: move("攻撃"),
    technique: move("妖術"),
    inspirit: move("とりつき"),
    soultimate: move("必殺技"),
  });
}

mkdirSync(new URL("../data-src/gamepedia/", import.meta.url), { recursive: true });
writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
const missing = (k) => out.filter((x) => x[k] == null).map((x) => x.name);
console.log("書き出し", out.length, "匹 →", OUT.pathname);
console.log("装備枠が読めない:", missing("equipSlots").join("、") || "なし");
console.log("待機時間が読めない:", missing("wait").join("、") || "なし");
console.log("装備枠2つ:", out.filter((x) => x.equipSlots === 2).map((x) => x.name).join("、"));
console.log("必殺技が読めない:", missing("soultimate").join("、") || "なし");
