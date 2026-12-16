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

console.log(`\n${ng === 0 ? "全部OK" : "失敗あり"}（${ok}件OK・${ng}件NG）`);
process.exit(ng ? 1 : 0);
