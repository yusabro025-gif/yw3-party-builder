import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base を相対パスにしておくと、GitHub Pages などのサブフォルダに置いても動く
export default defineConfig({
  base: "./",
  plugins: [react()],
  // 妖怪のデータ（約700匹）が入るので、警告の目安を少し上げる
  build: { chunkSizeWarningLimit: 800 },
});
