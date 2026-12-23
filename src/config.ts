// 「みんなのパーティ」の保存先（Supabase）。
// ここの鍵は Publishable key：サイトに埋め込んで公開する前提の鍵で、できるのは
// 「投稿を読む」「create_post / delete_post を呼ぶ」だけ（supabase/schema.sql で決めている）。
// Secret key（sb_secret_…）や service_role の鍵は、ここにもどこにも書かないこと。
export const SUPABASE_URL = "https://jswdztgzkmgzrisfmxln.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_Wttn4gvW1jLvp8QJHjGydQ_Ax3hhV7q";
// 公開中のサイト（最後は / ）。投稿ごとのページを作るとき（scripts/post-pages.ts）に使う
export const SITE_URL = "https://yusabro025-gif.github.io/yw3-party-builder/";
