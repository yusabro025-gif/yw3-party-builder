// 投稿へのコメント（だれでも書ける。リンク不可・300文字まで）
import { useEffect, useState } from "react";
import {
  type CommentRow,
  COMMENT_MAX,
  LINK_PATTERN,
  commentDate,
  createComment,
  deleteComment,
  isCommentReported,
  listComments,
  loadCommentName,
  myCommentKey,
  myPostKey,
  reportComment,
  saveCommentName,
  setCommentReported,
} from "../lib/posts";
import { ReportDialog } from "./ReportDialog";

interface Props {
  postId: string;
  /** 見えているコメントの数（投稿の comment_count） */
  count: number;
  onCount: (n: number) => void;
  onFlash: (message: string) => void;
}

const chars = (s: string) => [...s].length;

export function CommentsSection({ postId, count, onCount, onFlash }: Props) {
  const [rows, setRows] = useState<CommentRow[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [name, setName] = useState(loadCommentName);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [reporting, setReporting] = useState<CommentRow | null>(null);
  const [, refresh] = useState(0);
  const ownerKey = myPostKey(postId);

  const load = async (offset: number) => {
    setLoading(true);
    setLoadError("");
    try {
      const r = await listComments(postId, offset);
      setRows((prev) => (offset === 0 ? r.rows : [...prev, ...r.rows.filter((x) => !prev.some((p) => p.id === x.id))]));
      setMore(r.more);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "コメントを読み込めませんでした");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(0);
    // 投稿が変わったときだけ読み直す
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postId]);

  const text = body.trim();
  const problem =
    chars(text) > COMMENT_MAX
      ? `${COMMENT_MAX}文字までにしてください`
      : text.split("\n").length > 10
        ? "改行は9回までにしてください"
        : LINK_PATTERN.test(text) || LINK_PATTERN.test(name)
          ? "リンク（URL）は書けません"
          : chars(name.trim()) > 30
            ? "名前は30文字までにしてください"
            : "";

  const send = async () => {
    if (!text || problem || sending) return;
    setSending(true);
    setSendError("");
    try {
      const row = await createComment(postId, name.trim(), text);
      saveCommentName(name.trim());
      setRows((prev) => [row, ...prev]);
      onCount(count + 1);
      setBody("");
      onFlash("コメントしました");
    } catch (e) {
      setSendError(e instanceof Error ? e.message : "コメントできませんでした");
    } finally {
      setSending(false);
    }
  };

  const remove = async (c: CommentRow) => {
    const key = myCommentKey(c.id) ?? ownerKey;
    if (!key) return;
    if (!window.confirm("このコメントを消しますか？（元に戻せません）")) return;
    try {
      if (await deleteComment(c.id, key)) {
        setRows((prev) => prev.filter((x) => x.id !== c.id));
        onCount(Math.max(0, count - 1));
        onFlash("コメントを消しました");
      } else {
        onFlash("消せませんでした（すでに消されたのかもしれません）");
      }
    } catch (e) {
      onFlash(e instanceof Error ? e.message : "消せませんでした");
    }
  };

  return (
    <section className="comments panel" id="comments" aria-label="コメント">
      <h2>
        コメント <span className="comments-count">{count}件</span>
      </h2>

      <div className="comment-form">
        <label className="field comment-name">
          <span>名前（なくてもかまいません）</span>
          <input value={name} maxLength={30} placeholder="名無し" onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>
            コメント（{chars(text)}/{COMMENT_MAX}文字）
          </span>
          <textarea
            rows={3}
            value={body}
            placeholder="このパーティの感想や、使ってみた結果など"
            onChange={(e) => setBody(e.target.value)}
          />
        </label>
        <p className="hint">
          悪口・個人情報・リンク（URL）は書けません。ちがう3人から通報されたコメントは見えなくなります。自分のコメントは、このブラウザから消せます。投稿した人は、自分の投稿へのコメントを消せます。
        </p>
        {(problem || sendError) && (
          <p className="warn" role="alert">
            {problem || sendError}
          </p>
        )}
        <div className="row">
          <button type="button" className="btn primary" onClick={send} disabled={!text || !!problem || sending}>
            {sending ? "送っています…" : "コメントする"}
          </button>
        </div>
      </div>

      {loadError && (
        <p className="warn" role="alert">
          {loadError}
        </p>
      )}
      {!loading && !loadError && rows.length === 0 && <p className="hint">まだコメントはありません。</p>}
      <ul className="comment-list">
        {rows.map((c) => {
          const mine = !!myCommentKey(c.id);
          const canDelete = mine || !!ownerKey;
          const reported = isCommentReported(c.id);
          return (
            <li key={c.id} className={mine ? "mine" : ""}>
              <div className="comment-head">
                <b>{c.author || "名無し"}</b>
                {mine && <span className="comment-tag">自分</span>}
                <span className="comment-date">{commentDate(c.created_at)}</span>
                <span className="comment-actions">
                  {!mine && (
                    <button type="button" className="link-btn" disabled={reported} onClick={() => setReporting(c)}>
                      {reported ? "通報済み" : "通報"}
                    </button>
                  )}
                  {canDelete && (
                    <button type="button" className="link-btn danger" onClick={() => remove(c)}>
                      削除
                    </button>
                  )}
                </span>
              </div>
              <p className="comment-body">{c.body}</p>
            </li>
          );
        })}
      </ul>
      {loading && <p className="hint">読み込み中…</p>}
      {more && !loading && (
        <div className="board-more">
          <button type="button" className="btn" onClick={() => load(rows.length)}>
            前のコメントをもっと見る
          </button>
        </div>
      )}

      {reporting && (
        <ReportDialog
          title="このコメントを通報する"
          target={`${reporting.author || "名無し"}さんのコメント`}
          send={async (reason) => {
            const fresh = await reportComment(reporting.id, reason);
            setCommentReported(reporting.id);
            return fresh;
          }}
          onClose={() => setReporting(null)}
          onDone={(msg) => {
            setReporting(null);
            refresh((n) => n + 1);
            onFlash(msg);
          }}
        />
      )}
    </section>
  );
}
