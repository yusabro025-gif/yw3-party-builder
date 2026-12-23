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
const withPos = (await post(party("初期位置", [1,2,3,null,null,null], { i: [9, null, 1] }), [], "abcdef12", "198.51.100.77")).rows?.[0]?.id;
check("初期位置（i）つきで投稿でき、そのまま読める", JSON.stringify((await asAnon("select party from public.posts where id = $1", [withPos])).rows?.[0]?.party?.i) === "[9,null,1]");
await db.query("delete from public.posts where id = $1", [withPos]);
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

// ---- コメント
const cp = (await post(party("コメント用", [1, 2, 3, null, null, null]), [], "postkey99", "192.0.2.200")).rows[0].id;
const comment = (body, ip = "100.64.1.1", author = "ゆう", key = "cmtkey01", postId = cp) =>
  asAnon("select * from public.create_comment($1::uuid, $2, $3, $4)", [postId, author, body, key], ip);
const ccount = async () => (await asAnon("select comment_count as n from public.posts where id = $1", [cp])).rows?.[0]?.n;
const c1 = await comment("時空犬にこの魂は合いますね！");
check("コメントを書ける", !!c1.rows?.[0]?.id && c1.rows[0].body === "時空犬にこの魂は合いますね！", c1.error);
check("コメントの数が増える", (await ccount()) === 1);
check("コメントを読める", (await asAnon("select body, author from public.comments where post_id = $1", [cp])).rows?.[0]?.author === "ゆう");
check("名前が空でも書ける", !!(await comment("なるほど", "100.64.1.2", "  ")).rows?.[0]?.id);
check("空のコメントは断る", /1〜300文字/.test((await comment("   ", "100.64.1.3")).error ?? ""));
check("301文字は断る", /1〜300文字/.test((await comment("あ".repeat(301), "100.64.1.3")).error ?? ""));
check("300文字は書ける", !!(await comment("あ".repeat(300), "100.64.1.3")).rows?.[0]?.id);
check("改行が多すぎると断る", /改行/.test((await comment("あ\n".repeat(10) + "い", "100.64.1.3")).error ?? ""));
check("URLは断る", /リンク/.test((await comment("見て https://example.com", "100.64.1.4")).error ?? ""));
check("www. も断る", /リンク/.test((await comment("www.example.com", "100.64.1.4")).error ?? ""));
check("短縮URLも断る", /リンク/.test((await comment("youtu.be/abc", "100.64.1.4")).error ?? ""));
check("名前にURLは断る", /リンク/.test((await comment("ふつう", "100.64.1.4", "bit.ly/x")).error ?? ""));
check("ふつうの「。」や数字は通る", !!(await comment("Lv.60 で 1.5倍。強い", "100.64.1.4")).rows?.[0]?.id);
check("名前31文字は断る", /30文字/.test((await comment("ふつう", "100.64.1.4", "あ".repeat(31))).error ?? ""));
check("ない投稿には書けない", /見つかりません/.test((await comment("x", "100.64.1.5", "", "cmtkey01", "00000000-0000-4000-8000-000000000000")).error ?? ""));
check("表へ直接は書けない", !!(await asAnon("insert into public.comments (post_id, body) values ($1, 'x')", [cp])).error);
check("コメントを直接は書き換えられない", !!(await asAnon("update public.comments set body = 'x'")).error);
check("comment_count は直接書き換えられない", !!(await asAnon("update public.posts set comment_count = 99 where id = $1", [cp])).error);
check("コメントの合言葉と書いた人は読めない", !!(await asAnon("select * from private.comment_keys")).error);
const cols = Object.keys((await asAnon("select * from public.comments limit 1")).rows?.[0] ?? {});
check("コメントの列に秘密が無い", !cols.some((c) => /key|who|ip/.test(c)), cols.join(","));
// 連投
for (let i = 0; i < 5; i++) await comment(`連投${i}`, "100.64.2.1");
check("同じ人は10分に5件まで", /続いています/.test((await comment("6件目", "100.64.2.1")).error ?? ""));
// 消す
const c1id = c1.rows[0].id;
check("合言葉ちがいでは消せない", (await asAnon("select public.delete_comment($1::uuid, 'wrongkey') as ok", [c1id])).rows?.[0]?.ok === false);
const before = await ccount();
check("書いた人の合言葉で消せる", (await asAnon("select public.delete_comment($1::uuid, 'cmtkey01') as ok", [c1id])).rows?.[0]?.ok === true);
check("消すと数が減る", (await ccount()) === before - 1);
const c2id = (await comment("投稿者が消す用", "100.64.3.1", "だれか", "otherkey1")).rows[0].id;
check("投稿した人の合言葉でも消せる", (await asAnon("select public.delete_comment($1::uuid, 'postkey99') as ok", [c2id])).rows?.[0]?.ok === true);
const other = (await post(party("別の投稿", [4, null, null, null, null, null]), [], "otherpost1", "192.0.2.201")).rows[0].id;
const c3id = (await comment("別の投稿の合言葉では消せない", "100.64.3.2", "", "zzzzzz01")).rows[0].id;
check("別の投稿の合言葉では消せない", (await asAnon("select public.delete_comment($1::uuid, 'otherpost1') as ok", [c3id])).rows?.[0]?.ok === false);
// 通報
const rc = (ip) => asAnon("select public.report_comment($1::uuid, '悪口・いやがらせ') as ok", [c3id], ip);
check("コメントを通報できる", (await rc("100.64.4.1")).rows?.[0]?.ok === true);
check("同じ人の2回目は受け付けない", (await rc("100.64.4.1")).rows?.[0]?.ok === false);
const n3 = await ccount();
await rc("100.64.4.2");
check("2人ではまだ見える", (await asAnon("select count(*)::int n from public.comments where id = $1", [c3id])).rows?.[0]?.n === 1);
await rc("100.64.4.3");
check("3人から通報されると隠れる", (await asAnon("select count(*)::int n from public.comments where id = $1", [c3id])).rows?.[0]?.n === 0);
check("隠れると数が減る", (await ccount()) === n3 - 1);
check("通報の記録は読めない", !!(await asAnon("select * from private.comment_reports")).error);
await db.exec(`delete from private.comment_reports where comment_id = '${c3id}'; update public.comments set hidden = false where id = '${c3id}';`);
check("管理者が戻すと数も戻る", (await ccount()) === n3);
await db.exec(`update public.comments set hidden = true where id = '${c3id}'`);
check("Table Editor で隠しても数が合う", (await ccount()) === n3 - 1);
// 投稿を隠す・消す
await db.exec(`update public.posts set hidden = true where id = '${cp}'`);
check("隠れた投稿のコメントは見えない", (await asAnon("select count(*)::int n from public.comments where post_id = $1", [cp])).rows?.[0]?.n === 0);
check("隠れた投稿には書けない", /見つかりません/.test((await comment("x", "100.64.5.1")).error ?? ""));
await db.exec(`update public.posts set hidden = false where id = '${cp}'`);
const total = (await db.query("select count(*)::int n from public.comments where post_id = $1", [cp])).rows[0].n;
check("消す前にコメントがある", total > 0);
await asAnon("select public.delete_post($1::uuid, 'postkey99')", [cp]);
check("投稿を消すとコメントも消える", (await db.query("select count(*)::int n from public.comments where post_id = $1", [cp])).rows[0].n === 0
  && (await db.query("select count(*)::int n from private.comment_keys k left join public.comments c on c.id = k.comment_id where c.id is null")).rows[0].n === 0);
// 100件まで
await db.exec(`update public.posts set comment_count = 100 where id = '${other}'`);
check("1つの投稿に100件まで", /100件まで/.test((await comment("101件目", "100.64.6.1", "", "cmtkey01", other)).error ?? ""));

// ---- 投稿の編集（合言葉＝投稿したブラウザが覚えている鍵）
const ep = (await post(party("編集前", [1, 2, 3, null, null, null], { g: "耐久", a: "前の名前" }), ["イサマシの陣"], "editkey123", "192.0.2.210")).rows[0].id;
await asAnon("select public.like_post($1::uuid)", [ep], "198.51.100.31");
await asAnon("select public.rate_post($1::uuid, 4)", [ep], "198.51.100.31");
await comment("編集前のコメント", "100.64.7.1", "", "cmtkey77", ep);
const upd = (p, key = "editkey123", forms = [], id = ep, ip = "203.0.113.99") =>
  asAnon("select public.update_post($1::uuid, $2, $3::jsonb, $4::text[]) as at", [id, key, JSON.stringify(p), forms], ip);
const row = async () => (await db.query("select name, genre, author, yokai_ids, formations, party, created_at, updated_at, like_count, rating_counts, comment_count from public.posts where id = $1", [ep])).rows[0];
const r0 = await row();
check("編集していない投稿は updated_at が空", r0.updated_at === null);
const u1 = await upd(party("編集後", [7, 8, 9, 10, 11, 12], { g: "たこうらみ", a: "新しい名前" }), "editkey123", ["真・ゴーケツの陣"]);
const r1e = await row();
check("合言葉が合えば編集できる", !!u1.rows?.[0]?.at, u1.error);
check("名前・ジャンル・作者・中身が変わる", r1e.name === "編集後" && r1e.genre === "たこうらみ" && r1e.author === "新しい名前" && r1e.party.n === "編集後");
check("絞り込み用の妖怪と陣も変わる", JSON.stringify(r1e.yokai_ids) === "[7,8,9,10,11,12]" && JSON.stringify(r1e.formations) === '["真・ゴーケツの陣"]');
check("編集した時刻が入る", r1e.updated_at !== null);
check("投稿した日時は変わらない", +r1e.created_at === +r0.created_at);
check("いいね・評価・コメントは残る", r1e.like_count === 1 && r1e.rating_counts.join() === "0,0,0,1,0" && r1e.comment_count === 1);
check("updated_at を一覧で読める", (await asAnon("select updated_at from public.posts where id = $1", [ep])).rows?.[0]?.updated_at != null);
check("合言葉がちがうと編集できない", /投稿したブラウザ/.test((await upd(party("乗っ取り", [1, null, null, null, null, null]), "wrongkey9")).error ?? "") && (await row()).name === "編集後");
check("合言葉なしでは編集できない", !!(await upd(party("乗っ取り", [1, null, null, null, null, null]), null)).error && (await row()).name === "編集後");
check("ない投稿は編集できない", /見つかりません/.test((await upd(party("x", [1, null, null, null, null, null]), "editkey123", [], "00000000-0000-4000-8000-000000000000")).error ?? ""));
check("編集でも名前が空なら断る", /パーティ名/.test((await upd(party("  ", [1, null, null, null, null, null]))).error ?? ""));
check("編集でも妖怪0体は断る", /1体以上/.test((await upd(party("空", [null, null, null, null, null, null]))).error ?? ""));
check("編集でもおかしな陣は断る", /陣/.test((await upd(party("陣", [1, null, null, null, null, null]), "editkey123", ["最強の陣"])).error ?? ""));
check("編集でも大きすぎるデータは断る", /大きすぎ/.test((await upd(party("大", [1, null, null, null, null, null], { o: "あ".repeat(6000) }))).error ?? ""));
check("断られた編集では中身が変わらない", (await row()).name === "編集後");
check("表を直接は書き換えられない", !!(await asAnon("update public.posts set name = 'x' where id = $1", [ep])).error);
check("編集の記録は読めない", !!(await asAnon("select * from private.post_edits")).error);
check("形を確かめる関数は直接呼べない", !!(await asAnon("select * from private.parse_party('{}'::jsonb, '{}')")).error);
await db.exec(`update public.posts set hidden = true where id = '${ep}'`);
check("非表示の投稿は編集できない", /非表示/.test((await upd(party("隠れたあと", [1, null, null, null, null, null]))).error ?? ""));
check("非表示のまま（編集で戻らない）", (await row()).name === "編集後" && (await db.query("select hidden from public.posts where id = $1", [ep])).rows[0].hidden === true);
await db.exec(`update public.posts set hidden = false where id = '${ep}'`);
for (let i = 2; i <= 20; i++) await upd(party(`編集${i}`, [1, null, null, null, null, null]));
check("1日20回まで編集できる", (await row()).name === "編集20");
check("21回目は断る", /明日/.test((await upd(party("21回目", [1, null, null, null, null, null]))).error ?? "") && (await row()).name === "編集20");
await db.exec(`update private.post_edits set at = at - interval '25 hours' where post_id = '${ep}'`);
check("1日たてばまた編集できる", !!(await upd(party("次の日", [1, null, null, null, null, null]))).rows?.[0]?.at && (await row()).name === "次の日");
check("編集のあとも合言葉で消せる", (await asAnon("select public.delete_post($1::uuid, 'editkey123') as ok", [ep])).rows?.[0]?.ok === true);
check("消すと編集の記録も消える", (await db.query("select count(*)::int n from private.post_edits where post_id = $1", [ep])).rows[0].n === 0);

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
