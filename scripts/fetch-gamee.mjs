// ゲーム攻略情報 GAME-e（game-e.com）の妖怪大辞典から、技の威力（Lv1・Lv10）と必殺技の範囲だけを抜き出す。
// サイトの画像と文章（説明文）は使わない。範囲は「どの形か」の番号だけを持ち、絵はサイトで描く。
// サーバーに負担をかけないよう、1ページずつ間をあけて取得する。
//
// 使い方: node scripts/fetch-gamee.mjs <HTMLを置くフォルダ>
//   取得済みのページは取り直さない。結果は data-src/gamee/moves.json に書く。
//   OFFLINE=1 を付けると、取得済みのページだけで抜き出す（試すとき用）。LIMIT=5 で最初の5匹だけ。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const cache = process.argv[2];
if (!cache) {
  console.error("使い方: node scripts/fetch-gamee.mjs <HTMLを置くフォルダ>");
  process.exit(1);
}
const BASE = "https://game-e.com/youkai-watch3";
const WAIT_MS = 1500;
const OUT = new URL(process.env.OFFLINE ? "../data-src/gamee/moves.offline-test.json" : "../data-src/gamee/moves.json", import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sjis = new TextDecoder("shift_jis");
mkdirSync(`${cache}/detail`, { recursive: true });

async function get(url, file) {
  if (existsSync(file)) return readFileSync(file, "utf8");
  if (process.env.OFFLINE) return null;
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (res.status === 404) return null;
  if (res.status !== 200) throw new Error(`${url}: status ${res.status}`);
  const t = sjis.decode(await res.arrayBuffer());
  writeFileSync(file, t);
  await sleep(WAIT_MS);
  return t;
}

// 1. 妖怪大辞典（全妖怪）の一覧。ボス（B-001…）は使わない
const listHtml = await get(`${BASE}/youkai/youkai-daijiten.php`, `${cache}/list.html`);
if (!listHtml) throw new Error("一覧が取れなかった");
const list = [...listHtml.matchAll(/<th class="contents_game4">(\d{3})<\/th><th class="contents_game4"><a href="\.\/\.\.\/youkai-data\/([^"]+)\.php">.*?<br>([^<]*)<\/a>/g)].map((m) => ({
  num: +m[1],
  page: m[2],
  name: m[3].trim(),
}));
console.log("一覧", list.length, "匹");

// 2. 妖怪ページ
const text = (s) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
function move(t, label) {
  const i = t.indexOf(`<th class="contents_game1">${label}</th>`);
  if (i < 0) return null;
  const table = t.slice(i, t.indexOf("</table>", i));
  const row = table.match(/<tr><th class="contents_game4"[^>]*>(.*?)<\/th>(.*?)<\/tr>/s);
  if (!row) return null;
  const cells = [...row[2].matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map((c) => c[1]);
  const range = cells[3]?.match(/hani\/(\d+)\.gif/);
  return {
    name: text(row[1]),
    lv1: text(cells[0] ?? ""),
    lv10: text(cells[1] ?? ""),
    attr: text(cells[2] ?? ""),
    ...(label === "必殺技" ? { range: range ? +range[1] : null } : {}),
  };
}
const out = [];
let n = 0;
for (const it of list.slice(0, +process.env.LIMIT || undefined)) {
  const t = await get(`${BASE}/youkai-data/${it.page}.php`, `${cache}/detail/${it.page}.html`);
  if (++n % 50 === 0) console.log("妖怪ページ", n);
  if (!t) {
    console.log("取れなかった", it.num, it.name);
    continue;
  }
  out.push({ ...it, attack: move(t, "攻撃"), technique: move(t, "妖術"), soultimate: move(t, "必殺技") });
}
mkdirSync(new URL("../data-src/gamee/", import.meta.url), { recursive: true });
writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
console.log("書いた", out.length, "匹 →", OUT.pathname);
