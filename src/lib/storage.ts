// パーティの保存先：このブラウザの localStorage（見た人ごとに別々に残る）
import type { Party } from "../types";
import { sanitizeParty } from "./party";
import { exportMyKeys, importMyKeys } from "./posts";

export const STORAGE_KEY = "yw3-party-builder.parties.v1";
const KEY = STORAGE_KEY;
const CURRENT_KEY = "yw3-party-builder.current.v1";

export function loadParties(): Party[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.map((p) => sanitizeParty(p, true)) : [];
  } catch {
    return [];
  }
}

export function saveParties(parties: Party[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(parties));
    return true;
  } catch {
    return false;
  }
}

export const loadCurrentId = () => localStorage.getItem(CURRENT_KEY);
export const saveCurrentId = (id: string) => localStorage.setItem(CURRENT_KEY, id);

/** バックアップ用のファイルに書き出す。自分の投稿・コメントを編集・削除するための鍵も入れる（別のブラウザへの引き継ぎ用） */
export function exportFile(parties: Party[]) {
  const data = { app: "yw3-party-builder", version: 1, exportedAt: new Date().toISOString(), parties, keys: exportMyKeys() };
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  a.download = `妖3パーティ_${stamp}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** 書き出したファイルを読み込む。パーティはIDを新しく振り直して今のリストに足し、投稿の鍵はこのブラウザに足す */
export async function importFile(file: File): Promise<{ parties: Party[]; posts: number }> {
  if (file.size > 5_000_000) throw new Error("ファイルが大きすぎます");
  const data = JSON.parse(await file.text());
  const list = Array.isArray(data) ? data : Array.isArray(data?.parties) ? data.parties : null;
  if (!list) throw new Error("このツールで書き出したファイルではないようです");
  const posts = Array.isArray(data) ? 0 : importMyKeys(data?.keys);
  return { parties: list.slice(0, 500).map((p: unknown) => sanitizeParty(p, false)), posts };
}
