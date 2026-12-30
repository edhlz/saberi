# Contribuir com o Saberi

[Voltar ao README](../../README.pt-BR.md)

## Criar um recurso

Cada recurso do tutor é um **bloco**: uma pasta em `src/blocks/` com tudo o que ele precisa. O tutor
escreve o bloco como JSON no meio da resposta, e o app lê, desenha e age. Um cartão que o aluno vira:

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

Depois, uma linha em `src/blocks/index.ts`:

```ts
const all = (): Block<any>[] => [plot, numberline, tree, misconception, flashcard];
```

O tutor aprende o bloco pelo `prompt`, e nenhum outro arquivo muda. Um bloco pode declarar `parse`,
`render`, `apply` (agir quando a resposta chega), `context` (o que o tutor deve saber a cada turno),
`panel` (um painel na tela inicial), `exportMd` e `prompt`. Exemplos no código:
[`figures/`](../../src/blocks/figures), que só desenha, e [`misconception/`](../../src/blocks/misconception),
que desenha, grava, informa o tutor e tem um painel.

**O passo a passo completo está em [Criar um recurso](https://github.com/edhlz/saberi/wiki/Criar-um-recurso):** um bloco do
zero, como fazer o tutor usá-lo na hora certa, como guardar dados e o que conferir antes de enviar.

```mermaid
flowchart LR
    T[Resposta do tutor] --> P[lib/tutor/protocol.ts<br/>separa os blocos kx-*]
    P --> B{src/blocks}
    B -->|render| M[Mensagem]
    B -->|apply| DB[(SQLite)]
    DB -->|context| N[Próximo turno do tutor]
```

## Desenvolvimento

```bash
bun install
bun tauri dev                       # o app, com recarga automática
bun run typecheck                   # tipos
bun scripts/i18n.ts --check         # traduções completas
bun run test                        # testes da interface
(cd src-tauri && cargo test --lib)  # testes do Rust
bun run eval                        # o tutor contra as próprias regras, com o Saberi aberto
bun scripts/charts/index.ts         # os gráficos dos READMEs, nos três idiomas
```

Precisa de [Bun](https://bun.sh), [Rust](https://rustup.rs) e das
[dependências do Tauri](https://v2.tauri.app/start/prerequisites/). O ditado compila o whisper.cpp
com Vulkan no Windows e no Linux x64 (no Arch: `vulkan-headers shaderc`; no Ubuntu:
`libvulkan-dev glslc`; no Windows: o [Vulkan SDK](https://vulkan.lunarg.com/sdk/home) e Ninja). A
primeira compilação é pesada; com pouca memória, use `cargo build -j 4`.

> [!WARNING]
> Com o `shaderc` 2026.5 (o atual do Arch), a compilação do zero para em `undefined symbol: set_rows_…`:
> ele recusa alguns shaders do whisper.cpp. O 2026.4 os aceita, junto com `spirv-tools` e `glslang` 1.4.363, e o GitHub Actions compila com o
> Vulkan SDK 1.4.357. Isso só afeta quem compila; os pacotes prontos funcionam.

A interface é SolidJS e TypeScript (`src/`): cada tela fica em `src/screens/<tela>/` com o seu CSS,
o que várias telas usam em `src/components/`, os recursos do tutor em `src/blocks/`, e a lógica sem
tela em `src/lib/` (a conversa com o modelo em `lib/tutor/`, revisão e simulados em `lib/study/`).
O backend é Rust com Tauri 2 (`src-tauri/src/`): `db.rs`
é o único módulo que toca o banco, `llm.rs` fala com os modelos, `plano.rs` é a ponte com o Claude
Code e `fsrs.rs` agenda as revisões. Os textos da interface são escritos em português dentro de
`t("…")` e traduzidos em `src/lib/lang/`. O app abre no idioma do sistema: português, espanhol ou, para
os demais, inglês. Nada que vem do modelo é executado: o Markdown é
sanitizado e as figuras passam por um avaliador de expressões próprio, sem `eval`.

Para publicar uma versão, suba `version` em `src-tauri/tauri.conf.json`, `package.json` e
`src-tauri/Cargo.toml` e envie uma tag (`git tag v0.2.0 && git push origin v0.2.0`). O GitHub
Actions gera os pacotes de todos os sistemas e publica a Release. Dúvidas e problemas vão nas
[Issues](https://github.com/edhlz/saberi/issues).

## Licença

[AGPL-3.0-or-later](../../LICENSE). Você pode usar, estudar, modificar e distribuir o Saberi. Quem distribuir
uma versão modificada, ou oferecê-la pela rede, precisa abrir o código dela sob a mesma licença.

As bibliotecas e fontes que ele inclui, com a licença de cada uma, estão em
[THIRD-PARTY.txt](../../THIRD-PARTY.txt), que vai junto nos instaladores.
