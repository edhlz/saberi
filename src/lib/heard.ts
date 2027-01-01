// What the desktop side (src-tauri/src) says to the learner. It writes it in Portuguese, the
// language every key is in; listed here, scripts/i18n.ts finds them to translate and heard()
// (lib/i18n.ts) shows them in the app's language. `{name}` stands for a part that changes. Keep in
// step with those messages: one that changes there shows in Portuguese until it changes here too.
const said = (pt: string) => pt;

export const HEARD: string[] = [
  // Claude Code, the tutor's default line (plano.rs).
  said("Não achei o Claude Code neste computador. Instale (no Windows, no PowerShell: irm https://claude.ai/install.ps1 | iex), entre com /login e abra o Saberi de novo."),
  said("O Claude Code não está logado: abra um terminal, rode `claude` e entre com /login. ({why})"),
  said("Não consegui rodar o Claude Code: {e}"),
  said("Não consegui preparar a conversa: {e}"),
  said("Nenhuma porta livre entre 8789 e 8798 para o tutor."),
  // Dictation, models and the rest (dictation.rs, lib.rs).
  said("Não consegui baixar o modelo: {e}"),
  said("Não consegui baixar o modelo (HTTP {status})."),
  said("Baixe um modelo de voz em Configurações › Voz."),
  said("O microfone não respondeu."),
  said("A gravação travou."),
  said("Não consegui abrir o microfone: {e}"),
  said("Formato de áudio sem suporte: {format}"),
  said("Não consegui gravar: {e}"),
  said("Não consegui carregar o modelo de voz: {e}"),
  said("A transcrição falhou: {e}"),
  said("O provedor '{id}' não existe mais. Escolha outro em Configurações."),
  said("{name} está sem chave de API. Adicione uma em Configurações."),
  said("Não estava gravando."),
  // Updates (update.rs).
  said("Nenhuma atualização para instalar."),
  said("Não consegui baixar a atualização: {e}"),
  said("Não consegui instalar a atualização: {e}"),
  said("Canal de atualização desconhecido: {channel}"),
  // Pictures (images.rs).
  said("Não consegui buscar a imagem. Confira a internet e tente de novo."),
  said("O Wikimedia Commons está ocupado agora. Tente de novo em instantes."),
  said("Imagem não encontrada."),
  said("A imagem é grande demais."),
  // Documents (db.rs).
  said("Documento não encontrado."),
  // The knowledge graph (db.rs).
  said("A ideia precisa de um nome e de um enunciado."),
  said("Ideia não encontrada."),
  said("Escolha duas ideias diferentes para juntar."),
  // Mock exams (db.rs).
  said("Simulado não encontrado."),
];
