mod backup;
mod db;
mod dictation;
mod docs;
mod fsrs;
mod images;
mod llm;
mod plano;
mod update;
use update::*;

pub use dictation::{GPU_PROBE, gpu_probe};

use llm::{ChatRequest, LlmEvent, Provider};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::async_runtime::JoinHandle;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};

type CmdResult<T> = Result<T, String>;

struct AppState {
    db: Mutex<Connection>,
    http: reqwest::Client,
    streams: Mutex<HashMap<String, JoinHandle<()>>>,
    /// Where imported PDFs are kept, one `<id>.pdf` per document.
    docs_dir: PathBuf,
    /// Whisper models for dictation.
    voice_dir: PathBuf,
    recording: Mutex<Option<dictation::Recording>>,
    engine: std::sync::Arc<Mutex<dictation::Engine>>,
    /// The app's data folder: the database, and the automatic copies in `backup::AUTO_DIR`.
    data_dir: PathBuf,
    /// The Claude Code bridge's address and key (`use_plan`), set again after a restore.
    plan: Mutex<Option<(String, String)>>,
    /// The copy the learner picked to restore from, checked; and the last one they saved.
    picked: Mutex<Option<PathBuf>>,
    saved: Mutex<Option<PathBuf>>,
}

impl AppState {
    fn db(&self) -> CmdResult<std::sync::MutexGuard<'_, Connection>> {
        self.db.lock().map_err(|_| "database lock poisoned".to_string())
    }
}

// ---------- settings ----------

#[derive(Serialize, Deserialize, Clone, Default)]
struct ModelRef {
    provider_id: String,
    model: String,
}

#[derive(Serialize, Deserialize, Clone)]
struct Settings {
    providers: Vec<Provider>,
    /// Drives probe, plan and teach.
    teacher: ModelRef,
    /// Reads handwriting from the ink pad. Falls back to the teacher when empty.
    #[serde(default)]
    vision: ModelRef,
    /// USD per million tokens, keyed by model id: [input, output].
    #[serde(default)]
    prices: HashMap<String, [f64; 2]>,
    /// How the tutor talks (language, level, style, length, about the learner).
    /// Kept as JSON: only the webview reads it, to build the prompt.
    #[serde(default)]
    tutor: Value,
}

impl Default for Settings {
    fn default() -> Self {
        let prices = HashMap::from([
            ("claude-opus-5-5".to_string(), [5.0, 25.0]),
            ("claude-sonnet-5-5".to_string(), [3.0, 15.0]),
            ("claude-haiku-5-5".to_string(), [1.0, 5.0]),
        ]);
        Settings {
            providers: vec![
                Provider {
                    id: "anthropic".into(),
                    kind: "anthropic".into(),
                    name: "Anthropic".into(),
                    base_url: "https://api.anthropic.com".into(),
                    api_key: String::new(),
                },
                Provider {
                    id: "ollama".into(),
                    kind: "openai".into(),
                    name: "Ollama (local)".into(),
                    base_url: "http://localhost:11434/v1".into(),
                    api_key: String::new(),
                },
            ],
            teacher: ModelRef { provider_id: PLAN_PROVIDER.into(), model: "claude-sonnet-5-5".into() },
            vision: ModelRef::default(),
            prices,
            tutor: Value::Null,
        }
    }
}

const SETTINGS_KEY: &str = "settings";

fn load_settings(conn: &Connection) -> CmdResult<Settings> {
    Ok(db::kv_get(conn, SETTINGS_KEY)?
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default())
}

fn find_provider(conn: &Connection, id: &str) -> CmdResult<Provider> {
    load_settings(conn)?
        .providers
        .into_iter()
        .find(|p| p.id == id)
        .ok_or_else(|| format!("O provedor '{id}' não existe mais. Escolha outro em Configurações."))
}

/// Settings as the webview sees them: keys replaced by a `has_key` flag.
#[tauri::command]
async fn settings_get(state: State<'_, AppState>) -> CmdResult<Value> {
    let s = load_settings(&*state.db()?)?;
    let mut v = serde_json::to_value(&s).map_err(|e| e.to_string())?;
    if let Some(ps) = v.get_mut("providers").and_then(Value::as_array_mut) {
        for p in ps {
            let has = p.get("api_key").and_then(Value::as_str).is_some_and(|k| !k.is_empty());
            p["api_key"] = Value::String(String::new());
            p["has_key"] = Value::Bool(has);
        }
    }
    Ok(v)
}

/// Whether two addresses reach the same server (scheme, host and port): a stored key goes only
/// where it was entered for.
fn same_server(a: &str, b: &str) -> bool {
    match (reqwest::Url::parse(a.trim()), reqwest::Url::parse(b.trim())) {
        (Ok(a), Ok(b)) => a.origin() == b.origin(),
        _ => false,
    }
}

/// An empty `api_key` keeps the stored key, as long as the provider still points at the same
/// server; send `"-"` to clear it.
#[tauri::command]
async fn settings_save(state: State<'_, AppState>, mut settings: Settings) -> CmdResult<()> {
    let conn = state.db()?;
    let old = load_settings(&conn)?;
    for p in &mut settings.providers {
        if p.api_key == "-" {
            p.api_key.clear();
        } else if p.api_key.is_empty()
            && let Some(o) = old.providers.iter().find(|o| o.id == p.id)
            && same_server(&o.base_url, &p.base_url)
        {
            p.api_key = o.api_key.clone();
        }
        p.api_key = p.api_key.trim().to_owned();
    }
    let json = serde_json::to_string(&settings).map_err(|e| e.to_string())?;
    db::kv_set(&conn, SETTINGS_KEY, &json)
}

// ---------- Claude Code: installed, signed in ----------

#[tauri::command]
async fn claude_status() -> CmdResult<plano::Status> {
    tauri::async_runtime::spawn_blocking(plano::status).await.map_err(|e| e.to_string())
}

/// Installs Claude Code with Anthropic's installer; `on_line` gets what it writes.
#[tauri::command]
async fn claude_install(on_line: Channel<String>) -> CmdResult<()> {
    tauri::async_runtime::spawn_blocking(move || plano::install(move |l| drop(on_line.send(l)))).await.map_err(|e| e.to_string())?
}

/// Signs in on the browser; true once signed in.
#[tauri::command]
async fn claude_login(on_event: Channel<plano::LoginEvent>) -> CmdResult<bool> {
    tauri::async_runtime::spawn_blocking(move || plano::login(move |e| drop(on_event.send(e)))).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn claude_login_code(code: String) -> CmdResult<()> {
    plano::login_code(&code)
}

#[tauri::command]
async fn claude_login_cancel() -> CmdResult<()> {
    plano::login_cancel();
    Ok(())
}

// ---------- backups ----------

fn version(app: &AppHandle) -> String {
    app.package_info().version.to_string()
}

/// Makes the day's automatic copy if it's due, holding the database only while copying it.
fn daily_copy(app: &AppHandle) -> CmdResult<()> {
    let state = app.state::<AppState>();
    let auto = state.data_dir.join(backup::AUTO_DIR);
    let (taken, dest) = {
        let conn = state.db()?;
        if !backup::daily_due(&conn, &auto) {
            return Ok(());
        }
        let dest = backup::snapshot_dest(&auto, "")?;
        (backup::take(&conn, &dest)?, dest)
    };
    backup::pack(taken, &state.docs_dir, &dest, &version(app))?;
    backup::prune(&auto);
    Ok(())
}

/// The interface's own preferences (reading, pen, voice, panels, language), kept by the webview
/// in its storage and mirrored here so a backup carries them.
const UI_PREFS_KEY: &str = "ui_prefs";

#[tauri::command]
async fn ui_prefs_set(state: State<'_, AppState>, prefs: String) -> CmdResult<()> {
    if prefs.len() > 64 * 1024 || !serde_json::from_str::<Value>(&prefs).is_ok_and(|v| v.is_object()) {
        return Err("preferências inválidas".into());
    }
    db::kv_set(&*state.db()?, UI_PREFS_KEY, &prefs)
}

#[tauri::command]
async fn ui_prefs_get(state: State<'_, AppState>) -> CmdResult<Option<String>> {
    db::kv_get(&*state.db()?, UI_PREFS_KEY)
}

#[derive(Serialize)]
struct BackupInfo {
    /// About what a copy would weigh now.
    bytes: u64,
    snapshots: Vec<backup::Snapshot>,
}

#[tauri::command]
async fn backup_info(state: State<'_, AppState>) -> CmdResult<BackupInfo> {
    Ok(BackupInfo {
        bytes: backup::size_now(&state.data_dir.join("saberi.db"), &state.docs_dir),
        snapshots: backup::list(&state.data_dir.join(backup::AUTO_DIR)),
    })
}

fn dialog(app: &AppHandle) -> CmdResult<tauri_plugin_dialog::FileDialogBuilder<tauri::Wry>> {
    use tauri_plugin_dialog::DialogExt;
    if app.try_state::<tauri_plugin_dialog::Dialog<tauri::Wry>>().is_none() {
        return Err("Aqui não dá para escolher arquivos.".into());
    }
    let mut d = app.dialog().file().add_filter(tauri::Manager::package_info(app).name.clone(), &[backup::EXT]);
    if let Ok(dir) = app.path().document_dir() {
        d = d.set_directory(dir);
    }
    Ok(d)
}

#[derive(Serialize)]
struct Saved {
    path: String,
    manifest: backup::Manifest,
}

/// Asks where to save a copy, then saves it; None when the learner closed the window. `day` is
/// today on the learner's clock ("2026-12-19"), for the name offered.
#[tauri::command]
async fn backup_save(app: AppHandle, day: String) -> CmdResult<Option<Saved>> {
    let day: String = day.chars().filter(|c| c.is_ascii_digit() || *c == '-').take(10).collect();
    let name = format!("Saberi {}.{}", if day.is_empty() { backup::day(db::now_ms()) } else { day }, backup::EXT);
    let d = dialog(&app)?.set_file_name(name);
    let Some(picked) = tauri::async_runtime::spawn_blocking(move || d.blocking_save_file()).await.map_err(|e| e.to_string())? else {
        return Ok(None);
    };
    let mut path = picked.into_path().map_err(|e| e.to_string())?;
    if path.extension().is_none_or(|x| x != backup::EXT) {
        path.set_extension(backup::EXT);
    }
    let state = app.state::<AppState>();
    let taken = backup::take(&*state.db()?, &path)?;
    let docs = state.docs_dir.clone();
    let (dest, v) = (path.clone(), version(&app));
    let manifest = tauri::async_runtime::spawn_blocking(move || backup::pack(taken, &docs, &dest, &v)).await.map_err(|e| e.to_string())??;
    *state.saved.lock().map_err(|_| "lock poisoned")? = Some(path.clone());
    Ok(Some(Saved { path: path.to_string_lossy().into_owned(), manifest }))
}

/// Opens the folder of the copy saved last, in the system's file manager.
#[tauri::command]
async fn backup_reveal(state: State<'_, AppState>) -> CmdResult<()> {
    let saved = state.saved.lock().map_err(|_| "lock poisoned")?.clone().ok_or("Nenhuma cópia salva agora.")?;
    let dir = saved.parent().ok_or("pasta")?.to_path_buf();
    let cmd = if cfg!(target_os = "windows") {
        std::process::Command::new("explorer").arg(&dir).spawn()
    } else if cfg!(target_os = "macos") {
        std::process::Command::new("open").arg(&dir).spawn()
    } else {
        std::process::Command::new("xdg-open").arg(&dir).spawn()
    };
    cmd.map(|_| ()).map_err(|e| e.to_string())
}

#[derive(Serialize)]
struct Picked {
    name: String,
    manifest: backup::Manifest,
}

/// Asks for a copy to restore and checks it; None when the learner closed the window.
#[tauri::command]
async fn backup_pick(app: AppHandle) -> CmdResult<Option<Picked>> {
    let d = dialog(&app)?;
    let Some(picked) = tauri::async_runtime::spawn_blocking(move || d.blocking_pick_file()).await.map_err(|e| e.to_string())? else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    let manifest = backup::inspect(&path)?;
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    *app.state::<AppState>().picked.lock().map_err(|_| "lock poisoned")? = Some(path);
    Ok(Some(Picked { name, manifest }))
}

/// Puts back the picked copy, or the automatic one named `snapshot`, after saving what is here
/// as an automatic copy.
#[tauri::command]
async fn backup_restore(app: AppHandle, snapshot: Option<String>) -> CmdResult<backup::Manifest> {
    let state = app.state::<AppState>();
    let auto = state.data_dir.join(backup::AUTO_DIR);
    let from = match snapshot {
        Some(name) => backup::snapshot_path(&auto, &name)?,
        None => state.picked.lock().map_err(|_| "lock poisoned")?.take().ok_or("Escolha a cópia de novo.")?,
    };
    // A copy of a copy that is itself one of the automatic ones would push it out: read it first.
    let staged = state.data_dir.join(format!(".restaurar-{}.{}", uuid::Uuid::new_v4(), backup::EXT));
    std::fs::copy(&from, &staged).map_err(|e| format!("Não consegui ler a cópia: {e}"))?;
    let _gone = backup::Gone::new(staged.clone());
    let v = version(&app);
    let manifest = {
        let mut conn = state.db()?;
        backup::snapshot(&conn, &state.docs_dir, &auto, &v, "antes de restaurar")?;
        backup::restore(&mut conn, &state.data_dir.join("saberi.db"), &state.docs_dir, &staged)?
    };
    // The bridge's address and key are this launch's, not the copy's. (Taken out first: a lock
    // held in the `if let` would last through `use_plan`, which takes it again.)
    let plan = state.plan.lock().map_err(|_| "lock poisoned")?.clone();
    if let Some((url, key)) = plan {
        use_plan(&app, &url, &key).map_err(|e| e.to_string())?;
    }
    Ok(manifest)
}

#[cfg(test)]
mod tests {
    use super::same_server;

    /// A key entered for one server never goes to another, whatever the webview asks.
    #[test]
    fn a_key_stays_with_its_server() {
        assert!(same_server("https://api.anthropic.com", "https://api.anthropic.com/"));
        assert!(same_server("https://openrouter.ai/api/v1", "https://openrouter.ai/api"));
        assert!(!same_server("https://api.anthropic.com", "https://evil.example"));
        assert!(!same_server("https://api.anthropic.com", "http://api.anthropic.com"));
        assert!(!same_server("http://localhost:11434/v1", "http://localhost:1234/v1"));
        assert!(!same_server("https://api.anthropic.com", "não é endereço"));
    }
}

// ---------- links ----------

/// Opens a web page in the system browser.
#[tauri::command]
async fn open_url(url: String) -> CmdResult<()> {
    if !url.starts_with("https://") {
        return Err("Só endereços https.".into());
    }
    let cmd = if cfg!(target_os = "windows") {
        std::process::Command::new("rundll32").args(["url.dll,FileProtocolHandler", &url]).spawn()
    } else if cfg!(target_os = "macos") {
        std::process::Command::new("open").arg(&url).spawn()
    } else {
        std::process::Command::new("xdg-open").arg(&url).spawn()
    };
    cmd.map(|_| ()).map_err(|e| e.to_string())
}

// ---------- pictures ----------

/// Whether the learner lets the tutor look for pictures on the internet (Configurações › Tutor).
fn images_on(state: &AppState) -> CmdResult<bool> {
    Ok(load_settings(&*state.db()?)?.tutor.get("images") != Some(&Value::Bool(false)))
}

/// Pictures for the tutor's `query`: the ones kept from before or, with `fetch` and when the
/// learner allows it, from Wikimedia Commons, searched for with `instead` when the first words
/// brought up nothing that fits. None when there are none kept and it can't look.
#[tauri::command]
async fn image_find(state: State<'_, AppState>, query: String, fetch: bool, instead: Option<String>) -> CmdResult<Option<images::Found>> {
    let dir = state.data_dir.join("images");
    if let (Some(found), None) = (images::kept(&dir, &query), &instead) {
        return Ok(Some(found));
    }
    if !fetch || !images_on(&state)? {
        return Ok(None);
    }
    images::search(&state.http, &dir, &query, instead.as_deref()).await.map(Some)
}

#[tauri::command]
async fn image_file(state: State<'_, AppState>, query: String, index: usize, small: bool) -> CmdResult<tauri::ipc::Response> {
    let online = images_on(&state)?;
    images::bytes(&state.http, &state.data_dir.join("images"), &query, index, online, small).await.map(tauri::ipc::Response::new)
}

#[tauri::command]
async fn image_pick(state: State<'_, AppState>, query: String, index: usize) -> CmdResult<()> {
    images::pick(&state.data_dir.join("images"), &query, index)
}

// ---------- sessions ----------

#[tauri::command]
async fn sessions_list(state: State<'_, AppState>) -> CmdResult<Vec<db::Session>> {
    db::sessions_list(&*state.db()?)
}

#[tauri::command]
async fn session_create(
    state: State<'_, AppState>,
    title: String,
    goal: String,
    mode: String,
    doc_ids: Option<Vec<String>>,
) -> CmdResult<db::Session> {
    db::session_create(&*state.db()?, &title, &goal, &mode, doc_ids.unwrap_or_default())
}

#[tauri::command]
async fn session_set_docs(state: State<'_, AppState>, id: String, doc_ids: Vec<String>) -> CmdResult<()> {
    db::session_set_docs(&*state.db()?, &id, &doc_ids)
}

#[derive(Serialize)]
struct SessionFull {
    session: db::Session,
    messages: Vec<db::Message>,
}

#[tauri::command]
async fn session_get(state: State<'_, AppState>, id: String) -> CmdResult<SessionFull> {
    let conn = state.db()?;
    let session = db::session_get(&conn, &id)?.ok_or("session not found")?;
    let messages = db::messages_for(&conn, &id)?;
    Ok(SessionFull { session, messages })
}

#[tauri::command]
async fn session_update(state: State<'_, AppState>, id: String, patch: db::SessionPatch) -> CmdResult<()> {
    db::session_update(&*state.db()?, &id, patch)
}

#[tauri::command]
async fn session_delete(state: State<'_, AppState>, id: String) -> CmdResult<()> {
    db::session_delete(&mut *state.db()?, &id)
}

#[tauri::command]
async fn session_set_subject(state: State<'_, AppState>, id: String, subject: Option<String>) -> CmdResult<()> {
    db::session_set_subject(&*state.db()?, &id, subject.as_deref())
}

/// Sets or clears the date of the exam a session prepares for (ms).
#[tauri::command]
async fn session_set_exam(state: State<'_, AppState>, id: String, exam_at: Option<i64>) -> CmdResult<()> {
    db::session_set_exam(&*state.db()?, &id, exam_at)
}

#[tauri::command]
async fn exam_add(state: State<'_, AppState>, exam: db::Exam) -> CmdResult<db::Exam> {
    db::exam_add(&*state.db()?, &exam)
}

/// Rescores an exam after a question was marked as wrongly written.
#[tauri::command]
async fn exam_update(state: State<'_, AppState>, id: String, questions: i64, correct: i64, detail: serde_json::Value) -> CmdResult<()> {
    db::exam_update(&*state.db()?, &id, questions, correct, &detail)
}

#[tauri::command]
async fn exams_list(state: State<'_, AppState>) -> CmdResult<Vec<db::Exam>> {
    db::exams_list(&*state.db()?)
}

#[tauri::command]
async fn progress(state: State<'_, AppState>, since: i64) -> CmdResult<db::Progress> {
    db::progress(&*state.db()?, since, db::now_ms())
}

/// One page's text read from its image, for a scanned PDF.
#[tauri::command]
async fn doc_page_set(state: State<'_, AppState>, id: String, page: i64, text: String) -> CmdResult<()> {
    db::doc_page_set(&*state.db()?, &id, page, &text)
}

#[tauri::command]
async fn doc_reindex(state: State<'_, AppState>, id: String) -> CmdResult<db::Document> {
    db::doc_reindex(&mut *state.db()?, &id)
}

/// Writes an export to the Downloads folder, under a name not taken yet; returns where.
#[tauri::command]
async fn export_save(app: AppHandle, name: String, content: String) -> CmdResult<String> {
    let dir = app.path().download_dir().map_err(|e| e.to_string())?;
    // Only what a file name can hold everywhere.
    let clean: String = name.chars().map(|c| if r#"/\:*?"<>|"#.contains(c) || c.is_control() { ' ' } else { c }).collect();
    let (stem, ext) = clean.trim().rsplit_once('.').unwrap_or((clean.trim(), "md"));
    let stem = if stem.is_empty() { "Saberi" } else { stem };
    let mut path = dir.join(format!("{stem}.{ext}"));
    for n in 2.. {
        if !path.exists() {
            break;
        }
        path = dir.join(format!("{stem} ({n}).{ext}"));
    }
    std::fs::write(&path, content).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
async fn session_trash(state: State<'_, AppState>, id: String) -> CmdResult<()> {
    db::session_trash(&*state.db()?, &id)
}

#[tauri::command]
async fn session_restore(state: State<'_, AppState>, id: String) -> CmdResult<()> {
    db::session_restore(&*state.db()?, &id)
}

#[tauri::command]
async fn message_add(state: State<'_, AppState>, session_id: String, role: String, body: Value) -> CmdResult<db::Message> {
    db::message_add(&*state.db()?, &session_id, &role, &body)
}

#[tauri::command]
async fn message_update(state: State<'_, AppState>, id: String, body: Value) -> CmdResult<()> {
    db::message_update(&*state.db()?, &id, &body)
}

// ---------- graph ----------

#[tauri::command]
async fn graph_get(state: State<'_, AppState>) -> CmdResult<db::Graph> {
    db::graph_get(&*state.db()?)
}

#[tauri::command]
async fn graph_upsert(
    state: State<'_, AppState>,
    session_id: Option<String>,
    nodes: Vec<db::Node>,
    edges: Vec<db::Edge>,
) -> CmdResult<()> {
    db::graph_upsert(&mut *state.db()?, session_id.as_deref(), &nodes, &edges)
}

// ---------- mistakes ----------

#[tauri::command]
async fn mistakes_list(state: State<'_, AppState>) -> CmdResult<Vec<db::Mistake>> {
    db::mistakes_list(&*state.db()?)
}

#[tauri::command]
async fn mistakes_upsert(state: State<'_, AppState>, session_id: Option<String>, items: Vec<db::MistakeInput>) -> CmdResult<()> {
    db::mistakes_upsert(&mut *state.db()?, session_id.as_deref(), &items)
}

// ---------- usage ----------

#[tauri::command]
async fn usage_add(
    state: State<'_, AppState>,
    session_id: Option<String>,
    model: String,
    input: i64,
    output: i64,
    cache_read: Option<i64>,
    cache_write: Option<i64>,
) -> CmdResult<db::UsageSummary> {
    let conn = state.db()?;
    let price = load_settings(&conn)?.prices.get(&model).copied().unwrap_or([0.0, 0.0]);
    let (read, write) = (cache_read.unwrap_or(0), cache_write.unwrap_or(0));
    // Anthropic bills cache reads at a tenth of the input price and writes at 1.25×.
    let prompt = input as f64 + read as f64 * 0.1 + write as f64 * 1.25;
    let cost = (prompt * price[0] + output as f64 * price[1]) / 1_000_000.0;
    let saved = (read as f64 * 0.9 - write as f64 * 0.25) * price[0] / 1_000_000.0;
    let row = db::UsageRow {
        session_id: session_id.as_deref(),
        model: &model,
        input: input + read + write,
        output,
        cache_read: read,
        cache_write: write,
        cost,
        saved,
    };
    db::usage_add(&conn, &row)?;
    db::usage_summary(&conn, session_id.as_deref())
}

#[tauri::command]
async fn usage_stats(state: State<'_, AppState>) -> CmdResult<db::UsageStats> {
    db::usage_stats(&*state.db()?)
}

// ---------- reviews ----------

/// Cards due by `until` (the end of the learner's local day), most overdue first.
#[tauri::command]
async fn reviews_due(state: State<'_, AppState>, until: i64, limit: i64) -> CmdResult<Vec<db::Card>> {
    db::reviews_due(&*state.db()?, db::now_ms(), until, limit.clamp(1, 200))
}

#[tauri::command]
async fn review_card(state: State<'_, AppState>, node_id: String) -> CmdResult<Option<db::Card>> {
    db::review_card(&*state.db()?, &node_id, db::now_ms())
}

#[tauri::command]
async fn graph_recall(state: State<'_, AppState>) -> CmdResult<Vec<(String, f64)>> {
    db::graph_recall(&*state.db()?, db::now_ms())
}

/// Renames an idea or rewrites its statement.
#[tauri::command]
async fn node_update(state: State<'_, AppState>, id: String, label: String, statement: String) -> CmdResult<()> {
    db::node_update(&*state.db()?, &id, &label, &statement)
}

/// Folds an idea recorded twice into the one kept.
#[tauri::command]
async fn node_merge(state: State<'_, AppState>, keep: String, gone: String) -> CmdResult<()> {
    db::node_merge(&mut *state.db()?, &keep, &gone)
}

#[tauri::command]
async fn node_detail(state: State<'_, AppState>, id: String) -> CmdResult<db::NodeDetail> {
    db::node_detail(&*state.db()?, &id, db::now_ms())
}

#[tauri::command]
async fn review_stats(state: State<'_, AppState>, until: i64, day_start: i64) -> CmdResult<db::ReviewStats> {
    db::review_stats(&*state.db()?, until, day_start)
}

/// Rates recall from 1 (forgot) to 4 (easy) and returns the next due time.
#[tauri::command]
async fn review_grade(state: State<'_, AppState>, node_id: String, rating: u8) -> CmdResult<i64> {
    if !(1..=4).contains(&rating) {
        return Err("rating must be 1 to 4".into());
    }
    db::review_grade(&mut *state.db()?, &node_id, rating, db::now_ms())
}

#[tauri::command]
async fn usage_summary(state: State<'_, AppState>, session_id: Option<String>) -> CmdResult<db::UsageSummary> {
    db::usage_summary(&*state.db()?, session_id.as_deref())
}

// ---------- models ----------

#[tauri::command]
async fn llm_stream(
    app: AppHandle,
    state: State<'_, AppState>,
    request: ChatRequest,
    on_event: Channel<LlmEvent>,
) -> CmdResult<String> {
    let provider = find_provider(&*state.db()?, &request.provider_id)?;
    if provider.kind == "anthropic" && provider.api_key.is_empty() {
        return Err(format!("{} está sem chave de API. Adicione uma em Configurações.", provider.name));
    }
    let id = uuid::Uuid::new_v4().to_string();
    let http = state.http.clone();
    let mut streams = state.streams.lock().map_err(|_| "lock poisoned")?;
    let task_id = id.clone();
    let handle = tauri::async_runtime::spawn(async move {
        llm::stream_chat(http, provider, request, on_event).await;
        if let Ok(mut s) = app.state::<AppState>().streams.lock() {
            s.remove(&task_id);
        }
    });
    streams.insert(id.clone(), handle);
    Ok(id)
}

#[tauri::command]
async fn llm_cancel(state: State<'_, AppState>, stream_id: String) -> CmdResult<()> {
    if let Some(h) = state.streams.lock().map_err(|_| "lock poisoned")?.remove(&stream_id) {
        h.abort();
    }
    Ok(())
}

#[tauri::command]
async fn list_models(state: State<'_, AppState>, provider_id: String) -> CmdResult<Vec<String>> {
    let provider = find_provider(&*state.db()?, &provider_id)?;
    llm::list_models(&state.http, &provider).await
}

// ---------- documents ----------

#[derive(Deserialize)]
struct DocInput {
    title: String,
    file_name: String,
    /// Extracted text, one entry per page.
    pages: Vec<String>,
    outline: Value,
}

/// The file path for a document id, refusing anything that is not a UUID.
fn doc_path(state: &AppState, id: &str) -> CmdResult<PathBuf> {
    uuid::Uuid::parse_str(id).map_err(|_| "invalid document id")?;
    Ok(state.docs_dir.join(format!("{id}.pdf")))
}

#[tauri::command]
async fn doc_create(state: State<'_, AppState>, input: DocInput) -> CmdResult<db::Document> {
    let doc = db::Document {
        id: uuid::Uuid::new_v4().to_string(),
        title: input.title.trim().to_owned(),
        file_name: input.file_name,
        pages: input.pages.len() as i64,
        chars: input.pages.iter().map(|p| p.chars().count() as i64).sum(),
        outline: input.outline,
        created_at: db::now_ms(),
    };
    let chunks = docs::chunk_pages(&input.pages);
    db::doc_create(&mut *state.db()?, &doc, &input.pages, &chunks)?;
    Ok(doc)
}

/// Stores the original PDF. The bytes arrive as the raw request body and the
/// document id in the `x-doc-id` header, which avoids a JSON round trip.
#[tauri::command]
async fn doc_file_put(state: State<'_, AppState>, request: tauri::ipc::Request<'_>) -> CmdResult<()> {
    let id = request.headers().get("x-doc-id").and_then(|v| v.to_str().ok()).ok_or("missing x-doc-id")?;
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected the PDF as a raw body".into());
    };
    std::fs::write(doc_path(&state, id)?, bytes).map_err(|e| e.to_string())
}

#[tauri::command]
async fn doc_file(state: State<'_, AppState>, id: String) -> CmdResult<tauri::ipc::Response> {
    let bytes = std::fs::read(doc_path(&state, &id)?).map_err(|_| "O arquivo PDF deste documento não foi encontrado.")?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
async fn docs_list(state: State<'_, AppState>) -> CmdResult<Vec<db::Document>> {
    db::docs_list(&*state.db()?)
}

#[tauri::command]
async fn doc_get(state: State<'_, AppState>, id: String) -> CmdResult<Option<db::Document>> {
    db::doc_get(&*state.db()?, &id)
}

#[tauri::command]
async fn doc_rename(state: State<'_, AppState>, id: String, title: String) -> CmdResult<()> {
    db::doc_rename(&*state.db()?, &id, title.trim())
}

#[tauri::command]
async fn doc_delete(state: State<'_, AppState>, id: String) -> CmdResult<()> {
    db::doc_delete(&*state.db()?, &id)?;
    let _ = std::fs::remove_file(doc_path(&state, &id)?);
    Ok(())
}

/// Text of pages `from..=to` (1-based), at most 12 pages per call.
#[tauri::command]
async fn doc_pages(state: State<'_, AppState>, id: String, from: i64, to: i64) -> CmdResult<Vec<db::Passage>> {
    let from = from.max(1);
    db::doc_pages(&*state.db()?, &id, from, to.clamp(from, from + 11))
}

#[tauri::command]
async fn doc_search(state: State<'_, AppState>, id: String, text: String, limit: i64) -> CmdResult<Vec<db::Passage>> {
    match docs::fts_query(&text) {
        Some(q) => db::doc_search(&*state.db()?, &id, &q, limit.clamp(1, 20)),
        None => Ok(vec![]),
    }
}

// ---------- activity ----------

/// Study days, for the streak and the activity map. `offset_min` and `today`
/// come from the webview, which knows the learner's clock.
#[tauri::command]
async fn activity(state: State<'_, AppState>, offset_min: i64, today: String, since: String) -> CmdResult<db::Activity> {
    db::activity(&*state.db()?, offset_min, &today, &since)
}

/// A system notification, such as the daily review reminder.
#[tauri::command]
async fn remind(app: AppHandle, title: String, body: String) -> CmdResult<()> {
    use tauri_plugin_notification::NotificationExt;
    app.notification().builder().title(title).body(body).show().map_err(|e| e.to_string())
}

// ---------- search ----------

/// Ctrl+K: sessions, messages, learned ideas and PDF pages matching what's typed.
#[tauri::command]
async fn search(state: State<'_, AppState>, text: String) -> CmdResult<db::SearchHits> {
    db::search(&*state.db()?, &text)
}

// ---------- dictation ----------

#[tauri::command]
async fn dictation_models(state: State<'_, AppState>) -> CmdResult<Value> {
    let gpu = dictation::gpu_name();
    Ok(serde_json::json!({
        "gpu": gpu,
        "recommended": dictation::recommended(gpu.is_some()),
        "models": dictation::models(&state.voice_dir),
    }))
}

#[tauri::command]
async fn dictation_download(state: State<'_, AppState>, id: String, on_progress: Channel<u64>) -> CmdResult<()> {
    dictation::download(state.http.clone(), &state.voice_dir, &id, on_progress).await
}

#[tauri::command]
async fn dictation_remove(state: State<'_, AppState>, id: String) -> CmdResult<()> {
    let path = dictation::model_path(&state.voice_dir, &id)?;
    state.engine.lock().map_err(|_| "lock poisoned")?.unload(&path);
    std::fs::remove_file(path).map_err(|e| e.to_string())
}

/// Starts listening; `on_event` gets the meter and each transcribed stretch.
#[tauri::command]
async fn dictation_start(
    state: State<'_, AppState>,
    model: String,
    language: String,
    hint: String,
    on_event: Channel<dictation::Event>,
) -> CmdResult<()> {
    // A GPU keeps up with the chosen model itself; a CPU needs the light one for the live text.
    let gpu = dictation::gpu_name().is_some();
    let live = if gpu { None } else { Some(dictation::model_path(&state.voice_dir, dictation::LIVE_MODEL)?).filter(|p| p.is_file()) };
    let setup = dictation::Setup {
        engine: state.engine.clone(),
        model: dictation::model_path(&state.voice_dir, &model)?,
        live,
        language,
        hint,
        quick_finals: !gpu && model == "turbo",
    };
    // A dictation left running elsewhere is cancelled.
    state.recording.lock().map_err(|_| "lock poisoned")?.take();
    let rec = tauri::async_runtime::spawn_blocking(move || dictation::record(setup, on_event))
        .await
        .map_err(|e| e.to_string())??;
    *state.recording.lock().map_err(|_| "lock poisoned")? = Some(rec);
    Ok(())
}

/// Stops listening and waits for the last stretch; returns the whole transcript.
#[tauri::command]
async fn dictation_stop(state: State<'_, AppState>) -> CmdResult<String> {
    let rec = state.recording.lock().map_err(|_| "lock poisoned")?.take().ok_or("Não estava gravando.")?;
    let text = tauri::async_runtime::spawn_blocking(move || rec.finish()).await.map_err(|e| e.to_string())?;
    dictation::release_when_idle(state.engine.clone());
    text
}

#[tauri::command]
async fn dictation_cancel(state: State<'_, AppState>) -> CmdResult<()> {
    state.recording.lock().map_err(|_| "lock poisoned")?.take();
    dictation::release_when_idle(state.engine.clone());
    Ok(())
}

/// Opens the database and the folders in `dir` and hands the commands their state.
fn setup_state(app: &AppHandle, dir: &std::path::Path) -> Result<(), Box<dyn std::error::Error>> {
    std::fs::create_dir_all(dir)?;
    let conn = db::open(&dir.join("saberi.db"))?;
    let docs_dir = dir.join("docs");
    std::fs::create_dir_all(&docs_dir)?;
    let http = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(15))
        .build()?;
    app.manage(AppState {
        db: Mutex::new(conn),
        http,
        streams: Mutex::new(HashMap::new()),
        docs_dir,
        voice_dir: dir.join("whisper"),
        recording: Mutex::new(None),
        engine: Default::default(),
        data_dir: dir.to_path_buf(),
        plan: Mutex::new(None),
        picked: Mutex::new(None),
        saved: Mutex::new(None),
    });
    Ok(())
}

/// The provider that answers through Claude Code on the owner's plan (plano.rs).
const PLAN_PROVIDER: &str = "plano";

/// Makes the "Claude (seu plano)" provider, at `url` with `key`, the teacher unless another model
/// was picked.
fn use_plan(app: &AppHandle, url: &str, key: &str) -> Result<(), Box<dyn std::error::Error>> {
    let state = app.state::<AppState>();
    *state.plan.lock().map_err(|_| "lock poisoned")? = Some((url.to_string(), key.to_string()));
    let conn = state.db()?;
    let mut s = load_settings(&conn)?;
    let mut changed = false;
    match s.providers.iter_mut().find(|p| p.id == PLAN_PROVIDER) {
        // Saberi Local listens on the first free port, which may differ from the last run's, and
        // takes a new key each time it opens.
        Some(p) if p.base_url != url || p.api_key != key => {
            p.base_url = url.into();
            p.api_key = key.into();
            changed = true;
        }
        Some(_) => {}
        None => {
            s.providers.insert(0, Provider { id: PLAN_PROVIDER.into(), kind: "anthropic".into(), name: "Claude (seu plano)".into(), base_url: url.into(), api_key: key.into() });
            changed = true;
        }
    }
    // A teacher whose provider is gone (the old account's "saberi", one removed) falls back here.
    if s.teacher.model.is_empty() || !s.providers.iter().any(|p| p.id == s.teacher.provider_id) {
        s.teacher = ModelRef { provider_id: PLAN_PROVIDER.into(), model: "claude-sonnet-5-5".into() };
        changed = true;
    }
    if changed {
        db::kv_set(&conn, SETTINGS_KEY, &serde_json::to_string(&s)?)?;
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            setup_state(app.handle(), &dir)?;
            // The tutor on this computer's Claude Code, through a bridge on localhost (plano.rs).
            let (url, key) = plano::start(&dir)?;
            use_plan(app.handle(), &url, &key)?;
            // The day's automatic copy, after the window is up.
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(20));
                if let Err(e) = daily_copy(&handle) {
                    eprintln!("[cópia] {e}");
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            claude_status,
            claude_install,
            claude_login,
            claude_login_code,
            claude_login_cancel,
            ui_prefs_set,
            ui_prefs_get,
            backup_info,
            backup_save,
            backup_reveal,
            backup_pick,
            backup_restore,
            update_support,
            update_check,
            update_install,
            settings_get,
            open_url,
            image_find,
            image_file,
            image_pick,
            reviews_due,
            review_stats,
            review_card,
            graph_recall,
            node_detail,
            node_update,
            node_merge,
            review_grade,
            settings_save,
            sessions_list,
            session_create,
            session_set_docs,
            session_get,
            session_update,
            session_delete,
            session_trash,
            session_set_subject,
            session_set_exam,
            exam_add,
            exams_list,
            exam_update,
            progress,
            doc_page_set,
            doc_reindex,
            export_save,
            usage_stats,
            dictation_models,
            dictation_download,
            dictation_remove,
            dictation_start,
            dictation_stop,
            dictation_cancel,
            session_restore,
            message_add,
            message_update,
            graph_get,
            graph_upsert,
            mistakes_list,
            mistakes_upsert,
            usage_add,
            usage_summary,
            llm_stream,
            llm_cancel,
            list_models,
            doc_create,
            doc_file_put,
            doc_file,
            docs_list,
            doc_get,
            doc_rename,
            doc_delete,
            doc_pages,
            doc_search,
            search,
            activity,
            remind,
        ])
        .build(tauri::generate_context!())
        .expect("error while running Saberi")
        .run(|_app, event| {
            if let tauri::RunEvent::Exit = event {
                plano::stop();
            }
        });
}
