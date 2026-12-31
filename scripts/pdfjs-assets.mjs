// Copies the pdf.js data files the viewer loads at runtime (CMaps for CJK text,
// the 14 standard fonts, and the image decoders) into public/pdfjs. The QuickJS engine
// stays out: it runs scripts inside PDFs, which the app never does.
import { cpSync, rmSync } from "node:fs";

const from = "node_modules/pdfjs-dist";
const to = "public/pdfjs";
rmSync(to, { recursive: true, force: true });
for (const dir of ["cmaps", "standard_fonts", "wasm"]) cpSync(`${from}/${dir}`, `${to}/${dir}`, { recursive: true, filter: (f) => !f.includes("quickjs") });
