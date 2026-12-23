import { defineConfig, type Plugin } from "vite";
import solid from "vite-plugin-solid";

/** Ships only the fonts the app can show. Every WebView Tauri runs on reads
 * woff2, so the woff and ttf fallbacks go; and the text is Latin, so the
 * Cyrillic, Greek and Vietnamese cuts of the UI fonts go too (math has KaTeX's). */
function leanFonts(): Plugin {
  const scripts = /\/\* [\w-]+-(cyrillic|cyrillic-ext|greek|greek-ext|vietnamese)-[\w-]+ \*\/\s*@font-face\s*{[^}]*}/g;
  const fallbacks = /,\s*url\([^)]+\.(woff|ttf)\)\s*format\(["'](woff|truetype)["']\)/g;
  return {
    name: "lean-fonts",
    enforce: "pre",
    transform(code, id) {
      if (!/node_modules[\\/](@fontsource|katex)/.test(id) || !id.endsWith(".css")) return;
      return code.replace(scripts, "").replace(fallbacks, "");
    },
  };
}

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [leanFonts(), solid()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  envPrefix: ["VITE_", "TAURI_ENV_*"],
  build: {
    // Tauri ships a current WebView on every platform.
    target: "es2022",
    minify: "oxc",
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
    chunkSizeWarningLimit: 800,
  },
});
