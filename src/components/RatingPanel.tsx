// 投稿の星の評価（1〜5の整数で投票。平均は小数第1位まで、内訳つき）。いいねとは別に数える
import { useState } from "react";
import { formatAvg, myRating, ratePost, ratingSummary, setMyRating, unratePost } from "../lib/posts";

interface Props {
  postId: string;
  counts: number[];
  onCounts: (counts: number[]) => void;
  onError: (message: string) => void;
}

/** 平均を星の塗りで見せる（4.3 なら 4つと少し） */
export function StarMeter({ avg }: { avg: number | null }) {
  const pct = avg == null ? 0 : Math.max(0, Math.min(100, (avg / 5) * 100));
  return (
    <span className="star-meter" aria-hidden="true">
      <span className="star-meter-bg">★★★★★</span>
      <span className="star-meter-fill" style={{ width: `${pct}%` }}>
        ★★★★★
      </span>
    </span>
  );
}

export function RatingPanel({ postId, counts, onCounts, onError }: Props) {
  const [mine, setMine] = useState<number | null>(() => myRating(postId));
  const [hover, setHover] = useState(0);
  const [busy, setBusy] = useState(false);
  const { total, avg } = ratingSummary(counts);
  const peak = Math.max(1, ...counts);

  /** 送る前に見た目を変え、失敗したら戻す */
  const send = async (stars: number | null) => {
    if (busy || stars === mine) return;
    const before = { mine, counts };
    const next = [...counts];
    if (mine) next[mine - 1] = Math.max(0, next[mine - 1] - 1);
    if (stars) next[stars - 1] += 1;
    setBusy(true);
    setMine(stars);
    onCounts(next);
    try {
      const fresh = stars ? await ratePost(postId, stars) : await unratePost(postId);
      setMyRating(postId, stars);
      onCounts(fresh);
    } catch (e) {
      setMine(before.mine);
      onCounts(before.counts);
      onError(e instanceof Error ? e.message : "評価できませんでした");
    } finally {
      setBusy(false);
    }
  };

  const lit = hover || mine || 0;
  return (
    <section className="rating" aria-label="星の評価">
      <div className="rating-score">
        <span className="rating-title">評価</span>
        <span className="rating-avg" aria-label={total ? `平均 ${formatAvg(avg)}` : "まだ評価はありません"}>
          {formatAvg(avg)}
        </span>
        <StarMeter avg={avg} />
        <span className="rating-total">{total}件の評価</span>
      </div>
      <ol className="rating-bars" aria-label="評価の内訳">
        {[5, 4, 3, 2, 1].map((n) => {
          const c = counts[n - 1];
          return (
            <li key={n}>
              <span className="rating-bar-label">★{n}</span>
              <span className="rating-bar">
                <span style={{ width: `${(c / peak) * 100}%` }} />
              </span>
              <span className="rating-bar-count">
                {c}件{total ? `（${Math.round((c / total) * 100)}%）` : ""}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="rating-mine">
        <span className="rating-title">あなたの評価</span>
        <span className="rating-stars" role="radiogroup" aria-label="星の数を選ぶ" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={mine === n}
              aria-label={`星${n}`}
              className={n <= lit ? "on" : ""}
              disabled={busy}
              onMouseEnter={() => setHover(n)}
              onFocus={() => setHover(n)}
              onBlur={() => setHover(0)}
              onClick={() => send(n)}
            >
              ★
            </button>
          ))}
        </span>
        <span className="rating-mine-note">
          {mine ? (
            <>
              星{mine}をつけました
              <button type="button" className="link-btn" onClick={() => send(null)} disabled={busy}>
                取り消す
              </button>
            </>
          ) : (
            "星をえらんで評価（いいねとは別に数えます）"
          )}
        </span>
      </div>
    </section>
  );
}
