<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/mark-dark.svg"><img src="docs/img/mark-light.svg" width="76" alt=""></picture></p>

<h1 align="center">Saberi</h1>

<p align="center"><b>Um tutor de IA que ensina a partir do que você já entende.</b><br>
Ele descobre o que você sabe, ensina só o que falta e traz cada ideia de volta antes de você esquecer.</p>

<p align="center">
  <a href="https://github.com/edhlz/saberi/releases/latest"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/get-windows-dark.svg"><img src="docs/img/get-windows-light.svg" alt="Baixar para Windows"></picture></a>&nbsp;
  <a href="https://github.com/edhlz/saberi/releases/latest"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/get-macos-dark.svg"><img src="docs/img/get-macos-light.svg" alt="Baixar para macOS"></picture></a>&nbsp;
  <a href="https://github.com/edhlz/saberi/releases/latest"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/get-linux-dark.svg"><img src="docs/img/get-linux-light.svg" alt="Baixar para Linux"></picture></a>
</p>

<p align="center">
  <a href="#como-é-uma-lição">Lições</a> ·
  <a href="#como-funciona">Como funciona</a> ·
  <a href="#comece-a-usar">Comece a usar</a> ·
  <a href="#seus-dados">Seus dados</a> ·
  <a href="#contribua">Contribua</a>
  <br><sub><a href="README.md">English</a> · <b>Português</b> · <a href="README.es.md">Español</a></sub>
</p>

<p align="center"><img src="docs/pt-BR/lesson.webp" width="830" alt="Uma lição sobre derivadas: o mapa da lição à esquerda, uma explicação curta e um gráfico cuja reta tangente acompanha um controle deslizante"></p>

Um chat de IA responde o que você pergunta. Isso ajuda na hora, mas não faz você lembrar depois. O Saberi dá uma aula: começa onde o seu entendimento termina, confere cada passo com uma pergunta e guarda o que você aprendeu num grafo que cresce a cada sessão.

Ele roda no seu computador e usa a IA que você já tem: um plano do Claude, uma chave de API ou um modelo local. O app está em português, inglês e espanhol.

## Como é uma lição

Quando a ideia tem forma, o tutor desenha, e você pode explorar a figura.

<table>
  <tr>
    <td width="50%"><img src="docs/pt-BR/model.webp" alt="Uma bucha flangeada em 3D, cortada para mostrar o interior"></td>
    <td width="50%"><img src="docs/pt-BR/chess.webp" alt="Um tabuleiro de xadrez com setas de um cavalo para a dama e a torre"></td>
  </tr>
  <tr>
    <td><sub><b>Peças em 3D.</b> Gire, corte e veja como foram construídas.</sub></td>
    <td><sub><b>Xadrez.</b> Percorra os lances, com as ameaças desenhadas no tabuleiro.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/pt-BR/plot.webp" alt="Uma parábola e a sua reta tangente, com um controle deslizante"></td>
    <td><img src="docs/pt-BR/cycle.webp" alt="O ciclo de Krebs em quatro caixas num círculo"></td>
  </tr>
  <tr>
    <td><sub><b>Gráficos.</b> Preveja o que acontece e mexa no controle para conferir.</sub></td>
    <td><sub><b>Diagramas.</b> Ciclos, causas, linhas do tempo e classificações.</sub></td>
  </tr>
</table>

Você também pode resolver à mão no quadro com caneta, ditar o seu raciocínio e importar PDFs, que o tutor cita por página.

## Como funciona

| Passo | O que acontece |
|---|---|
| **Medir** | Descobre até onde vai o seu entendimento. Acerto no chute não conta. |
| **Planejar** | Mapeia só o que falta entre você e o objetivo. |
| **Ensinar** | Um passo por vez, cada um apoiado em algo que você já sabe. |
| **Conferir** | Uma ideia conta como aprendida quando as suas respostas mostram isso. Quem decide é o app, não o modelo. |
| **Revisar** | Pergunta de novo, de outro jeito, pouco antes de você esquecer. |

Três revisões curtas mantêm uma ideia firme por 90 dias:

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/pt-BR/memory-dark.svg"><img src="docs/pt-BR/memory-light.svg" width="830" alt="Chance de lembrar uma ideia em 90 dias: 96% com três revisões curtas, 36% sem revisar"></picture>

<sub>Calculado com o FSRS-5, que agenda as revisões no app. Pesquisa: <a href="https://doi.org/10.1177/1529100612453266">Dunlosky et al., 2013</a> · <a href="https://doi.org/10.1111/j.1467-9280.2006.01693.x">Roediger e Karpicke, 2006</a> · <a href="https://doi.org/10.1037/0033-2909.132.3.354">Cepeda et al., 2006</a></sub>

[Como o Saberi funciona](docs/pt-BR/how-it-works.md) detalha o método, a pesquisa, o grafo de conhecimento e a velocidade do ditado.

## Comece a usar

1. **[Baixe o Saberi](https://github.com/edhlz/saberi/releases/latest)** para Windows, macOS ou Linux.
2. **Conecte um modelo.** Com um plano Claude Pro ou Max, o app prepara o Claude Code e você só entra na sua conta.
3. **Diga o que quer aprender.** As primeiras perguntas encontram o seu ponto de partida.

<details>
<summary><b>Qual arquivo eu baixo?</b></summary>
<br>

| Sistema | Arquivo | Na primeira vez |
|---|---|---|
| Windows x64 | `.exe` | Ainda não é assinado, então o SmartScreen avisa |
| macOS, Apple Silicon ou Intel | `.dmg` | Ainda não é assinado: botão direito › Abrir |
| Ubuntu, Debian, Mint | `.deb` |  |
| Fedora, openSUSE | `.rpm` |  |
| Arch | [`PKGBUILD`](packaging/aur/PKGBUILD) | `makepkg -si` |
| Outros Linux | `.AppImage` |  |

Os pacotes de Linux existem para x64 e ARM64.

</details>

<details>
<summary><b>Posso usar outro modelo?</b></summary>
<br>

Sim. Em Configurações › Modelos, use uma chave de API da Anthropic, OpenAI, OpenRouter, Google Gemini, DeepSeek ou Groq, ou um modelo local no Ollama ou no LM Studio.

</details>

## Seus dados

Sessões, revisões e PDFs ficam no seu computador. Só o trecho da conversa necessário para a resposta vai para o modelo que você escolheu; com um modelo local, nada disso sai. Quando a aula mostra uma imagem do Wikimedia Commons, o termo buscado vai para esse site; dá para desligar em Configurações › Tutor. Não existe conta nem assinatura do Saberi.

## Contribua

Cada recurso do tutor é uma pasta em [`src/blocks/`](src/blocks). [Criar um recurso](https://github.com/edhlz/saberi/wiki/Criar-um-recurso) guia você no primeiro, e [Contribuir com o Saberi](docs/pt-BR/contributing.md) explica a preparação do projeto, os testes e as versões. Dúvidas e problemas vão nas [Issues](https://github.com/edhlz/saberi/issues).

## Licença

[AGPL-3.0-or-later](LICENSE) · [Licenças de terceiros](THIRD-PARTY.txt) · Desenvolvido por [edhlz](https://edhlz.com.br)
