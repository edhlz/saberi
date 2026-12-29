<p align="center">
  <img src="docs/en/banner.svg" alt="Saberi" />
</p>

<p align="center"><b>English</b> · <a href="README.pt-BR.md">Português</a> · <a href="README.es.md">Español</a></p>

<p align="center"><b>An AI tutor that teaches from what you already understand.</b></p>

<p align="center">
  <a href="https://github.com/edhlz/saberi/releases/latest">Download</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#why-it-works">Why it works</a> ·
  <a href="#performance">Performance</a> ·
  <a href="#build-a-feature">Build a feature</a> ·
  <a href="https://github.com/edhlz/saberi/issues">Issues</a>
</p>

Saberi uses an AI agent to plan and teach lessons that start from what you understand today and reach
your goal. As it teaches, it builds a picture of what you know, how you reason and where you tend to
go wrong.

Teaching builds understanding one step of reasoning at a time. Practice makes that understanding
usable. Spaced review makes it last.

Everything runs on your computer. By default, the tutor answers through the
[Claude Code](https://claude.com/claude-code) you already use, with no API key. The app is in English,
Portuguese and Spanish.

<p align="center">
  <a href="docs/en/lesson.png"><img src="docs/en/lesson.png" alt="A lesson in Saberi: the lesson map on the side, the explanation, a graph with a slider and the question that checks it" /></a>
</p>

## How it works

1. **Measure.** Before teaching, the tutor finds out how far your understanding goes in each part the
   lesson depends on. You mark how confident you are in each answer: a lucky guess doesn't count as
   knowing.
2. **Plan.** It maps the prerequisites from your starting point to the goal, with only what's missing.
   The map changes when your understanding turns out different from what was expected.
3. **Teach.** Each step rests on something you already understand. You predict, get the explanation
   and check it with a question on a new case. A confusion is cleared up before anything is built on
   top of it.
4. **Check.** An idea only enters your graph when your answers show that you've mastered it. The app
   decides that, not the model.
5. **Review.** Each idea comes back in a new question shortly before you'd forget it. It takes a minute.
6. **Practice.** In separate sessions, varied problems where the right method has to come to mind
   without being named, starting with what's fading and the mistakes you've made before.

**Think out loud.** Along with your answer, write or dictate how you got there. That way the tutor sees
your reasoning, not just right or wrong, and finds the misconception that led to the mistake.

**Work it out by hand.** The pen board sits next to the conversation, with real pressure, a highlighter
and an eraser. The tutor reads what you wrote, including what you crossed out.

**Bring your PDFs.** Import your course notes or textbook. The tutor searches for the passages that
matter, asks for the pages it needs and cites "(p. 42)" with a link to the page.

**Ask for help without wording the question.** Under *Help* you'll find *I didn't get it*, *Another
example*, *Simpler* and others. Select any passage to ask about just that.

**See the idea.** When a step has a shape, the tutor draws it without waiting to be asked, and the
question is about what the figure shows: graphs with sliders, number lines, probability trees, diagrams,
molecules, step-by-step drawings, chessboards and 3D parts that you rotate and cut to see inside.

**Test yourself without help.** The mock exam is against the clock and has no hints. What you get wrong
comes back for review the next day, and Progress compares what you recalled with what spaced review
predicted.

## Why it works

An AI chat answers what you ask. That helps you understand in the moment, but it doesn't ensure you'll
remember next week or be able to solve it on your own. Saberi rests on two techniques that research on
learning rates as the most useful
([Dunlosky et al., 2013](https://doi.org/10.1177/1529100612453266)):

- **Retrieval practice.** Answering from memory makes things stick better than rereading
  ([Roediger and Karpicke, 2006](https://doi.org/10.1111/j.1467-9280.2006.01693.x)). That's why each step
  ends in a question, and the question asks you to apply the idea, not to repeat the explanation.
- **Spaced review.** Reviewing at growing intervals retains more than studying everything at once
  ([Cepeda et al., 2006](https://doi.org/10.1037/0033-2909.132.3.354)). Each idea is scheduled with
  FSRS-5.

<img src="docs/en/memory.svg" alt="Chance of recalling an idea over 90 days: with Saberi it stays above 90% with reviews on days 3, 14 and 49; without reviews it drops to 36%" />

Without reviews, the chance of recalling an idea drops to about 56% in a month. With three short
reviews, which Saberi brings up when the chance reaches 90%, it's still above 90% on day 90. The curve
is computed by FSRS-5 with the same parameters the app uses.

<img src="docs/en/intervals.svg" alt="Days until the next review: when right, 3, 11, 35, 101 and 269 days; with effort, 1 to 5 days" />

Every right answer pushes the next review further away; when recalling is hard, it comes back sooner.
Five right answers in a row cover more than a year, which keeps the daily review short even with
hundreds of ideas.

## Knowledge that stays

What you learn builds up as **propositions linked to their premises**, in a graph that follows you from
session to session. A new lesson starts from what the graph already has, and the tutor reinforces a
fading prerequisite before building on it.

The tutor proposes recording an idea, but the app checks it against your answers about it:

| What your answers show | What the app records |
|---|---|
| The last answer was wrong | Nothing: the idea hasn't been learned yet |
| Wrong along the way, or right without being sure | A fragile idea: back for review in 1 day |
| Right with confidence | Back in about 3 days |
| Right twice, one of them by working it out (open answer or by hand) | Firm: back in about 2 weeks |

The reasoning mistakes the tutor notices go to a **mistakes notebook**. They come back in practice, in
questions made to bring out the same mistake, until you get them right. The app also measures your
**calibration**: when you say you're sure, how often you're right. If you tend to be overconfident, the
tutor asks you to justify a step before answering.

Saberi keeps the ideas, the links between them and your answers. It doesn't keep scores of your ability.

## Performance

<img src="docs/en/dictation.svg" alt="Time to transcribe 33 seconds of speech: Turbo takes 0.75 s on the GPU against 32.5 s on the CPU" />

Dictation runs Whisper on your own computer, and the audio never leaves it. The text appears as you
speak; when you pause, the model you chose delivers the final version of that stretch.

| Model | Size | GPU (RTX 3060 Laptop) | CPU (Ryzen 7 5800H) | Gain |
|---|---|---|---|---|
| Base | 60 MB | 1.16 s | 1.92 s | 1.7× |
| Small | 190 MB | 0.44 s | 6.87 s | 15× |
| Turbo | 574 MB | 0.75 s | 32.47 s | 43× |

33 s of speech, median of 3 runs with the model loaded, measured with the
`dictation::tests::transcribes_a_wav` test. The app picks on its own: Turbo with a GPU, Small without.

<img src="docs/en/installers.svg" alt="Installer sizes: 9.5 and 10.2 MB on macOS, 12.7 MB on Windows, 10.3 to 21.3 MB on Linux; AppImage, 83 to 93 MB" />

The app is built with [Tauri](https://tauri.app) and uses the system's own browser engine instead of
bundling one. The voice models are only downloaded if you use dictation.

## Download and start

**[Download from the Releases page](https://github.com/edhlz/saberi/releases/latest)**

- **Windows** (x64): a one-click `.exe` installer that updates itself. It isn't signed yet, so
  SmartScreen warns you the first time.
- **macOS** (Apple Silicon and Intel): `.dmg`. Not signed yet; the first time, open it with right-click ›
  Open.
- **Linux** (x64 and ARM64): `.deb` for Ubuntu, Debian and Mint; `.rpm` for Fedora and openSUSE;
  [`PKGBUILD`](packaging/aur/PKGBUILD) for Arch and derivatives (`makepkg -si`); `.AppImage` for the rest.

For the tutor, the simplest way is your Claude plan (Pro or Max), through **Claude Code**. The first
time, Saberi installs it with Anthropic's official installer and opens the browser for you to sign in, no
terminal needed; if you already use Claude Code, it's found automatically. In Settings › Models you can
also use the API from Anthropic, OpenAI, OpenRouter, Google Gemini, DeepSeek or Groq, or a local model in
Ollama or LM Studio.

Dictation uses the GPU through Vulkan on Windows and Linux x64, and through Metal on Intel Macs. On Apple
Silicon Macs and Linux ARM64, it runs on the CPU.

## Your models, your data

- **Your models.** The tutor answers through the model you choose, with your subscription or your key. No
  account, no Saberi subscription, no middleman.
- **Local storage.** Sessions, graph and reviews live in a SQLite database on your computer, with the PDFs
  next to it.
- **Backups.** Settings › About saves everything to a `.saberi` file, without the API keys, and restores
  from it. The app also keeps one automatic copy a day, the last 7.
- **What leaves your computer.** To answer, the necessary part of the conversation goes to the model you
  chose. With a local model, nothing leaves.
- **Protected keys.** API keys stay with the Rust backend; the interface only knows whether there is one,
  never what it is. A key only goes to the server it was saved for.
- **Behavior in plain sight.** The instructions the tutor follows are in
  [`src/lib/tutor/prompts.ts`](src/lib/tutor/prompts.ts) and in each feature in [`src/blocks/`](src/blocks).

## Build a feature

Each of the tutor's features is a **block**: a folder in `src/blocks/` with everything it needs. The tutor
writes the block as JSON in the middle of its answer, and the app reads it, draws it and acts on it. A
card the learner flips:

```tsx
// src/blocks/flashcard/index.tsx
import { defineBlock } from "../types";

export const flashcard = defineBlock({
  tag: "kx-flashcard",
  parse: (json: any) => (json?.front ? { front: String(json.front), back: String(json.back ?? "") } : null),
  render: (card) => (
    <details class="card">
      <summary>{card.front}</summary>
      {card.back}
    </details>
  ),
  prompt: '```kx-flashcard\n{"front":"...","back":"..."}\n```\nA card the learner flips. Use it for definitions worth memorising.',
});
```

Then, one line in `src/blocks/index.ts`:

```ts
const all = (): Block<any>[] => [plot, numberline, tree, misconception, flashcard];
```

The tutor learns the block from its `prompt`, and no other file changes. A block can declare `parse`,
`render`, `apply` (act when the answer arrives), `context` (what the tutor should know each turn), `panel`
(a panel on the home screen), `exportMd` and `prompt`. Examples in the code:
[`figures/`](src/blocks/figures), which only draws, and [`misconception/`](src/blocks/misconception), which
draws, records, informs the tutor and has a panel.

**The full walkthrough is in [Criar um recurso](https://github.com/edhlz/saberi/wiki/Criar-um-recurso)
(in Portuguese):** a block from scratch, how to get the tutor to use it at the right time, how to store
data and what to check before sending it.

```mermaid
flowchart LR
    T[Tutor's answer] --> P[lib/tutor/protocol.ts<br/>splits out the kx-* blocks]
    P --> B{src/blocks}
    B -->|render| M[Message]
    B -->|apply| DB[(SQLite)]
    DB -->|context| N[Tutor's next turn]
```

## Development

```bash
bun install
bun tauri dev                       # the app, with hot reload
bun run typecheck                   # types
bun scripts/i18n.ts --check         # translations are complete
bun run test                        # interface tests
(cd src-tauri && cargo test --lib)  # Rust tests
bun run eval                        # the tutor against its own rules, with Saberi open
bun scripts/charts/index.ts         # the READMEs' charts, in the three languages
```

You need [Bun](https://bun.sh), [Rust](https://rustup.rs) and
[Tauri's dependencies](https://v2.tauri.app/start/prerequisites/). Dictation compiles whisper.cpp with
Vulkan on Windows and Linux x64 (on Arch: `vulkan-headers shaderc`; on Ubuntu: `libvulkan-dev glslc`; on
Windows: the [Vulkan SDK](https://vulkan.lunarg.com/sdk/home) and Ninja). The first build is heavy; if
you're short on memory, use `cargo build -j 4`.

> [!WARNING]
> With `shaderc` 2026.5 (the current one on Arch), a build from scratch stops at `undefined symbol: set_rows_…`:
> it rejects some of whisper.cpp's shaders. 2026.4 accepts them, and GitHub Actions builds with Vulkan SDK
> 1.4.357. This only affects those who compile; the ready-made packages work.

The interface is SolidJS and TypeScript (`src/`): each screen lives in `src/screens/<screen>/` with its
CSS, what several screens use in `src/components/`, the tutor's features in `src/blocks/`, and the logic
without a screen in `src/lib/` (the conversation with the model in `lib/tutor/`, reviews and mock exams in
`lib/study/`). The backend is Rust with Tauri 2 (`src-tauri/src/`): `db.rs` is the only module that touches
the database, `llm.rs` talks to the models, `plano.rs` is the bridge to Claude Code and `fsrs.rs` schedules
the reviews. The interface's texts are written in Portuguese inside `t("…")` and translated in
`src/lib/lang/`. The app opens in the system's language: Portuguese, Spanish or, for all others, English.
Nothing that comes from the model is executed: Markdown is sanitized and figures go through the app's own
expression evaluator, without `eval`.

To publish a version, bump `version` in `src-tauri/tauri.conf.json`, `package.json` and
`src-tauri/Cargo.toml` and push a tag (`git tag v0.2.0 && git push origin v0.2.0`). GitHub Actions builds
the packages for every system and publishes the Release. Questions and problems go in the
[Issues](https://github.com/edhlz/saberi/issues).

## License

[AGPL-3.0-or-later](LICENSE). You can use, study, modify and distribute Saberi. Whoever distributes a
modified version, or offers it over a network, must release its code under the same license.

The libraries and fonts it includes, with each one's license, are in [THIRD-PARTY.txt](THIRD-PARTY.txt),
which ships with the installers.

Developed by [edhlz](https://edhlz.com.br).
