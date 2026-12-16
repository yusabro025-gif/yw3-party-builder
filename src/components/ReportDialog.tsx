// 投稿の通報
import { useState } from "react";
import { REPORT_REASONS, reportPost, setReported } from "../lib/posts";
import { Modal } from "./Dialogs";

interface Props {
  postId: string;
  postName: string;
  onClose: () => void;
  onDone: (message: string) => void;
}

export function ReportDialog({ postId, postName, onClose, onDone }: Props) {
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const text = [reason, note.trim()].filter(Boolean).join("：");
  const canSend = reason !== "" && (reason !== "その他" || note.trim() !== "") && !sending;

  const send = async () => {
    setSending(true);
    setError("");
    try {
      const fresh = await reportPost(postId, text.slice(0, 300));
      setReported(postId);
      onDone(fresh ? "通報しました。管理者が確認します" : "この投稿は、すでに通報を受け付けています");
    } catch (e) {
      setError(e instanceof Error ? e.message : "通報できませんでした");
      setSending(false);
    }
  };

  return (
    <Modal title="この投稿を通報する" onClose={onClose}>
      <p className="hint">「{postName}」について、当てはまる理由を選んでください。ちがう3人から通報があると、管理者が確認するまで一覧から隠れます。</p>
      <fieldset className="report-reasons">
        <legend>理由</legend>
        {REPORT_REASONS.map((r) => (
          <label key={r} className="check">
            <input type="radio" name="report-reason" value={r} checked={reason === r} onChange={() => setReason(r)} />
            {r}
          </label>
        ))}
      </fieldset>
      <label className="field">
        <span>くわしく（{reason === "その他" ? "書いてください" : "なくてもかまいません"}・200文字まで）</span>
        <textarea rows={3} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button type="button" className="btn primary" onClick={send} disabled={!canSend}>
          {sending ? "送っています…" : "通報する"}
        </button>
        <button type="button" className="btn ghost" onClick={onClose}>
          やめる
        </button>
      </div>
    </Modal>
  );
}
