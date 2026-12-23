import adapter from "@sveltejs/adapter-static";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/** A static site: every page is prerendered to HTML and served by a Worker's static
 * assets (wrangler.toml). 404.html answers any address that isn't a page. */
export default {
  preprocess: vitePreprocess(),
  kit: {
    adapter: adapter({ pages: "build", assets: "build", fallback: "404.html", precompress: false, strict: true }),
  },
};
