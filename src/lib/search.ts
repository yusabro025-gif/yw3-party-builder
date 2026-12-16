// 検索用の文字の正規化：全角/半角、カタカナ/ひらがな、空白・記号の違いを吸収する
export function normalizeForSearch(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s・\-ー‐（）()]/g, "");
}

export function matches(query: string, ...targets: (string | undefined)[]): boolean {
  const q = normalizeForSearch(query);
  if (!q) return true;
  return targets.some((t) => t && normalizeForSearch(t).includes(q));
}

/** 前方一致を上に並べるための点数（小さいほど上） */
export function rank(query: string, ...targets: (string | undefined)[]): number {
  const q = normalizeForSearch(query);
  let best = 9;
  for (const t of targets) {
    if (!t) continue;
    const n = normalizeForSearch(t);
    if (n === q) best = Math.min(best, 0);
    else if (n.startsWith(q)) best = Math.min(best, 1);
    else if (n.includes(q)) best = Math.min(best, 2);
  }
  return best;
}
