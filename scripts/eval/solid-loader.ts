// Lets bun import the app's Solid components outside the webview: .tsx goes through
// babel-preset-solid (JSX only; bun strips the types after), and stylesheets and asset URLs
// load as nothing, and so does the sanitiser. Enough to build the tutor's prompt, which the feature blocks extend.
import { plugin } from "bun";
import { transformAsync } from "@babel/core";

// What the modules touch while they load (event delegation, saved preferences). Nothing renders.
const g = globalThis as any;
g.window ??= g;
g.document ??= { addEventListener() {}, removeEventListener() {}, documentElement: { style: {}, dataset: {} } };
if (!g.localStorage) {
  const m = new Map<string, string>();
  g.localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, String(v)), removeItem: (k: string) => m.delete(k) };
}

plugin({
  name: "solid-for-scripts",
  setup(build) {
    build.onLoad({ filter: /\.tsx$/ }, async ({ path }) => {
      const src = await Bun.file(path).text();
      const out = await transformAsync(src, {
        filename: path,
        babelrc: false,
        configFile: false,
        parserOpts: { plugins: ["jsx", "typescript"] },
        presets: [["babel-preset-solid", { generate: "dom" }]],
      });
      return { contents: out?.code ?? "", loader: "ts" };
    });
    // Sanitising needs a DOM; the prompt never renders anything.
    build.onLoad({ filter: /dompurify[\\/]dist[\\/].*\.m?js$/ }, () => ({
      contents: "export default { addHook() {}, sanitize: (s) => s }",
      loader: "js",
    }));
    build.onLoad({ filter: /\.css$/ }, () => ({ contents: "", loader: "js" }));
    build.onResolve({ filter: /\?(url|raw|worker)$/ }, ({ path }) => ({ path, namespace: "asset" }));
    build.onLoad({ filter: /.*/, namespace: "asset" }, () => ({ contents: "export default ''", loader: "js" }));
  },
});
