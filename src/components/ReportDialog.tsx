// 投稿・コメントの通報
import { useState } from "react";
import { REPORT_REASONS } from "../lib/posts";
import { Modal } from "./Dialogs";

interface Props {
  /** 例：「この投稿を通報する」 */
  title: string;
  /** 何についての通報か（例：「〇〇」について） */
  target: string;
  /** 送る。新しく受け付けたら true、同じ人の2回目なら false */
  send: (reason: string) => Promise<boolean>;
  onClose: () => void;
  onDone: (message: string) => void;
}

export function ReportDialog({ title, target, send: sendReport, onClose, onDone }: Props) {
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
      const fresh = await sendReport(text.slice(0, 300));
      onDone(fresh ? "通報しました。管理者が確認します" : "すでに通報を受け付けています");
    } catch (e) {
      setError(e instanceof Error ? e.message : "通報できませんでした");
      setSending(false);
    }
  };

  return (
    <Modal title={title} onClose={onClose}>
      <p className="hint">{target}について、当てはまる理由を選んでください。ちがう3人から通報があると、管理者が確認するまで見えなくなります。</p>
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
