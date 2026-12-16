// supabase/schema.sql を PGlite（ブラウザ不要の小さな PostgreSQL）で動かして、権限と関数の動きを確かめる
// 実行：npm run test:db
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";

const sqlPath = process.argv[2] ?? new URL("../supabase/schema.sql", import.meta.url);
const db = new PGlite({ extensions: { pgcrypto } });
// Supabase にあるものを用意する
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema extensions;
  grant usage on schema public to anon, authenticated;
`);
const schema = readFileSync(sqlPath, "utf8");
await db.exec(schema);
await db.exec(schema); // 2回目も通るか
console.log("✓ SQL は2回続けて実行できた");

let ok = 0, ng = 0;
const check = (label, cond, extra = "") => { (cond ? ok++ : ng++); console.log(`${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`); };
const asAnon = async (sql, params = [], ip = "203.0.113.5") => {
  await db.exec(`reset role; select set_config('request.headers', '${JSON.stringify({ "x-forwarded-for": ip + ", 10.0.0.1" })}', false); set role anon;`);
  try { return { rows: (await db.query(sql, params)).rows }; }
  catch (e) { return { error: e.message }; }
  finally { await db.exec("reset role;"); }
};

const party = (name, ids, extra = {}) => ({ v: 2, n: name, g: "時空犬", a: "テスト", m: ids.map((id) => [id, 60, 0, null, [0,0,0,0], ["チャージ魂"], null, ""]), s: "", w: "", o: "", ...extra });
const post = (p, forms = [], key = "abcdef12", ip) => asAnon("select public.create_post($1::jsonb, $2::text[], $3) as id", [JSON.stringify(p), forms, key], ip);

const r1 = await post(party("テストPT", [689, 66, 79, 573, 3, null]), ["イサマシの陣"]);
check("匿名で投稿できる", !!r1.rows?.[0]?.id, r1.error);
const id1 = r1.rows?.[0]?.id;

const list = await asAnon("select id, name, genre, author, yokai_ids, formations from public.posts");
check("匿名で一覧を読める", list.rows?.length === 1, JSON.stringify(list.rows?.[0] ?? list.error));
check("妖怪IDを空き枠ぬきで取り出す", JSON.stringify(list.rows?.[0]?.yokai_ids) === "[689,66,79,573,3]");

check("表へ直接は書き込めない", !!(await asAnon("insert into public.posts (name, party) values ('x', '{}')")).error);
check("表を直接は消せない", (await asAnon("delete from public.posts returning id")).rows?.length === 0 || !!(await asAnon("delete from public.posts")).error);
check("合言葉の表は読めない", !!(await asAnon("select * from private.post_keys")).error);
check("連投の記録は読めない", !!(await asAnon("select * from private.post_log")).error);
check("秘密の値は読めない", !!(await asAnon("select * from private.config")).error);

check("名前が空だと断る", /パーティ名/.test((await post(party("  ", [1,2,3,null,null,null]))).error ?? ""));
check("妖怪が0体だと断る", /1体以上/.test((await post(party("空", [null,null,null,null,null,null]))).error ?? ""));
check("6枠でないと断る", /6枠/.test((await post(party("5枠", [1,2,3,4,5]))).error ?? ""));
check("おかしな陣は断る", /陣/.test((await post(party("陣", [1,2,3,null,null,null]), ["最強の陣"])).error ?? ""));
check("短い合言葉は断る", /合言葉/.test((await post(party("鍵", [1,2,3,null,null,null]), [], "abc")).error ?? ""));
check("大きすぎるデータは断る", /大きすぎ/.test((await post(party("大", [1,2,3,null,null,null], { o: "あ".repeat(6000) }))).error ?? ""));
check("真の陣は通る", !!(await post(party("真", [1,2,3,4,5,6]), ["真・ゴーケツの陣"], "abcdef12", "198.51.100.7")).rows?.[0]?.id);

// 同じIPから: 1件目(203.0.113.5) は済み。あと2件で10分3件、4件目は断る
const a2 = await post(party("連投2", [1,null,null,null,null,null]));
const a3 = await post(party("連投3", [1,null,null,null,null,null]));
const a4 = await post(party("連投4", [1,null,null,null,null,null]));
check("同じ人は10分に3件まで", !!a2.rows && !!a3.rows && /続いて/.test(a4.error ?? ""), a4.error);
check("別の人は投稿できる", !!(await post(party("別の人", [1,null,null,null,null,null]), [], "abcdef12", "192.0.2.9")).rows);

check("合言葉がちがうと消せない", (await asAnon("select public.delete_post($1::uuid, 'wrongkey') as ok", [id1])).rows?.[0]?.ok === false);
check("合言葉が合えば消せる", (await asAnon("select public.delete_post($1::uuid, 'abcdef12') as ok", [id1])).rows?.[0]?.ok === true);
check("消した投稿は一覧にない", (await asAnon("select count(*)::int as n from public.posts where id = $1", [id1])).rows?.[0]?.n === 0);
check("合言葉の行も一緒に消える", (await db.query("select count(*)::int as n from private.post_keys where post_id = $1", [id1])).rows[0].n === 0);

await db.exec("update public.posts set hidden = true where name = '別の人'");
check("hidden の投稿は見えない", (await asAnon("select count(*)::int as n from public.posts where name = '別の人'")).rows?.[0]?.n === 0);

const ipStored = (await db.query("select who from private.post_log")).rows.map((r) => r.who);
check("IPはそのまま残っていない", ipStored.every((w) => /^[0-9a-f]{64}$/.test(w)) && !ipStored.some((w) => w.includes("203.0.113")));

// ---- いいね
const tgt = (await post(party("いいね用", [1, 2, 3, null, null, null]), [], "abcdef12", "192.0.2.100")).rows[0].id;
const like = (ip) => asAnon("select public.like_post($1::uuid) as n", [tgt], ip);
const unlike = (ip) => asAnon("select public.unlike_post($1::uuid) as n", [tgt], ip);
check("いいねできる", (await like("198.51.100.1")).rows?.[0]?.n === 1);
check("同じ人の2回目は数えない", (await like("198.51.100.1")).rows?.[0]?.n === 1);
check("別の人のいいねは数える", (await like("198.51.100.2")).rows?.[0]?.n === 2);
check("一覧の like_count に出る", (await asAnon("select like_count from public.posts where id = $1", [tgt])).rows?.[0]?.like_count === 2);
check("いいねを取り消せる", (await unlike("198.51.100.1")).rows?.[0]?.n === 1);
check("していない人の取り消しは数を変えない", (await unlike("198.51.100.9")).rows?.[0]?.n === 1);
check("like_count は直接書き換えられない", !!(await asAnon("update public.posts set like_count = 999 where id = $1", [tgt])).error);
check("いいねの記録は読めない", !!(await asAnon("select * from private.post_likes")).error);
check("ない投稿にはいいねできない", /見つかりません/.test((await asAnon("select public.like_post('00000000-0000-4000-8000-000000000000'::uuid)")).error ?? ""));
check("人気順に並べられる", (await asAnon("select name from public.posts order by like_count desc, created_at desc limit 1")).rows?.[0]?.name === "いいね用");

// ---- 星の評価（いいねとは別）
const rate = (ip, n) => asAnon("select public.rate_post($1::uuid, $2::int) as c", [tgt, n], ip);
const counts = async () => (await asAnon("select rating_counts as c from public.posts where id = $1", [tgt])).rows?.[0]?.c?.join(",");
check("はじめは評価0件", (await counts()) === "0,0,0,0,0");
check("星5をつけられる", (await rate("198.51.100.1", 5)).rows?.[0]?.c?.join(",") === "0,0,0,0,1");
await rate("198.51.100.2", 3);
await rate("198.51.100.3", 4);
check("星ごとの数（内訳）が出る", (await counts()) === "0,0,1,1,1");
check("つけ直すと置きかわる（件数は増えない）", (await rate("198.51.100.1", 2)).rows?.[0]?.c?.join(",") === "0,1,1,1,0");
check("同じ星をもう一度つけても変わらない", (await rate("198.51.100.1", 2)).rows?.[0]?.c?.join(",") === "0,1,1,1,0");
check("星0は断る", /星1〜5/.test((await rate("198.51.100.4", 0)).error ?? ""));
check("星6は断る", /星1〜5/.test((await rate("198.51.100.4", 6)).error ?? ""));
check("小数の星は断る", !!(await asAnon("select public.rate_post($1::uuid, 4.5::numeric)", [tgt], "198.51.100.4")).error || (await counts()) === "0,1,1,1,0");
check("評価を取り消せる", (await asAnon("select public.unrate_post($1::uuid) as c", [tgt], "198.51.100.3")).rows?.[0]?.c?.join(",") === "0,1,1,0,0");
check("していない人の取り消しは数を変えない", (await asAnon("select public.unrate_post($1::uuid) as c", [tgt], "198.51.100.9")).rows?.[0]?.c?.join(",") === "0,1,1,0,0");
check("評価といいねは別に数える", (await asAnon("select like_count from public.posts where id = $1", [tgt])).rows?.[0]?.like_count === 1);
check("rating_counts は直接書き換えられない", !!(await asAnon("update public.posts set rating_counts = '{9,9,9,9,9}' where id = $1", [tgt])).error);
check("評価の記録は読めない", !!(await asAnon("select * from private.post_ratings")).error);
check("ない投稿には評価できない", /見つかりません/.test((await asAnon("select public.rate_post('00000000-0000-4000-8000-000000000000'::uuid, 3)")).error ?? ""));

// ---- 通報
const report = (ip, reason = "悪口・いやがらせ") => asAnon("select public.report_post($1::uuid, $2) as ok", [tgt, reason], ip);
check("通報できる", (await report("203.0.113.21")).rows?.[0]?.ok === true);
check("同じ人の2回目は受け付けない", (await report("203.0.113.21")).rows?.[0]?.ok === false);
check("理由が空だと断る", /理由/.test((await report("203.0.113.22", "  ")).error ?? ""));
check("通報の記録は読めない", !!(await asAnon("select * from private.post_reports")).error);
await report("203.0.113.22");
check("2人の通報ではまだ見える", (await asAnon("select count(*)::int as n from public.posts where id = $1", [tgt])).rows?.[0]?.n === 1);
await report("203.0.113.23");
check("3人から通報されると自動で隠れる", (await asAnon("select count(*)::int as n from public.posts where id = $1", [tgt])).rows?.[0]?.n === 0);
check("隠れた投稿にはいいねできない", /見つかりません/.test((await like("198.51.100.3")).error ?? ""));
check("隠れた投稿には評価できない", /見つかりません/.test((await rate("198.51.100.5", 4)).error ?? ""));
await db.exec(`delete from private.post_reports where post_id = '${tgt}'; update public.posts set hidden = false where id = '${tgt}';`);
check("管理者が確認して戻せる", (await asAnon("select count(*)::int as n from public.posts where id = $1", [tgt])).rows?.[0]?.n === 1);

// ---- 接続元の確かめ
const dbg = (await asAnon("select public.debug_ip_source() as s")).rows?.[0]?.s ?? "";
check("確認用の関数はIPを返さない", /x-forwarded-for:2件/.test(dbg) && !/203\.0\.113|10\.0\.0/.test(dbg), dbg);
check("接続元のハッシュ関数は直接呼べない", !!(await asAnon("select private.client_who()")).error);
await db.exec(`reset role; select set_config('request.headers', '{"cf-connecting-ip":"192.0.2.77","x-forwarded-for":"6.6.6.6, 192.0.2.77"}', false);`);
const whoCf = (await db.query("select private.client_who() as w")).rows[0].w;
await db.exec(`select set_config('request.headers', '{"cf-connecting-ip":"192.0.2.77","x-forwarded-for":"7.7.7.7, 192.0.2.77"}', false);`);
check("cf-connecting-ip があれば、先頭の偽のIPにだまされない", whoCf === (await db.query("select private.client_who() as w")).rows[0].w);

console.log(`\n${ng === 0 ? "全部OK" : "失敗あり"}（${ok}件OK・${ng}件NG）`);
process.exit(ng ? 1 : 0);
