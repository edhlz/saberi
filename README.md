<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/mark-dark.svg"><img src="docs/img/mark-light.svg" width="76" alt=""></picture></p>

<h1 align="center">Saberi</h1>

<p align="center"><b>An AI tutor that teaches from what you already understand.</b><br>
It finds out what you know, teaches only what's missing, and brings each idea back before you forget it.</p>

<p align="center">
  <a href="https://github.com/edhlz/saberi/releases/latest"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/get-windows-dark.svg"><img src="docs/img/get-windows-light.svg" alt="Download for Windows"></picture></a>&nbsp;
  <a href="https://github.com/edhlz/saberi/releases/latest"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/get-macos-dark.svg"><img src="docs/img/get-macos-light.svg" alt="Download for macOS"></picture></a>&nbsp;
  <a href="https://github.com/edhlz/saberi/releases/latest"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/get-linux-dark.svg"><img src="docs/img/get-linux-light.svg" alt="Download for Linux"></picture></a>
</p>

<p align="center">
  <a href="#what-a-lesson-looks-like">Lessons</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#get-started">Get started</a> ·
  <a href="#your-data">Your data</a> ·
  <a href="#contribute">Contribute</a>
  <br><sub><b>English</b> · <a href="README.pt-BR.md">Português</a> · <a href="README.es.md">Español</a></sub>
</p>

<p align="center"><img src="docs/en/lesson.webp" width="830" alt="A lesson on derivatives: the lesson map on the left, a short explanation and a graph whose tangent line follows a slider"></p>

An AI chat answers what you ask. That helps in the moment, but it doesn't make you remember. Saberi gives you a lesson instead: it starts where your understanding ends, checks each step with a question, and keeps what you learned in a graph that grows from one session to the next.

It runs on your computer and uses the AI you already have: a Claude plan, an API key or a local model. The app is in English, Portuguese and Spanish.

## What a lesson looks like

When an idea has a shape, the tutor draws it, and you can explore it.

<table>
  <tr>
    <td width="50%"><img src="docs/en/model.webp" alt="A flanged bushing in 3D, cut open to show the inside"></td>
    <td width="50%"><img src="docs/en/chess.webp" alt="A chess board with arrows from a knight to the queen and the rook"></td>
  </tr>
  <tr>
    <td><sub><b>3D parts.</b> Turn them, cut them open, follow how they were built.</sub></td>
    <td><sub><b>Chess.</b> Step through a line, with the threats drawn on the board.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/en/plot.webp" alt="A parabola and its tangent line, with a slider"></td>
    <td><img src="docs/en/cycle.webp" alt="The Krebs cycle as four boxes in a circle"></td>
  </tr>
  <tr>
    <td><sub><b>Graphs.</b> Predict what happens, then move the slider to check.</sub></td>
    <td><sub><b>Diagrams.</b> Cycles, causes, timelines and classifications.</sub></td>
  </tr>
</table>

You can also work by hand on the pen board, dictate your reasoning, and import PDFs that the tutor cites by page.

## How it works

| Step | What happens |
|---|---|
| **Measure** | Finds how far your understanding goes. A lucky guess doesn't count. |
| **Plan** | Maps only what's missing between you and the goal. |
| **Teach** | One step at a time, each resting on something you already know. |
| **Check** | An idea counts as learned when your answers show it. The app decides, not the model. |
| **Review** | Asks again, in a new question, shortly before you'd forget. |

Three short reviews keep an idea fresh for 90 days:

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/en/memory-dark.svg"><img src="docs/en/memory-light.svg" width="830" alt="Chance of recalling an idea over 90 days: 96% with three short reviews, 36% without"></picture>

<sub>Computed with FSRS-5, the scheduler the app uses. Research: <a href="https://doi.org/10.1177/1529100612453266">Dunlosky et al., 2013</a> · <a href="https://doi.org/10.1111/j.1467-9280.2006.01693.x">Roediger and Karpicke, 2006</a> · <a href="https://doi.org/10.1037/0033-2909.132.3.354">Cepeda et al., 2006</a></sub>

[How Saberi works](docs/en/how-it-works.md) covers the method, the research, the knowledge graph and the speed of dictation.

## Get started

1. **[Download Saberi](https://github.com/edhlz/saberi/releases/latest)** for Windows, macOS or Linux.
2. **Connect a model.** With a Claude Pro or Max plan, the app sets up Claude Code and you only sign in.
3. **Say what you want to learn.** The first questions find your starting point.

<details>
<summary><b>Which file do I download?</b></summary>
<br>

| System | File | First time |
|---|---|---|
| Windows x64 | `.exe` | Not signed yet, so SmartScreen warns you |
| macOS, Apple Silicon or Intel | `.dmg` | Not signed yet: right-click › Open |
| Ubuntu, Debian, Mint | `.deb` |  |
| Fedora, openSUSE | `.rpm` |  |
| Arch | [`PKGBUILD`](packaging/aur/PKGBUILD) | `makepkg -si` |
| Other Linux | `.AppImage` |  |

The Linux packages come for x64 and ARM64.

</details>

<details>
<summary><b>Can I use another model?</b></summary>
<br>

Yes. In Settings › Models, use an API key from Anthropic, OpenAI, OpenRouter, Google Gemini, DeepSeek or Groq, or a local model in Ollama or LM Studio.

</details>

## Your data

Sessions, reviews and PDFs stay on your computer. Only the part of the conversation needed for an answer goes to the model you chose; with a local model, none of it leaves. When a lesson shows a picture from Wikimedia Commons, the search term goes to that site; you can turn this off in Settings › Tutor. There is no Saberi account or subscription.

## Contribute

Each feature of the tutor is one folder in [`src/blocks/`](src/blocks). [Build a feature](https://github.com/edhlz/saberi/wiki/Build-a-feature) walks you through your first one, and [CONTRIBUTING.md](CONTRIBUTING.md) covers setup, tests and releases. Questions and problems go in the [Issues](https://github.com/edhlz/saberi/issues).

## License

[AGPL-3.0-or-later](LICENSE) · [Third-party licenses](THIRD-PARTY.txt) · Developed by [edhlz](https://edhlz.com.br)
