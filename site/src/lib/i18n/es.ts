// The site's words in Spanish. Same shape as pt.ts.
import { exams, STEPS } from "./exams";
import type { Copy } from "./pt";

export const es: Copy = {
  meta: {
    title: "Saberi · el tutor de código abierto que descubre lo que ya sabes",
    description:
      "Tutor de IA gratuito y de código abierto para la escuela, la universidad y los exámenes: descubre lo que ya sabes, arma un plan y enseña un paso a la vez. Funciona en tu computadora, con Claude Code o el modelo que quieras. Windows, macOS y Linux.",
    ogDescription: "El tutor de código abierto que descubre lo que ya sabes y enseña a partir de ahí, un paso a la vez.",
  },
  lang: { label: "Idioma" },
  nav: {
    skip: "Saltar al contenido",
    home: "Saberi, inicio",
    sections: "Secciones",
    who: "Para quién es",
    how: "Cómo funciona",
    compare: "Comparar",
    open: "Código abierto",
    faq: "Preguntas",
    github: "GitHub",
    download: "Descargar",
  },
  hero: {
    goals: [
      "por qué funciona la regla de la cadena",
      "estequiometría sin memorizar fórmulas",
      "lógica proposicional desde cero",
      "el capítulo 3 de mi libro de física",
      "cómo armar un comentario de texto",
    ],
    title: { before: "¿Qué<br />quieres", word: "entender", after: "?" },
    lede: "Pregunta antes de explicar, y enseña a partir de lo que ya sabes.",
    goalLabel: "¿Qué quieres entender?",
    pdfs: "Material",
    send: "Descargar y empezar",
    start: "Descargar gratis",
    github: "Ver en GitHub",
    note: "Gratis y de código abierto · Windows, macOS y Linux",
    ask: {
      tag: "Antes de explicar",
      label: "Responde al tutor",
      question: "¿Cuál es la derivada de sen(<i>x</i>)?",
      answers: [
        { text: "cos(<i>x</i>)", reply: "Eso es. Entonces saltamos esta y vamos directo a la regla de la cadena." },
        { text: "−cos(<i>x</i>)", reply: "Casi: el signo cambia en la derivada del coseno. Empezamos por ahí." },
        { text: "Todavía no lo sé", reply: "Un gran punto de partida. Empezamos por el principio, sin prisa." },
      ],
      again: "Otra respuesta",
    },
    board: "Pizarra",
    map: { tag: "Mapa de la lección", rows: [["Funciones", "ya lo sabe"], ["Tasa de cambio", "aprendido"], ["Regla de la cadena", "ahora"], ["Derivada inversa", "repasar"]] },
  },
  who: {
    eyebrow: "Para quién es",
    leadIn: "Estudiando para",
    tabs: "Para qué estudias",
    tutor: "Tutor",
    exams: exams([
      {
        id: "pau",
        word: "La\u00a0PAU",
        color: "sky",
        lead: "Desde la base que faltó hasta el comentario de texto, a tu ritmo, con repaso hasta el día del examen.",
        mock: {
          kind: "essay",
          label: "Tu comentario · conclusión",
          text: "En conclusión, el autor critica las redes sociales porque <mark>son malas para la sociedad</mark>, y por eso deberíamos usarlas menos.",
          reply: "Dices que critica, pero todavía no <b>con qué argumento</b>. ¿Qué frase del texto lo muestra, y qué efecto busca en quien lee?",
        },
      },
      {
        id: "admision",
        word: "Admisión",
        color: "lilac",
        lead: "Los exámenes de ingreso a la universidad piden el porqué. Saberi enseña el razonamiento, no el truco.",
        mock: {
          kind: "board",
          label: "Pizarra · tus pasos",
          steps: STEPS,
          reply: "El primer paso está bien. En el segundo, el menos antes del paréntesis también cambia el signo del −4. ¿Cómo queda?",
        },
      },
      {
        id: "universidad",
        word: "Universidad",
        color: "green",
        lead: "Cálculo, física, química, estadística, programación: la materia que se reprueba, desde el prerrequisito que quedó atrás.",
        mock: {
          kind: "pdf",
          label: "Cálculo I · diapositivas de la clase 7.pdf",
          text: "<b>Teorema del valor medio.</b> Si <i>f</i> es continua en [<i>a</i>, <i>b</i>] y derivable en (<i>a</i>, <i>b</i>), existe un <i>c</i> donde <i>f</i>′(<i>c</i>) es la pendiente media.",
          page: "p. 12",
          reply: "Antes del teorema: si condujiste 120 km en 2 horas, ¿en algún instante el velocímetro marcó exactamente 60 km/h?",
        },
      },
      {
        id: "oposiciones",
        word: "Oposiciones",
        color: "peach",
        lead: "Mucho contenido y poco tiempo. Estudia por el temario y guarda lo que tiene que estar en tu cabeza ese día.",
        mock: {
          kind: "card",
          label: "Repaso · Constitución, art. 103",
          ask: "¿Cómo sirve la Administración Pública a los intereses generales?",
          answer: "con objetividad",
          reply: "Eso es: el acto sirve al interés general, no a quien lo dicta ni a quien lo recibe.",
          rates: [["Fallé", "mañana"], ["Difícil", "3 días"], ["Bien", "6 días"], ["Fácil", "2 semanas"]],
          suggested: "sugerencia",
        },
      },
    ]),
  },
  how: {
    eyebrow: "Cómo funciona",
    title: "Primero <mark>escucha</mark>.<br />Después enseña.",
    sub: "Un tutor que empieza por la explicación pierde a quien ya sabía y a quien todavía no tenía la base. Saberi empieza por ti.",
    steps: [
      {
        title: "Descubre lo que ya sabes",
        text: "Antes de explicar, el tutor hace algunas preguntas rápidas. Marcas cuánta seguridad tienes en cada respuesta: acertar adivinando no cuenta como saber.",
      },
      {
        title: "Arma un plan solo con lo que falta",
        text: "Con el diagnóstico, traza el camino hasta tu objetivo y salta lo que ya dominas. El mapa de la lección muestra dónde estás y qué viene después.",
      },
      {
        title: "Enseña un paso a la vez",
        text: "Cada explicación termina en una pregunta, y la siguiente solo llega cuando la idea se asentó. Para las cuentas, hay una pizarra al lado de la conversación.",
      },
    ],
    diag: {
      tag: "Diagnóstico · 3 preguntas",
      rows: [
        { topic: "Función compuesta", right: true, level: 2, verdict: "ya lo sabe" },
        { topic: "Tasa de cambio", right: true, level: 0, verdict: "cuenta como azar" },
        { topic: "Regla de la cadena", right: false, level: 1, verdict: "va a aprender" },
      ],
    },
    confidence: "Confianza",
    levels: ["No estoy seguro", "Creo que sí", "Estoy seguro"],
    map: "Mapa de la lección",
    plan: ["Funciones", "Función compuesta", "Tasa de cambio", "Regla de la cadena", "Derivar sen(x²)", "Derivada inversa"],
    legend: { known: "ya lo sabe", current: "ahora", done: "aprendido", todo: "por hacer" },
    tutor:
      "Piensa en engranajes: si <i>g</i> gira 2<i>x</i> veces más rápido que <i>x</i>, y <i>f</i> gira cos(<i>g</i>) veces más rápido que <i>g</i>, las dos tasas se multiplican.",
    board: "Pizarra",
    verdict: "Eso es. Ahora prueba con sen(3<i>x</i>² + 1).",
  },
  features: {
    eyebrow: "Recursos",
    title: "Para <mark>estudiar</mark>,<br />no para charlar.",
    practice: {
      title: "Practica lo que se te escapa",
      text: "La práctica empieza por las ideas que estás a punto de olvidar y no dice qué método usar. ¿Fallaste dos veces? El tutor lo resuelve contigo, paso a paso.",
      idea: "Regla de la cadena",
      state: "se escapa",
      question: "Deriva sen(3<i>x</i>² + 1).",
    },
    pdf: {
      title: "Estudia con tu PDF",
      text: "Importa los apuntes o el libro de la materia. El tutor enseña a partir de él y dice de qué página sacó cada cosa.",
      quote: "…la regla de la cadena permite derivar funciones compuestas",
    },
    review: {
      title: "Repasa antes de olvidar",
      text: "Cada idea aprendida vuelve en una pregunta, poco antes de que la olvides. Unos minutos al día, con tu racha a la vista.",
      streak: "12 días seguidos",
    },
    graph: {
      title: "Mira lo que sabes",
      text: "Todo lo que aprendiste se vuelve un mapa de ideas unidas a las que vinieron antes. El color dice qué está firme y qué pide repaso; un clic te lleva de vuelta a la explicación.",
      nodes: ["Funciones", "Función compuesta", "Tasa de cambio", "Regla de la cadena", "Derivada inversa", "Derivar sen(x²)", "Regla del producto"],
    },
    also: "También: fórmulas dibujadas como en el libro; el tutor responde en el idioma en que escribes; y <kbd>Ctrl K</kbd> para encontrar todo lo que ya estudiaste.",
  },
  compare: {
    eyebrow: "Comparar",
    title: "¿Por qué no<br />solo un chat?",
    sub: "Un chat de IA responde lo que preguntas. Saberi pregunta primero, enseña a partir de lo que sabes y recuerda lo que aprendiste.",
    whatCol: "Qué hace",
    chat: "Chat de IA común",
    rows: [
      { what: "Empieza por lo que ya sabes", chat: "si lo pides" },
      { what: "Te hace responder, no solo leer", chat: "si lo pides" },
      { what: "Pizarra para resolver a mano", saberi: "al lado de la conversación", chat: "solo enviando una foto" },
      { what: "Enseña con tu PDF, citando la página", chat: "adjuntando el archivo" },
      { what: "Repasa lo que aprendiste antes de que lo olvides" },
      { what: "No hace la tarea por ti", chat: "escribe lo que pidas" },
      { what: "Responde sobre cualquier tema", saberi: "solo ayuda a estudiar" },
    ],
    say: { yes: "Sí", part: "En parte", no: "No" },
    price: "Precio",
    prices: { saberi: "Gratis, código abierto", chat: "Gratis a ~US$ 20/mes" },
    fine: "Las clases en video y los libros no quedan fuera: mucha gente ve la clase, lee el libro y después estudia con el tutor. Comparación con el uso común de un chat de IA; precios aproximados de planes populares en 2026.",
  },
  open: {
    eyebrow: "Código abierto",
    title: "Tuyo para <mark>usar</mark>,<br />estudiar y cambiar.",
    sub: "Saberi es software libre. Funciona en tu computadora, con el modelo que elijas, y el código está abierto para quien quiera verlo, sugerir o crear su propia versión.",
    cards: [
      {
        icon: "folder",
        title: "Todo se queda contigo",
        text: "Sesiones, PDF, progreso y hasta el dictado por voz se quedan en tu computadora. Sin cuenta, sin un servidor de Saberi en el medio.",
      },
      {
        icon: "sparkle",
        title: "Usa tu plan de Claude",
        text: "Con Claude Code instalado y con la sesión iniciada, Saberi ya responde, sin clave de API. O conecta la API de Anthropic, OpenAI, Gemini, Groq o un modelo local en Ollama.",
      },
      {
        icon: "layers",
        title: "Hecho para meterle mano",
        text: "Cada recurso del tutor es un módulo: gráficos, cuaderno de errores, rectas numéricas. Crear el tuyo es una carpeta nueva, y el resto de la app no cambia.",
      },
      {
        icon: "key",
        title: "Libre de verdad",
        text: "Licencia AGPL-3.0: usa, estudia, modifica y comparte. Quien distribuya una versión modificada abre también su código.",
      },
    ],
    repo: "Ver el código en GitHub",
  },
  faq: {
    eyebrow: "Preguntas",
    title: "Antes de<br />empezar.",
    qa: [
      {
        q: "¿Para qué materias sirve?",
        a: "Para cualquiera que se aprenda con explicación y práctica: matemáticas, física, química, biología, programación, idiomas, derecho, historia. Las fórmulas aparecen dibujadas, como en el libro.",
      },
      {
        q: "¿Sirve para la PAU, los exámenes de admisión y las oposiciones?",
        a: "Sí. Dices qué quieres estudiar y para qué, y el tutor ajusta el nivel y los ejemplos. Para oposiciones y universidad, importa el temario, la ley o las diapositivas en PDF y estudia con ellos. Para los textos, explica los criterios y comenta lo que escribiste.",
      },
      {
        q: "¿Reemplaza a la academia?",
        a: "No hace falta. Saberi no tiene clases en video: mucha gente va a clase y después estudia con el tutor, que pregunta, corrige y hace repasar lo aprendido. Quien estudia por su cuenta usa su propio material en PDF.",
      },
      {
        q: "¿Hace la tarea o el ensayo por mí?",
        a: "No. El tutor explica, pregunta y comenta lo que hiciste, pero no entrega ejercicios resueltos ni textos listos. Así, lo que estudias se queda contigo a la hora del examen.",
      },
      {
        q: "¿Cuánto cuesta?",
        a: "Nada. Saberi es gratuito y de código abierto. El tutor responde con el modelo que elijas: con Claude Code, usa tu plan de Claude; con una clave de API, le pagas al proveedor solo lo que uses; con un modelo local, no pagas nada.",
      },
      {
        q: "¿A dónde van mis datos?",
        a: "Se quedan en tu computadora: las sesiones, los PDF, el progreso y el audio del dictado. Para que el tutor responda, solo la parte necesaria de la conversación va al modelo que elegiste. Con un modelo local, no sale nada.",
      },
      {
        q: "¿Necesito Claude Code?",
        a: "No, pero es la forma más simple: instala Claude Code, entra con /login y abre Saberi. Si prefieres, en Configuración › Modelos puedes usar la API de Anthropic, OpenAI, Gemini, DeepSeek, Groq u OpenRouter, o un modelo local en Ollama o LM Studio.",
      },
      {
        q: "¿Puedo cambiar Saberi o crear mi versión?",
        a: "Puedes. El código está en GitHub con la licencia AGPL-3.0, y cada recurso del tutor es un módulo separado, para que sea fácil agregar el tuyo. Ideas, correcciones y pull requests son bienvenidos.",
      },
    ],
  },
  download: {
    title: "Descárgalo y mira<br />si <mark>funciona</mark> contigo.",
    sub: "Gratis, sin cuenta y sin tarjeta. Instálalo, conecta Claude Code o el modelo que prefieras y escribe tu primer objetivo.",
    systems: [
      { id: "windows", name: "Windows", detail: "Windows 10 y 11 · instalador .exe" },
      { id: "mac", name: "macOS", detail: "Apple Silicon e Intel · .dmg" },
      { id: "linux", name: "Linux", detail: ".deb, .rpm, .AppImage y AUR · x64 y ARM64" },
    ],
    all: "Todas las descargas",
    note: "Los instaladores todavía no están firmados: la primera vez, Windows y macOS piden confirmación.",
  },
  footer: {
    label: "Pie de página",
    github: "GitHub",
    releases: "Descargas",
    license: "Licencia AGPL-3.0",
    by: "Desarrollado por",
  },
  missing: {
    title: "Página no encontrada · Saberi",
    heading: "Esta página no existe",
    text: "La dirección puede haber cambiado o tener un error de escritura. El resto del sitio sigue aquí.",
    failed: "Algo salió mal",
    failedText: "La página no cargó. Inténtalo de nuevo en un momento.",
    back: "Volver al inicio",
  },
};
