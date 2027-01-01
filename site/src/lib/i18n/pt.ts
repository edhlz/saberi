// The site's words in Portuguese: the source the other languages follow (en.ts, es.ts).
// Strings with markup (<b>, <i>, <br />, and <mark> for the one highlighted word of a section's
// title) are written here and shown with {@html}; never put anything typed by a visitor in them.

import { exams, STEPS } from "./exams";

export const pt = {
  meta: {
    title: "Saberi · o tutor de código aberto que descobre o que você já sabe",
    description:
      "Tutor de IA gratuito e de código aberto para estudar para o ENEM, vestibular, faculdade e concurso: descobre o que você já sabe, monta um plano e ensina um passo por vez. Roda no seu computador, com o Claude Code ou o modelo que você quiser. Windows, macOS e Linux.",
    ogDescription: "O tutor de código aberto que descobre o que você já sabe e ensina a partir dali, um passo por vez.",
  },
  lang: { label: "Idioma" },
  nav: {
    skip: "Pular para o conteúdo",
    home: "Saberi, início",
    sections: "Seções",
    who: "Para quem é",
    how: "Como funciona",
    compare: "Comparar",
    open: "Código aberto",
    faq: "Perguntas",
    github: "GitHub",
    download: "Baixar",
  },
  hero: {
    goals: [
      "por que a regra da cadeia funciona",
      "estequiometria sem decorar fórmula",
      "lógica proposicional para o concurso",
      "o capítulo 3 da minha apostila de física",
      "como montar a redação do ENEM",
    ],
    title: { before: "O que você<br />quer", word: "entender", after: "?" },
    lede: "Ele pergunta antes de explicar, e ensina a partir do que você já sabe.",
    goalLabel: "O que você quer entender?",
    pdfs: "Material",
    send: "Baixar e começar",
    start: "Baixar grátis",
    github: "Ver no GitHub",
    note: "Grátis e de código aberto · Windows, macOS e Linux",
    /** The question the tutor asks before explaining: it answers each choice in its own words. */
    ask: {
      tag: "Antes de explicar",
      label: "Responda ao tutor",
      question: "Quanto vale a derivada de sen(<i>x</i>)?",
      answers: [
        { text: "cos(<i>x</i>)", reply: "Isso. Então pulamos essa e vamos direto à regra da cadeia." },
        { text: "−cos(<i>x</i>)", reply: "Quase: o sinal troca na derivada do cosseno. Começamos por aí." },
        { text: "Ainda não sei", reply: "Ótimo ponto de partida. Começamos do começo, sem pressa." },
      ],
      again: "Outra resposta",
    },
    board: "Quadro",
    map: { tag: "Mapa da lição", rows: [["Funções", "já sabe"], ["Taxa de variação", "aprendido"], ["Regra da cadeia", "agora"], ["Derivada da inversa", "revisar"]] as [string, string][] },
  },
  who: {
    eyebrow: "Para quem é",
    leadIn: "Estudando para",
    tabs: "O que você estuda",
    tutor: "Tutor",
    exams: exams([
      {
        id: "enem",
        word: "ENEM",
        color: "sky",
        lead: "Da base que faltou até a redação, no seu ritmo, com revisão até o dia da prova.",
        mock: {
          kind: "essay",
          label: "Sua redação · conclusão",
          text: "Portanto, é necessário que <mark>medidas sejam tomadas</mark> para combater a desinformação nas redes sociais, garantindo a todos o acesso à informação de qualidade.",
          reply: "A proposta ainda não diz <b>quem</b> vai agir nem <b>como</b>, e a competência 5 cobra os dois. Quem poderia fazer isso, e por qual meio?",
        },
      },
      {
        id: "vestibular",
        word: "Vestibular",
        color: "lilac",
        lead: "Fuvest, Unicamp e as federais cobram o porquê. O Saberi ensina o raciocínio, não o macete.",
        mock: {
          kind: "board",
          label: "Quadro · seus passos",
          steps: STEPS,
          reply: "O primeiro passo está certo. No segundo, o menos antes do parêntese troca o sinal do −4 também. Como fica?",
        },
      },
      {
        id: "faculdade",
        word: "Faculdade",
        color: "green",
        lead: "Cálculo, física, química, estatística, programação: a matéria que reprova, desde o pré-requisito que ficou para trás.",
        mock: {
          kind: "pdf",
          label: "Cálculo I · slides da aula 7.pdf",
          text: "<b>Teorema do valor médio.</b> Se <i>f</i> é contínua em [<i>a</i>, <i>b</i>] e derivável em (<i>a</i>, <i>b</i>), existe <i>c</i> em que <i>f</i>′(<i>c</i>) é a inclinação média.",
          page: "p. 12",
          reply: "Antes do teorema: se você dirigiu 120 km em 2 horas, em algum instante o velocímetro marcou exatamente 60 km/h?",
        },
      },
      {
        id: "concurso",
        word: "Concurso",
        color: "peach",
        lead: "Muito conteúdo e pouco tempo. Estude pelo edital e guarde o que precisa estar na cabeça no dia.",
        mock: {
          kind: "card",
          label: "Revisão · Direito Administrativo",
          ask: "Qual princípio impede a administração de favorecer ou perseguir alguém?",
          answer: "impessoalidade",
          reply: "Isso: o ato serve ao interesse público, não a quem o pratica nem a quem ele atinge.",
          rates: [["Errei", "amanhã"], ["Difícil", "3 dias"], ["Bom", "6 dias"], ["Fácil", "2 semanas"]],
          suggested: "sugestão",
        },
      },
    ]),
  },
  how: {
    eyebrow: "Como funciona",
    title: "Primeiro ele <mark>escuta</mark>.<br />Depois ensina.",
    sub: "Um tutor que começa pela explicação perde quem já sabia e quem ainda não sabia o básico. O Saberi começa por você.",
    steps: [
      {
        title: "Descobre o que você já sabe",
        text: "Antes de explicar, o tutor faz algumas perguntas rápidas. Você marca quanta certeza tem em cada resposta: um acerto no chute não conta como saber.",
      },
      {
        title: "Monta um plano só com o que falta",
        text: "Com o diagnóstico, ele traça o caminho até o seu objetivo e pula o que você já domina. O mapa da lição mostra onde você está e o que vem depois.",
      },
      {
        title: "Ensina um passo por vez",
        text: "Cada explicação termina numa pergunta, e a próxima só vem quando a ideia assentou. Para a conta, tem um quadro à mão ao lado da conversa.",
      },
    ],
    diag: {
      tag: "Diagnóstico · 3 perguntas",
      rows: [
        { topic: "Função composta", right: true, level: 2, verdict: "já sabe" },
        { topic: "Taxa de variação", right: true, level: 0, verdict: "conta como chute" },
        { topic: "Regra da cadeia", right: false, level: 1, verdict: "vai aprender" },
      ],
    },
    confidence: "Confiança",
    levels: ["Não sei bem", "Acho que sim", "Tenho certeza"],
    map: "Mapa da lição",
    plan: ["Funções", "Função composta", "Taxa de variação", "Regra da cadeia", "Derivar sen(x²)", "Derivada da inversa"],
    legend: { known: "já sabe", current: "agora", done: "aprendido", todo: "a fazer" },
    tutor:
      "Pense em engrenagens: se <i>g</i> gira 2<i>x</i> vezes mais rápido que <i>x</i>, e <i>f</i> gira cos(<i>g</i>) vezes mais rápido que <i>g</i>, as duas taxas se multiplicam.",
    board: "Quadro",
    verdict: "Isso. Agora tente com sen(3<i>x</i>² + 1).",
  },
  features: {
    eyebrow: "Recursos",
    title: "Para <mark>estudar</mark>,<br />não para conversar.",
    practice: {
      title: "Pratique o que está escorregando",
      text: "A prática começa pelas ideias que você está quase esquecendo e não diz qual método usar. Errou duas vezes? O tutor resolve junto, passo a passo.",
      idea: "Regra da cadeia",
      state: "escorregando",
      question: "Derive sen(3<i>x</i>² + 1).",
    },
    pdf: {
      title: "Estude pelo seu PDF",
      text: "Importe a apostila ou o livro da matéria. O tutor ensina a partir dele e diz de que página tirou cada coisa.",
      quote: "…a regra da cadeia permite derivar funções compostas",
    },
    review: {
      title: "Revise antes de esquecer",
      text: "Cada ideia aprendida volta numa pergunta, pouco antes de você esquecê-la. Alguns minutos por dia, com a sua sequência à vista.",
      streak: "12 dias seguidos",
    },
    graph: {
      title: "Veja o que você sabe",
      text: "Tudo o que você aprendeu vira um mapa de ideias ligadas às que vieram antes. A cor diz o que está firme e o que pede revisão; um clique leva de volta à explicação.",
      nodes: ["Funções", "Função composta", "Taxa de variação", "Regra da cadeia", "Derivada da inversa", "Derivar sen(x²)", "Regra do produto"],
    },
    also: "Também: fórmulas desenhadas como no livro; o tutor responde no idioma em que você escreve; e <kbd>Ctrl K</kbd> para achar tudo o que você já estudou.",
  },
  compare: {
    eyebrow: "Comparar",
    title: "Por que não<br />só um chat?",
    sub: "Um chat de IA responde o que você pergunta. O Saberi pergunta primeiro, ensina a partir do que você sabe e lembra do que você aprendeu.",
    whatCol: "O que faz",
    chat: "Chat de IA comum",
    /** Notes under each mark, in the order of the rows in Compare.svelte. */
    rows: [
      { what: "Começa pelo que você já sabe", chat: "se você pedir" },
      { what: "Faz você responder, não só ler", chat: "se você pedir" },
      { what: "Quadro para fazer a conta à mão", saberi: "ao lado da conversa", chat: "só mandando foto" },
      { what: "Ensina pelo seu PDF, dizendo a página", chat: "anexando o arquivo" },
      { what: "Revisa o que você aprendeu antes de esquecer" },
      { what: "Não faz a tarefa por você", chat: "escreve o que pedir" },
      { what: "Responde sobre qualquer assunto", saberi: "só ajuda a estudar" },
    ] as { what: string; saberi?: string; chat?: string }[],
    say: { yes: "Sim", part: "Em parte", no: "Não" },
    price: "Preço",
    prices: { saberi: "Grátis, código aberto", chat: "Grátis a ~R$ 100/mês" },
    fine: "Videoaula e apostila não ficam de fora: muita gente assiste à aula do cursinho, lê a apostila e depois estuda com o tutor. Comparação com o uso comum de um chat de IA; preços aproximados de planos populares em 2026.",
  },
  open: {
    eyebrow: "Código aberto",
    title: "Seu para <mark>usar</mark>,<br />estudar e mudar.",
    sub: "O Saberi é software livre. Roda no seu computador, com o modelo que você escolher, e o código está aberto para quem quiser ver, sugerir ou criar a própria versão.",
    cards: [
      {
        icon: "folder",
        title: "Tudo fica com você",
        text: "Sessões, PDFs, progresso e até o ditado por voz ficam no seu computador. Sem conta, sem servidor do Saberi no meio.",
      },
      {
        icon: "sparkle",
        title: "Use o seu plano do Claude",
        text: "Com o Claude Code instalado e logado, o Saberi já responde, sem chave de API. Ou conecte a API da Anthropic, da OpenAI, o Gemini, o Groq ou um modelo local no Ollama.",
      },
      {
        icon: "layers",
        title: "Feito para ser mexido",
        text: "Cada recurso do tutor é um módulo: gráficos, caderno de erros, retas numéricas. Criar o seu é uma pasta nova, e o resto do app não muda.",
      },
      {
        icon: "key",
        title: "Livre de verdade",
        text: "Licença AGPL-3.0: use, estude, modifique e compartilhe. Quem distribuir uma versão modificada abre o código dela também.",
      },
    ] as { icon: "folder" | "sparkle" | "layers" | "key"; title: string; text: string }[],
    repo: "Ver o código no GitHub",
  },
  faq: {
    eyebrow: "Perguntas",
    title: "Antes de<br />começar.",
    qa: [
      {
        q: "Serve para qual matéria?",
        a: "Para qualquer uma que se aprenda com explicação e prática: matemática, física, química, biologia, programação, línguas, direito, história. As fórmulas aparecem desenhadas, como no livro.",
      },
      {
        q: "Serve para o ENEM, vestibular e concurso?",
        a: "Sim. Você diz o que quer estudar e para quê, e o tutor ajusta o nível e os exemplos. Para concurso e faculdade, importe o edital, a lei ou os slides em PDF e estude por eles. Para a redação, ele explica os critérios e comenta o seu texto.",
      },
      {
        q: "Substitui o cursinho?",
        a: "Não precisa. O Saberi não tem videoaula: muita gente assiste à aula do cursinho e depois estuda com o tutor, que pergunta, corrige e faz revisar o que ficou. Quem estuda sozinho usa o próprio material em PDF.",
      },
      {
        q: "Ele faz a lição ou a redação por mim?",
        a: "Não. O tutor explica, pergunta e comenta o que você fez, mas não entrega lista resolvida nem texto pronto. É assim que o estudo fica com você na hora da prova.",
      },
      {
        q: "Quanto custa?",
        a: "Nada. O Saberi é gratuito e de código aberto. O tutor responde pelo modelo que você escolher: com o Claude Code, usa o seu plano do Claude; com uma chave de API, você paga ao provedor só o que usar; com um modelo local, não paga nada.",
      },
      {
        q: "Para onde vão os meus dados?",
        a: "Ficam no seu computador: as sessões, os PDFs, o progresso e o áudio do ditado. Para o tutor responder, só o trecho necessário da conversa vai para o modelo que você escolheu. Com um modelo local, nada sai da máquina.",
      },
      {
        q: "Preciso do Claude Code?",
        a: "Não, mas é o jeito mais simples: instale o Claude Code, entre com /login e abra o Saberi. Se preferir, em Configurações › Modelos dá para usar a API da Anthropic, da OpenAI, Gemini, DeepSeek, Groq, OpenRouter ou um modelo local no Ollama ou no LM Studio.",
      },
      {
        q: "Posso mudar o Saberi ou criar a minha versão?",
        a: "Pode. O código está no GitHub sob a licença AGPL-3.0, e cada recurso do tutor é um módulo separado, para ficar fácil acrescentar o seu. Ideias, correções e pull requests são bem-vindos.",
      },
    ],
  },
  download: {
    title: "Baixe e veja<br />se <mark>funciona</mark> com você.",
    sub: "Grátis, sem conta e sem cartão. Instale, conecte o Claude Code ou o modelo que preferir e escreva o primeiro objetivo.",
    systems: [
      { id: "windows", name: "Windows", detail: "Windows 10 e 11 · instalador .exe" },
      { id: "mac", name: "macOS", detail: "Apple Silicon e Intel · .dmg" },
      { id: "linux", name: "Linux", detail: ".deb, .rpm, .AppImage e AUR · x64 e ARM64" },
    ],
    all: "Todos os downloads",
    note: "Os instaladores ainda não são assinados: na primeira vez, o Windows e o macOS pedem para confirmar.",
  },
  footer: {
    label: "Rodapé",
    github: "GitHub",
    releases: "Downloads",
    license: "Licença AGPL-3.0",
    by: "Desenvolvido por",
  },
  missing: {
    title: "Página não encontrada · Saberi",
    heading: "Essa página não existe",
    text: "O endereço pode ter mudado ou ter um erro de digitação. O resto do site continua aqui.",
    failed: "Algo deu errado",
    failedText: "A página não carregou. Tente de novo em instantes.",
    back: "Voltar ao início",
  },
};

export type Copy = typeof pt;
