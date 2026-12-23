// 投稿ごとのページ（p/<投稿のID>/index.html）を作る。
// Discord などのリンクの見出しは、URLの # より後ろを見ずに、届いたページの og:title から作られる。
// そこで、パーティ名を見出しに入れた小さなページを投稿ごとに置き、開いた人は投稿の画面（#post=…）へ移す。
//   node scripts/post-pages.ts build … dist/p/ にページを作る（npm run build のあとに使う）
//   node scripts/post-pages.ts check … 公開中のページと今の投稿を比べ、作り直しが要るかを出す
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { SITE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "../src/config.ts";

export interface PagePost {
  id: string;
  name: string;
  genre: string;
  author: string;
  /** 6体の妖怪のID（0〜2がメイン、3〜5がサブ）。空きは null */
  yokai: (number | null)[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const VERSION_FILE = "p/version.txt";

const yokaiList = JSON.parse(readFileSync(new URL("../src/data/yokai.json", import.meta.url), "utf8")) as { id: number; name: string; variant?: string }[];
const yokaiNames = new Map(yokaiList.map((y) => [y.id, y.variant ? `${y.name}（${y.variant}）` : y.name]));

// 名前などは投稿した人が自由に書けるので、HTMLとして働く文字と制御文字は必ず無害にする
const esc = (s: string) =>
  s
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ")
    .replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Data API の1行を、ページに使う形に直す。おかしな行は null */
export function toPagePost(v: unknown): PagePost | null {
  const r = (v ?? {}) as Record<string, unknown>;
  if (typeof r.id !== "string" || !UUID.test(r.id)) return null;
  const s = (x: unknown) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim() : "");
  const m = Array.isArray(r.m) ? r.m : [];
  return {
    id: r.id,
    name: s(r.name),
    genre: s(r.genre),
    author: s(r.author),
    yokai: Array.from({ length: 6 }, (_, i) => (Array.isArray(m[i]) && typeof m[i][0] === "number" ? m[i][0] : null)),
  };
}

export function postTitle(p: PagePost): string {
  return p.name || "名前のないパーティ";
}

export function postDescription(p: PagePost): string {
  const names = (ids: (number | null)[]) => ids.map((id) => (id == null ? undefined : yokaiNames.get(id))).filter(Boolean).join("・");
  const [main, sub] = [names(p.yokai.slice(0, 3)), names(p.yokai.slice(3))];
  return [
    [p.genre && `ジャンル：${p.genre}`, p.author && `作った人：${p.author}`].filter(Boolean).join("　"),
    main && `メイン：${main}`,
    sub && `サブ：${sub}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function renderPostPage(p: PagePost): string {
  const title = esc(postTitle(p));
  const desc = esc(postDescription(p));
  const to = `../../#post=${p.id}`;
  return `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
    <meta name="description" content="${desc}" />
    <meta property="og:type" content="article" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${desc}" />
    <meta property="og:url" content="${SITE_URL}p/${p.id}/" />
    <meta name="twitter:card" content="summary" />
    <script>location.replace("${to}")</script>
  </head>
  <body>
    <p><a href="${to}">「${title}」を開く</a></p>
  </body>
</html>
`;
}

/** 全部のページの中身から作る目印。投稿が増える・名前が変わる・消えると変わる */
export function pagesVersion(posts: PagePost[]): string {
  const h = createHash("sha256");
  for (const p of [...posts].sort((a, b) => (a.id < b.id ? -1 : 1))) h.update(renderPostPage(p));
  return h.digest("hex");
}

/** 見えている投稿を全部読む（隠した投稿は、DBの側で外れている） */
async function fetchPosts(): Promise<PagePost[]> {
  const posts = new Map<string, PagePost>();
  for (let offset = 0; ; ) {
    const q = new URLSearchParams({ select: "id,name,genre,author,m:party->m", order: "created_at.asc,id.asc", limit: "1000", offset: String(offset) });
    const res = await fetch(`${SUPABASE_URL}/rest/v1/posts?${q}`, { headers: { apikey: SUPABASE_PUBLISHABLE_KEY }, signal: AbortSignal.timeout(20000) });
    // 管理者が「みんなのパーティ」をまるごと見えなくしているあいだは、投稿のページも出さない
    if (res.status === 401 || res.status === 403) return [];
    if (!res.ok) throw new Error(`投稿を読めませんでした（${res.status}）`);
    const rows: unknown = await res.json();
    if (!Array.isArray(rows)) throw new Error("投稿の形が正しくありません");
    if (!rows.length) return [...posts.values()];
    for (const p of rows.map(toPagePost)) if (p) posts.set(p.id, p);
    offset += rows.length;
  }
}

async function build() {
  const posts = await fetchPosts();
  const dist = new URL("../dist/", import.meta.url);
  for (const p of posts) {
    const dir = new URL(`p/${p.id}/`, dist);
    mkdirSync(dir, { recursive: true });
    writeFileSync(new URL("index.html", dir), renderPostPage(p));
  }
  mkdirSync(new URL("p/", dist), { recursive: true });
  writeFileSync(new URL(VERSION_FILE, dist), pagesVersion(posts));
  console.log(`投稿のページを ${posts.length} 件作りました`);
}

async function check() {
  const now = pagesVersion(await fetchPosts());
  const res = await fetch(`${SITE_URL}${VERSION_FILE}?t=${Date.now()}`, { signal: AbortSignal.timeout(20000) });
  if (!res.ok && res.status !== 404) throw new Error(`公開中のサイトを読めませんでした（${res.status}）`);
  const changed = !res.ok || (await res.text()).trim() !== now;
  console.log(changed ? "投稿が変わっています。作り直します" : "投稿は変わっていません");
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\n`);
}

if (import.meta.main) {
  const mode = process.argv[2];
  if (mode !== "build" && mode !== "check") {
    console.error("使い方：node scripts/post-pages.ts build | check");
    process.exit(1);
  }
  try {
    await (mode === "build" ? build() : check());
  } catch (e) {
    // 投稿のサーバーが止まっていても、サイトの公開は止めない。目印を置かないので、次の見回りで作り直す
    console.log(`::warning::${e instanceof Error ? e.message : String(e)}`);
  }
}
