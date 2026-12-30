# Contributing to Saberi

[Back to the README](README.md)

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

**The full walkthrough is in [Build a feature](https://github.com/edhlz/saberi/wiki/Build-a-feature):** a block from scratch, how to get the tutor to use it at the right time, how to store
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
> it rejects some of whisper.cpp's shaders. 2026.4 accepts them, together with `spirv-tools` and `glslang` 1.4.363, and GitHub Actions builds with Vulkan SDK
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
