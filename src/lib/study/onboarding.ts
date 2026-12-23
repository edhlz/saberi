// The first visit: what the learner studies for. It shapes the tutor (through
// "about you") and the goals the home screen suggests until there are sessions.
import type { IconName } from "../../components/Icon";
import type { TutorArea } from "../ipc";
import { t } from "../i18n";

export interface Area {
  id: Exclude<TutorArea, "">;
  label: string;
  blurb: string;
  icon: IconName;
  /** How the area opens "about you", in the learner's voice. */
  about: string;
  /** For "tell us more". */
  example: string;
  suggestions: string[];
}

export const AREAS: Area[] = [
  {
    id: "enem",
    label: t("ENEM e vestibular"),
    blurb: t("Revisar o ensino médio e treinar para a prova"),
    icon: "target",
    about: t("Estudo para o ENEM e vestibulares."),
    example: t("Ex.: 3º ano, quero Medicina. Física é o meu ponto fraco."),
    suggestions: [t("Funções do 1º e 2º grau"), t("Estequiometria sem decorar"), t("Leis de Newton com exemplos do dia a dia"), t("Como montar a redação do ENEM"), t("Porcentagem e juros compostos")],
  },
  {
    id: "faculdade",
    label: t("Faculdade"),
    blurb: t("Acompanhar as disciplinas e passar nas provas"),
    icon: "book",
    about: t("Estou na faculdade."),
    example: t("Ex.: Engenharia Civil, 2º período. Cálculo I está difícil."),
    suggestions: [t("Por que a regra da cadeia funciona"), t("Limites e continuidade"), t("Produto vetorial e onde ele aparece"), t("Matrizes e sistemas lineares"), t("Probabilidade condicional e Bayes")],
  },
  {
    id: "concurso",
    label: t("Concurso público"),
    blurb: t("Cobrir o edital com método"),
    icon: "flag",
    about: t("Estudo para concursos públicos."),
    example: t("Ex.: área fiscal, prova em março. Raciocínio lógico me trava."),
    suggestions: [t("Lógica proposicional e tabelas-verdade"), t("Regra de três e porcentagem"), t("Crase sem medo"), t("Princípios da administração pública"), t("Juros simples e compostos")],
  },
  {
    id: "escola",
    label: t("Escola"),
    blurb: t("Entender a matéria da aula e fazer a lição"),
    icon: "pen",
    about: t("Estou na escola."),
    example: t("Ex.: 8º ano. Tenho prova de matemática semana que vem."),
    suggestions: [t("Frações sem complicação"), t("Equações do 1º grau"), t("Fotossíntese passo a passo"), t("Brasil Colônia: o essencial"), t("Como interpretar um texto")],
  },
  {
    id: "livre",
    label: t("Por conta própria"),
    blurb: t("Curiosidade, trabalho ou um assunto novo"),
    icon: "sparkle",
    about: t("Estudo por conta própria."),
    example: t("Ex.: trabalho com marketing e quero entender estatística."),
    suggestions: [t("Como a inflação funciona"), t("Primeiros passos em Python"), t("Estatística para ler notícias"), t("Por que o céu é azul"), t("Como a memória funciona")],
  },
];

export const areaOf = (id: TutorArea | undefined) => AREAS.find((a) => a.id === id);
