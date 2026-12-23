import { useCallback, useEffect, useState } from "react";
import type { Member, Party } from "./types";
import { GENRE_SUGGESTIONS } from "./lib/data";
import { duplicateParty, newParty, sanitizeParty } from "./lib/party";
import { swapPositions } from "./lib/position";
import { STORAGE_KEY, exportFile, importFile, loadCurrentId, loadParties, saveCurrentId, saveParties } from "./lib/storage";
import { codeFromHash, decodeParty, fromCompact, shareUrl, toCompact } from "./lib/share";
import {
  type PostRow,
  commentDate,
  deletePost,
  forgetMyPost,
  getPost,
  isLiked,
  isReported,
  likePost,
  myPostKey,
  postDate,
  reportPost,
  setLiked,
  setReported,
  unlikePost,
  updatePost,
} from "./lib/posts";
import { PartyList } from "./components/PartyList";
import { SlotGrid, slotLabel } from "./components/SlotGrid";
import { StartPositions } from "./components/StartPositions";
import { MemberEditor } from "./components/MemberEditor";
import { NotesEditor } from "./components/NotesEditor";
import { CreditsDialog, ImageDialog } from "./components/Dialogs";
import { PostDialog } from "./components/PostDialog";
import { Board } from "./components/Board";
import { ReportDialog } from "./components/ReportDialog";
import { RatingPanel } from "./components/RatingPanel";
import { CommentsSection } from "./components/CommentsSection";
import { DATA_CREDIT, DISCLAIMER, GAMEE_CREDIT, GAMEPEDIA_CREDIT } from "./credits";

function initialState() {
  const loaded = loadParties();
  const parties = loaded.length ? loaded : [newParty("はじめてのパーティ")];
  const saved = loadCurrentId();
  return { parties, currentId: parties.some((p) => p.id === saved) ? saved! : parties[0].id };
}

const clearHash = () => history.replaceState(null, "", location.pathname + location.search);
const POST_HASH = /^#post=([0-9a-fA-F-]{36})$/;
// 投稿ごとのページ（scripts/post-pages.ts が作る）のURL。Discord などのリンクの見出しがパーティ名になる。
// 開発用サーバーにはそのページが無いので、# の形のまま使う
const postUrl = (id: string) => (import.meta.env.DEV ? `${location.href.split("#")[0]}#post=${id}` : new URL(`p/${id}/`, location.href.split(/[?#]/)[0]).href);
const SLOT_LABELS = [0, 1, 2, 3, 4, 5].map(slotLabel);

export function App() {
  const [init] = useState(initialState);
  const [parties, setParties] = useState<Party[]>(init.parties);
  const [currentId, setCurrentId] = useState<string | null>(init.currentId);
  const [shared, setShared] = useState<Party | null>(null);
  /** 「みんなのパーティ」から開いた投稿（shared にその中身が入る） */
  const [post, setPost] = useState<PostRow | null>(null);
  /** 開いた投稿の、サーバーにある中身（JSON）。自分の投稿で、これと shared がちがえば「変更あり」 */
  const [postBase, setPostBase] = useState("");
  const [savingPost, setSavingPost] = useState(false);
  const [view, setView] = useState<"mine" | "board">(() => (location.hash === "#posts" ? "board" : "mine"));
  const [slot, setSlot] = useState(0);
  const [dialog, setDialog] = useState<"image" | "credits" | "post" | "report" | null>(null);
  /** 表示中の投稿に、このブラウザでいいねしたか */
  const [liked, setLikedState] = useState(false);
  const [liking, setLiking] = useState(false);
  const [toast, setToast] = useState<string>("");
  const [shareText, setShareText] = useState<string>("");

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? "" : t)), 3000);
  }, []);

  useEffect(() => {
    if (!saveParties(parties)) flash("ブラウザに保存できませんでした（容量がいっぱいかもしれません）");
  }, [parties, flash]);
  useEffect(() => {
    if (currentId) saveCurrentId(currentId);
  }, [currentId]);
  // 別のタブで保存されたら読み直す（タブどうしで上書きし合わないように）
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY && e.key !== null) return;
      const list = loadParties();
      setParties(list.length ? list : [newParty("はじめてのパーティ")]);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  // 表示中のパーティが無くなったら（別のタブで削除など）、先頭のパーティを開く
  useEffect(() => {
    if (!parties.some((p) => p.id === currentId)) setCurrentId(parties[0]?.id ?? null);
  }, [parties, currentId]);

  // URLの # で表示を切り替える：#p=…（共有URL）、#post=…（投稿）、#posts（みんなのパーティ）
  useEffect(() => {
    let seq = 0;
    const load = () => {
      const my = ++seq;
      const h = location.hash;
      const code = codeFromHash(h);
      const pm = POST_HASH.exec(h);
      if (code) {
        setView("mine");
        setPost(null);
        decodeParty(code)
          .then((p) => {
            if (my !== seq) return;
            setShared(p);
            setSlot(0);
          })
          .catch(() => flash("共有URLを読み取れませんでした"));
      } else if (pm) {
        setView("mine");
        getPost(pm[1])
          .then((row) => {
            if (my !== seq) return;
            const p = fromCompact(row.party);
            setShared(p);
            setPostBase(JSON.stringify(p));
            setPost(row);
            setLikedState(isLiked(row.id));
            setSlot(0);
          })
          .catch((e: unknown) => {
            if (my !== seq) return;
            flash(e instanceof Error ? e.message : "投稿を読み込めませんでした");
            location.hash = "posts";
          });
      } else if (h === "#posts") {
        setView("board");
        setShared(null);
        setPost(null);
      } else {
        setView("mine");
        setShared(null);
        setPost(null);
      }
    };
    load();
    window.addEventListener("hashchange", load);
    return () => window.removeEventListener("hashchange", load);
  }, [flash]);

  const current = parties.find((p) => p.id === currentId) ?? null;
  const viewing = shared ?? current;
  /** 表示中の投稿を、このブラウザから投稿したか（編集・削除用の鍵） */
  const myKey = post ? myPostKey(post.id) : undefined;
  /** 自分の投稿を、まだ「投稿を更新」していない変更がある */
  const postDirty = !!(post && shared && myKey && JSON.stringify(shared) !== postBase);
  const leaveOk = () => !postDirty || window.confirm("投稿に反映していない変更があります。変更を捨てて移動しますか？");

  useEffect(() => {
    if (!postDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [postDirty]);

  const update = (patch: Partial<Party>) => {
    if (shared) {
      setShared({ ...shared, ...patch });
      return;
    }
    if (!currentId) return;
    setParties((ps) => ps.map((p) => (p.id === currentId ? { ...p, ...patch, updatedAt: Date.now() } : p)));
  };
  const setMember = (i: number, m: Member) => viewing && update({ members: viewing.members.map((x, j) => (j === i ? m : x)) });
  const swap = (a: number, b: number) => {
    if (!viewing) return;
    const ms = [...viewing.members];
    [ms[a], ms[b]] = [ms[b], ms[a]];
    update({ members: ms, positions: swapPositions(viewing.positions, a, b) });
    setSlot(b);
  };

  const goBoard = () => {
    if (!leaveOk()) return;
    location.hash = "posts";
  };
  const openPost = (id: string) => {
    location.hash = `post=${id}`;
  };
  const goMine = () => {
    if (!leaveOk()) return;
    if (location.hash) history.pushState(null, "", location.pathname + location.search);
    setView("mine");
    setShared(null);
    setPost(null);
  };

  /** ask：投稿の変更が残っていたら、捨ててよいか聞く */
  const select = (id: string, ask = true) => {
    if (ask && !leaveOk()) return;
    setShared(null);
    setPost(null);
    setView("mine");
    clearHash();
    setCurrentId(id);
    setSlot(0);
  };
  const addParty = (p: Party, ask = true) => {
    if (ask && !leaveOk()) return;
    setParties((ps) => [...ps, p]);
    select(p.id, false);
  };

  const saveShared = () => {
    if (!shared) return;
    // 直した中身ごと自分のリストに入るので、変更を捨てるかは聞かない
    addParty(sanitizeParty({ ...shared, createdAt: Date.now(), updatedAt: Date.now() }), false);
    flash("自分のリストに保存しました");
  };

  const remove = () => {
    if (!current) return;
    if (!window.confirm(`「${current.name}」を削除しますか？\n元に戻せません。`)) return;
    const rest = parties.filter((p) => p.id !== current.id);
    const next = rest.length ? rest : [newParty("はじめてのパーティ")];
    setParties(next);
    setCurrentId([...next].sort((a, b) => b.updatedAt - a.updatedAt)[0].id);
    setSlot(0);
  };

  const removePost = async () => {
    if (!post || !myKey) return;
    if (!window.confirm(`投稿「${post.name}」を、みんなのパーティから消しますか？\n元に戻せません。`)) return;
    try {
      if (!(await deletePost(post.id, myKey))) return flash("このブラウザの鍵が合わないため、消せませんでした");
      forgetMyPost(post.id);
      flash("投稿を消しました");
      location.hash = "posts";
    } catch (e) {
      flash(e instanceof Error ? e.message : "消せませんでした");
    }
  };

  /** 自分の投稿に、画面で直した中身を反映する */
  const savePostEdit = async () => {
    if (!post || !shared || !myKey || savingPost) return;
    if (!shared.name.trim()) return flash("パーティ名を入れてください");
    if (!shared.members.some((m) => m.yokaiId != null)) return flash("妖怪を1体以上入れてください");
    const id = post.id;
    const sent = shared;
    setSavingPost(true);
    try {
      const at = await updatePost(id, myKey, sent);
      setPost((p) =>
        p && p.id === id
          ? { ...p, name: sent.name.trim(), genre: sent.genre.trim(), author: sent.author.trim(), party: toCompact(sent), updated_at: at }
          : p,
      );
      setPostBase(JSON.stringify(sent));
      flash("投稿を更新しました");
    } catch (e) {
      flash(e instanceof Error ? e.message : "更新できませんでした");
    } finally {
      setSavingPost(false);
    }
  };
  const discardPostEdit = () => {
    if (!postBase || !window.confirm("投稿に反映していない変更を捨てて、投稿の中身に戻しますか？")) return;
    setShared(JSON.parse(postBase) as Party);
  };

  const toggleLike = async () => {
    if (!post || liking) return;
    const next = !liked;
    const id = post.id;
    setLiking(true);
    // 先に見た目を変えて、失敗したら戻す
    setLikedState(next);
    setPost((p) => (p && p.id === id ? { ...p, like_count: Math.max(0, p.like_count + (next ? 1 : -1)) } : p));
    try {
      const n = next ? await likePost(id) : await unlikePost(id);
      setLiked(id, next);
      setPost((p) => (p && p.id === id ? { ...p, like_count: n } : p));
    } catch (e) {
      setLikedState(!next);
      setPost((p) => (p && p.id === id ? { ...p, like_count: Math.max(0, p.like_count + (next ? -1 : 1)) } : p));
      flash(e instanceof Error ? e.message : "いいねできませんでした");
    } finally {
      setLiking(false);
    }
  };

  const copyText = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      flash(done);
      setShareText("");
      return true;
    } catch {
      setShareText(text);
      return false;
    }
  };

  const copyShare = async () => {
    if (!viewing) return;
    if (post) {
      const url = postUrl(post.id);
      const copied = await copyText(url, "投稿のURLをコピーしました");
      // 投稿したばかりで、まだページができていないとき
      const res = import.meta.env.DEV ? null : await fetch(url, { method: "HEAD", cache: "no-store" }).catch(() => null);
      if (res?.status === 404) flash(`${copied ? "コピーしました。" : ""}Discordなどにパーティ名が出るのは、投稿から20分ほど後です`);
      return;
    }
    return copyText(await shareUrl(viewing), "共有URLをコピーしました");
  };

  const doImport = async (f: File) => {
    try {
      const { parties: list, posts } = await importFile(f);
      if (!list.length && !posts) return flash("読み込めるパーティがありませんでした");
      if (list.length) {
        if (!leaveOk()) return;
        setParties((ps) => [...ps, ...list]);
        select(list[0].id, false);
      }
      flash([list.length ? `${list.length}件のパーティ` : "", posts ? `自分の投稿${posts}件の編集用の鍵` : ""].filter(Boolean).join("と") + "を読み込みました");
    } catch (e) {
      flash(e instanceof Error ? e.message : "読み込めませんでした");
    }
  };

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <h1>妖怪ウォッチ3 パーティ編成・データベース</h1>
          <span className="tagline">非公式ファンツール</span>
        </div>
        <nav className="views" aria-label="画面の切り替え">
          <button type="button" aria-current={view === "mine" && !post ? "page" : undefined} onClick={goMine}>
            自分のパーティ
          </button>
          <button type="button" aria-current={view === "board" || post ? "page" : undefined} onClick={goBoard}>
            みんなのパーティ
          </button>
        </nav>
        <button type="button" className="btn ghost small light" onClick={() => setDialog("credits")}>
          このツールについて
        </button>
      </header>

      {view === "board" ? (
        <Board onOpen={openPost} />
      ) : (
        <div className="layout">
          <PartyList
            parties={parties}
            currentId={shared ? null : currentId}
            onSelect={select}
            onNew={() => addParty(newParty())}
            onDuplicate={() => current && addParty(duplicateParty(current))}
            onDelete={remove}
            onExport={() => exportFile(parties)}
            onImport={doImport}
          />

          <main className="main">
            {shared && post && (
              <div className="banner post-banner">
                <span>
                  みんなのパーティ：「{post.name}」（{post.author || "名無し"}・{postDate(post.created_at)}
                  {post.updated_at && <span className="edited">・{commentDate(post.updated_at)} に編集</span>}）を表示しています。
                </span>
                <button
                  type="button"
                  className={`btn small like${liked ? " on" : ""}`}
                  onClick={toggleLike}
                  disabled={liking}
                  aria-pressed={liked}
                  title={liked ? "いいねを取り消す" : "いいねする"}
                >
                  {liked ? "♥" : "♡"} いいね {post.like_count}
                </button>
                <button
                  type="button"
                  className="btn small"
                  onClick={() => document.getElementById("comments")?.scrollIntoView({ behavior: "smooth", block: "start" })}
                >
                  コメント {post.comment_count}
                </button>
                <button type="button" className="btn primary small" onClick={saveShared}>
                  自分のリストに保存
                </button>
                <button type="button" className="btn small" onClick={goBoard}>
                  一覧にもどる
                </button>
                <button type="button" className="btn ghost small" onClick={() => setDialog("report")} disabled={isReported(post.id)}>
                  {isReported(post.id) ? "通報済み" : "通報"}
                </button>
                {myKey && (
                  <button type="button" className="btn ghost small danger" onClick={removePost}>
                    投稿を削除
                  </button>
                )}
              </div>
            )}
            {shared && post && myKey && (
              <div className={`banner own-post${postDirty ? " dirty" : ""}`}>
                <span>
                  {postDirty
                    ? "変更があります。「投稿を更新」を押すと、みんなのパーティにも反映されます。"
                    : "あなたの投稿です。この画面で直して「投稿を更新」を押すと、みんなのパーティにも反映されます（いいね・評価・コメントは残ります）。"}
                </span>
                <button type="button" className="btn primary small" onClick={savePostEdit} disabled={!postDirty || savingPost}>
                  {savingPost ? "更新しています…" : "投稿を更新"}
                </button>
                {postDirty && (
                  <button type="button" className="btn ghost small" onClick={discardPostEdit} disabled={savingPost}>
                    変更を取り消す
                  </button>
                )}
              </div>
            )}
            {shared && post && (
              <RatingPanel
                key={post.id}
                postId={post.id}
                counts={post.rating_counts}
                onCounts={(c) => setPost((p) => (p && p.id === post.id ? { ...p, rating_counts: c } : p))}
                onError={flash}
              />
            )}
            {shared && !post && (
              <div className="banner">
                <span>共有されたパーティを表示しています。まだ保存されていません。</span>
                <button type="button" className="btn primary small" onClick={saveShared}>
                  自分のリストに保存
                </button>
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => {
                    setShared(null);
                    clearHash();
                  }}
                >
                  閉じる
                </button>
              </div>
            )}

            {viewing && (
              <>
                <section className="panel party-head" aria-label="パーティの名前">
                  <div className="party-fields">
                    <label className="field grow">
                      <span>パーティ名</span>
                      <input value={viewing.name} maxLength={60} onChange={(e) => update({ name: e.target.value })} />
                    </label>
                    <label className="field">
                      <span>ジャンル</span>
                      <input list="genres" value={viewing.genre} maxLength={30} placeholder="例：時空犬" onChange={(e) => update({ genre: e.target.value })} />
                      <datalist id="genres">
                        {GENRE_SUGGESTIONS.map((g) => (
                          <option key={g} value={g} />
                        ))}
                      </datalist>
                    </label>
                    <label className="field">
                      <span>作った人</span>
                      <input value={viewing.author} maxLength={30} placeholder="ニックネーム" onChange={(e) => update({ author: e.target.value })} />
                    </label>
                  </div>
                  <div className="row wrap actions">
                    <button type="button" className="btn primary" onClick={() => setDialog("image")}>
                      画像で保存
                    </button>
                    <button type="button" className="btn" onClick={copyShare}>
                      {post ? "投稿のURLをコピー" : "共有URLをコピー"}
                    </button>
                    {!shared && (
                      <button type="button" className="btn" onClick={() => setDialog("post")}>
                        みんなに投稿
                      </button>
                    )}
                  </div>
                  {shareText && (
                    <label className="field">
                      <span>共有URL（コピーできなかったので、ここから選んでコピーしてください）</span>
                      <input readOnly value={shareText} onFocus={(e) => e.target.select()} />
                    </label>
                  )}
                </section>

                <SlotGrid members={viewing.members} positions={viewing.positions} selected={slot} onSelect={setSlot} onSwap={swap} />

                <div className="editor-grid">
                  <MemberEditor
                    member={viewing.members[slot]}
                    slot={slot}
                    slotLabels={SLOT_LABELS}
                    onChange={(m) => setMember(slot, m)}
                    onMove={(t) => swap(slot, t)}
                  />
                  <div className="side-col">
                    <StartPositions key={viewing.id} members={viewing.members} positions={viewing.positions} onChange={(positions) => update({ positions })} />
                    <NotesEditor party={viewing} onChange={update} />
                  </div>
                </div>

                {shared && post && (
                  <CommentsSection
                    key={post.id}
                    postId={post.id}
                    count={post.comment_count}
                    onCount={(n) => setPost((p) => (p && p.id === post.id ? { ...p, comment_count: n } : p))}
                    onFlash={flash}
                  />
                )}
              </>
            )}
          </main>
        </div>
      )}

      <footer className="footer">
        <p>{DISCLAIMER}</p>
        <p>
          データ：
          <a href={DATA_CREDIT.url} target="_blank" rel="noreferrer">
            {DATA_CREDIT.author}
          </a>
          ・
          <a href={GAMEPEDIA_CREDIT.url} target="_blank" rel="noreferrer">
            {GAMEPEDIA_CREDIT.author}
          </a>
          ・
          <a href={GAMEE_CREDIT.url} target="_blank" rel="noreferrer">
            {GAMEE_CREDIT.author}
          </a>
          （くわしくは「このツールについて」）
        </p>
      </footer>

      {dialog === "image" && viewing && <ImageDialog party={viewing} onClose={() => setDialog(null)} />}
      {dialog === "credits" && <CreditsDialog onClose={() => setDialog(null)} />}
      {dialog === "report" && post && (
        <ReportDialog
          title="この投稿を通報する"
          target={`投稿「${post.name}」`}
          send={async (reason) => {
            const fresh = await reportPost(post.id, reason);
            setReported(post.id);
            return fresh;
          }}
          onClose={() => setDialog(null)}
          onDone={(msg) => {
            setDialog(null);
            flash(msg);
          }}
        />
      )}
      {dialog === "post" && current && !shared && (
        <PostDialog
          party={current}
          onChange={update}
          onClose={() => setDialog(null)}
          onPosted={(id) => {
            setDialog(null);
            flash("投稿しました");
            openPost(id);
          }}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
