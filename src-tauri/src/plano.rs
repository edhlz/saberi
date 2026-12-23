//! The tutor's line to Claude, served from inside the app. An endpoint shaped like Anthropic's
//! Messages API on 127.0.0.1 that answers through Claude Code on the signed-in plan, so the app
//! needs no API key.
//!
//!   POST /v1/messages  model, max_tokens, system, messages, output_config.effort; streams the
//!                      API's own SSE events (Claude Code's partial messages are exactly those).
//!   GET  /v1/models    every model Claude Code offers on this plan (its `initialize` reply).
//!
//! For the owner's own use only: a plan's login and limits are never for serving other people,
//! which is why it listens on loopback alone. Loopback isn't enough by itself: any page open in a
//! browser can send it a request, and any other account on the computer can connect. So every
//! request carries the key made when the app opened (`x-api-key`), a browser's (it sends an
//! `Origin`) or one addressed to another name (DNS rebinding) is refused, and only a few run at
//! once. Runs on Linux, macOS and Windows.

use serde_json::{Value, json};
use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

/// The first port tried; the next few are tried when it's taken (by the Oficina, say).
pub const FIRST_PORT: u16 = 8789;
/// Claude Code runs at once; more wait their turn as the API's rate limit.
const MAX_RUNS: usize = 4;
/// The file in the app's data folder holding this launch's key, readable by its owner alone, for
/// the owner's own tools (`bun run eval`).
pub const KEY_FILE: &str = "claude-chave";

#[derive(Default)]
struct Shared {
    /// Claude Code runs in flight, stopped with the app.
    runs: Mutex<Vec<u32>>,
    log: Mutex<VecDeque<String>>,
    /// Claude Code's models, asked once.
    models: Mutex<Option<Vec<Value>>>,
    /// Requests running Claude Code now, held to `MAX_RUNS`.
    busy: AtomicUsize,
}

/// A place among the `MAX_RUNS`, given back when the request is over.
struct Slot(Arc<Shared>);
impl Slot {
    fn take(sh: &Arc<Shared>) -> Option<Slot> {
        sh.busy.fetch_update(Ordering::AcqRel, Ordering::Acquire, |n| (n < MAX_RUNS).then_some(n + 1)).ok().map(|_| Slot(sh.clone()))
    }
}
impl Drop for Slot {
    fn drop(&mut self) {
        self.0.busy.fetch_sub(1, Ordering::AcqRel);
    }
}

/// What a request must show to be served: the key and the address it was made for.
#[derive(Clone)]
struct Gate {
    key: String,
    port: u16,
}

impl Shared {
    fn log(&self, line: impl Into<String>) {
        let line = line.into();
        eprintln!("{line}");
        let mut l = self.log.lock().unwrap();
        l.push_back(line);
        while l.len() > 200 {
            l.pop_front();
        }
    }
}

/// How to run Claude Code on this computer.
#[derive(Clone)]
struct Claude {
    /// The program, and the arguments that come before ours (`node cli.js` for an npm install).
    program: PathBuf,
    pre: Vec<PathBuf>,
    /// An empty folder to run it in, so no project's CLAUDE.md or settings come along.
    cwd: PathBuf,
    /// Where the system prompt goes for each run (Windows caps a command line at 32K chars).
    tmp: PathBuf,
}

static SHARED: OnceLock<Arc<Shared>> = OnceLock::new();
/// The empty folder Claude Code runs in and the one for prompt files, set by `start`.
static DIRS: OnceLock<(PathBuf, PathBuf)> = OnceLock::new();
fn shared() -> Arc<Shared> {
    SHARED.get_or_init(Default::default).clone()
}

// ---------- finding Claude Code ----------

fn home() -> PathBuf {
    dirs::home_dir().unwrap_or_default()
}

fn on_path(names: &[&str]) -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    std::env::split_paths(&path).flat_map(|d| names.iter().map(move |n| d.join(n))).find(|p| p.is_file())
}

/// Claude Code's own installer, then npm's, then whatever the PATH has.
fn find_claude() -> Option<(PathBuf, Vec<PathBuf>)> {
    if cfg!(windows) {
        let native = [home().join(".local/bin/claude.exe"), home().join(".claude/local/claude.exe")];
        if let Some(p) = native.into_iter().find(|p| p.is_file()) {
            return Some((p, vec![]));
        }
        if let Some(p) = on_path(&["claude.exe"]) {
            return Some((p, vec![]));
        }
        // npm's claude.cmd is a batch file, which can't take a prompt's quotes and newlines
        // safely: run its script with node instead.
        let mut npm_dirs: Vec<PathBuf> = dirs::data_dir().map(|d| d.join("npm")).into_iter().collect();
        if let Some(cmd) = on_path(&["claude.cmd"])
            && let Some(d) = cmd.parent()
        {
            npm_dirs.push(d.to_path_buf());
        }
        for d in npm_dirs {
            let cli = d.join("node_modules/@anthropic-ai/claude-code/cli.js");
            if cli.is_file() {
                let node = on_path(&["node.exe"]).or_else(|| Some(d.join("node.exe")).filter(|p| p.is_file()))?;
                return Some((node, vec![cli]));
            }
        }
        None
    } else {
        let known = [home().join(".local/bin/claude"), home().join(".claude/local/claude"), PathBuf::from("/usr/local/bin/claude"), PathBuf::from("/opt/homebrew/bin/claude")];
        on_path(&["claude"]).or_else(|| known.into_iter().find(|p| p.is_file())).map(|p| (p, vec![]))
    }
}

const NOT_FOUND: &str = "Não achei o Claude Code neste computador. Instale (no Windows, no PowerShell: irm https://claude.ai/install.ps1 | iex), entre com /login e abra o Saberi de novo.";

// ---------- processes ----------

/// Puts a run in its own group (Unix) or without a console window (Windows).
fn detach(cmd: &mut Command) {
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
}

/// Stops a run and whatever it started.
fn kill_tree(pid: u32, hard: bool) {
    #[cfg(unix)]
    unsafe {
        libc::kill(-(pid as i32), if hard { libc::SIGKILL } else { libc::SIGTERM });
    }
    #[cfg(windows)]
    {
        let _ = hard;
        let mut c = Command::new("taskkill");
        c.args(["/T", "/F", "/PID", &pid.to_string()]).stdout(Stdio::null()).stderr(Stdio::null());
        detach(&mut c);
        let _ = c.status();
    }
}

impl Claude {
    fn command(&self) -> Command {
        let mut cmd = Command::new(&self.program);
        cmd.args(&self.pre).current_dir(&self.cwd).env_remove("ANTHROPIC_API_KEY").env_remove("ANTHROPIC_AUTH_TOKEN");
        // Started from a terminal running Claude Code, the app must not look nested in it.
        for (k, _) in std::env::vars_os() {
            let k = k.to_string_lossy();
            if k.starts_with("CLAUDECODE") || k.starts_with("CLAUDE_CODE_") {
                cmd.env_remove(&*k);
            }
        }
        detach(&mut cmd);
        cmd
    }
}

const BASE_ARGS: &[&str] = &[
    "-p",
    "--input-format",
    "stream-json",
    "--output-format",
    "stream-json",
    "--verbose",
    "--tools",
    "",
    "--strict-mcp-config",
    "--no-session-persistence",
    "--setting-sources",
    "",
];

// ---------- HTTP, just enough for the engine's reqwest client ----------

struct Request {
    method: String,
    path: String,
    headers: Vec<(String, String)>,
    body: Vec<u8>,
}

impl Request {
    fn header(&self, name: &str) -> Option<&str> {
        self.headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
    }
}

/// Compares in time that doesn't depend on where they differ.
fn same(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |d, (x, y)| d | (x ^ y)) == 0
}

/// Why a request isn't served (its status and message), or None when it may be.
fn refused(req: &Request, gate: &Gate) -> Option<(u16, &'static str)> {
    // A browser marks what a page sends with its origin; the app's engine never does.
    if req.header("origin").is_some() {
        return Some((403, "Pedidos de páginas da web não são aceitos."));
    }
    // A name that rebinds to 127.0.0.1 arrives with its own Host.
    let host = req.header("host").unwrap_or_default().to_ascii_lowercase();
    let port = gate.port.to_string();
    if !["127.0.0.1", "localhost"].iter().any(|h| host.strip_prefix(h).and_then(|r| r.strip_prefix(':')) == Some(port.as_str())) {
        return Some((403, "Endereço errado."));
    }
    let key = req.header("x-api-key").or_else(|| req.header("authorization").and_then(|a| a.strip_prefix("Bearer "))).unwrap_or_default();
    if !same(key.trim().as_bytes(), gate.key.as_bytes()) {
        return Some((401, "Chave errada: este endereço só atende o próprio Saberi."));
    }
    None
}

const MAX_HEADERS: usize = 64;
const MAX_LINE: u64 = 8 * 1024;

/// Reads the request line and headers, then the body only if the request may be served.
fn read_request(s: &TcpStream, gate: &Gate) -> Result<Request, Option<(u16, &'static str)>> {
    let mut r = BufReader::new(s.try_clone().map_err(|_| None)?);
    let mut line = String::new();
    (&mut r).take(MAX_LINE).read_line(&mut line).map_err(|_| None)?;
    let mut it = line.split_whitespace();
    let method = it.next().ok_or(None)?.to_string();
    let path = it.next().ok_or(None)?.split('?').next().ok_or(None)?.to_string();
    let mut headers = Vec::new();
    loop {
        let mut h = String::new();
        if (&mut r).take(MAX_LINE).read_line(&mut h).map_err(|_| None)? == 0 || headers.len() > MAX_HEADERS {
            return Err(None);
        }
        let h = h.trim_end();
        if h.is_empty() {
            break;
        }
        if let Some((k, v)) = h.split_once(':') {
            headers.push((k.trim().to_string(), v.trim().to_string()));
        }
    }
    let mut req = Request { method, path, headers, body: Vec::new() };
    if let Some(why) = refused(&req, gate) {
        return Err(Some(why));
    }
    let len: usize = match req.header("content-length") {
        Some(v) => v.parse().map_err(|_| None)?,
        None => 0,
    };
    if len > 64 * 1024 * 1024 {
        return Err(None);
    }
    req.body = vec![0; len];
    r.read_exact(&mut req.body).map_err(|_| None)?;
    Ok(req)
}

fn respond_json(s: &mut TcpStream, status: u16, v: &Value) {
    let body = v.to_string();
    let reason = match status {
        200 => "OK",
        400 => "Bad Request",
        401 => "Unauthorized",
        403 => "Forbidden",
        404 => "Not Found",
        429 => "Too Many Requests",
        _ => "Error",
    };
    let _ = write!(s, "HTTP/1.1 {status} {reason}\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}", body.len());
    let _ = s.flush();
}

fn api_error(status: u16, message: &str) -> Value {
    let kind = match status {
        429 => "rate_limit_error",
        401 => "authentication_error",
        403 => "permission_error",
        _ => "api_error",
    };
    json!({ "type": "error", "error": { "type": kind, "message": message } })
}

fn serve(mut s: TcpStream, claude: Option<Claude>, gate: &Gate) {
    // Someone who connects and sends nothing doesn't hold a thread for long.
    let _ = s.set_read_timeout(Some(Duration::from_secs(30)));
    let req = match read_request(&s, gate) {
        Ok(r) => r,
        Err(Some((status, why))) => return respond_json(&mut s, status, &api_error(status, why)),
        Err(None) => return,
    };
    // An answer can take minutes; the engine hanging up is watched for while it comes.
    let _ = s.set_read_timeout(None);
    // Not there when the app opened: installed since, maybe (`install`).
    let Some(claude) = claude.or_else(located) else {
        return respond_json(&mut s, 502, &api_error(502, NOT_FOUND));
    };
    match (req.method.as_str(), req.path.as_str()) {
        ("GET", "/v1/models") => {
            let data = models(&claude);
            respond_json(&mut s, 200, &json!({ "data": data, "has_more": false }));
        }
        ("POST", "/v1/messages") => messages(s, &req.body, &claude),
        (m, p) => respond_json(&mut s, 404, &api_error(404, &format!("Só POST /v1/messages e GET /v1/models (veio {m} {p})."))),
    }
}

// ---------- models ----------

const FALLBACK_MODELS: &[&str] = &["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-fable-5-1"];

/// Claude Code's own list (the `initialize` reply), as the API's model objects, one per model:
/// "opus" and "default" name the same one, so they collapse into its id.
fn models(claude: &Claude) -> Vec<Value> {
    let sh = shared();
    if let Some(m) = sh.models.lock().unwrap().clone() {
        return m;
    }
    let listed = ask_models(claude).unwrap_or_else(|e| {
        sh.log(format!("[claude] lista de modelos: {e}"));
        Vec::new()
    });
    let mut out: Vec<Value> = Vec::new();
    for m in listed.iter().filter(|m| m["value"] != "default") {
        let id = m["resolvedModel"].as_str().or(m["value"].as_str()).unwrap_or_default();
        if id.is_empty() || !id.starts_with("claude-") || out.iter().any(|o| o["id"] == id) {
            continue;
        }
        let name = m["displayName"].as_str().filter(|n| !n.starts_with("Default")).map(str::to_string).unwrap_or_else(|| id.to_string());
        out.push(json!({ "type": "model", "id": id, "display_name": name, "description": m["description"] }));
    }
    if out.is_empty() {
        // Not cached: next time Claude Code is asked again.
        return FALLBACK_MODELS.iter().map(|id| json!({ "type": "model", "id": id, "display_name": id })).collect();
    }
    *sh.models.lock().unwrap() = Some(out.clone());
    out
}

fn ask_models(claude: &Claude) -> Result<Vec<Value>, String> {
    let mut cmd = claude.command();
    cmd.args(BASE_ARGS).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    let mut child = cmd.spawn().map_err(|e| e.to_string())?;
    let pid = child.id();
    let mut stdin = child.stdin.take().unwrap();
    let _ = writeln!(stdin, "{}", json!({ "type": "control_request", "request_id": "modelos", "request": { "subtype": "initialize" } }));
    let _ = stdin.flush();
    let out = child.stdout.take().unwrap();
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        for line in BufReader::new(out).lines().map_while(Result::ok) {
            if let Ok(v) = serde_json::from_str::<Value>(&line)
                && v["type"] == "control_response"
            {
                let _ = tx.send(v["response"]["response"]["models"].as_array().cloned().unwrap_or_default());
                return;
            }
        }
    });
    let got = rx.recv_timeout(Duration::from_secs(45)).map_err(|_| "o Claude Code não respondeu".to_string());
    drop(stdin);
    kill_tree(pid, false);
    let _ = child.wait();
    got
}

// ---------- messages ----------

fn system_text(s: &Value) -> String {
    match s {
        Value::String(t) => t.clone(),
        Value::Array(a) => a.iter().filter_map(|b| b["text"].as_str()).collect::<Vec<_>>().join("\n\n"),
        _ => String::new(),
    }
}

/// Where the engine let the provider cache a prompt prefix. Claude Code marks its own blocks
/// to last an hour, and the API refuses a shorter mark before a longer one, so ours lasts as long.
fn cache_mark() -> Value {
    json!({ "type": "ephemeral", "ttl": "1h" })
}

/// A message's blocks, each part its own block: images as they are, everything else as its
/// text, the role's tag opening the first and closing after the last. A part the engine marked
/// for caching keeps the mark.
fn blocks(role: &str, m: &Value, out: &mut Vec<Value>) {
    let parts: Vec<Value> = match &m["content"] {
        Value::String(t) => vec![json!({ "type": "text", "text": t })],
        Value::Array(a) => a.clone(),
        _ => vec![],
    };
    let mut open = format!("<{role}>\n");
    for p in parts {
        let mut b = if p["type"] == "image" {
            json!({ "type": "image", "source": p["source"] })
        } else {
            json!({ "type": "text", "text": format!("{open}{}", p["text"].as_str().unwrap_or_default()) })
        };
        if b["type"] == "text" {
            open.clear();
        }
        if p.get("cache_control").is_some() {
            b["cache_control"] = cache_mark();
        }
        out.push(b);
    }
    out.push(json!({ "type": "text", "text": format!("{open}</{role}>") }));
}

/// Claude Code takes one user turn, so the conversation goes in as a transcript, images in
/// place, the newest message last. Every message is laid out the same whether it is the newest
/// or an older one, so each turn's transcript starts with the last one's word for word, up to
/// where the engine marked it: from there the provider reads it from its cache instead of
/// taking the whole conversation in again.
fn turn(messages: &[Value]) -> Vec<Value> {
    let mut out = vec![json!({ "type": "text", "text": "The conversation so far, oldest first. Answer its last <user> message, continuing it." })];
    for m in messages {
        let role = if m["role"] == "assistant" { "assistant" } else { "user" };
        blocks(role, m, &mut out);
    }
    out.retain(|b| b["type"] != "text" || !b["text"].as_str().unwrap_or_default().is_empty());
    out
}

/// Removes the run's system prompt file when the run is over, however it ends.
struct TempFile(PathBuf);
impl Drop for TempFile {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

fn messages(mut s: TcpStream, body: &[u8], claude: &Claude) {
    let sh = shared();
    let Ok(req) = serde_json::from_slice::<Value>(body) else {
        return respond_json(&mut s, 400, &api_error(400, "JSON inválido."));
    };
    let Some(msgs) = req["messages"].as_array().filter(|m| !m.is_empty()) else {
        return respond_json(&mut s, 400, &api_error(400, "Faltam mensagens."));
    };
    let Some(_slot) = Slot::take(&sh) else {
        return respond_json(&mut s, 429, &api_error(429, "Muitas respostas ao mesmo tempo; tente de novo em instantes."));
    };
    let prompt_file = TempFile(claude.tmp.join(format!("sistema-{}.txt", uuid::Uuid::new_v4())));
    if let Err(e) = std::fs::write(&prompt_file.0, system_text(&req["system"])) {
        return respond_json(&mut s, 502, &api_error(502, &format!("Não consegui preparar a conversa: {e}")));
    }
    let mut cmd = claude.command();
    cmd.args(BASE_ARGS).args(["--include-partial-messages", "--max-turns", "1", "--system-prompt-file"]).arg(&prompt_file.0);
    if let Some(m) = req["model"].as_str().filter(|m| !m.is_empty()) {
        cmd.args(["--model", m]);
    }
    if let Some(e) = req["output_config"]["effort"].as_str().filter(|e| !e.is_empty()) {
        cmd.args(["--effort", e]);
    }
    if let Some(n) = req["max_tokens"].as_u64() {
        cmd.env("CLAUDE_CODE_MAX_OUTPUT_TOKENS", n.to_string());
    }
    cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => return respond_json(&mut s, 502, &api_error(502, &format!("Não consegui rodar o Claude Code: {e}"))),
    };
    let pid = child.id();
    sh.runs.lock().unwrap().push(pid);
    let started_at = Instant::now();
    sh.log(format!("[claude] {} · {} mensagens", req["model"].as_str().unwrap_or("padrão"), msgs.len()));

    {
        let mut stdin = child.stdin.take().unwrap();
        let line = json!({ "type": "user", "message": { "role": "user", "content": turn(msgs) } });
        let _ = writeln!(stdin, "{line}");
    }
    let stderr = Arc::new(Mutex::new(String::new()));
    if let Some(mut e) = child.stderr.take() {
        let stderr = stderr.clone();
        std::thread::spawn(move || {
            let mut buf = String::new();
            let _ = e.read_to_string(&mut buf);
            *stderr.lock().unwrap() = buf.chars().take(2000).collect();
        });
    }
    // The learner cut the answer short (the engine dropped the connection): stop Claude Code too.
    let finished = Arc::new(std::sync::atomic::AtomicBool::new(false));
    if let Ok(mut peer) = s.try_clone() {
        let finished = finished.clone();
        std::thread::spawn(move || {
            let mut b = [0u8; 64];
            while matches!(peer.read(&mut b), Ok(n) if n > 0) {}
            if !finished.load(std::sync::atomic::Ordering::Relaxed) {
                kill_tree(pid, false);
            }
        });
    }

    let mut started = false;
    let mut failure = String::new();
    let mut gone = false;
    for line in BufReader::new(child.stdout.take().unwrap()).lines().map_while(Result::ok) {
        let Ok(v) = serde_json::from_str::<Value>(line.trim()) else { continue };
        if v["type"] == "stream_event" && v["event"]["type"].is_string() {
            if !started {
                started = true;
                if s.write_all(b"HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\ncache-control: no-cache\r\nconnection: close\r\n\r\n").is_err() {
                    gone = true;
                    break;
                }
            }
            let ev = &v["event"];
            if write!(s, "event: {}\ndata: {}\n\n", ev["type"].as_str().unwrap_or_default(), ev).and_then(|_| s.flush()).is_err() {
                gone = true;
                break;
            }
        } else if v["type"] == "result" && v["is_error"] == true {
            failure = v["result"].as_str().or(v["subtype"].as_str()).unwrap_or("erro").to_string();
        }
    }
    if gone {
        kill_tree(pid, false);
    }
    let status = child.wait().ok();
    finished.store(true, std::sync::atomic::Ordering::Relaxed);
    sh.runs.lock().unwrap().retain(|p| *p != pid);
    if gone {
        sh.log("[claude] interrompido");
        return;
    }
    let ok = status.map(|st| st.success()).unwrap_or(false);
    if failure.is_empty() && ok && started {
        sh.log(format!("[claude] ok em {:.1}s", started_at.elapsed().as_secs_f32()));
        let _ = s.shutdown(Shutdown::Both);
        return;
    }
    std::thread::sleep(Duration::from_millis(50));
    let why = if !failure.is_empty() {
        failure
    } else {
        let e = stderr.lock().unwrap().trim().chars().take(500).collect::<String>();
        if e.is_empty() { format!("o claude saiu com {:?}", status.and_then(|s| s.code())) } else { e }
    };
    sh.log(format!("[claude] erro: {why}"));
    let lower = why.to_lowercase();
    let why = if lower.contains("login") || lower.contains("authenticat") || lower.contains("api key") {
        format!("O Claude Code não está logado: abra um terminal, rode `claude` e entre com /login. ({why})")
    } else {
        why
    };
    // Out of the plan's usage window reads like the API's rate limit.
    let code = if lower.contains("limit") || lower.contains("usage") { 429 } else { 502 };
    if started {
        let _ = write!(s, "event: error\ndata: {}\n\n", api_error(code, &why));
        let _ = s.flush();
    } else {
        respond_json(&mut s, code, &api_error(code, &why));
    }
    // Closed outright: the thread watching for the engine to hang up holds the socket open too.
    let _ = s.shutdown(Shutdown::Both);
}

// ---------- setting it up: installed, signed in ----------

/// Claude Code where it is now, run in the app's empty folder.
fn located() -> Option<Claude> {
    let (cwd, tmp) = DIRS.get().cloned().unwrap_or_else(|| (std::env::temp_dir(), std::env::temp_dir()));
    find_claude().map(|(program, pre)| Claude { program, pre, cwd, tmp })
}

/// Runs Claude Code with `args` and gives its output, or None if it didn't finish in `secs`.
fn run_for(claude: &Claude, args: &[&str], secs: u64) -> Option<String> {
    let mut cmd = claude.command();
    cmd.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    let mut child = cmd.spawn().ok()?;
    let pid = child.id();
    let mut out = child.stdout.take()?;
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let mut s = String::new();
        let _ = out.read_to_string(&mut s);
        let _ = tx.send(s);
    });
    let got = rx.recv_timeout(Duration::from_secs(secs)).ok();
    if got.is_none() {
        kill_tree(pid, true);
    }
    let _ = child.wait();
    got
}

/// Whether the tutor can answer through Claude Code: installed, and signed in to a plan.
#[derive(serde::Serialize, Default)]
pub struct Status {
    pub found: bool,
    pub path: String,
    pub version: String,
    pub logged_in: bool,
    /// "pro", "max"… as Claude Code says it.
    pub plan: String,
}

pub fn status() -> Status {
    let Some(claude) = located() else { return Status::default() };
    let version = run_for(&claude, &["--version"], 20).unwrap_or_default().split_whitespace().next().unwrap_or_default().to_string();
    let auth: Value = run_for(&claude, &["auth", "status", "--json"], 30).and_then(|o| serde_json::from_str(o.trim()).ok()).unwrap_or(Value::Null);
    Status {
        found: true,
        path: claude.pre.last().unwrap_or(&claude.program).display().to_string(),
        version,
        logged_in: auth["loggedIn"] == true,
        plan: auth["subscriptionType"].as_str().unwrap_or_default().to_string(),
    }
}

/// Without the terminal's colours and cursor moves.
fn plain(line: &str) -> String {
    let mut out = String::new();
    let mut it = line.chars().peekable();
    while let Some(c) = it.next() {
        if c == '\u{1b}' {
            // ESC [ ... letter
            if it.peek() == Some(&'[') {
                it.next();
                while let Some(&n) = it.peek() {
                    it.next();
                    if n.is_ascii_alphabetic() {
                        break;
                    }
                }
            }
        } else if c != '\r' {
            out.push(c);
        }
    }
    out
}

/// Sends each line `r` writes to `each`, until it ends.
fn lines_to(r: impl Read + Send + 'static, each: impl Fn(String) + Send + 'static) -> std::thread::JoinHandle<()> {
    std::thread::spawn(move || {
        for line in BufReader::new(r).lines().map_while(Result::ok) {
            let l = plain(&line);
            if !l.trim().is_empty() {
                each(l);
            }
        }
    })
}

/// Installs Claude Code with Anthropic's own installer, each line it writes to `each`.
pub fn install(each: impl Fn(String) + Send + Sync + Clone + 'static) -> Result<(), String> {
    let mut cmd = if cfg!(windows) {
        let mut c = Command::new("powershell");
        c.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", "irm https://claude.ai/install.ps1 | iex"]);
        c
    } else {
        let mut c = Command::new("bash");
        c.args([
            "-c",
            "set -o pipefail; if command -v curl >/dev/null; then curl -fsSL https://claude.ai/install.sh | bash; \
             elif command -v wget >/dev/null; then wget -qO- https://claude.ai/install.sh | bash; \
             else echo 'Falta o curl para baixar o instalador.' >&2; exit 127; fi",
        ]);
        c
    };
    cmd.current_dir(home()).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    detach(&mut cmd);
    let mut child = cmd.spawn().map_err(|e| format!("Não consegui rodar o instalador: {e}"))?;
    let pid = child.id();
    let a = lines_to(child.stdout.take().unwrap(), each.clone());
    let b = lines_to(child.stderr.take().unwrap(), each);
    // Ten minutes is plenty for a download of a few dozen megabytes.
    let done = Arc::new(std::sync::atomic::AtomicBool::new(false));
    {
        let done = done.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(600));
            if !done.load(Ordering::Relaxed) {
                kill_tree(pid, true);
            }
        });
    }
    let st = child.wait().map_err(|e| e.to_string())?;
    done.store(true, Ordering::Relaxed);
    let _ = (a.join(), b.join());
    if !st.success() {
        return Err("O instalador não terminou. Veja as últimas linhas acima.".into());
    }
    if find_claude().is_none() {
        return Err("O instalador terminou, mas não achei o Claude Code. Feche e abra o Saberi.".into());
    }
    Ok(())
}

/// What signing in says as it goes.
#[derive(serde::Serialize, Clone)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum LoginEvent {
    /// The page to sign in on, for when the browser didn't open by itself.
    Url { url: String },
    Line { text: String },
}

/// The sign-in running now: its process, and where a pasted code goes.
static LOGIN: Mutex<Option<(u32, std::process::ChildStdin)>> = Mutex::new(None);

/// Signs in to Claude Code on a Claude plan: it opens the browser, and ends once the learner has
/// signed in there (or pasted the code the page gives, `login_code`). True when signed in.
pub fn login(each: impl Fn(LoginEvent) + Send + Sync + Clone + 'static) -> Result<bool, String> {
    let claude = located().ok_or(NOT_FOUND)?;
    login_cancel();
    let mut cmd = claude.command();
    cmd.args(["auth", "login", "--claudeai"]).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = cmd.spawn().map_err(|e| format!("Não consegui rodar o Claude Code: {e}"))?;
    *LOGIN.lock().unwrap() = Some((child.id(), child.stdin.take().unwrap()));
    let say = move |l: String| match l.split_whitespace().find(|w| w.starts_with("https://")) {
        Some(url) => each(LoginEvent::Url { url: url.to_string() }),
        None => each(LoginEvent::Line { text: l }),
    };
    let a = lines_to(child.stdout.take().unwrap(), say.clone());
    let b = lines_to(child.stderr.take().unwrap(), say);
    let st = child.wait().map_err(|e| e.to_string())?;
    let _ = (a.join(), b.join());
    LOGIN.lock().unwrap().take();
    Ok(st.success() && status().logged_in)
}

/// The code the sign-in page shows, when the learner opened it by hand.
pub fn login_code(code: &str) -> Result<(), String> {
    let mut g = LOGIN.lock().unwrap();
    let (_, stdin) = g.as_mut().ok_or("O login já terminou.")?;
    writeln!(stdin, "{}", code.trim()).and_then(|_| stdin.flush()).map_err(|e| e.to_string())
}

pub fn login_cancel() {
    if let Some((pid, _)) = LOGIN.lock().unwrap().take() {
        kill_tree(pid, false);
    }
}

// ---------- lifecycle ----------

/// A new key for this launch, written to `dir`/`KEY_FILE` for the owner alone.
fn new_key(dir: &Path) -> String {
    let key = format!("saberi-{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple());
    let path = dir.join(KEY_FILE);
    let _ = std::fs::remove_file(&path);
    let mut f = std::fs::OpenOptions::new();
    f.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        f.mode(0o600);
    }
    if let Ok(mut f) = f.open(&path) {
        let _ = f.write_all(key.as_bytes());
    }
    key
}

/// Starts listening on the first free port from `FIRST_PORT` and returns its base URL and the
/// key every request must carry. `dir` is the app's data folder, for the empty folder Claude
/// Code runs in and the key's file.
pub fn start(dir: &Path) -> Result<(String, String), String> {
    let cwd = dir.join("claude-vazio");
    let tmp = dir.join("claude-tmp");
    let _ = std::fs::create_dir_all(&cwd);
    let _ = std::fs::create_dir_all(&tmp);
    let _ = DIRS.set((cwd.clone(), tmp.clone()));
    let (listener, port) = (FIRST_PORT..FIRST_PORT + 10)
        .find_map(|p| TcpListener::bind(("127.0.0.1", p)).ok().map(|l| (l, p)))
        .ok_or("Nenhuma porta livre entre 8789 e 8798 para o tutor.")?;
    let gate = Gate { key: new_key(dir), port };
    let key = gate.key.clone();
    let sh = shared();
    let claude = find_claude().map(|(program, pre)| Claude { program, pre, cwd, tmp });
    match &claude {
        Some(c) => sh.log(format!("[claude] ouvindo em 127.0.0.1:{port}, pelo {}", c.program.display())),
        None => sh.log(format!("[claude] ouvindo em 127.0.0.1:{port}, mas o Claude Code não foi encontrado")),
    }
    std::thread::spawn(move || {
        for conn in listener.incoming() {
            let Ok(conn) = conn else { continue };
            let (claude, gate) = (claude.clone(), gate.clone());
            std::thread::spawn(move || serve(conn, claude, &gate));
        }
    });
    Ok((format!("http://127.0.0.1:{port}"), key))
}

/// Stops every Claude Code run in flight, as the app closes.
pub fn stop() {
    login_cancel();
    let runs = std::mem::take(&mut *shared().runs.lock().unwrap());
    for pid in runs {
        kill_tree(pid, true);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn transcript_keeps_order_and_images() {
        let msgs = vec![
            json!({ "role": "user", "content": "oi" }),
            json!({ "role": "assistant", "content": [{ "type": "text", "text": "olá" }] }),
            json!({ "role": "user", "content": [{ "type": "image", "source": { "type": "base64", "media_type": "image/png", "data": "AA" } }, { "type": "text", "text": "e isso?" }] }),
        ];
        let t = turn(&msgs);
        assert_eq!(t[1]["text"], "<user>\noi");
        assert!(t.iter().any(|b| b["type"] == "image"));
        assert_eq!(t[t.len() - 2]["text"], "<user>\ne isso?");
        assert_eq!(t.last().unwrap()["text"], "</user>");
    }

    /// The next turn's transcript begins with this one's, block for block, up to the engine's
    /// mark: what the provider cached is read back instead of sent again.
    #[test]
    fn the_transcript_grows_from_the_cached_prefix() {
        let mark = json!({ "type": "ephemeral" });
        let now = vec![
            json!({ "role": "user", "content": "oi" }),
            json!({ "role": "assistant", "content": [{ "type": "text", "text": "olá" }] }),
            json!({ "role": "user", "content": [{ "type": "text", "text": "e isso?", "cache_control": mark }, { "type": "text", "text": "[app context] 1" }] }),
        ];
        let next = vec![
            now[0].clone(),
            now[1].clone(),
            json!({ "role": "user", "content": [{ "type": "text", "text": "e isso?" }] }),
            json!({ "role": "assistant", "content": [{ "type": "text", "text": "isso é…" }] }),
            json!({ "role": "user", "content": [{ "type": "text", "text": "entendi", "cache_control": mark }, { "type": "text", "text": "[app context] 2" }] }),
        ];
        let (a, b) = (turn(&now), turn(&next));
        let cut = a.iter().position(|x| x.get("cache_control").is_some()).unwrap();
        assert_eq!(a[cut]["cache_control"]["ttl"], "1h");
        let plain = |v: &Value| {
            let mut v = v.clone();
            v.as_object_mut().unwrap().remove("cache_control");
            v
        };
        assert_eq!(a[..=cut].iter().map(plain).collect::<Vec<_>>(), b[..=cut].iter().map(plain).collect::<Vec<_>>());
        assert_eq!(b.iter().filter(|x| x.get("cache_control").is_some()).count(), 1);
    }

    fn http(url: &str, req: &str) -> String {
        let addr = url.trim_start_matches("http://");
        let mut s = TcpStream::connect(addr).unwrap();
        // The request line, then the address and key the app's engine sends, then the rest.
        let (first, rest) = req.split_once("\r\n").unwrap();
        let req = format!("{first}\r\nhost: {addr}\r\n{rest}");
        s.write_all(req.as_bytes()).unwrap();
        let mut out = String::new();
        s.read_to_string(&mut out).unwrap();
        out
    }

    /// Only the app gets in: a request without the key, from a web page, or addressed to a name
    /// that rebinds to 127.0.0.1 is refused before Claude Code is looked for, let alone run.
    #[test]
    fn only_the_app_gets_in() {
        let dir = std::env::temp_dir().join(format!("saberi-chave-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let (url, key) = start(&dir).unwrap();
        assert_eq!(std::fs::read_to_string(dir.join(KEY_FILE)).unwrap(), key);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(std::fs::metadata(dir.join(KEY_FILE)).unwrap().permissions().mode() & 0o777, 0o600);
        }
        let addr = url.trim_start_matches("http://");
        let raw = |head: &str| {
            let mut s = TcpStream::connect(addr).unwrap();
            s.write_all(format!("POST /v1/messages HTTP/1.1\r\n{head}content-type: text/plain\r\ncontent-length: 2\r\n\r\n{{}}").as_bytes()).unwrap();
            let mut out = String::new();
            s.read_to_string(&mut out).unwrap();
            out
        };
        let status = |r: &str| r.split_whitespace().nth(1).unwrap_or_default().to_string();
        assert_eq!(status(&raw(&format!("host: {addr}\r\n"))), "401", "no key");
        assert_eq!(status(&raw(&format!("host: {addr}\r\nx-api-key: saberi-errada\r\n"))), "401", "wrong key");
        assert_eq!(status(&raw(&format!("host: {addr}\r\nx-api-key: {key}\r\norigin: https://pagina.example\r\n"))), "403", "a web page");
        assert_eq!(status(&raw(&format!("host: pagina.example:{}\r\nx-api-key: {key}\r\n", addr.rsplit(':').next().unwrap()))), "403", "rebinding");
        // The key and address right: past the gate. Then the request has no messages (400), or,
        // on a computer without Claude Code (CI), there is nothing to answer with (502).
        let passed = |r: String| ["400", "502"].contains(&status(&r).as_str());
        assert!(passed(raw(&format!("host: {addr}\r\nx-api-key: {key}\r\n"))));
        assert!(passed(raw(&format!("host: localhost:{}\r\nauthorization: Bearer {key}\r\n", addr.rsplit(':').next().unwrap()))));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn plain_drops_the_terminal_codes() {
        assert_eq!(plain("\u{1b}[32m✔\u{1b}[0m Instalado\r"), "✔ Instalado");
    }

    #[test]
    fn slots_are_given_back() {
        let sh = Arc::new(Shared::default());
        let held: Vec<_> = (0..MAX_RUNS).map(|_| Slot::take(&sh).unwrap()).collect();
        assert!(Slot::take(&sh).is_none());
        drop(held);
        assert!(Slot::take(&sh).is_some());
    }

    /// The second turn of a conversation reads the first from the cache instead of taking it in
    /// again (real Claude Code, Haiku): `cargo test -- --ignored ponte_cache --nocapture`.
    #[test]
    #[ignore]
    fn ponte_cache() {
        let dir = std::env::temp_dir().join("saberi-local-teste-cache");
        let (url, key) = start(&dir).unwrap();
        // Long enough to be cached (Haiku caches from a few thousand tokens).
        let lesson: String = (0..900).map(|i| format!("Passo {i}: a derivada de x^{i} é {i}x^{}. ", i.max(1) - 1)).collect();
        let mark = json!({ "type": "ephemeral" });
        let ask = |messages: Value| {
            let body = json!({ "model": "claude-haiku-5-5", "max_tokens": 400, "stream": true, "system": "Responda em uma palavra.", "messages": messages }).to_string();
            let r = http(&url, &format!("POST /v1/messages HTTP/1.1\r\nx-api-key: {key}\r\ncontent-type: application/json\r\ncontent-length: {}\r\n\r\n{body}", body.len()));
            let start = r.lines().find(|l| l.starts_with("data:") && l.contains("message_start")).expect("message_start");
            let v: Value = serde_json::from_str(start.trim_start_matches("data:").trim()).unwrap();
            let u = &v["message"]["usage"];
            println!("{u}");
            (u["cache_read_input_tokens"].as_u64().unwrap_or(0), u["cache_creation_input_tokens"].as_u64().unwrap_or(0))
        };
        let first = json!([
            { "role": "user", "content": [{ "type": "text", "text": lesson, "cache_control": mark }, { "type": "text", "text": "[app context] turno 1" }] }
        ]);
        let (_, wrote) = ask(first);
        let second = json!([
            { "role": "user", "content": [{ "type": "text", "text": lesson }] },
            { "role": "assistant", "content": [{ "type": "text", "text": "Entendi." }] },
            { "role": "user", "content": [{ "type": "text", "text": "E x^2?", "cache_control": mark }, { "type": "text", "text": "[app context] turno 2" }] }
        ]);
        let (read, _) = ask(second);
        assert!(read >= wrote.saturating_sub(500) && read > 1000, "the second turn reads the first from the cache: read {read}, first wrote {wrote}");
        stop();
    }

    /// Talks to the real Claude Code (a tiny Haiku answer): `cargo test -- --ignored ponte`.
    #[test]
    #[ignore]
    fn ponte_de_verdade() {
        let dir = std::env::temp_dir().join("saberi-local-teste");
        let (url, key) = start(&dir).unwrap();
        let m = http(&url, &format!("GET /v1/models?limit=100 HTTP/1.1\r\nx-api-key: {key}\r\n\r\n"));
        println!("{}", &m[..m.len().min(600)]);
        assert!(m.contains("claude-"));
        let body = json!({ "model": "claude-haiku-5-5", "max_tokens": 200, "stream": true, "system": [{ "type": "text", "text": "Responda em uma palavra. \"aspas\" e\nquebras de linha." }],
            "messages": [{ "role": "user", "content": "Diga oi" }, { "role": "assistant", "content": "Oi" }, { "role": "user", "content": "Agora diga tchau" }] }).to_string();
        let r = http(&url, &format!("POST /v1/messages HTTP/1.1\r\nx-api-key: {key}\r\ncontent-type: application/json\r\ncontent-length: {}\r\n\r\n{body}", body.len()));
        println!("{}", &r[..r.len().min(1500)]);
        assert!(r.starts_with("HTTP/1.1 200"));
        assert!(r.contains("message_stop"));
        let bad = http(&url, &format!("POST /v1/messages HTTP/1.1\r\nx-api-key: {key}\r\ncontent-length: 2\r\n\r\n{{}}"));
        assert!(bad.starts_with("HTTP/1.1 400"));
        assert_eq!(std::fs::read_dir(dir.join("claude-tmp")).unwrap().count(), 0, "prompt files are removed");
        stop();
    }
}
