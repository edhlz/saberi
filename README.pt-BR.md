<p align="center">
  <img src="docs/pt-BR/banner.svg" alt="Saberi" />
</p>

<p align="center"><a href="README.md">English</a> · <b>Português</b> · <a href="README.es.md">Español</a></p>

<p align="center"><b>Um tutor de IA que ensina a partir do que você já entende.</b></p>

<p align="center">
  <a href="https://github.com/edhlz/saberi/releases/latest">Baixar</a> ·
  <a href="#como-funciona">Como funciona</a> ·
  <a href="#por-que-funciona">Por que funciona</a> ·
  <a href="#desempenho">Desempenho</a> ·
  <a href="#criar-um-recurso">Criar um recurso</a> ·
  <a href="https://github.com/edhlz/saberi/issues">Issues</a>
</p>

O Saberi usa um agente de IA para planejar e dar aulas que partem do que você entende hoje e chegam
no seu objetivo. Enquanto ensina, ele monta um retrato do que você sabe, de como você raciocina e de
onde você costuma errar.

O ensino constrói o entendimento um passo de raciocínio por vez. A prática torna esse entendimento
utilizável. A revisão espaçada faz ele durar.

Tudo roda no seu computador. Por padrão, o tutor responde pelo
[Claude Code](https://claude.com/claude-code) que você já usa, sem chave de API.

<p align="center">
  <a href="docs/pt-BR/lesson.png"><img src="docs/pt-BR/lesson.png" alt="Uma lição no Saberi: o mapa da lição ao lado, a explicação, um gráfico com controle deslizante e a pergunta de conferência" /></a>
</p>

## Como funciona

1. **Medir.** Antes de ensinar, o tutor descobre até onde vai o seu entendimento em cada parte de que
   a lição depende. Você marca a confiança em cada resposta: um acerto no chute não conta como saber.
2. **Planejar.** Ele monta o mapa de pré-requisitos do seu ponto de partida até o objetivo, só com o
   que falta. O mapa muda quando o seu entendimento se mostra diferente do previsto.
3. **Ensinar.** Cada passo se apoia em algo que você já entende. Você prevê, recebe a explicação e
   confere com uma pergunta num caso novo. Uma confusão é desfeita antes de qualquer coisa ser
   construída em cima dela.
4. **Conferir.** Uma ideia só entra no seu grafo quando as suas respostas mostram que você a domina.
   Quem decide é o app, não o modelo.
5. **Revisar.** Cada ideia volta numa pergunta nova pouco antes de ser esquecida. Leva um minuto.
6. **Praticar.** Em sessões à parte, problemas variados em que o método certo precisa vir à cabeça
   sem ser nomeado, começando pelo que está enfraquecendo e pelos erros que você já cometeu.

**Pense em voz alta.** Junto da resposta, escreva ou dite como chegou nela. Assim o tutor enxerga o
raciocínio, não só o certo e o errado, e acha a concepção errada que levou ao erro.

**Resolva à mão.** O quadro com caneta fica ao lado da conversa, com pressão real, marca-texto e
borracha. O tutor lê o que você escreveu, inclusive o que foi riscado.

**Traga seus PDFs.** Importe a apostila ou o livro. O tutor busca os trechos que importam, pede as
páginas de que precisa e cita "(p. 42)" com link para a página.

**Peça ajuda sem formular a dúvida.** Em *Ajuda* estão *Não entendi*, *Outro exemplo*, *Mais
simples* e outras. Selecione qualquer trecho para perguntar só sobre ele.

**Veja a ideia.** Quando o passo tem forma, o tutor desenha sem esperar você pedir, e a pergunta é
sobre o que a figura mostra: gráficos com controles deslizantes, retas numéricas, árvores de
probabilidade, diagramas, moléculas, desenhos passo a passo, tabuleiros de xadrez e peças em 3D, que
você gira e corta para ver por dentro.

**Teste sem ajuda.** O simulado é contra o relógio e sem dicas. O que você erra volta para a revisão
no dia seguinte, e o Progresso compara o que você lembrou com o que a revisão espaçada previa.

## Por que funciona

Um chat de IA responde o que você pergunta. Isso ajuda a entender na hora, mas não garante que você
lembre na semana seguinte nem que consiga resolver sozinho. O Saberi se apoia em duas técnicas que a
pesquisa sobre aprendizagem aponta como as de maior utilidade
([Dunlosky et al., 2013](https://doi.org/10.1177/1529100612453266)):

- **Prática de recuperação.** Responder de memória fixa mais do que reler
  ([Roediger e Karpicke, 2006](https://doi.org/10.1111/j.1467-9280.2006.01693.x)). Por isso cada
  passo termina numa pergunta, e a pergunta pede para aplicar a ideia, não para repetir a explicação.
- **Revisão espaçada.** Revisar em intervalos crescentes retém mais do que estudar tudo de uma vez
  ([Cepeda et al., 2006](https://doi.org/10.1037/0033-2909.132.3.354)). Cada ideia é agendada com o
  FSRS-5.

<img src="docs/pt-BR/memory.svg" alt="Chance de lembrar uma ideia em 90 dias: com o Saberi fica acima de 90% com revisões nos dias 3, 14 e 49; sem revisar cai para 36%" />

Sem revisar, a chance de lembrar uma ideia cai para cerca de 56% em um mês. Com três revisões curtas,
que o Saberi traz quando a chance chega a 90%, ela continua acima de 90% no dia 90. A curva é
calculada pelo FSRS-5 com os mesmos parâmetros que o app usa.

<img src="docs/pt-BR/intervals.svg" alt="Dias até a próxima revisão: acertando, 3, 11, 35, 101 e 269 dias; com esforço, 1 a 5 dias" />

Cada acerto afasta a próxima revisão; quando custa lembrar, ela volta antes. Cinco acertos seguidos
cobrem mais de um ano, o que mantém a revisão diária curta mesmo com centenas de ideias.

## O conhecimento que fica

O que você aprende se acumula como **proposições ligadas às suas premissas**, num grafo que acompanha
você entre as sessões. Uma lição nova começa do que o grafo já tem, e o tutor reforça um pré-requisito
que está enfraquecendo antes de construir em cima dele.

O tutor propõe registrar uma ideia, mas o app confere contra as suas respostas sobre ela:

| O que as suas respostas mostram | O que o app grava |
|---|---|
| A última resposta foi errada | Nada: a ideia ainda não foi aprendida |
| Errou no caminho, ou acertou sem ter certeza | Ideia frágil: volta para revisão em 1 dia |
| Acertou com segurança | Volta em cerca de 3 dias |
| Acertou duas vezes, uma delas resolvendo (aberta ou à mão) | Firme: volta em cerca de 2 semanas |

Os erros de raciocínio que o tutor nota vão para um **caderno de erros**. Eles voltam na prática, em
perguntas feitas para que o mesmo erro apareça, até você acertar. O app também mede a sua
**calibração**: quando você diz ter certeza, o quanto costuma acertar. Com quem confia demais, o tutor
pede que justifique um passo antes de responder.

O Saberi guarda as ideias, as ligações entre elas e as suas respostas. Não guarda notas sobre a sua
capacidade.

## Desempenho

<img src="docs/pt-BR/dictation.svg" alt="Tempo para transcrever 33 segundos de fala: Turbo 0,75 s na GPU contra 32,5 s na CPU" />

O ditado roda o Whisper no próprio computador, e o áudio nunca sai da máquina. O texto aparece
enquanto você fala; na pausa, o modelo escolhido entrega a versão final do trecho.

| Modelo | Tamanho | GPU (RTX 3060 Laptop) | CPU (Ryzen 7 5800H) | Ganho |
|---|---|---|---|---|
| Base | 60 MB | 1,16 s | 1,92 s | 1,7× |
| Small | 190 MB | 0,44 s | 6,87 s | 15× |
| Turbo | 574 MB | 0,75 s | 32,47 s | 43× |

33 s de fala, mediana de 3 execuções com o modelo carregado, medido com o teste
`dictation::tests::transcribes_a_wav`. O app escolhe sozinho: Turbo com GPU, Small sem.

<img src="docs/pt-BR/installers.svg" alt="Tamanho dos instaladores: 9,5 e 10,2 MB no macOS, 12,7 MB no Windows, de 10,3 a 21,3 MB no Linux; AppImage, de 83 a 93 MB" />

O app é feito com [Tauri](https://tauri.app) e usa o navegador do próprio sistema em vez de embutir
um. Os modelos de voz só são baixados se você usar o ditado.

## Baixar e começar

**[Baixar na página de Releases](https://github.com/edhlz/saberi/releases/latest)**

- **Windows** (x64): instalador `.exe` de um clique, que se atualiza sozinho. Ainda não é
  assinado, então o SmartScreen avisa na primeira vez.
- **macOS** (Apple Silicon e Intel): `.dmg`. Ainda não é assinado; na primeira vez, abra com o botão
  direito › Abrir.
- **Linux** (x64 e ARM64): `.deb` para Ubuntu, Debian e Mint; `.rpm` para Fedora e openSUSE;
  [`PKGBUILD`](packaging/aur/PKGBUILD) para Arch e derivados (`makepkg -si`); `.AppImage` para o resto.

Para o tutor, o caminho mais simples é o seu plano do Claude (Pro ou Max), pelo **Claude Code**. Na
primeira vez, o Saberi instala o programa com o instalador oficial da Anthropic e abre o navegador
para você entrar, sem terminal; se você já usa o Claude Code, ele é encontrado sozinho. Em
Configurações › Modelos dá para usar também a API da Anthropic, OpenAI, OpenRouter, Google Gemini,
DeepSeek, Groq, ou um modelo local no Ollama ou no LM Studio.

O ditado usa a GPU via Vulkan no Windows e no Linux x64 e via Metal nos Macs Intel. Nos Macs Apple
Silicon e no Linux ARM64, roda na CPU.

## Seus modelos, seus dados

- **Seus modelos.** O tutor responde pelo modelo que você escolher, com a sua assinatura ou a sua chave.
  Sem conta, sem assinatura do Saberi, sem intermediário.
- **Armazenamento local.** Sessões, grafo e revisões ficam num banco SQLite no seu computador, com os
  PDFs ao lado.
- **Cópias de segurança.** Configurações › Sobre salva tudo num arquivo `.saberi`, sem as chaves de
  API, e restaura dele. Além disso, o app guarda uma cópia automática por dia, as últimas 7.
- **O que sai da máquina.** Para responder, o trecho necessário da conversa vai para o modelo que você
  escolheu. Com um modelo local, nada sai.
- **Chaves protegidas.** As chaves de API ficam com o backend em Rust; a interface só sabe se existe
  uma, nunca qual é. Uma chave só vai para o servidor em que foi salva.
- **Comportamento à vista.** As instruções que o tutor segue estão em
  [`src/lib/tutor/prompts.ts`](src/lib/tutor/prompts.ts) e em cada recurso de [`src/blocks/`](src/blocks).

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
[`figures/`](src/blocks/figures), que só desenha, e [`misconception/`](src/blocks/misconception),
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
> ele recusa alguns shaders do whisper.cpp. O 2026.4 os aceita, e o GitHub Actions compila com o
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

[AGPL-3.0-or-later](LICENSE). Você pode usar, estudar, modificar e distribuir o Saberi. Quem distribuir
uma versão modificada, ou oferecê-la pela rede, precisa abrir o código dela sob a mesma licença.

As bibliotecas e fontes que ele inclui, com a licença de cada uma, estão em
[THIRD-PARTY.txt](THIRD-PARTY.txt), que vai junto nos instaladores.

Desenvolvido por [edhlz](https://edhlz.com.br).
