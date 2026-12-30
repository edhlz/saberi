# Contribuir a Saberi

[Volver al README](../../README.es.md)

## Crear un recurso

Cada recurso del tutor es un **bloque**: una carpeta en `src/blocks/` con todo lo que necesita. El tutor
escribe el bloque como JSON en medio de la respuesta, y la app lo lee, lo dibuja y actúa. Una tarjeta que el
alumno da vuelta:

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

Después, una línea en `src/blocks/index.ts`:

```ts
const all = (): Block<any>[] => [plot, numberline, tree, misconception, flashcard];
```

El tutor aprende el bloque por el `prompt`, y ningún otro archivo cambia. Un bloque puede declarar `parse`,
`render`, `apply` (actuar cuando llega la respuesta), `context` (lo que el tutor debe saber en cada turno),
`panel` (un panel en la pantalla de inicio), `exportMd` y `prompt`. Ejemplos en el código:
[`figures/`](../../src/blocks/figures), que solo dibuja, y [`misconception/`](../../src/blocks/misconception), que
dibuja, registra, informa al tutor y tiene un panel.

**La guía completa está en [Build a feature](https://github.com/edhlz/saberi/wiki/Build-a-feature) (en
inglés):** un bloque desde cero, cómo lograr que el tutor lo use en el momento justo, cómo guardar datos
y qué revisar antes de enviarlo.

```mermaid
flowchart LR
    T[Respuesta del tutor] --> P[lib/tutor/protocol.ts<br/>separa los bloques kx-*]
    P --> B{src/blocks}
    B -->|render| M[Mensaje]
    B -->|apply| DB[(SQLite)]
    DB -->|context| N[Próximo turno del tutor]
```

## Desarrollo

```bash
bun install
bun tauri dev                       # la app, con recarga automática
bun run typecheck                   # tipos
bun scripts/i18n.ts --check         # traducciones completas
bun run test                        # pruebas de la interfaz
(cd src-tauri && cargo test --lib)  # pruebas de Rust
bun run eval                        # el tutor frente a sus propias reglas, con Saberi abierto
bun scripts/charts/index.ts         # los gráficos de los README, en los tres idiomas
```

Necesitas [Bun](https://bun.sh), [Rust](https://rustup.rs) y las
[dependencias de Tauri](https://v2.tauri.app/start/prerequisites/). El dictado compila whisper.cpp con Vulkan
en Windows y en Linux x64 (en Arch: `vulkan-headers shaderc`; en Ubuntu: `libvulkan-dev glslc`; en Windows: el
[Vulkan SDK](https://vulkan.lunarg.com/sdk/home) y Ninja). La primera compilación es pesada; con poca memoria,
usa `cargo build -j 4`.

> [!WARNING]
> Con `shaderc` 2026.5 (el actual de Arch), la compilación desde cero se detiene en `undefined symbol: set_rows_…`:
> rechaza algunos shaders de whisper.cpp. El 2026.4 los acepta, junto con `spirv-tools` y `glslang` 1.4.363, y GitHub Actions compila con el Vulkan SDK
> 1.4.357. Esto solo afecta a quien compila; los paquetes listos funcionan.

La interfaz es SolidJS y TypeScript (`src/`): cada pantalla está en `src/screens/<pantalla>/` con su CSS, lo que
usan varias pantallas en `src/components/`, los recursos del tutor en `src/blocks/`, y la lógica sin pantalla en
`src/lib/` (la conversación con el modelo en `lib/tutor/`, repasos y simulacros en `lib/study/`). El backend es
Rust con Tauri 2 (`src-tauri/src/`): `db.rs` es el único módulo que toca la base de datos, `llm.rs` habla con los
modelos, `plano.rs` es el puente con Claude Code y `fsrs.rs` programa los repasos. Los textos de la interfaz se
escriben en portugués dentro de `t("…")` y se traducen en `src/lib/lang/`. La app se abre en el idioma del
sistema: portugués, español o, para los demás, inglés. Nada de lo que viene del modelo se ejecuta: el Markdown se
sanea y las figuras pasan por un evaluador de expresiones propio, sin `eval`.

Para publicar una versión, sube `version` en `src-tauri/tauri.conf.json`, `package.json` y
`src-tauri/Cargo.toml` y envía una etiqueta (`git tag v0.2.0 && git push origin v0.2.0`). GitHub Actions genera
los paquetes de todos los sistemas y publica la Release. Las dudas y los problemas van en las
[Issues](https://github.com/edhlz/saberi/issues).

## Licencia

[AGPL-3.0-or-later](../../LICENSE). Puedes usar, estudiar, modificar y distribuir Saberi. Quien distribuya una versión
modificada, o la ofrezca a través de la red, debe publicar su código bajo la misma licencia.

Las bibliotecas y fuentes que incluye, con la licencia de cada una, están en [THIRD-PARTY.txt](../../THIRD-PARTY.txt),
que viene con los instaladores.
