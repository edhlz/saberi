# Como o Saberi funciona

[Voltar ao README](../../README.pt-BR.md)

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

<img src="memory.svg" alt="Chance de lembrar uma ideia em 90 dias: com o Saberi fica acima de 90% com revisões nos dias 3, 14 e 49; sem revisar cai para 36%" />

Sem revisar, a chance de lembrar uma ideia cai para cerca de 56% em um mês. Com três revisões curtas,
que o Saberi traz quando a chance chega a 90%, ela continua acima de 90% no dia 90. A curva é
calculada pelo FSRS-5 com os mesmos parâmetros que o app usa.

<img src="intervals.svg" alt="Dias até a próxima revisão: acertando, 3, 11, 35, 101 e 269 dias; com esforço, 1 a 5 dias" />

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

<img src="dictation.svg" alt="Tempo para transcrever 33 segundos de fala: Turbo 0,75 s na GPU contra 32,5 s na CPU" />

O ditado roda o Whisper no próprio computador, e o áudio nunca sai da máquina. O texto aparece
enquanto você fala; na pausa, o modelo escolhido entrega a versão final do trecho.

| Modelo | Tamanho | GPU (RTX 3060 Laptop) | CPU (Ryzen 7 5800H) | Ganho |
|---|---|---|---|---|
| Base | 60 MB | 1,16 s | 1,92 s | 1,7× |
| Small | 190 MB | 0,44 s | 6,87 s | 15× |
| Turbo | 574 MB | 0,75 s | 32,47 s | 43× |

33 s de fala, mediana de 3 execuções com o modelo carregado, medido com o teste
`dictation::tests::transcribes_a_wav`. O app escolhe sozinho: Turbo com GPU, Small sem.

<img src="installers.svg" alt="Tamanho dos instaladores: 9,5 e 10,2 MB no macOS, 12,7 MB no Windows, de 10,3 a 21,3 MB no Linux; AppImage, de 83 a 93 MB" />

O app é feito com [Tauri](https://tauri.app) e usa o navegador do próprio sistema em vez de embutir
um. Os modelos de voz só são baixados se você usar o ditado.

## Baixar e começar

**[Baixar na página de Releases](https://github.com/edhlz/saberi/releases/latest)**

- **Windows** (x64): instalador `.exe` de um clique, que se atualiza sozinho. Ainda não é
  assinado, então o SmartScreen avisa na primeira vez.
- **macOS** (Apple Silicon e Intel): `.dmg`. Ainda não é assinado; na primeira vez, abra com o botão
  direito › Abrir.
- **Linux** (x64 e ARM64): `.deb` para Ubuntu, Debian e Mint; `.rpm` para Fedora e openSUSE;
  [`PKGBUILD`](../../packaging/aur/PKGBUILD) para Arch e derivados (`makepkg -si`); `.AppImage` para o resto.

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
  escolheu. Com um modelo local, nada disso sai. Quando a aula mostra uma imagem, o termo buscado vai
  para o Wikimedia Commons; dá para desligar em Configurações › Tutor.
- **Chaves protegidas.** As chaves de API ficam com o backend em Rust; a interface só sabe se existe
  uma, nunca qual é. Uma chave só vai para o servidor em que foi salva.
- **Comportamento à vista.** As instruções que o tutor segue estão em
  [`src/lib/tutor/prompts.ts`](../../src/lib/tutor/prompts.ts) e em cada recurso de [`src/blocks/`](../../src/blocks).
