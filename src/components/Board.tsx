// 「みんなのパーティ」：投稿されたパーティの一覧と絞り込み
import { useEffect, useState } from "react";
import { GENRE_SUGGESTIONS, TRIBES, displayName, yokaiById } from "../lib/data";
import { fromCompact } from "../lib/share";
import { type PostFilter, type PostRow, formatAvg, listPosts, loadMyPosts, postDate, ratingSummary } from "../lib/posts";
import { YOKAI_OPTIONS } from "../lib/yokaiOptions";
import { Combo } from "./Combo";

interface Props {
  onOpen: (id: string) => void;
}

export function Board({ onOpen }: Props) {
  const [genre, setGenre] = useState("");
  const [yokaiId, setYokaiId] = useState<number | null>(null);
  const [tribe, setTribe] = useState("");
  const [mineOnly, setMineOnly] = useState(false);
  const [sort, setSort] = useState<"new" | "popular">("new");
  const [rows, setRows] = useState<PostRow[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const filter: PostFilter = { genre, yokaiId, tribe, ids: mineOnly ? loadMyPosts().map((p) => p.id) : undefined, sort };
  const filterKey = JSON.stringify(filter);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    listPosts(JSON.parse(filterKey) as PostFilter)
      .then((r) => {
        if (!alive) return;
        setRows(r.rows);
        setMore(r.more);
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "読み込めませんでした"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [filterKey]);

  const loadMore = () => {
    setLoading(true);
    listPosts(filter, rows.length)
      .then((r) => {
        setRows((old) => [...old, ...r.rows.filter((x) => !old.some((o) => o.id === x.id))]);
        setMore(r.more);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "読み込めませんでした"))
      .finally(() => setLoading(false));
  };

  const filtered = Boolean(genre || yokaiId != null || tribe || mineOnly);

  return (
    <main className="board">
      <section className="panel board-head">
        <h2>みんなのパーティ</h2>
        <p className="hint">投稿されたパーティを見たり、自分のリストに保存して使ったりできます。自分のパーティは、編集画面の「みんなに投稿」から載せられます。</p>
        <div className="board-filters">
          <label className="field">
            <span>並び順</span>
            <select value={sort} onChange={(e) => setSort(e.target.value === "popular" ? "popular" : "new")}>
              <option value="new">新しい順</option>
              <option value="popular">人気順（いいねが多い順）</option>
            </select>
          </label>
          <label className="field">
            <span>ジャンル</span>
            <select value={genre} onChange={(e) => setGenre(e.target.value)}>
              <option value="">すべて</option>
              {GENRE_SUGGESTIONS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>
          <label className="field grow">
            <span>入っている妖怪</span>
            <Combo
              ariaLabel="入っている妖怪で絞り込む"
              value={yokaiId != null ? displayName(yokaiById(yokaiId)) : ""}
              options={YOKAI_OPTIONS}
              placeholder="名前・読みで探す"
              onPick={(o) => setYokaiId(Number(o.key))}
              onClear={() => setYokaiId(null)}
            />
          </label>
          <label className="field">
            <span>陣</span>
            <select value={tribe} onChange={(e) => setTribe(e.target.value)}>
              <option value="">指定なし</option>
              {TRIBES.map((t) => (
                <option key={t} value={t}>
                  {t}の陣
                </option>
              ))}
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} />
            自分の投稿だけ
          </label>
          {filtered && (
            <button
              type="button"
              className="btn ghost small"
              onClick={() => {
                setGenre("");
                setYokaiId(null);
                setTribe("");
                setMineOnly(false);
              }}
            >
              条件をはずす
            </button>
          )}
        </div>
      </section>

      {error && (
        <p className="panel warn" role="alert">
          {error}
        </p>
      )}
      {!error && !loading && rows.length === 0 && (
        <p className="panel muted">{filtered ? "条件に合う投稿はありません。" : "まだ投稿はありません。最初の1件を投稿してみてください。"}</p>
      )}

      <ul className="post-grid">
        {rows.map((r) => (
          <li key={r.id}>
            <PostCard row={r} onOpen={() => onOpen(r.id)} />
          </li>
        ))}
      </ul>

      <div className="row board-more">
        {loading && <span className="muted">読み込み中…</span>}
        {!loading && more && (
          <button type="button" className="btn" onClick={loadMore}>
            もっと見る
          </button>
        )}
      </div>
    </main>
  );
}

function PostCard({ row, onOpen }: { row: PostRow; onOpen: () => void }) {
  const p = fromCompact(row.party);
  const names = p.members.map((m) => displayName(yokaiById(m.yokaiId)) || "―");
  const { total, avg } = ratingSummary(row.rating_counts);
  return (
    <button type="button" className="post-card" onClick={onOpen}>
      <span className="post-title">
        {row.genre && <span className="genre-chip">{row.genre}</span>}
        {row.name}
      </span>
      <span className="post-by">
        <span>
          {row.author || "名無し"}・{postDate(row.created_at)}
          {row.updated_at && "（編集済み）"}
        </span>
        <span className="post-scores">
          <span className="post-stars" aria-label={total ? `評価 ${formatAvg(avg)}（${total}件）` : "評価なし"}>
            ★ {formatAvg(avg)}
            {total > 0 && <small>（{total}）</small>}
          </span>
          <span className="post-likes" aria-label={`いいね ${row.like_count}`}>
            ♥ {row.like_count}
          </span>
          <span className="post-comments" aria-label={`コメント ${row.comment_count}件`}>
            💬 {row.comment_count}
          </span>
        </span>
      </span>
      {row.formations.length > 0 && (
        <span className="post-forms">
          {row.formations.map((f) => (
            <span key={f} className={`formation-chip${f.startsWith("真・") ? " true" : ""}`}>
              {f}
            </span>
          ))}
        </span>
      )}
      <span className="post-members">
        <span>
          <b className="main">メイン</b>
          {names.slice(0, 3).join("・")}
        </span>
        <span>
          <b className="sub">サブ</b>
          {names.slice(3).join("・")}
        </span>
      </span>
      {p.strong && <span className="post-note">得意：{p.strong}</span>}
    </button>
  );
}
