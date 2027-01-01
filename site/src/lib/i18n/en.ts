// The site's words in English, the default language. Same shape as pt.ts.
import { exams, STEPS } from "./exams";
import type { Copy } from "./pt";

export const en: Copy = {
  meta: {
    title: "Saberi · the open-source tutor that finds out what you already know",
    description:
      "Free, open-source AI tutor for school, college and exams: it finds out what you already know, makes a plan and teaches one step at a time. Runs on your computer, with Claude Code or the model you choose. Windows, macOS and Linux.",
    ogDescription: "The open-source tutor that finds out what you already know and teaches from there, one step at a time.",
  },
  lang: { label: "Language" },
  nav: {
    skip: "Skip to content",
    home: "Saberi, home",
    sections: "Sections",
    who: "Who it's for",
    how: "How it works",
    compare: "Compare",
    open: "Open source",
    faq: "Questions",
    github: "GitHub",
    download: "Download",
  },
  hero: {
    goals: [
      "why the chain rule works",
      "stoichiometry without memorizing formulas",
      "propositional logic from scratch",
      "chapter 3 of my physics textbook",
      "how to build an argument in an essay",
    ],
    title: { before: "What do<br />you want to", word: "understand", after: "?" },
    lede: "It asks before it explains, and teaches from what you already know.",
    goalLabel: "What do you want to understand?",
    pdfs: "Material",
    send: "Download and start",
    start: "Download free",
    github: "View on GitHub",
    note: "Free and open source · Windows, macOS and Linux",
    ask: {
      tag: "Before explaining",
      label: "Answer the tutor",
      question: "What is the derivative of sin(<i>x</i>)?",
      answers: [
        { text: "cos(<i>x</i>)", reply: "That's it. So we skip this one and go straight to the chain rule." },
        { text: "−cos(<i>x</i>)", reply: "Close: the sign flips in the derivative of cosine. We'll start there." },
        { text: "I don't know yet", reply: "A great place to start. We begin at the beginning, no rush." },
      ],
      again: "Another answer",
    },
    board: "Board",
    map: { tag: "Lesson map", rows: [["Functions", "known"], ["Rate of change", "learned"], ["Chain rule", "now"], ["Inverse derivative", "review"]] },
  },
  who: {
    eyebrow: "Who it's for",
    leadIn: "Studying for",
    tabs: "What you're studying for",
    tutor: "Tutor",
    exams: exams([
      {
        id: "sat",
        word: "SAT",
        color: "sky",
        lead: "From the algebra you missed to the hardest questions, at your pace, with review up to test day.",
        mock: {
          kind: "board",
          label: "Board · your steps",
          steps: STEPS,
          reply: "The first step is right. In the second, the minus before the parentheses flips the sign of the −4 too. What does it become?",
        },
      },
      {
        id: "a-levels",
        word: "A-levels",
        color: "lilac",
        lead: "Top marks go to the why. Saberi teaches the reasoning, not the trick.",
        mock: {
          kind: "essay",
          label: "Your essay · history",
          text: "The Treaty of Versailles led to the Second World War, because <mark>it made people angry</mark>, and this helped Hitler come to power.",
          reply: "You name a cause, but not yet <b>how</b> it worked. Who was angry, about which terms, and how did that turn into votes?",
        },
      },
      {
        id: "college",
        word: "College",
        color: "green",
        lead: "Calculus, physics, chemistry, statistics, programming: the class people fail, starting from the prerequisite that got left behind.",
        mock: {
          kind: "pdf",
          label: "Calculus I · lecture 7 slides.pdf",
          text: "<b>Mean value theorem.</b> If <i>f</i> is continuous on [<i>a</i>, <i>b</i>] and differentiable on (<i>a</i>, <i>b</i>), there is a <i>c</i> where <i>f</i>′(<i>c</i>) is the average slope.",
          page: "p. 12",
          reply: "Before the theorem: if you drove 120 miles in 2 hours, did the speedometer read exactly 60 mph at some instant?",
        },
      },
      {
        id: "mcat",
        word: "MCAT",
        color: "peach",
        lead: "A lot of content and little time. Study from your own material and keep what has to be in your head on the day.",
        mock: {
          kind: "card",
          label: "Review · Biochemistry",
          ask: "Which enzyme sets the pace of glycolysis?",
          answer: "phosphofructokinase-1",
          reply: "Right: it's the main control point, slowed down by ATP and sped up by AMP.",
          rates: [["Missed", "tomorrow"], ["Hard", "3 days"], ["Good", "6 days"], ["Easy", "2 weeks"]],
          suggested: "suggested",
        },
      },
    ]),
  },
  how: {
    eyebrow: "How it works",
    title: "First it <mark>listens</mark>.<br />Then it teaches.",
    sub: "A tutor that starts with the explanation loses those who already knew it and those who didn't have the basics yet. Saberi starts with you.",
    steps: [
      {
        title: "Finds out what you already know",
        text: "Before explaining, the tutor asks a few quick questions. You mark how sure you are of each answer: a lucky guess doesn't count as knowing.",
      },
      {
        title: "Makes a plan with only what's missing",
        text: "From there, it traces the path to your goal and skips what you've already mastered. The lesson map shows where you are and what comes next.",
      },
      {
        title: "Teaches one step at a time",
        text: "Every explanation ends in a question, and the next one only comes once the idea has settled. For the math, there's a board right beside the conversation.",
      },
    ],
    diag: {
      tag: "Diagnosis · 3 questions",
      rows: [
        { topic: "Composite functions", right: true, level: 2, verdict: "known" },
        { topic: "Rate of change", right: true, level: 0, verdict: "lucky guess" },
        { topic: "Chain rule", right: false, level: 1, verdict: "will learn" },
      ],
    },
    confidence: "Confidence",
    levels: ["Not sure", "I think so", "I'm sure"],
    map: "Lesson map",
    plan: ["Functions", "Composite functions", "Rate of change", "Chain rule", "Differentiate sin(x²)", "Inverse derivative"],
    legend: { known: "known", current: "now", done: "learned", todo: "to do" },
    tutor:
      "Think of gears: if <i>g</i> turns 2<i>x</i> times faster than <i>x</i>, and <i>f</i> turns cos(<i>g</i>) times faster than <i>g</i>, the two rates multiply.",
    board: "Board",
    verdict: "That's it. Now try sin(3<i>x</i>² + 1).",
  },
  features: {
    eyebrow: "Features",
    title: "Made to <mark>study</mark>,<br />not to chat.",
    practice: {
      title: "Practice what's slipping",
      text: "Practice starts with the ideas you're about to forget and doesn't say which method to use. Missed it twice? The tutor works it out with you, step by step.",
      idea: "Chain rule",
      state: "slipping",
      question: "Differentiate sin(3<i>x</i>² + 1).",
    },
    pdf: {
      title: "Study from your PDF",
      text: "Import your course notes or textbook. The tutor teaches from it and tells you which page each thing came from.",
      quote: "…the chain rule lets us differentiate composite functions",
    },
    review: {
      title: "Review before you forget",
      text: "Every idea you learn comes back in a question, shortly before you'd forget it. A few minutes a day, with your streak in sight.",
      streak: "12 days in a row",
    },
    graph: {
      title: "See what you know",
      text: "Everything you've learned becomes a map of ideas linked to the ones that came before. The color tells what's firm and what needs review; one click takes you back to the explanation.",
      nodes: ["Functions", "Composite functions", "Rate of change", "Chain rule", "Inverse derivative", "Differentiate sin(x²)", "Product rule"],
    },
    also: "Also: formulas drawn like in the book; the tutor answers in the language you write in; and <kbd>Ctrl K</kbd> to find everything you've studied.",
  },
  compare: {
    eyebrow: "Compare",
    title: "Why not<br />just a chat?",
    sub: "An AI chat answers what you ask. Saberi asks first, teaches from what you know and remembers what you've learned.",
    whatCol: "What it does",
    chat: "Ordinary AI chat",
    rows: [
      { what: "Starts from what you already know", chat: "if you ask" },
      { what: "Makes you answer, not just read", chat: "if you ask" },
      { what: "A board to work it out by hand", saberi: "beside the conversation", chat: "only by sending a photo" },
      { what: "Teaches from your PDF, citing the page", chat: "by attaching the file" },
      { what: "Reviews what you learned before you forget it" },
      { what: "Doesn't do your homework for you", chat: "writes what you ask" },
      { what: "Answers about anything", saberi: "only helps you study" },
    ],
    say: { yes: "Yes", part: "Partly", no: "No" },
    price: "Price",
    prices: { saberi: "Free, open source", chat: "Free to ~$20/month" },
    fine: "Video lessons and textbooks aren't left out: many people watch the class, read the book and then study with the tutor. Compared with the ordinary use of an AI chat; approximate prices of popular plans in 2026.",
  },
  open: {
    eyebrow: "Open source",
    title: "Yours to <mark>use</mark>,<br />study and change.",
    sub: "Saberi is free software. It runs on your computer, with the model you choose, and the code is open to anyone who wants to look, suggest or make their own version.",
    cards: [
      {
        icon: "folder",
        title: "Everything stays with you",
        text: "Sessions, PDFs, progress and even voice dictation stay on your computer. No account, no Saberi server in between.",
      },
      {
        icon: "sparkle",
        title: "Use your Claude plan",
        text: "With Claude Code installed and signed in, Saberi already answers, no API key. Or connect the API from Anthropic, OpenAI, Gemini, Groq or a local model in Ollama.",
      },
      {
        icon: "layers",
        title: "Made to be tinkered with",
        text: "Each of the tutor's features is a module: graphs, mistakes notebook, number lines. Building yours is a new folder, and the rest of the app doesn't change.",
      },
      {
        icon: "key",
        title: "Truly free",
        text: "AGPL-3.0 license: use, study, modify and share. Whoever distributes a modified version opens its code too.",
      },
    ],
    repo: "See the code on GitHub",
  },
  faq: {
    eyebrow: "Questions",
    title: "Before you<br />start.",
    qa: [
      {
        q: "Which subjects does it work for?",
        a: "Any that you learn through explanation and practice: math, physics, chemistry, biology, programming, languages, law, history. Formulas are drawn, like in the book.",
      },
      {
        q: "Does it work for the SAT, A-levels and other exams?",
        a: "Yes. You say what you want to study and what for, and the tutor adjusts the level and the examples. Import the syllabus, the textbook or the slides as PDFs and study from them. For essays, it explains the criteria and comments on your text.",
      },
      {
        q: "Does it replace a course?",
        a: "It doesn't have to. Saberi has no video lessons: many people take the class and then study with the tutor, which asks, corrects and has you review what you learned. If you study on your own, use your own material in PDF.",
      },
      {
        q: "Does it do my homework or essay for me?",
        a: "No. The tutor explains, asks and comments on what you did, but it doesn't hand over solved exercises or finished texts. That's how what you study stays with you on exam day.",
      },
      {
        q: "How much does it cost?",
        a: "Nothing. Saberi is free and open source. The tutor answers through the model you choose: with Claude Code, it uses your Claude plan; with an API key, you pay the provider only for what you use; with a local model, you pay nothing.",
      },
      {
        q: "Where does my data go?",
        a: "It stays on your computer: sessions, PDFs, progress and the dictation audio. For the tutor to answer, only the necessary part of the conversation goes to the model you chose. With a local model, nothing leaves your computer.",
      },
      {
        q: "Do I need Claude Code?",
        a: "No, but it's the simplest way: install Claude Code, sign in with /login and open Saberi. If you prefer, in Settings › Models you can use the API from Anthropic, OpenAI, Gemini, DeepSeek, Groq or OpenRouter, or a local model in Ollama or LM Studio.",
      },
      {
        q: "Can I change Saberi or make my own version?",
        a: "You can. The code is on GitHub under the AGPL-3.0 license, and each of the tutor's features is a separate module, so adding yours is easy. Ideas, fixes and pull requests are welcome.",
      },
    ],
  },
  download: {
    title: "Download it and see<br />if it <mark>works</mark> for you.",
    sub: "Free, no account and no card. Install it, connect Claude Code or the model you prefer and write your first goal.",
    systems: [
      { id: "windows", name: "Windows", detail: "Windows 10 and 11 · .exe installer" },
      { id: "mac", name: "macOS", detail: "Apple Silicon and Intel · .dmg" },
      { id: "linux", name: "Linux", detail: ".deb, .rpm, .AppImage and AUR · x64 and ARM64" },
    ],
    all: "All downloads",
    note: "The installers aren't signed yet: the first time, Windows and macOS ask you to confirm.",
  },
  footer: {
    label: "Footer",
    github: "GitHub",
    releases: "Downloads",
    license: "AGPL-3.0 license",
    by: "Developed by",
  },
  missing: {
    title: "Page not found · Saberi",
    heading: "This page doesn't exist",
    text: "The address may have changed or have a typo. The rest of the site is still here.",
    failed: "Something went wrong",
    failedText: "The page didn't load. Try again in a moment.",
    back: "Back to the home page",
  },
};
