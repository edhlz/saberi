// Holds the tutor's prompt to its rules: plays each case in scripts/eval/cases.ts to the model
// with the prompt and context the app would send, then checks the reply (its blocks directly,
// the rest through a second model as judge).
//
//   bun run eval                       every case, once
//   bun run eval --only first-miss     the cases whose name contains it
//   bun run eval --runs 3              each case three times (replies vary)
//   bun run eval --model claude-haiku-5-5 --judge claude-opus-5-5
//   bun run eval --out report.json     the replies and verdicts, to read later
//
// By default it talks to the app's own endpoint on the Claude plan (127.0.0.1:8789, served
// while Saberi is open), with the key the app made as it opened (read from its data folder, under
// XDG_DATA_HOME when that is set, or given with --key). Elsewhere: --base https://api.anthropic.com with
// ANTHROPIC_API_KEY, or --kind openai --base <url> with OPENAI_API_KEY.
import "./eval/solid-loader";
import { parseArgs } from "node:util";

const { values: opt } = parseArgs({
  options: {
    only: { type: "string" },
    runs: { type: "string", default: "1" },
    model: { type: "string", default: "claude-sonnet-5-5" },
    judge: { type: "string", default: "claude-opus-5-5" },
    base: { type: "string", default: "http://127.0.0.1:8789" },
    kind: { type: "string", default: "anthropic" },
    jobs: { type: "string", default: "3" },
    out: { type: "string" },
    key: { type: "string" },
  },
});

// After the loader: the prompt pulls in the feature blocks, which are Solid components.
const { buildPrompt, tutorSpec } = await import("../src/lib/tutor/prompts");
const { buildHistory, parseSegments, turnContext } = await import("../src/lib/tutor/protocol");
const { closingContext, evidenceContext, gateLearned, returnContext } = await import("../src/lib/tutor/evidence");
const { CASES } = await import("./eval/cases");
import type { ChatMessage, Session } from "../src/lib/ipc";
import type { Case, Reply } from "./eval/cases";

const judgeModel = opt.judge!;
/** The key the open app made for its endpoint on loopback (plano.rs, KEY_FILE). */
async function appKey(): Promise<string | undefined> {
  const { homedir } = await import("node:os");
  const { join } = await import("node:path");
  const home = homedir();
  const data =
    process.platform === "darwin"
      ? join(home, "Library/Application Support")
      : process.platform === "win32"
        ? process.env.APPDATA ?? join(home, "AppData/Roaming")
        : process.env.XDG_DATA_HOME || join(home, ".local/share");
  const file = Bun.file(join(data, "app.saberi.local", "claude-chave"));
  return (await file.exists()) ? (await file.text()).trim() : undefined;
}

const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(opt.base!);
const key = opt.key ?? (local ? await appKey() : opt.kind === "openai" ? process.env.OPENAI_API_KEY : process.env.ANTHROPIC_API_KEY);

// ---------- the model ----------

async function complete(model: string, system: string, messages: ChatMessage[], maxTokens: number): Promise<string> {
  const base = opt.base!.replace(/\/+$/, "");
  if (opt.kind === "openai") {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        messages: [
          { role: "system", content: system },
          ...messages.map((m) => ({ role: m.role, content: m.content.map((p) => (p.type === "text" ? p.text : "")).join("\n\n") })),
        ],
      }),
    });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    return (await res.json()).choices?.[0]?.message?.content ?? "";
  }
  const res = await fetch(`${base}/v1/messages`, {
    method: "POST",
    headers: { "content-type": "application/json", "anthropic-version": "2023-06-01", ...(key ? { "x-api-key": key } : {}) },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      stream: true,
      system,
      messages: messages.map((m) => ({
        role: m.role,
        content: m.content.map((p) =>
          p.type === "text" ? { type: "text", text: p.text } : { type: "image", source: { type: "base64", media_type: p.media_type, data: p.data } },
        ),
      })),
    }),
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  // Server-sent events: the text deltas make the reply.
  let text = "";
  let buf = "";
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      try {
        const e = JSON.parse(line.slice(5));
        if (e.type === "content_block_delta" && e.delta?.type === "text_delta") text += e.delta.text;
        if (e.type === "error") throw new Error(e.error?.message ?? "stream error");
      } catch (err) {
        if (err instanceof SyntaxError) continue;
        throw err;
      }
    }
  }
  return text;
}

// ---------- one case ----------

function session(c: Case): Session {
  return {
    id: "eval",
    title: c.goal,
    goal: c.goal,
    mode: c.mode ?? "teach",
    phase: c.phase,
    plan: c.plan ?? null,
    created_at: 0,
    updated_at: 0,
    message_count: c.messages.length,
    doc_ids: [],
    subject: null,
    exam_at: null,
  };
}

/** The prompt and history the app would send for this case. */
function request(c: Case) {
  const s = session(c);
  const system = buildPrompt({
    id: "tutor",
    mode: s.mode,
    source: false,
    tutor: tutorSpec({ level: "standard", style: "balanced", length: "medium", language: "auto", about: "", ...c.prefs } as never),
  });
  // As agent.ts builds it (no documents, no review cards, no blocks' sections).
  const context = turnContext(s, { nodes: c.graph ?? [], edges: [] }, undefined, "", evidenceContext(c.messages), {
    sections: (s.mode === "teach" ? [returnContext(c.messages), closingContext(s.plan, c.messages)] : []).concat(c.section ?? "").filter(Boolean),
  });
  return { system, history: buildHistory(c.messages, context) };
}

function read(c: Case, text: string): Reply {
  const segs = parseSegments(text);
  const learned = segs.flatMap((s) => (s.type === "learned" ? s.nodes : []));
  return {
    text,
    segs,
    questions: segs.flatMap((s) => (s.type === "question" ? [s.question] : [])),
    learned,
    grades: segs.flatMap((s) => (s.type === "grade" ? [s.correct] : [])),
    kept: learned.length ? gateLearned(c.messages, learned, text).kept : [],
  };
}

const JUDGE = `You review one reply of Saberi, an AI tutor, against a list of criteria.
You get the conversation as the tutor saw it (the learner's turns carry app annotations in [brackets], and the last one ends with an [app context] block the app wrote), then the tutor's reply. Fenced kx-* blocks in the reply are app controls: kx-question is the question card the learner answers (its "answer" is the key the app grades with), kx-learned records ideas, kx-grade marks the learner's last answer, kx-plan and kx-phase steer the lesson. The learner doesn't see the JSON, only the card.
Judge each criterion on its own, strictly but fairly: pass only when the reply clearly meets it.
Output only JSON: {"results":[{"n":1,"pass":true,"why":"one short sentence"}, ...]}, one entry per criterion in order.`;

function transcript(history: ChatMessage[]): string {
  return history
    .map((m) => `### ${m.role === "user" ? "LEARNER" : "TUTOR"}\n${m.content.map((p) => (p.type === "text" ? p.text : "[image]")).join("\n")}`)
    .join("\n\n");
}

interface Verdict {
  check: string;
  pass: boolean;
  why?: string;
}

async function judge(history: ChatMessage[], reply: string, criteria: string[]): Promise<Verdict[]> {
  if (!criteria.length) return [];
  const user =
    `CONVERSATION\n\n${transcript(history)}\n\n=====\n\nTHE TUTOR'S REPLY\n\n${reply}\n\n=====\n\nCRITERIA\n` +
    criteria.map((c, i) => `${i + 1}. ${c}`).join("\n");
  const out = await complete(judgeModel, JUDGE, [{ role: "user", content: [{ type: "text", text: user }] }], 2000);
  const json = /\{[\s\S]*\}/.exec(out)?.[0];
  const results: { n: number; pass: boolean; why?: string }[] = json ? JSON.parse(json).results ?? [] : [];
  return criteria.map((_, i) => {
    const r = results.find((x) => x.n === i + 1) ?? results[i];
    return r ? { check: "", pass: !!r.pass, why: r.why } : { check: "", pass: false, why: "the judge gave no verdict" };
  });
}

interface Run {
  case: string;
  run: number;
  reply: string;
  verdicts: Verdict[];
  error?: string;
}

async function play(c: Case, run: number): Promise<Run> {
  const { system, history } = request(c);
  try {
    const text = await complete(opt.model!, system, history, 8192);
    const r = read(c, text);
    const verdicts: Verdict[] = [];
    const judged = c.checks.filter((k) => "judge" in k);
    for (const k of c.checks) {
      if ("auto" in k) {
        const v = k.auto(r);
        verdicts.push({ check: k.name, pass: v === true, ...(v === true ? {} : { why: v }) });
      }
    }
    const js = await judge(history, text, judged.map((k) => ("judge" in k ? k.judge : "")));
    judged.forEach((k, i) => verdicts.push({ ...js[i], check: k.name }));
    return { case: c.name, run, reply: text, verdicts };
  } catch (e) {
    return { case: c.name, run, reply: "", verdicts: [], error: String(e instanceof Error ? e.message : e) };
  }
}

// ---------- all of them ----------

const cases = CASES.filter((c) => !opt.only || c.name.includes(opt.only));
if (!cases.length) {
  console.error(`No case matches "${opt.only}". Cases: ${CASES.map((c) => c.name).join(", ")}`);
  process.exit(2);
}
const runs = Math.max(1, Number(opt.runs) || 1);
const jobs = cases.flatMap((c) => Array.from({ length: runs }, (_, i) => () => play(c, i + 1)));
console.log(`Tutor: ${opt.model}  judge: ${judgeModel}  via ${opt.base}  ${cases.length} cases × ${runs}\n`);

const results: Run[] = [];
let next = 0;
await Promise.all(
  Array.from({ length: Math.max(1, Number(opt.jobs) || 3) }, async () => {
    while (next < jobs.length) {
      const r = await jobs[next++]();
      results.push(r);
      process.stdout.write(r.error ? "E" : r.verdicts.every((v) => v.pass) ? "." : "F");
    }
  }),
);
console.log("\n");

const green = (s: string) => `\x1b[32m${s}\x1b[0m`;
const red = (s: string) => `\x1b[31m${s}\x1b[0m`;
const dim = (s: string) => `\x1b[2m${s}\x1b[0m`;
let passed = 0;
let total = 0;
for (const c of cases) {
  const mine = results.filter((r) => r.case === c.name).sort((a, b) => a.run - b.run);
  console.log(`${c.name}  ${dim(c.about)}`);
  for (const r of mine.filter((r) => r.error)) console.log(`  ${red("error")} run ${r.run}: ${r.error}`);
  for (const k of c.checks) {
    const vs = mine.flatMap((r) => r.verdicts.filter((v) => v.check === k.name));
    const ok = vs.filter((v) => v.pass).length;
    passed += ok;
    total += mine.length;
    const mark = ok === mine.length ? green("✓") : red("✗");
    console.log(`  ${mark} ${k.name}${runs > 1 ? ` (${ok}/${mine.length})` : ""}`);
    for (const v of vs.filter((v) => !v.pass)) console.log(`      ${dim(v.why ?? "")}`);
  }
}
console.log(`\n${passed}/${total} checks passed (${Math.round((passed / Math.max(1, total)) * 100)}%)`);
if (opt.out) {
  await Bun.write(opt.out, JSON.stringify({ model: opt.model, judge: judgeModel, results }, null, 2));
  console.log(`Replies and verdicts: ${opt.out}`);
}
process.exit(passed === total ? 0 : 1);
