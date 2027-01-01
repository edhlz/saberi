//! SQLite persistence. The only module that touches the database file.

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::fsrs;

pub type DbResult<T> = Result<T, String>;

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

const SCHEMA: &str = r#"
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS kv (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    id         TEXT PRIMARY KEY,
    title      TEXT NOT NULL,
    goal       TEXT NOT NULL,
    mode       TEXT NOT NULL,          -- 'teach' | 'practice'
    phase      TEXT NOT NULL,          -- 'probe' | 'plan' | 'teach' | 'practice' | 'done'
    plan       TEXT,                   -- JSON plan tree
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
    id         TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    role       TEXT NOT NULL,          -- 'user' | 'assistant'
    body       TEXT NOT NULL,          -- JSON
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_by_session ON messages(session_id, created_at);

CREATE TABLE IF NOT EXISTS nodes (
    id         TEXT PRIMARY KEY,
    label      TEXT NOT NULL,
    statement  TEXT NOT NULL,
    session_id TEXT,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS edges (
    src TEXT NOT NULL,                 -- premise
    dst TEXT NOT NULL,                 -- conclusion
    PRIMARY KEY (src, dst)
);

-- Every session that taught a node. A node lives while at least one of them does.
CREATE TABLE IF NOT EXISTS node_sessions (
    node_id    TEXT NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    PRIMARY KEY (node_id, session_id)
);
CREATE INDEX IF NOT EXISTS node_sessions_by_session ON node_sessions(session_id);

-- Spaced repetition (FSRS) state of each node, and every review given.
CREATE TABLE IF NOT EXISTS reviews (
    node_id     TEXT PRIMARY KEY REFERENCES nodes(id) ON DELETE CASCADE,
    stability   REAL NOT NULL,         -- days until recall falls to 90%
    difficulty  REAL NOT NULL,         -- 1..10
    due         INTEGER NOT NULL,      -- ms
    last_review INTEGER NOT NULL,      -- ms
    reps        INTEGER NOT NULL DEFAULT 0,
    lapses      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS reviews_by_due ON reviews(due);
CREATE TABLE IF NOT EXISTS review_log (
    id      INTEGER PRIMARY KEY,
    node_id TEXT NOT NULL,
    rating  INTEGER NOT NULL,          -- 1 forgot, 2 hard, 3 good, 4 easy
    at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS review_log_by_node ON review_log(node_id, at);

-- Imported books and notes. The PDF itself is kept on disk next to the database;
-- its text lives here per page, and in small chunks indexed for full-text search.
CREATE TABLE IF NOT EXISTS documents (
    id         TEXT PRIMARY KEY,
    title      TEXT NOT NULL,
    file_name  TEXT NOT NULL,
    pages      INTEGER NOT NULL,
    chars      INTEGER NOT NULL,
    outline    TEXT NOT NULL,          -- JSON [{title, page, depth}]
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS doc_pages (
    doc_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    page   INTEGER NOT NULL,           -- 1-based
    text   TEXT NOT NULL,
    PRIMARY KEY (doc_id, page)
);

CREATE TABLE IF NOT EXISTS doc_chunks (
    id         INTEGER PRIMARY KEY,
    doc_id     TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    page_start INTEGER NOT NULL,
    page_end   INTEGER NOT NULL,
    text       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS doc_chunks_by_doc ON doc_chunks(doc_id);

CREATE VIRTUAL TABLE IF NOT EXISTS doc_fts USING fts5(
    text, content = 'doc_chunks', content_rowid = 'id',
    tokenize = 'unicode61 remove_diacritics 2'
);
CREATE TRIGGER IF NOT EXISTS doc_chunks_ai AFTER INSERT ON doc_chunks BEGIN
    INSERT INTO doc_fts(rowid, text) VALUES (new.id, new.text);
END;
CREATE TRIGGER IF NOT EXISTS doc_chunks_ad AFTER DELETE ON doc_chunks BEGIN
    INSERT INTO doc_fts(doc_fts, rowid, text) VALUES ('delete', old.id, old.text);
END;

-- What each message says, for search. Kept by message_add/update; rows whose
-- message is gone are skipped by the join and swept on purge.
CREATE VIRTUAL TABLE IF NOT EXISTS msg_fts USING fts5(
    text, msg_id UNINDEXED,
    tokenize = 'unicode61 remove_diacritics 2'
);

-- The learner's misconceptions the tutor named (kx-misconception): the notebook of mistakes.
-- Open until a check on it goes right (fixed_at); kept when their session is deleted.
CREATE TABLE IF NOT EXISTS mistakes (
    id         TEXT PRIMARY KEY,
    label      TEXT NOT NULL,
    detail     TEXT NOT NULL,
    node_id    TEXT,
    session_id TEXT,
    seen       INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    last_seen  INTEGER NOT NULL,
    fixed_at   INTEGER
);
-- Every session a mistake showed up in. Like an idea, it lives while at least one of them does.
CREATE TABLE IF NOT EXISTS mistake_sessions (
    mistake_id TEXT NOT NULL REFERENCES mistakes(id) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    PRIMARY KEY (mistake_id, session_id)
);
CREATE INDEX IF NOT EXISTS mistake_sessions_by_session ON mistake_sessions(session_id);

-- Timed mock exams (simulados): each answer kept, for the report and the progress screen.
CREATE TABLE IF NOT EXISTS exams (
    id         TEXT PRIMARY KEY,
    title      TEXT NOT NULL,
    subject    TEXT,                   -- the scope it drew from; NULL for everything
    questions  INTEGER NOT NULL,
    correct    INTEGER NOT NULL,
    seconds    INTEGER NOT NULL,       -- time taken
    limit_s    INTEGER,                -- the time allowed, if any
    detail     TEXT NOT NULL,          -- JSON [{node, prompt, options, answer, picked, why}]
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS usage (
    id         INTEGER PRIMARY KEY,
    session_id TEXT,
    model      TEXT NOT NULL,
    input      INTEGER NOT NULL,
    output     INTEGER NOT NULL,
    cost       REAL NOT NULL,
    created_at INTEGER NOT NULL
);
"#;

pub fn open(path: &Path) -> DbResult<Connection> {
    let mut conn = Connection::open(path).map_err(err)?;
    conn.execute_batch(SCHEMA).map_err(err)?;
    migrate(&conn)?;
    // A delete left waiting for undo when the app closed is final now.
    sessions_purge(&mut conn)?;
    Ok(conn)
}

/// Adds a column unless it's there; true when it was added.
fn add_column(conn: &Connection, table: &str, column: &str, decl: &str) -> DbResult<bool> {
    let exists: i64 = conn
        .query_row(&format!("SELECT COUNT(*) FROM pragma_table_info('{table}') WHERE name = ?1"), [column], |r| r.get(0))
        .map_err(err)?;
    if exists == 0 {
        conn.execute_batch(&format!("ALTER TABLE {table} ADD COLUMN {column} {decl}")).map_err(err)?;
    }
    Ok(exists == 0)
}

/// Columns added after the first release.
fn migrate(conn: &Connection) -> DbResult<()> {
    add_column(conn, "sessions", "doc_id", "TEXT")?;
    add_column(conn, "sessions", "deleted_at", "INTEGER")?;
    add_column(conn, "sessions", "subject", "TEXT")?;
    // The date of the exam the session prepares for: reviews of its ideas come back before it.
    add_column(conn, "sessions", "exam_at", "INTEGER")?;
    // The chance of recall FSRS predicted at each review, to compare with how it went.
    add_column(conn, "review_log", "recall", "REAL")?;
    // A session studies several documents now; doc_id was its only one.
    if add_column(conn, "sessions", "doc_ids", "TEXT")? {
        conn.execute_batch("UPDATE sessions SET doc_ids = json_array(doc_id) WHERE doc_id IS NOT NULL").map_err(err)?;
    }
    // `input` stays the whole prompt; the cache share and what it saved are new.
    if add_column(conn, "usage", "cache_read", "INTEGER NOT NULL DEFAULT 0")? {
        add_column(conn, "usage", "cache_write", "INTEGER NOT NULL DEFAULT 0")?;
        add_column(conn, "usage", "saved", "REAL NOT NULL DEFAULT 0")?;
        kv_set(conn, "usage.cache_since", &now_ms().to_string())?;
    }
    // Node ownership used to be only nodes.session_id (the first session). Link
    // those that still have a session, then drop the ones whose session is gone.
    if kv_get(conn, "migrated.node_sessions")?.is_none() {
        conn.execute_batch(
            "INSERT OR IGNORE INTO node_sessions(node_id, session_id)
             SELECT id, session_id FROM nodes WHERE session_id IN (SELECT id FROM sessions)",
        )
        .map_err(err)?;
        prune_graph(conn)?;
        kv_set(conn, "migrated.node_sessions", "1")?;
    }
    // Mistakes knew only the last session they were seen in, and outlived it. The same as above.
    if kv_get(conn, "migrated.mistake_sessions")?.is_none() {
        conn.execute_batch(
            "INSERT OR IGNORE INTO mistake_sessions(mistake_id, session_id)
             SELECT id, session_id FROM mistakes WHERE session_id IN (SELECT id FROM sessions)",
        )
        .map_err(err)?;
        prune_mistakes(conn)?;
        kv_set(conn, "migrated.mistake_sessions", "1")?;
    }
    // Messages written before search existed.
    if kv_get(conn, "migrated.msg_fts")?.is_none() {
        let mut stmt = conn.prepare("SELECT id, role, body FROM messages").map_err(err)?;
        let all = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?)))
            .map_err(err)?
            .collect::<Result<Vec<_>, _>>()
            .map_err(err)?;
        for (id, role, body) in all {
            index_message(conn, &id, &role, &serde_json::from_str(&body).unwrap_or(Value::Null))?;
        }
        kv_set(conn, "migrated.msg_fts", "1")?;
    }
    // Nodes learned before reviews existed get scheduled from when they were learned.
    let mut stmt = conn.prepare("SELECT id, created_at FROM nodes WHERE id NOT IN (SELECT node_id FROM reviews)").map_err(err)?;
    let pending = stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))
        .map_err(err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(err)?;
    for (id, learned) in pending {
        schedule_new(conn, &id, learned, 3)?;
    }
    Ok(())
}

// ---------- kv ----------

pub fn kv_get(conn: &Connection, key: &str) -> DbResult<Option<String>> {
    conn.query_row("SELECT value FROM kv WHERE key = ?1", [key], |r| r.get(0))
        .optional()
        .map_err(err)
}

pub fn kv_set(conn: &Connection, key: &str, value: &str) -> DbResult<()> {
    conn.execute(
        "INSERT INTO kv(key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map(|_| ())
    .map_err(err)
}

// ---------- sessions ----------

#[derive(Serialize, Deserialize, Clone)]
pub struct Session {
    pub id: String,
    pub title: String,
    pub goal: String,
    pub mode: String,
    pub phase: String,
    pub plan: Option<Value>,
    pub created_at: i64,
    pub updated_at: i64,
    #[serde(default)]
    pub message_count: i64,
    /// The documents this session studies, in the order they were added. Up to MAX_SESSION_DOCS.
    #[serde(default)]
    pub doc_ids: Vec<String>,
    /// The subject the learner filed it under, like "Cálculo I".
    #[serde(default)]
    pub subject: Option<String>,
    /// When the exam this session prepares for is (ms, local midnight of its day); None without one.
    #[serde(default)]
    pub exam_at: Option<i64>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Message {
    pub id: String,
    pub session_id: String,
    pub role: String,
    pub body: Value,
    pub created_at: i64,
}

#[derive(Deserialize, Default)]
pub struct SessionPatch {
    pub title: Option<String>,
    pub phase: Option<String>,
    pub plan: Option<Value>,
}

fn row_to_session(r: &rusqlite::Row) -> rusqlite::Result<Session> {
    let plan: Option<String> = r.get(5)?;
    Ok(Session {
        id: r.get(0)?,
        title: r.get(1)?,
        goal: r.get(2)?,
        mode: r.get(3)?,
        phase: r.get(4)?,
        plan: plan.and_then(|p| serde_json::from_str(&p).ok()),
        created_at: r.get(6)?,
        updated_at: r.get(7)?,
        message_count: r.get(8)?,
        doc_ids: r.get::<_, Option<String>>(9)?.and_then(|d| serde_json::from_str(&d).ok()).unwrap_or_default(),
        subject: r.get(10)?,
        exam_at: r.get(11)?,
    })
}

const SESSION_COLS: &str = "id, title, goal, mode, phase, plan, created_at, updated_at, doc_ids";
const SESSION_SELECT: &str = "SELECT id, title, goal, mode, phase, plan, created_at, updated_at,
    (SELECT COUNT(*) FROM messages m WHERE m.session_id = sessions.id), doc_ids, subject, exam_at FROM sessions";

/// Documents one session may study at once. Mirrored in src/lib/store.ts.
pub const MAX_SESSION_DOCS: usize = 5;

fn doc_ids_json(ids: &[String]) -> String {
    let mut seen = Vec::new();
    for id in ids {
        if !seen.contains(id) && seen.len() < MAX_SESSION_DOCS {
            seen.push(id.clone());
        }
    }
    serde_json::to_string(&seen).unwrap_or_else(|_| "[]".into())
}

pub fn sessions_list(conn: &Connection) -> DbResult<Vec<Session>> {
    let mut stmt = conn
        .prepare_cached(&format!("{SESSION_SELECT} WHERE deleted_at IS NULL ORDER BY updated_at DESC"))
        .map_err(err)?;
    let rows = stmt.query_map([], row_to_session).map_err(err)?;
    rows.collect::<Result<_, _>>().map_err(err)
}

pub fn session_create(conn: &Connection, title: &str, goal: &str, mode: &str, doc_ids: Vec<String>) -> DbResult<Session> {
    let docs = doc_ids_json(&doc_ids);
    let now = now_ms();
    let s = Session {
        id: uuid::Uuid::new_v4().to_string(),
        title: title.to_owned(),
        goal: goal.to_owned(),
        mode: mode.to_owned(),
        phase: if mode == "practice" { "practice".into() } else { "probe".into() },
        plan: None,
        created_at: now,
        updated_at: now,
        message_count: 0,
        doc_ids: serde_json::from_str(&docs).unwrap_or_default(),
        subject: None,
        exam_at: None,
    };
    conn.execute(
        &format!("INSERT INTO sessions({SESSION_COLS}) VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6, ?7, ?8)"),
        params![s.id, s.title, s.goal, s.mode, s.phase, s.created_at, s.updated_at, docs],
    )
    .map_err(err)?;
    Ok(s)
}

pub fn session_get(conn: &Connection, id: &str) -> DbResult<Option<Session>> {
    conn.query_row(
        &format!("{SESSION_SELECT} WHERE id = ?1"),
        [id],
        row_to_session,
    )
    .optional()
    .map_err(err)
}

/// The documents the session studies, replacing the ones it had.
pub fn session_set_docs(conn: &Connection, id: &str, doc_ids: &[String]) -> DbResult<()> {
    conn.execute("UPDATE sessions SET doc_ids = ?2 WHERE id = ?1", params![id, doc_ids_json(doc_ids)]).map_err(err)?;
    Ok(())
}

pub fn session_update(conn: &Connection, id: &str, patch: SessionPatch) -> DbResult<()> {
    let plan = patch.plan.map(|p| p.to_string());
    conn.execute(
        "UPDATE sessions SET
            title = COALESCE(?2, title),
            phase = COALESCE(?3, phase),
            plan  = COALESCE(?4, plan),
            updated_at = ?5
         WHERE id = ?1",
        params![id, patch.title, patch.phase, plan, now_ms()],
    )
    .map(|_| ())
    .map_err(err)
}

/// Files a session under a subject, or under none. Leaves its place in the list alone.
pub fn session_set_subject(conn: &Connection, id: &str, subject: Option<&str>) -> DbResult<()> {
    let subject = subject.map(str::trim).filter(|s| !s.is_empty());
    conn.execute("UPDATE sessions SET subject = ?2 WHERE id = ?1", params![id, subject]).map(|_| ()).map_err(err)
}

/// Sets or clears the date of the session's exam. Reviews of the ideas it taught that would come
/// back after the exam are brought forward to the day before it.
pub fn session_set_exam(conn: &Connection, id: &str, exam_at: Option<i64>) -> DbResult<()> {
    conn.execute("UPDATE sessions SET exam_at = ?2 WHERE id = ?1", params![id, exam_at]).map_err(err)?;
    if let Some(target) = exam_at.and_then(|at| before_exam(at, now_ms())) {
        conn.execute(
            "UPDATE reviews SET due = ?2 WHERE due > ?2 AND node_id IN (SELECT node_id FROM node_sessions WHERE session_id = ?1)",
            params![id, target],
        )
        .map_err(err)?;
    }
    Ok(())
}

/// When a review should fall to be fresh for an exam at `exam_at`: the day before it. None when
/// that's too close to now to be worth moving (the exam is today or tomorrow).
fn before_exam(exam_at: i64, now: i64) -> Option<i64> {
    let target = exam_at - fsrs::DAY_MS;
    (target > now + fsrs::DAY_MS / 2).then_some(target)
}

/// `due`, brought forward to the day before the nearest upcoming exam of a session that taught
/// the idea, when it would otherwise come back after it.
fn due_for_exam(conn: &Connection, node_id: &str, due: i64, now: i64) -> DbResult<i64> {
    let exam: Option<i64> = conn
        .query_row(
            "SELECT MIN(s.exam_at) FROM node_sessions ns JOIN sessions s ON s.id = ns.session_id
             WHERE ns.node_id = ?1 AND s.deleted_at IS NULL AND s.exam_at > ?2",
            params![node_id, now],
            |r| r.get(0),
        )
        .map_err(err)?;
    Ok(match exam.and_then(|at| before_exam(at, now)) {
        Some(target) if due > target => target,
        _ => due,
    })
}

/// Deletes a session with its messages, and the graph nodes and mistakes only it had.
pub fn session_delete(conn: &mut Connection, id: &str) -> DbResult<()> {
    let tx = conn.transaction().map_err(err)?;
    tx.execute("DELETE FROM sessions WHERE id = ?1", [id]).map_err(err)?;
    prune_graph(&tx)?;
    prune_mistakes(&tx)?;
    tx.execute("DELETE FROM msg_fts WHERE msg_id NOT IN (SELECT id FROM messages)", []).map_err(err)?;
    tx.commit().map_err(err)
}

/// Hides a session until it is restored or purged, so a delete can be undone.
pub fn session_trash(conn: &Connection, id: &str) -> DbResult<()> {
    conn.execute("UPDATE sessions SET deleted_at = ?2 WHERE id = ?1", params![id, now_ms()]).map(|_| ()).map_err(err)
}

pub fn session_restore(conn: &Connection, id: &str) -> DbResult<()> {
    conn.execute("UPDATE sessions SET deleted_at = NULL WHERE id = ?1", [id]).map(|_| ()).map_err(err)
}

/// Deletes every trashed session for good.
pub fn sessions_purge(conn: &mut Connection) -> DbResult<()> {
    let tx = conn.transaction().map_err(err)?;
    if tx.execute("DELETE FROM sessions WHERE deleted_at IS NOT NULL", []).map_err(err)? > 0 {
        prune_graph(&tx)?;
        prune_mistakes(&tx)?;
        tx.execute("DELETE FROM msg_fts WHERE msg_id NOT IN (SELECT id FROM messages)", []).map_err(err)?;
    }
    tx.commit().map_err(err)
}

/// Removes nodes no remaining session taught, and the edges that touched them.
fn prune_graph(conn: &Connection) -> DbResult<()> {
    conn.execute_batch(
        "CREATE TEMP TABLE IF NOT EXISTS gone(id TEXT PRIMARY KEY);
         DELETE FROM gone;
         INSERT INTO gone SELECT id FROM nodes WHERE id NOT IN (SELECT node_id FROM node_sessions);
         DELETE FROM edges WHERE src IN (SELECT id FROM gone) OR dst IN (SELECT id FROM gone);
         DELETE FROM nodes WHERE id IN (SELECT id FROM gone);
         DELETE FROM gone;",
    )
    .map_err(err)
}

/// Removes the mistakes no remaining session showed.
fn prune_mistakes(conn: &Connection) -> DbResult<()> {
    conn.execute("DELETE FROM mistakes WHERE id NOT IN (SELECT mistake_id FROM mistake_sessions)", [])
        .map(|_| ())
        .map_err(err)
}

pub fn messages_for(conn: &Connection, session_id: &str) -> DbResult<Vec<Message>> {
    let mut stmt = conn
        .prepare_cached(
            "SELECT id, session_id, role, body, created_at FROM messages
             WHERE session_id = ?1 ORDER BY created_at ASC",
        )
        .map_err(err)?;
    let rows = stmt
        .query_map([session_id], |r| {
            let body: String = r.get(3)?;
            Ok(Message {
                id: r.get(0)?,
                session_id: r.get(1)?,
                role: r.get(2)?,
                body: serde_json::from_str(&body).unwrap_or(Value::Null),
                created_at: r.get(4)?,
            })
        })
        .map_err(err)?;
    rows.collect::<Result<_, _>>().map_err(err)
}

pub fn message_add(conn: &Connection, session_id: &str, role: &str, body: &Value) -> DbResult<Message> {
    let m = Message {
        id: uuid::Uuid::new_v4().to_string(),
        session_id: session_id.to_owned(),
        role: role.to_owned(),
        body: body.clone(),
        created_at: now_ms(),
    };
    conn.execute(
        "INSERT INTO messages(id, session_id, role, body, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![m.id, m.session_id, m.role, body.to_string(), m.created_at],
    )
    .map_err(err)?;
    conn.execute("UPDATE sessions SET updated_at = ?2 WHERE id = ?1", params![session_id, m.created_at])
        .map_err(err)?;
    index_message(conn, &m.id, role, body)?;
    Ok(m)
}

pub fn message_update(conn: &Connection, id: &str, body: &Value) -> DbResult<()> {
    conn.execute("UPDATE messages SET body = ?2 WHERE id = ?1", params![id, body.to_string()]).map_err(err)?;
    let role: Option<String> = conn.query_row("SELECT role FROM messages WHERE id = ?1", [id], |r| r.get(0)).optional().map_err(err)?;
    match role {
        Some(role) => index_message(conn, id, &role, body),
        None => Ok(()),
    }
}

/// What a message shows the learner, as plain words. Hidden turns (the app's
/// own control messages and page dumps) aren't searchable; from the tutor's
/// blocks only a question's prompt and options are.
pub fn message_text(role: &str, body: &Value) -> Option<String> {
    if body.get("hidden").and_then(Value::as_bool) == Some(true) {
        return None;
    }
    let s = |k: &str| body.get(k).and_then(Value::as_str).unwrap_or("");
    let text = if role == "user" {
        format!("{} {}", s("text"), s("inkTranscript"))
    } else {
        let mut out = String::new();
        let mut rest = s("text");
        while let Some(i) = rest.find("```kx-") {
            out.push_str(&rest[..i]);
            let block = &rest[i + 3..];
            let end = block.find("```").unwrap_or(block.len());
            let (head, json) = block[..end].split_once('\n').unwrap_or((&block[..end], ""));
            if head.starts_with("kx-question")
                && let Ok(q) = serde_json::from_str::<Value>(json)
            {
                out.push_str(q.get("prompt").and_then(Value::as_str).unwrap_or(""));
                for o in q.get("options").and_then(Value::as_array).into_iter().flatten() {
                    out.push(' ');
                    out.push_str(o.as_str().unwrap_or(""));
                }
            }
            rest = block.get(end + 3..).unwrap_or("");
        }
        out.push_str(rest);
        out
    };
    let text = text.trim();
    (!text.is_empty()).then(|| text.to_owned())
}

fn index_message(conn: &Connection, id: &str, role: &str, body: &Value) -> DbResult<()> {
    conn.execute("DELETE FROM msg_fts WHERE msg_id = ?1", [id]).map_err(err)?;
    if let Some(text) = message_text(role, body) {
        conn.execute("INSERT INTO msg_fts(text, msg_id) VALUES (?1, ?2)", params![text, id]).map_err(err)?;
    }
    Ok(())
}

// ---------- knowledge graph ----------

#[derive(Serialize, Deserialize, Clone)]
pub struct Node {
    pub id: String,
    pub label: String,
    pub statement: String,
    #[serde(default)]
    pub session_id: Option<String>,
    #[serde(default)]
    pub created_at: i64,
    /// Sent when it's learned: how firmly (2 to 4), the rating its first review counts as.
    #[serde(default, skip_serializing)]
    pub grade: Option<u8>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Edge {
    pub src: String,
    pub dst: String,
}

#[derive(Serialize)]
pub struct Graph {
    pub nodes: Vec<Node>,
    pub edges: Vec<Edge>,
}

pub fn graph_get(conn: &Connection) -> DbResult<Graph> {
    let mut stmt = conn
        .prepare_cached("SELECT id, label, statement, session_id, created_at FROM nodes")
        .map_err(err)?;
    let nodes = stmt
        .query_map([], |r| {
            Ok(Node {
                id: r.get(0)?,
                label: r.get(1)?,
                statement: r.get(2)?,
                session_id: r.get(3)?,
                created_at: r.get(4)?,
                grade: None,
            })
        })
        .map_err(err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(err)?;
    let mut stmt = conn.prepare_cached("SELECT src, dst FROM edges").map_err(err)?;
    let edges = stmt
        .query_map([], |r| Ok(Edge { src: r.get(0)?, dst: r.get(1)? }))
        .map_err(err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(err)?;
    Ok(Graph { nodes, edges })
}

pub fn graph_upsert(conn: &mut Connection, session_id: Option<&str>, nodes: &[Node], edges: &[Edge]) -> DbResult<()> {
    let tx = conn.transaction().map_err(err)?;
    {
        let now = now_ms();
        let mut put_node = tx
            .prepare_cached(
                "INSERT INTO nodes(id, label, statement, session_id, created_at) VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT(id) DO UPDATE SET label = excluded.label, statement = excluded.statement",
            )
            .map_err(err)?;
        let mut fresh = tx.prepare_cached("SELECT 1 FROM reviews WHERE node_id = ?1").map_err(err)?;
        let mut link = tx
            .prepare_cached("INSERT OR IGNORE INTO node_sessions(node_id, session_id) VALUES (?1, ?2)")
            .map_err(err)?;
        for n in nodes {
            put_node
                .execute(params![n.id, n.label, n.statement, session_id, now])
                .map_err(err)?;
            if let Some(sid) = session_id {
                link.execute(params![n.id, sid]).map_err(err)?;
            }
            // Being taught it in a session counts as its first review, rated by how firmly it
            // was learned (3 when not said).
            if !fresh.exists([&n.id]).map_err(err)? {
                schedule_new(&tx, &n.id, now, n.grade.filter(|g| (2..=4).contains(g)).unwrap_or(3))?;
            }
        }
        let mut put_edge = tx
            .prepare_cached("INSERT OR IGNORE INTO edges(src, dst) VALUES (?1, ?2)")
            .map_err(err)?;
        for e in edges.iter().filter(|e| e.src != e.dst) {
            put_edge.execute(params![e.src, e.dst]).map_err(err)?;
        }
    }
    tx.commit().map_err(err)
}

/// Renames an idea or rewrites its statement, as the learner corrects it.
pub fn node_update(conn: &Connection, id: &str, label: &str, statement: &str) -> DbResult<()> {
    let (label, statement) = (label.trim(), statement.trim());
    if label.is_empty() || statement.is_empty() {
        return Err("A ideia precisa de um nome e de um enunciado.".into());
    }
    let n = conn
        .execute("UPDATE nodes SET label = ?2, statement = ?3 WHERE id = ?1", params![id, label, statement])
        .map_err(err)?;
    if n == 0 {
        return Err("Ideia não encontrada.".into());
    }
    Ok(())
}

/// Folds `gone` into `keep`, for an idea recorded twice: its links, the sessions that taught it,
/// its reviews and mistakes pass to `keep`, and it's deleted. Of the two memories the one due
/// first is kept, so merging never skips a review.
pub fn node_merge(conn: &mut Connection, keep: &str, gone: &str) -> DbResult<()> {
    if keep == gone {
        return Err("Escolha duas ideias diferentes para juntar.".into());
    }
    let tx = conn.transaction().map_err(err)?;
    let found: i64 = tx
        .query_row("SELECT COUNT(*) FROM nodes WHERE id IN (?1, ?2)", params![keep, gone], |r| r.get(0))
        .map_err(err)?;
    if found != 2 {
        return Err("Ideia não encontrada.".into());
    }
    let run = |sql: &str| tx.execute(sql, params![keep, gone]).map(|_| ()).map_err(err);
    run("INSERT OR IGNORE INTO edges(src, dst)
         SELECT CASE src WHEN ?2 THEN ?1 ELSE src END, CASE dst WHEN ?2 THEN ?1 ELSE dst END
         FROM edges WHERE (src = ?2 OR dst = ?2) AND NOT (src IN (?1, ?2) AND dst IN (?1, ?2))")?;
    run("DELETE FROM edges WHERE src = ?2 OR dst = ?2")?;
    run("INSERT OR IGNORE INTO node_sessions(node_id, session_id) SELECT ?1, session_id FROM node_sessions WHERE node_id = ?2")?;
    // Both reviewed: the memory due first stays, and the counts add up. Only `gone` reviewed: it's taken whole.
    run("UPDATE reviews SET
           (stability, difficulty, due, last_review) = (
             SELECT g.stability, g.difficulty, g.due, g.last_review FROM reviews g WHERE g.node_id = ?2 AND g.due < reviews.due
             UNION ALL SELECT stability, difficulty, due, last_review
             LIMIT 1),
           reps = reps + coalesce((SELECT reps FROM reviews WHERE node_id = ?2), 0),
           lapses = lapses + coalesce((SELECT lapses FROM reviews WHERE node_id = ?2), 0)
         WHERE node_id = ?1")?;
    run("UPDATE reviews SET node_id = ?1 WHERE node_id = ?2 AND NOT EXISTS (SELECT 1 FROM reviews WHERE node_id = ?1)")?;
    run("UPDATE review_log SET node_id = ?1 WHERE node_id = ?2")?;
    run("UPDATE mistakes SET node_id = ?1 WHERE node_id = ?2")?;
    tx.execute(
        "UPDATE exams SET detail = replace(detail, ?2, ?1) WHERE instr(detail, ?2) > 0",
        params![format!("\"node\":{}", Value::String(keep.into())), format!("\"node\":{}", Value::String(gone.into()))],
    )
    .map_err(err)?;
    run("DELETE FROM nodes WHERE id = ?2")?;
    tx.commit().map_err(err)
}

// ---------- mistakes ----------

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Mistake {
    pub id: String,
    pub label: String,
    pub detail: String,
    #[serde(default)]
    pub node_id: Option<String>,
    #[serde(default)]
    pub session_id: Option<String>,
    #[serde(default)]
    pub seen: i64,
    #[serde(default)]
    pub created_at: i64,
    #[serde(default)]
    pub last_seen: i64,
    #[serde(default)]
    pub fixed_at: Option<i64>,
}

/// One kx-misconception item: seen again, or overcome (`fixed`).
#[derive(Deserialize)]
pub struct MistakeInput {
    pub id: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub detail: String,
    #[serde(default)]
    pub node_id: Option<String>,
    #[serde(default)]
    pub fixed: bool,
}

/// The open ones first, the most recently seen first; a ceiling far past a year of study. Those
/// seen only in sessions in the trash are left out, and come back if the delete is undone.
pub fn mistakes_list(conn: &Connection) -> DbResult<Vec<Mistake>> {
    let mut stmt = conn
        .prepare_cached(
            "SELECT id, label, detail, node_id, session_id, seen, created_at, last_seen, fixed_at FROM mistakes m
             WHERE NOT EXISTS (SELECT 1 FROM mistake_sessions WHERE mistake_id = m.id)
                OR EXISTS (SELECT 1 FROM mistake_sessions ms JOIN sessions s ON s.id = ms.session_id
                           WHERE ms.mistake_id = m.id AND s.deleted_at IS NULL)
             ORDER BY fixed_at IS NOT NULL, last_seen DESC LIMIT 500",
        )
        .map_err(err)?;
    stmt.query_map([], |r| {
            Ok(Mistake {
                id: r.get(0)?,
                label: r.get(1)?,
                detail: r.get(2)?,
                node_id: r.get(3)?,
                session_id: r.get(4)?,
                seen: r.get(5)?,
                created_at: r.get(6)?,
                last_seen: r.get(7)?,
                fixed_at: r.get(8)?,
            })
        })
        .map_err(err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(err)
}

/// Seen: added, or counted once more and opened again. Fixed: closed, when it exists.
pub fn mistakes_upsert(conn: &mut Connection, session_id: Option<&str>, items: &[MistakeInput]) -> DbResult<()> {
    let tx = conn.transaction().map_err(err)?;
    {
        let now = now_ms();
        let mut seen = tx
            .prepare_cached(
                "INSERT INTO mistakes(id, label, detail, node_id, session_id, seen, created_at, last_seen) VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6, ?6)
                 ON CONFLICT(id) DO UPDATE SET label = excluded.label, detail = excluded.detail,
                   node_id = COALESCE(excluded.node_id, node_id), session_id = excluded.session_id,
                   seen = seen + 1, last_seen = excluded.last_seen, fixed_at = NULL",
            )
            .map_err(err)?;
        let mut link = tx
            .prepare_cached("INSERT OR IGNORE INTO mistake_sessions(mistake_id, session_id) SELECT ?1, id FROM sessions WHERE id = ?2")
            .map_err(err)?;
        let mut fixed = tx.prepare_cached("UPDATE mistakes SET fixed_at = ?2 WHERE id = ?1 AND fixed_at IS NULL").map_err(err)?;
        for m in items.iter().filter(|m| !m.id.is_empty() && m.id.len() <= 200).take(50) {
            if m.fixed {
                fixed.execute(params![m.id, now]).map_err(err)?;
            } else if !m.label.trim().is_empty() {
                let label: String = m.label.chars().take(200).collect();
                let detail: String = m.detail.chars().take(2000).collect();
                seen.execute(params![m.id, label, detail, m.node_id, session_id, now]).map_err(err)?;
                link.execute(params![m.id, session_id]).map_err(err)?;
            }
        }
    }
    tx.commit().map_err(err)
}

// ---------- reviews ----------

/// Recall target: reviews land when predicted recall falls to 90%.
pub const RETENTION: f64 = 0.9;

fn schedule_new(conn: &Connection, node_id: &str, learned: i64, grade: u8) -> DbResult<()> {
    let m = fsrs::first(grade);
    let due = learned + fsrs::interval_days(m.stability, RETENTION) as i64 * fsrs::DAY_MS;
    let due = due_for_exam(conn, node_id, due, learned)?;
    conn.execute(
        "INSERT OR IGNORE INTO reviews(node_id, stability, difficulty, due, last_review) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![node_id, m.stability, m.difficulty, due, learned],
    )
    .map(|_| ())
    .map_err(err)
}

#[derive(Serialize)]
pub struct Card {
    pub node: Node,
    pub due: i64,
    pub last_review: i64,
    pub reps: i64,
    pub lapses: i64,
    /// Predicted chance of recalling it now.
    pub recall: f64,
    /// Days until the next review for each rating, 1 (forgot) to 4 (easy).
    pub intervals: [f64; 4],
    /// Premises the learner already has, to give the question context.
    pub premises: Vec<String>,
}

#[derive(Serialize)]
pub struct ReviewStats {
    pub due: i64,
    pub done_today: i64,
    pub total: i64,
    /// When the next review falls due, if none is due now.
    pub next_due: Option<i64>,
}

/// A missed idea isn't known again until a review of it goes right. Just after the miss the
/// forgetting curve starts over near 100%; until then its chance of recall is held at a coin toss.
const MISSED_RECALL: f64 = 0.5;
fn held(recall: f64, last_rating: Option<i64>) -> f64 {
    if last_rating == Some(1) {
        recall.min(MISSED_RECALL)
    } else {
        recall
    }
}
/// The rating of the idea's latest review, for `held`; `r` is its row in reviews.
const LAST_RATING: &str = "(SELECT l.rating FROM review_log l WHERE l.node_id = r.node_id ORDER BY l.at DESC, l.id DESC LIMIT 1)";

type CardRow = (f64, f64, i64, i64, i64, i64, Option<i64>);

fn card(conn: &Connection, node: Node, row: CardRow, now: i64) -> DbResult<Card> {
    let (stability, difficulty, due, last_review, reps, lapses, last_rating) = row;
    let m = fsrs::Memory { stability, difficulty };
    let days = (now - last_review) as f64 / fsrs::DAY_MS as f64;
    let intervals = [1, 2, 3, 4].map(|g| fsrs::interval_days(fsrs::next(m, days, g).stability, RETENTION));
    let mut stmt = conn
        .prepare_cached("SELECT n.statement FROM edges e JOIN nodes n ON n.id = e.src WHERE e.dst = ?1 LIMIT 4")
        .map_err(err)?;
    let premises = stmt
        .query_map([&node.id], |r| r.get(0))
        .map_err(err)?
        .collect::<Result<Vec<String>, _>>()
        .map_err(err)?;
    Ok(Card { recall: held(fsrs::retrievability(days, stability), last_rating), node, due, last_review, reps, lapses, intervals, premises })
}

const CARD_COLS: &str = "n.id, n.label, n.statement, n.session_id, n.created_at, r.stability, r.difficulty, r.due, r.last_review, r.reps, r.lapses,
    (SELECT l.rating FROM review_log l WHERE l.node_id = r.node_id ORDER BY l.at DESC, l.id DESC LIMIT 1)";

fn card_row(r: &rusqlite::Row) -> rusqlite::Result<(Node, CardRow)> {
    Ok((
        Node { id: r.get(0)?, label: r.get(1)?, statement: r.get(2)?, session_id: r.get(3)?, created_at: r.get(4)?, grade: None },
        (r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?, r.get(9)?, r.get(10)?, r.get(11)?),
    ))
}

/// Cards due by `until`, the most overdue first.
pub fn reviews_due(conn: &Connection, now: i64, until: i64, limit: i64) -> DbResult<Vec<Card>> {
    let mut stmt = conn
        .prepare_cached(&format!(
            "SELECT {CARD_COLS} FROM reviews r JOIN nodes n ON n.id = r.node_id WHERE r.due <= ?1 ORDER BY r.due LIMIT ?2"
        ))
        .map_err(err)?;
    let rows = stmt
        .query_map(params![until, limit], card_row)
        .map_err(err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(err)?;
    rows.into_iter().map(|(n, row)| card(conn, n, row, now)).collect()
}

/// One idea's card, to review it now whatever its due date.
pub fn review_card(conn: &Connection, node_id: &str, now: i64) -> DbResult<Option<Card>> {
    let row = conn
        .query_row(&format!("SELECT {CARD_COLS} FROM reviews r JOIN nodes n ON n.id = r.node_id WHERE n.id = ?1"), [node_id], card_row)
        .optional()
        .map_err(err)?;
    row.map(|(n, row)| card(conn, n, row, now)).transpose()
}

/// How likely each idea is to be remembered now, by node id.
pub fn graph_recall(conn: &Connection, now: i64) -> DbResult<Vec<(String, f64)>> {
    let mut stmt = conn
        .prepare_cached(&format!("SELECT r.node_id, r.stability, r.last_review, {LAST_RATING} FROM reviews r"))
        .map_err(err)?;
    let rows = stmt
        .query_map([], |r| {
            let (id, stability, last): (String, f64, i64) = (r.get(0)?, r.get(1)?, r.get(2)?);
            Ok((id, held(fsrs::retrievability((now - last) as f64 / fsrs::DAY_MS as f64, stability), r.get(3)?)))
        })
        .map_err(err)?;
    rows.collect::<Result<_, _>>().map_err(err)
}

#[derive(Serialize)]
pub struct NodeDetail {
    pub card: Option<Card>,
    /// The sessions that taught it, newest first.
    pub sessions: Vec<SessionHit>,
    /// The tutor's message that taught it, to open the explanation.
    pub origin: Option<(String, String)>,
}

pub fn node_detail(conn: &Connection, id: &str, now: i64) -> DbResult<NodeDetail> {
    let mut stmt = conn
        .prepare_cached(
            "SELECT s.id, s.title, s.goal FROM node_sessions ns JOIN sessions s ON s.id = ns.session_id
             WHERE ns.node_id = ?1 AND s.deleted_at IS NULL ORDER BY s.updated_at DESC",
        )
        .map_err(err)?;
    let sessions = stmt
        .query_map([id], |r| Ok(SessionHit { id: r.get(0)?, title: r.get(1)?, goal: r.get(2)? }))
        .map_err(err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(err)?;
    // The idea was recorded in a kx-learned block at the end of the message that explained it.
    let origin = conn
        .query_row(
            "SELECT m.session_id, m.id FROM messages m JOIN node_sessions ns ON ns.session_id = m.session_id
             JOIN sessions s ON s.id = m.session_id
             WHERE ns.node_id = ?1 AND s.deleted_at IS NULL AND m.role = 'assistant'
               AND instr(m.body, 'kx-learned') > 0 AND instr(m.body, ?1) > 0
             ORDER BY m.created_at LIMIT 1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(err)?;
    Ok(NodeDetail { card: review_card(conn, id, now)?, sessions, origin })
}

pub fn review_stats(conn: &Connection, until: i64, day_start: i64) -> DbResult<ReviewStats> {
    let q = |sql: &str, p: i64| conn.query_row(sql, [p], |r| r.get::<_, i64>(0)).map_err(err);
    let due = q("SELECT COUNT(*) FROM reviews WHERE due <= ?1", until)?;
    let done_today = q("SELECT COUNT(*) FROM review_log WHERE at >= ?1", day_start)?;
    let total = conn.query_row("SELECT COUNT(*) FROM reviews", [], |r| r.get(0)).map_err(err)?;
    let next_due = conn
        .query_row("SELECT MIN(due) FROM reviews WHERE due > ?1", [until], |r| r.get(0))
        .map_err(err)?;
    Ok(ReviewStats { due, done_today, total, next_due })
}

/// Records a review and reschedules the node. Returns the next due time.
pub fn review_grade(conn: &mut Connection, node_id: &str, rating: u8, now: i64) -> DbResult<i64> {
    let tx = conn.transaction().map_err(err)?;
    let (stability, difficulty, last): (f64, f64, i64) = tx
        .query_row("SELECT stability, difficulty, last_review FROM reviews WHERE node_id = ?1", [node_id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?))
        })
        .map_err(err)?;
    let days = (now - last) as f64 / fsrs::DAY_MS as f64;
    let recall = fsrs::retrievability(days, stability);
    let m = fsrs::next(fsrs::Memory { stability, difficulty }, days, rating);
    let due = now + fsrs::interval_days(m.stability, RETENTION) as i64 * fsrs::DAY_MS;
    let due = due_for_exam(&tx, node_id, due, now)?;
    tx.execute(
        "UPDATE reviews SET stability = ?2, difficulty = ?3, due = ?4, last_review = ?5, reps = reps + 1,
         lapses = lapses + ?6 WHERE node_id = ?1",
        params![node_id, m.stability, m.difficulty, due, now, (rating == 1) as i64],
    )
    .map_err(err)?;
    tx.execute("INSERT INTO review_log(node_id, rating, at, recall) VALUES (?1, ?2, ?3, ?4)", params![node_id, rating, now, recall])
        .map_err(err)?;
    tx.commit().map_err(err)?;
    Ok(due)
}

// ---------- usage / cost meter ----------

#[derive(Serialize)]
pub struct UsageSummary {
    pub session_cost: f64,
    pub session_tokens: i64,
    pub total_cost: f64,
}

/// One model call. `input` is the whole prompt, cached parts included.
pub struct UsageRow<'a> {
    pub session_id: Option<&'a str>,
    pub model: &'a str,
    pub input: i64,
    pub output: i64,
    pub cache_read: i64,
    pub cache_write: i64,
    pub cost: f64,
    /// What the call would have cost without the cache, minus what it did. Negative when a write wasn't read back.
    pub saved: f64,
}

pub fn usage_add(conn: &Connection, u: &UsageRow) -> DbResult<()> {
    conn.execute(
        "INSERT INTO usage(session_id, model, input, output, cache_read, cache_write, cost, saved, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![u.session_id, u.model, u.input, u.output, u.cache_read, u.cache_write, u.cost, u.saved, now_ms()],
    )
    .map(|_| ())
    .map_err(err)
}

#[derive(Serialize)]
pub struct UsageStats {
    pub total_cost: f64,
    pub saved: f64,
    /// Prompt tokens since cache tracking began, and the parts read from and written to the cache.
    pub prompt: i64,
    pub cache_read: i64,
    pub cache_write: i64,
    pub calls: i64,
    pub since: Option<i64>,
}

pub fn usage_stats(conn: &Connection) -> DbResult<UsageStats> {
    let since = kv_get(conn, "usage.cache_since")?.and_then(|v| v.parse::<i64>().ok());
    let (total_cost, saved) = conn
        .query_row("SELECT COALESCE(SUM(cost), 0), COALESCE(SUM(saved), 0) FROM usage", [], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(err)?;
    let (prompt, cache_read, cache_write, calls) = conn
        .query_row(
            "SELECT COALESCE(SUM(input), 0), COALESCE(SUM(cache_read), 0), COALESCE(SUM(cache_write), 0), COUNT(*)
             FROM usage WHERE created_at >= ?1",
            [since.unwrap_or(0)],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .map_err(err)?;
    Ok(UsageStats { total_cost, saved, prompt, cache_read, cache_write, calls, since })
}

pub fn usage_summary(conn: &Connection, session_id: Option<&str>) -> DbResult<UsageSummary> {
    let (session_cost, session_tokens) = conn
        .query_row(
            "SELECT COALESCE(SUM(cost), 0), COALESCE(SUM(input + output), 0) FROM usage WHERE session_id = ?1",
            [session_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(err)?;
    let total_cost = conn
        .query_row("SELECT COALESCE(SUM(cost), 0) FROM usage", [], |r| r.get(0))
        .map_err(err)?;
    Ok(UsageSummary { session_cost, session_tokens, total_cost })
}

// ---------- documents ----------

#[derive(Serialize, Deserialize, Clone)]
pub struct Document {
    pub id: String,
    pub title: String,
    pub file_name: String,
    pub pages: i64,
    pub chars: i64,
    pub outline: Value,
    pub created_at: i64,
}

#[derive(Serialize)]
pub struct Passage {
    pub page_start: i64,
    pub page_end: i64,
    pub text: String,
}

fn row_to_doc(r: &rusqlite::Row) -> rusqlite::Result<Document> {
    let outline: String = r.get(5)?;
    Ok(Document {
        id: r.get(0)?,
        title: r.get(1)?,
        file_name: r.get(2)?,
        pages: r.get(3)?,
        chars: r.get(4)?,
        outline: serde_json::from_str(&outline).unwrap_or(Value::Array(vec![])),
        created_at: r.get(6)?,
    })
}

const DOC_COLS: &str = "id, title, file_name, pages, chars, outline, created_at";

/// Stores a document's pages and their search chunks in one transaction.
pub fn doc_create(conn: &mut Connection, doc: &Document, pages: &[String], chunks: &[Passage]) -> DbResult<()> {
    let tx = conn.transaction().map_err(err)?;
    tx.execute(
        &format!("INSERT INTO documents({DOC_COLS}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)"),
        params![doc.id, doc.title, doc.file_name, doc.pages, doc.chars, doc.outline.to_string(), doc.created_at],
    )
    .map_err(err)?;
    {
        let mut page = tx.prepare_cached("INSERT INTO doc_pages(doc_id, page, text) VALUES (?1, ?2, ?3)").map_err(err)?;
        for (i, text) in pages.iter().enumerate() {
            page.execute(params![doc.id, i as i64 + 1, text]).map_err(err)?;
        }
        let mut chunk = tx
            .prepare_cached("INSERT INTO doc_chunks(doc_id, page_start, page_end, text) VALUES (?1, ?2, ?3, ?4)")
            .map_err(err)?;
        for c in chunks {
            chunk.execute(params![doc.id, c.page_start, c.page_end, c.text]).map_err(err)?;
        }
    }
    tx.commit().map_err(err)
}

/// Replaces one page's text, as read from its image (OCR). The search chunks follow in doc_reindex.
pub fn doc_page_set(conn: &Connection, id: &str, page: i64, text: &str) -> DbResult<()> {
    conn.execute("UPDATE doc_pages SET text = ?3 WHERE doc_id = ?1 AND page = ?2", params![id, page, text])
        .map(|_| ())
        .map_err(err)
}

/// Rebuilds a document's search chunks and character count from its pages, after they changed.
pub fn doc_reindex(conn: &mut Connection, id: &str) -> DbResult<Document> {
    let tx = conn.transaction().map_err(err)?;
    let pages = {
        let mut stmt = tx.prepare_cached("SELECT text FROM doc_pages WHERE doc_id = ?1 ORDER BY page").map_err(err)?;
        let rows = stmt.query_map([id], |r| r.get::<_, String>(0)).map_err(err)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(err)?
    };
    let chunks = crate::docs::chunk_pages(&pages);
    tx.execute("DELETE FROM doc_chunks WHERE doc_id = ?1", [id]).map_err(err)?;
    {
        let mut chunk = tx
            .prepare_cached("INSERT INTO doc_chunks(doc_id, page_start, page_end, text) VALUES (?1, ?2, ?3, ?4)")
            .map_err(err)?;
        for c in &chunks {
            chunk.execute(params![id, c.page_start, c.page_end, c.text]).map_err(err)?;
        }
    }
    let chars: i64 = pages.iter().map(|p| p.chars().count() as i64).sum();
    tx.execute("UPDATE documents SET chars = ?2 WHERE id = ?1", params![id, chars]).map_err(err)?;
    tx.commit().map_err(err)?;
    doc_get(conn, id)?.ok_or_else(|| "Documento não encontrado.".to_string())
}

pub fn docs_list(conn: &Connection) -> DbResult<Vec<Document>> {
    let mut stmt = conn
        .prepare_cached(&format!("SELECT {DOC_COLS} FROM documents ORDER BY created_at DESC"))
        .map_err(err)?;
    let rows = stmt.query_map([], row_to_doc).map_err(err)?;
    rows.collect::<Result<_, _>>().map_err(err)
}

pub fn doc_get(conn: &Connection, id: &str) -> DbResult<Option<Document>> {
    conn.query_row(&format!("SELECT {DOC_COLS} FROM documents WHERE id = ?1"), [id], row_to_doc)
        .optional()
        .map_err(err)
}

pub fn doc_rename(conn: &Connection, id: &str, title: &str) -> DbResult<()> {
    conn.execute("UPDATE documents SET title = ?2 WHERE id = ?1", params![id, title])
        .map(|_| ())
        .map_err(err)
}

pub fn doc_delete(conn: &Connection, id: &str) -> DbResult<()> {
    conn.execute("DELETE FROM documents WHERE id = ?1", [id])
        .map(|_| ())
        .map_err(err)
}

/// Pages `from..=to`, 1-based.
pub fn doc_pages(conn: &Connection, id: &str, from: i64, to: i64) -> DbResult<Vec<Passage>> {
    let mut stmt = conn
        .prepare_cached("SELECT page, text FROM doc_pages WHERE doc_id = ?1 AND page BETWEEN ?2 AND ?3 ORDER BY page")
        .map_err(err)?;
    let rows = stmt
        .query_map(params![id, from, to], |r| Ok(Passage { page_start: r.get(0)?, page_end: r.get(0)?, text: r.get(1)? }))
        .map_err(err)?;
    rows.collect::<Result<_, _>>().map_err(err)
}

/// Best-matching chunks for an FTS5 query, ranked by BM25.
pub fn doc_search(conn: &Connection, id: &str, fts_query: &str, limit: i64) -> DbResult<Vec<Passage>> {
    let mut stmt = conn
        .prepare_cached(
            "SELECT c.page_start, c.page_end, c.text
             FROM doc_fts JOIN doc_chunks c ON c.id = doc_fts.rowid
             WHERE doc_fts MATCH ?2 AND c.doc_id = ?1
             ORDER BY bm25(doc_fts) LIMIT ?3",
        )
        .map_err(err)?;
    let rows = stmt
        .query_map(params![id, fts_query, limit], |r| Ok(Passage { page_start: r.get(0)?, page_end: r.get(1)?, text: r.get(2)? }))
        .map_err(err)?;
    rows.collect::<Result<_, _>>().map_err(err)
}

// ---------- activity ----------

#[derive(Serialize, PartialEq, Debug)]
pub struct Day {
    /// Local date, "2026-10-29".
    pub day: String,
    pub reviews: i64,
    /// What the learner wrote in sessions.
    pub messages: i64,
}

#[derive(Serialize)]
pub struct Activity {
    /// Days with any study, oldest first, from `since` on.
    pub days: Vec<Day>,
    /// Days in a row up to today, or up to yesterday while today is still open.
    pub streak: i64,
    pub best: i64,
    pub today: bool,
}

/// Days since 1970-01-01 of a "YYYY-MM-DD" date (proleptic Gregorian).
fn day_number(d: &str) -> Option<i64> {
    let mut it = d.split('-').map(|p| p.parse::<i64>().ok());
    let (y, m, dd) = (it.next()??, it.next()??, it.next()??);
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + dd - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    Some(era * 146_097 + doe - 719_468)
}

/// Which days the learner studied: reviewed an idea or answered in a session.
/// `offset_min` is the learner's UTC offset as JavaScript gives it (UTC minus
/// local, in minutes); `today` their local date.
pub fn activity(conn: &Connection, offset_min: i64, today: &str, since: &str) -> DbResult<Activity> {
    let mut stmt = conn
        .prepare_cached(
            "SELECT day, SUM(r), SUM(m) FROM (
                SELECT date(at / 1000 - ?1 * 60, 'unixepoch') AS day, 1 AS r, 0 AS m FROM review_log
                UNION ALL
                SELECT date(created_at / 1000 - ?1 * 60, 'unixepoch'), 0, 1 FROM messages
                WHERE role = 'user' AND json_extract(body, '$.hidden') IS NOT 1
             ) GROUP BY day ORDER BY day",
        )
        .map_err(err)?;
    let all: Vec<Day> = stmt
        .query_map([offset_min], |r| Ok(Day { day: r.get(0)?, reviews: r.get(1)?, messages: r.get(2)? }))
        .map_err(err)?
        .collect::<Result<_, _>>()
        .map_err(err)?;

    let nums: Vec<i64> = all.iter().filter_map(|d| day_number(&d.day)).collect();
    let (mut best, mut run) = (0, 0);
    for (i, n) in nums.iter().enumerate() {
        run = if i > 0 && nums[i - 1] == n - 1 { run + 1 } else { 1 };
        best = best.max(run);
    }
    let now = day_number(today).unwrap_or(0);
    let studied_today = nums.last() == Some(&now);
    // The run that ends today, or yesterday: a streak isn't lost until the day is over.
    let end = if studied_today { now } else { now - 1 };
    let mut streak = 0;
    for n in nums.iter().rev() {
        if *n == end - streak {
            streak += 1;
        } else if *n < end - streak {
            break;
        }
    }
    Ok(Activity { days: all.into_iter().filter(|d| d.day.as_str() >= since).collect(), streak, best, today: studied_today })
}

// ---------- search ----------

#[derive(Serialize, Default)]
pub struct SearchHits {
    pub sessions: Vec<SessionHit>,
    pub messages: Vec<MessageHit>,
    pub ideas: Vec<IdeaHit>,
    pub passages: Vec<PassageHit>,
}

#[derive(Serialize)]
pub struct SessionHit {
    pub id: String,
    pub title: String,
    pub goal: String,
}

/// `snippet` marks the matched words between \u{2} and \u{3}.
#[derive(Serialize)]
pub struct MessageHit {
    pub id: String,
    pub session_id: String,
    pub session_title: String,
    pub role: String,
    pub snippet: String,
}

#[derive(Serialize)]
pub struct IdeaHit {
    pub id: String,
    pub label: String,
    pub statement: String,
}

#[derive(Serialize)]
pub struct PassageHit {
    pub doc_id: String,
    pub doc_title: String,
    pub page: i64,
    pub snippet: String,
}

/// Lowercase, without accents: "Função" and "funcao" are the same word to a learner typing fast.
pub fn fold(s: &str) -> String {
    s.chars()
        .flat_map(char::to_lowercase)
        .map(|c| match c {
            'á' | 'à' | 'â' | 'ã' | 'ä' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' => 'i',
            'ó' | 'ò' | 'ô' | 'õ' | 'ö' => 'o',
            'ú' | 'ù' | 'û' | 'ü' => 'u',
            'ç' => 'c',
            'ñ' => 'n',
            c => c,
        })
        .collect()
}

/// Every word must appear, the last one as a prefix since it's still being typed.
/// Quoted, so nothing typed is read as FTS syntax.
pub fn search_query(text: &str) -> Option<String> {
    let mut words: Vec<String> = Vec::new();
    for w in text.split(|c: char| !c.is_alphanumeric()) {
        let w = w.to_lowercase();
        if !w.is_empty() && !words.contains(&w) && words.len() < 12 {
            words.push(w);
        }
    }
    (!words.is_empty()).then(|| words.iter().map(|w| format!("\"{w}\"*")).collect::<Vec<_>>().join(" "))
}

/// Sessions, what was said in them, the ideas learned and the PDFs, for one query.
pub fn search(conn: &Connection, text: &str) -> DbResult<SearchHits> {
    let words: Vec<String> = fold(text).split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).map(str::to_owned).collect();
    let Some(q) = search_query(text) else { return Ok(SearchHits::default()) };
    let all = |hay: &str| {
        let hay = fold(hay);
        words.iter().all(|w| hay.contains(w.as_str()))
    };
    let mut hits = SearchHits::default();

    let mut stmt = conn.prepare_cached("SELECT id, title, goal FROM sessions WHERE deleted_at IS NULL ORDER BY updated_at DESC").map_err(err)?;
    let rows = stmt
        .query_map([], |r| Ok(SessionHit { id: r.get(0)?, title: r.get(1)?, goal: r.get(2)? }))
        .map_err(err)?;
    for r in rows {
        let r = r.map_err(err)?;
        if all(&format!("{} {}", r.title, r.goal)) {
            hits.sessions.push(r);
            if hits.sessions.len() == 5 {
                break;
            }
        }
    }

    let mut stmt = conn
        .prepare_cached(
            "SELECT m.id, m.session_id, s.title, m.role, snippet(msg_fts, 0, char(2), char(3), '…', 16)
             FROM msg_fts JOIN messages m ON m.id = msg_fts.msg_id JOIN sessions s ON s.id = m.session_id
             WHERE msg_fts MATCH ?1 AND s.deleted_at IS NULL
             ORDER BY bm25(msg_fts) LIMIT 6",
        )
        .map_err(err)?;
    hits.messages = stmt
        .query_map([&q], |r| Ok(MessageHit { id: r.get(0)?, session_id: r.get(1)?, session_title: r.get(2)?, role: r.get(3)?, snippet: r.get(4)? }))
        .map_err(err)?
        .collect::<Result<_, _>>()
        .map_err(err)?;

    let mut stmt = conn.prepare_cached("SELECT id, label, statement FROM nodes ORDER BY created_at DESC").map_err(err)?;
    let rows = stmt
        .query_map([], |r| Ok(IdeaHit { id: r.get(0)?, label: r.get(1)?, statement: r.get(2)? }))
        .map_err(err)?;
    for r in rows {
        let r = r.map_err(err)?;
        if all(&format!("{} {}", r.label, r.statement)) {
            hits.ideas.push(r);
            if hits.ideas.len() == 5 {
                break;
            }
        }
    }

    let mut stmt = conn
        .prepare_cached(
            "SELECT c.doc_id, d.title, c.page_start, snippet(doc_fts, 0, char(2), char(3), '…', 16)
             FROM doc_fts JOIN doc_chunks c ON c.id = doc_fts.rowid JOIN documents d ON d.id = c.doc_id
             WHERE doc_fts MATCH ?1
             ORDER BY bm25(doc_fts) LIMIT 5",
        )
        .map_err(err)?;
    hits.passages = stmt
        .query_map([&q], |r| Ok(PassageHit { doc_id: r.get(0)?, doc_title: r.get(1)?, page: r.get(2)?, snippet: r.get(3)? }))
        .map_err(err)?
        .collect::<Result<_, _>>()
        .map_err(err)?;
    Ok(hits)
}

// ---------- mock exams ----------

#[derive(Serialize, Deserialize, Clone)]
pub struct Exam {
    pub id: String,
    pub title: String,
    pub subject: Option<String>,
    pub questions: i64,
    pub correct: i64,
    pub seconds: i64,
    pub limit_s: Option<i64>,
    pub detail: Value,
    #[serde(default)]
    pub created_at: i64,
}

pub fn exam_add(conn: &Connection, e: &Exam) -> DbResult<Exam> {
    let mut e = e.clone();
    e.id = uuid::Uuid::new_v4().to_string();
    e.created_at = now_ms();
    conn.execute(
        "INSERT INTO exams(id, title, subject, questions, correct, seconds, limit_s, detail, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![e.id, e.title, e.subject, e.questions, e.correct, e.seconds, e.limit_s, e.detail.to_string(), e.created_at],
    )
    .map_err(err)?;
    Ok(e)
}

/// Rescores an exam after the learner marked a question as wrongly written.
pub fn exam_update(conn: &Connection, id: &str, questions: i64, correct: i64, detail: &Value) -> DbResult<()> {
    let n = conn
        .execute(
            "UPDATE exams SET questions = ?2, correct = ?3, detail = ?4 WHERE id = ?1",
            params![id, questions, correct, detail.to_string()],
        )
        .map_err(err)?;
    if n == 0 {
        return Err("Simulado não encontrado.".into());
    }
    Ok(())
}

/// Every mock exam taken, the newest first.
pub fn exams_list(conn: &Connection) -> DbResult<Vec<Exam>> {
    let mut stmt = conn
        .prepare_cached("SELECT id, title, subject, questions, correct, seconds, limit_s, detail, created_at FROM exams ORDER BY created_at DESC")
        .map_err(err)?;
    let rows = stmt
        .query_map([], |r| {
            let detail: String = r.get(7)?;
            Ok(Exam {
                id: r.get(0)?,
                title: r.get(1)?,
                subject: r.get(2)?,
                questions: r.get(3)?,
                correct: r.get(4)?,
                seconds: r.get(5)?,
                limit_s: r.get(6)?,
                detail: serde_json::from_str(&detail).unwrap_or(Value::Array(vec![])),
                created_at: r.get(8)?,
            })
        })
        .map_err(err)?;
    rows.collect::<Result<_, _>>().map_err(err)
}

// ---------- progress ----------

/// One review: when, how it went (1 to 4), and the recall FSRS predicted (None before it was kept).
#[derive(Serialize)]
pub struct ReviewPoint(pub i64, pub u8, pub Option<f64>);

/// One graded multiple-choice answer in a session: when, the confidence given, right or not.
#[derive(Serialize)]
pub struct AnswerPoint(pub i64, pub f64, pub bool);

#[derive(Serialize)]
pub struct SubjectStrength {
    /// None for the ideas of sessions filed under no subject.
    pub subject: Option<String>,
    pub ideas: i64,
    /// Average chance of recalling its ideas now.
    pub recall: f64,
    /// Ideas below 80% now.
    pub weak: i64,
}

#[derive(Serialize)]
pub struct Progress {
    pub reviews: Vec<ReviewPoint>,
    pub answers: Vec<AnswerPoint>,
    pub subjects: Vec<SubjectStrength>,
}

/// What the progress screen draws, from `since` on (reviews and answers), and the subjects as they are now.
pub fn progress(conn: &Connection, since: i64, now: i64) -> DbResult<Progress> {
    let reviews = {
        let mut stmt = conn.prepare_cached("SELECT at, rating, recall FROM review_log WHERE at >= ?1 ORDER BY at").map_err(err)?;
        let rows = stmt.query_map([since], |r| Ok(ReviewPoint(r.get(0)?, r.get(1)?, r.get(2)?))).map_err(err)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(err)?
    };
    let answers = {
        let mut stmt = conn
            .prepare_cached(
                "SELECT m.created_at, json_extract(m.body, '$.confidence'), json_extract(m.body, '$.choice.correct')
                 FROM messages m JOIN sessions s ON s.id = m.session_id
                 WHERE m.role = 'user' AND m.created_at >= ?1 AND s.deleted_at IS NULL
                   AND json_extract(m.body, '$.confidence') IS NOT NULL
                   AND json_type(m.body, '$.choice.correct') IN ('true', 'false')
                   AND coalesce(json_extract(m.body, '$.choice.survey'), 0) = 0
                 ORDER BY m.created_at",
            )
            .map_err(err)?;
        let rows = stmt
            .query_map([since], |r| Ok(AnswerPoint(r.get(0)?, r.get(1)?, r.get::<_, i64>(2)? != 0)))
            .map_err(err)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(err)?
    };
    // Each idea counts under every subject of the sessions that taught it, once.
    let subjects = {
        let mut stmt = conn
            .prepare_cached(
                &format!(
                    "SELECT DISTINCT r.node_id, s.subject, r.stability, r.last_review, {LAST_RATING} FROM reviews r
                     JOIN node_sessions ns ON ns.node_id = r.node_id
                     JOIN sessions s ON s.id = ns.session_id AND s.deleted_at IS NULL"
                ),
            )
            .map_err(err)?;
        let rows = stmt
            .query_map([], |r| {
                Ok((r.get::<_, Option<String>>(1)?, r.get::<_, f64>(2)?, r.get::<_, i64>(3)?, r.get::<_, Option<i64>>(4)?))
            })
            .map_err(err)?
            .collect::<Result<Vec<_>, _>>()
            .map_err(err)?;
        let mut by: Vec<SubjectStrength> = Vec::new();
        for (subject, stability, last, last_rating) in rows {
            let recall = held(fsrs::retrievability((now - last) as f64 / fsrs::DAY_MS as f64, stability), last_rating);
            let i = match by.iter().position(|s| s.subject == subject) {
                Some(i) => i,
                None => {
                    by.push(SubjectStrength { subject, ideas: 0, recall: 0.0, weak: 0 });
                    by.len() - 1
                }
            };
            let s = &mut by[i];
            s.ideas += 1;
            s.recall += recall;
            s.weak += (recall < 0.8) as i64;
        }
        for s in &mut by {
            s.recall /= s.ideas.max(1) as f64;
        }
        by.sort_by_key(|s| std::cmp::Reverse(s.ideas));
        by
    };
    Ok(Progress { reviews, answers, subjects })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn merging_an_idea_recorded_twice() {
        let mut conn = open(Path::new(":memory:")).unwrap();
        let a = session_create(&conn, "A", "g", "teach", vec![]).unwrap();
        let b = session_create(&conn, "B", "g", "teach", vec![]).unwrap();
        let node = |id: &str, grade| Node { id: id.into(), label: id.into(), statement: "s".into(), session_id: None, created_at: 0, grade: Some(grade) };
        let edge = |s: &str, d: &str| Edge { src: s.into(), dst: d.into() };
        graph_upsert(&mut conn, Some(&a.id), &[node("base", 3), node("cadeia", 4)], &[edge("base", "cadeia")]).unwrap();
        graph_upsert(&mut conn, Some(&b.id), &[node("regra-da-cadeia", 2), node("uso", 3)], &[edge("regra-da-cadeia", "uso"), edge("base", "regra-da-cadeia")]).unwrap();
        review_grade(&mut conn, "regra-da-cadeia", 1, now_ms()).unwrap();
        let due = |conn: &Connection, id: &str| conn.query_row("SELECT due FROM reviews WHERE node_id = ?1", [id], |r| r.get::<_, i64>(0)).unwrap();
        let first = due(&conn, "cadeia").min(due(&conn, "regra-da-cadeia"));
        conn.execute("INSERT INTO exams(id, title, questions, correct, seconds, detail, created_at) VALUES ('e', 't', 1, 0, 1, ?1, 0)",
            [r#"[{"node":"regra-da-cadeia","picked":0}]"#]).unwrap();

        node_merge(&mut conn, "cadeia", "regra-da-cadeia").unwrap();
        let g = graph_get(&conn).unwrap();
        assert!(g.nodes.iter().all(|n| n.id != "regra-da-cadeia"));
        let mut edges: Vec<_> = g.edges.iter().map(|e| format!("{}>{}", e.src, e.dst)).collect();
        edges.sort();
        assert_eq!(edges, ["base>cadeia", "cadeia>uso"]);
        let sessions: i64 = conn.query_row("SELECT COUNT(*) FROM node_sessions WHERE node_id = 'cadeia'", [], |r| r.get(0)).unwrap();
        assert_eq!(sessions, 2);
        // The memory due first stays; the miss and its log come along.
        assert_eq!(due(&conn, "cadeia"), first);
        let (reps, lapses): (i64, i64) = conn.query_row("SELECT reps, lapses FROM reviews WHERE node_id = 'cadeia'", [], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
        assert_eq!((reps, lapses), (1, 1));
        assert_eq!(review_card(&conn, "cadeia", now_ms()).unwrap().unwrap().recall, MISSED_RECALL);
        let detail: String = conn.query_row("SELECT detail FROM exams", [], |r| r.get(0)).unwrap();
        assert!(detail.contains(r#""node":"cadeia""#));
        assert!(node_merge(&mut conn, "cadeia", "regra-da-cadeia").is_err());

        node_update(&conn, "cadeia", " Regra da cadeia ", "(f∘g)' = f'(g)·g'").unwrap();
        let n = graph_get(&conn).unwrap().nodes.into_iter().find(|n| n.id == "cadeia").unwrap();
        assert_eq!((n.label.as_str(), n.statement.as_str()), ("Regra da cadeia", "(f∘g)' = f'(g)·g'"));
        assert!(node_update(&conn, "cadeia", "x", "  ").is_err());
    }

    #[test]
    fn a_missed_idea_is_not_counted_as_known() {
        let mut conn = open(Path::new(":memory:")).unwrap();
        let s = session_create(&conn, "A", "g", "teach", vec![]).unwrap();
        let node = Node { id: "n".into(), label: "n".into(), statement: "s".into(), session_id: None, created_at: 0, grade: Some(4) };
        graph_upsert(&mut conn, Some(&s.id), &[node], &[]).unwrap();
        let now = now_ms();
        review_grade(&mut conn, "n", 1, now).unwrap();
        let p = progress(&conn, 0, now).unwrap();
        assert_eq!((p.subjects[0].recall, p.subjects[0].weak), (MISSED_RECALL, 1));
        assert_eq!(graph_recall(&conn, now).unwrap()[0].1, MISSED_RECALL);
        // Right again: the curve is trusted again.
        review_grade(&mut conn, "n", 3, now + 1).unwrap();
        assert!(graph_recall(&conn, now + 1).unwrap()[0].1 > 0.9);
    }

    #[test]
    fn reviews_come_back_before_the_exam() {
        let mut conn = open(Path::new(":memory:")).unwrap();
        let s = session_create(&conn, "Cálculo", "g", "teach", vec![]).unwrap();
        let node = |id: &str| Node { id: id.into(), label: id.into(), statement: "s".into(), session_id: None, created_at: 0, grade: Some(4) };
        graph_upsert(&mut conn, Some(&s.id), &[node("antes")], &[]).unwrap();
        let due = |conn: &Connection, id: &str| conn.query_row("SELECT due FROM reviews WHERE node_id = ?1", [id], |r| r.get::<_, i64>(0)).unwrap();
        // Learned firmly: about two weeks away. An exam in five days pulls it to the day before.
        let exam = now_ms() + 5 * fsrs::DAY_MS;
        assert!(due(&conn, "antes") > exam);
        session_set_exam(&conn, &s.id, Some(exam)).unwrap();
        assert_eq!(due(&conn, "antes"), exam - fsrs::DAY_MS);
        assert_eq!(session_get(&conn, &s.id).unwrap().unwrap().exam_at, Some(exam));
        // Ideas learned after the date is set, and reviews graded, land before it too.
        graph_upsert(&mut conn, Some(&s.id), &[node("depois")], &[]).unwrap();
        assert_eq!(due(&conn, "depois"), exam - fsrs::DAY_MS);
        review_grade(&mut conn, "depois", 4, now_ms()).unwrap();
        assert_eq!(due(&conn, "depois"), exam - fsrs::DAY_MS);
        // The prediction is kept with each review.
        let recall: Option<f64> = conn.query_row("SELECT recall FROM review_log", [], |r| r.get(0)).unwrap();
        assert!(recall.unwrap() > 0.9);
        let p = progress(&conn, 0, now_ms()).unwrap();
        assert_eq!((p.reviews.len(), p.subjects[0].ideas), (1, 2));
        // An exam tomorrow moves nothing: there's no day before it left.
        session_set_exam(&conn, &s.id, Some(now_ms() + fsrs::DAY_MS)).unwrap();
        graph_upsert(&mut conn, Some(&s.id), &[node("amanha")], &[]).unwrap();
        assert!(due(&conn, "amanha") > now_ms() + 2 * fsrs::DAY_MS);
    }

    #[test]
    fn a_mistake_is_counted_reopened_and_closed() {
        let mut conn = open(Path::new(":memory:")).unwrap();
        let seen = |id: &str| MistakeInput { id: id.into(), label: "Divide antes de elevar".into(), detail: "d".into(), node_id: Some("pot".into()), fixed: false };
        let fixed = |id: &str| MistakeInput { id: id.into(), label: String::new(), detail: String::new(), node_id: None, fixed: true };
        mistakes_upsert(&mut conn, None, &[seen("div-antes")]).unwrap();
        mistakes_upsert(&mut conn, None, &[seen("div-antes")]).unwrap();
        let m = &mistakes_list(&conn).unwrap()[0];
        assert_eq!((m.seen, m.fixed_at, m.node_id.as_deref()), (2, None, Some("pot")));
        // Closing one that isn't there adds nothing; closing it marks it overcome.
        mistakes_upsert(&mut conn, None, &[fixed("nunca-visto"), fixed("div-antes")]).unwrap();
        let all = mistakes_list(&conn).unwrap();
        assert_eq!(all.len(), 1);
        assert!(all[0].fixed_at.is_some());
        // Seen again: open once more.
        mistakes_upsert(&mut conn, None, &[seen("div-antes")]).unwrap();
        assert_eq!(mistakes_list(&conn).unwrap()[0].fixed_at, None);
    }

    #[test]
    fn a_mistake_goes_with_the_last_session_it_was_seen_in() {
        let mut conn = open(Path::new(":memory:")).unwrap();
        let a = session_create(&conn, "A", "g", "teach", vec![]).unwrap();
        let b = session_create(&conn, "B", "g", "teach", vec![]).unwrap();
        let seen = |id: &str| MistakeInput { id: id.into(), label: id.into(), detail: String::new(), node_id: None, fixed: false };
        mistakes_upsert(&mut conn, Some(&a.id), &[seen("nos-dois"), seen("so-em-a")]).unwrap();
        mistakes_upsert(&mut conn, Some(&b.id), &[seen("nos-dois")]).unwrap();
        let ids = |conn: &Connection| mistakes_list(conn).unwrap().into_iter().map(|m| m.id).collect::<Vec<_>>();
        // In the trash it's out of sight, and undoing brings it back.
        session_trash(&conn, &a.id).unwrap();
        assert_eq!(ids(&conn), ["nos-dois"]);
        session_restore(&conn, &a.id).unwrap();
        assert_eq!(ids(&conn).len(), 2);
        session_delete(&mut conn, &a.id).unwrap();
        assert_eq!(ids(&conn), ["nos-dois"]);
        session_trash(&conn, &b.id).unwrap();
        sessions_purge(&mut conn).unwrap();
        let left: i64 = conn.query_row("SELECT COUNT(*) FROM mistakes", [], |r| r.get(0)).unwrap();
        assert_eq!(left, 0);
    }

    #[test]
    fn mistakes_left_by_deleted_sessions_go_when_the_app_updates() {
        let conn = open(Path::new(":memory:")).unwrap();
        let s = session_create(&conn, "A", "g", "teach", vec![]).unwrap();
        conn.execute_batch(&format!(
            "INSERT INTO mistakes(id, label, detail, session_id, created_at, last_seen)
               VALUES ('fica', 'l', 'd', '{}', 0, 0), ('sobra', 'l', 'd', 'apagada', 0, 0);
             DELETE FROM kv WHERE key = 'migrated.mistake_sessions';",
            s.id
        ))
        .unwrap();
        migrate(&conn).unwrap();
        let all = mistakes_list(&conn).unwrap();
        assert_eq!(all.iter().map(|m| m.id.as_str()).collect::<Vec<_>>(), ["fica"]);
    }

    #[test]
    fn an_idea_knows_where_it_was_taught_and_how_well_it_is_held() {
        let mut conn = open(Path::new(":memory:")).unwrap();
        let s = session_create(&conn, "Cadeia", "g", "teach", vec![]).unwrap();
        message_add(&conn, &s.id, "assistant", &serde_json::json!({ "text": "Intro sem bloco" })).unwrap();
        let taught = message_add(&conn, &s.id, "assistant", &serde_json::json!({
            "text": "A derivada de f(g(x)) é f'(g(x))g'(x).\n```kx-learned\n{\"nodes\":[{\"id\":\"chain-rule\"}]}\n```"
        })).unwrap();
        let node = Node { id: "chain-rule".into(), label: "Regra da cadeia".into(), statement: "s".into(), session_id: None, created_at: 0, grade: None };
        graph_upsert(&mut conn, Some(&s.id), &[node], &[]).unwrap();

        let d = node_detail(&conn, "chain-rule", now_ms()).unwrap();
        assert_eq!(d.origin, Some((s.id.clone(), taught.id)));
        assert_eq!(d.sessions.len(), 1);
        let card = d.card.unwrap();
        assert!(card.recall > 0.9, "just learned: {}", card.recall);
        // A month later, untouched, it has faded.
        let later = graph_recall(&conn, now_ms() + 30 * fsrs::DAY_MS).unwrap();
        assert!(later[0].1 < card.recall);
        assert!(node_detail(&conn, "missing", now_ms()).unwrap().card.is_none());
    }

    #[test]
    fn study_days_make_a_streak() {
        let conn = open(Path::new(":memory:")).unwrap();
        let s = session_create(&conn, "A", "g", "teach", vec![]).unwrap();
        // UTC times; the learner is at UTC−3 (JavaScript says +180).
        let at = |d: &str, h: i64| (day_number(d).unwrap() * 86_400 + h * 3600) * 1000;
        let msg = |t: i64| conn.execute("INSERT INTO messages VALUES (?1, ?2, 'user', '{\"text\":\"oi\"}', ?3)", params![uuid::Uuid::new_v4().to_string(), s.id, t]).unwrap();
        let review = |t: i64| conn.execute("INSERT INTO review_log(node_id, rating, at) VALUES ('n', 3, ?1)", [t]).unwrap();
        msg(at("2026-10-20", 15));
        msg(at("2026-10-21", 15));
        msg(at("2026-10-22", 15));
        review(at("2026-10-26", 15));
        // 01:00 UTC on the 28th is still the 27th in Brasília.
        msg(at("2026-10-28", 1));
        review(at("2026-10-28", 15));
        conn.execute("INSERT INTO messages VALUES ('h', ?1, 'user', '{\"hidden\":true}', ?2)", params![s.id, at("2026-10-25", 15)]).unwrap();

        let a = activity(&conn, 180, "2026-10-28", "2026-10-01").unwrap();
        assert_eq!(a.days.iter().map(|d| d.day.as_str()).collect::<Vec<_>>(), ["2026-10-20", "2026-10-21", "2026-10-22", "2026-10-26", "2026-10-27", "2026-10-28"]);
        assert_eq!((a.streak, a.best, a.today), (3, 3, true));
        // The next morning, before studying, the streak still stands.
        let b = activity(&conn, 180, "2026-10-29", "2026-10-01").unwrap();
        assert_eq!((b.streak, b.today), (3, false));
        // A day skipped breaks it.
        assert_eq!(activity(&conn, 180, "2026-10-30", "2026-10-01").unwrap().streak, 0);
        assert_eq!(activity(&conn, 180, "2026-10-30", "2026-10-27").unwrap().days.len(), 2);
    }

    #[test]
    fn search_finds_sessions_messages_ideas_and_pages() {
        let mut conn = open(Path::new(":memory:")).unwrap();
        let a = session_create(&conn, "Regra da cadeia", "derivadas", "teach", vec![]).unwrap();
        message_add(&conn, &a.id, "user", &serde_json::json!({ "text": "Não entendi a função composta" })).unwrap();
        message_add(&conn, &a.id, "user", &serde_json::json!({ "text": "composta escondida", "hidden": true })).unwrap();
        let q = "Veja:\n```kx-question\n{\"kind\":\"choice\",\"prompt\":\"Qual é a derivada externa?\",\"options\":[\"cosseno\",\"seno\"],\"answer\":0}\n```";
        let said = message_add(&conn, &a.id, "assistant", &serde_json::json!({ "text": q })).unwrap();
        let node = Node { id: "n".into(), label: "Função composta".into(), statement: "f(g(x))".into(), session_id: None, created_at: 0, grade: None };
        graph_upsert(&mut conn, Some(&a.id), &[node], &[]).unwrap();
        let pages = vec!["A função composta aparece aqui.".to_string()];
        let doc = Document { id: "d".into(), title: "Cálculo".into(), file_name: "c.pdf".into(), pages: 1, chars: 0, outline: Value::Array(vec![]), created_at: 0 };
        doc_create(&mut conn, &doc, &pages, &crate::docs::chunk_pages(&pages)).unwrap();

        // Accents, case and a word still being typed.
        let hits = search(&conn, "funcao compo").unwrap();
        assert_eq!(hits.messages.len(), 1, "the hidden turn stays out");
        assert!(hits.messages[0].snippet.contains('\u{2}'));
        assert_eq!(hits.ideas.len(), 1);
        assert_eq!(hits.passages[0].page, 1);
        assert_eq!(search(&conn, "cadeia").unwrap().sessions.len(), 1);
        // A question's prompt and options are searchable; the block's JSON isn't.
        assert_eq!(search(&conn, "cosseno").unwrap().messages[0].id, said.id);
        assert!(search(&conn, "kind choice").unwrap().messages.is_empty());
        // Gone with its session.
        session_delete(&mut conn, &a.id).unwrap();
        assert!(search(&conn, "composta").unwrap().messages.is_empty());
        assert!(search(&conn, "\" OR 1").unwrap().sessions.is_empty());
    }

    #[test]
    fn documents_are_searchable_and_delete_cleanly() {
        let mut conn = open(Path::new(":memory:")).unwrap();
        let doc = Document {
            id: "d1".into(),
            title: "Álgebra".into(),
            file_name: "a.pdf".into(),
            pages: 2,
            chars: 0,
            outline: Value::Array(vec![]),
            created_at: 0,
        };
        let pages = vec!["Vetores têm direção.".to_string(), "O produto escalar mede projeção.".to_string()];
        let chunks = crate::docs::chunk_pages(&pages);
        doc_create(&mut conn, &doc, &pages, &chunks).unwrap();
        // Accents fold: "vetores" finds "Vetores", "producao" style queries match "produto".
        let hits = doc_search(&conn, "d1", "\"produto\" OR \"direcao\"", 5).unwrap();
        assert!(!hits.is_empty());
        assert_eq!(doc_pages(&conn, "d1", 2, 2).unwrap()[0].text, pages[1]);
        doc_delete(&conn, "d1").unwrap();
        let left: i64 = conn.query_row("SELECT COUNT(*) FROM doc_fts WHERE doc_fts MATCH 'produto'", [], |r| r.get(0)).unwrap();
        assert_eq!(left, 0);
    }

    #[test]
    fn deleting_a_session_drops_only_the_nodes_it_alone_taught() {
        let mut conn = open(Path::new(":memory:")).unwrap();
        let a = session_create(&conn, "A", "g", "teach", vec![]).unwrap();
        let b = session_create(&conn, "B", "g", "teach", vec![]).unwrap();
        let node = |id: &str| Node { id: id.into(), label: id.into(), statement: id.into(), session_id: None, created_at: 0, grade: None };
        let edge = |s: &str, d: &str| Edge { src: s.into(), dst: d.into() };
        graph_upsert(&mut conn, Some(&a.id), &[node("shared"), node("only-a")], &[edge("shared", "only-a")]).unwrap();
        graph_upsert(&mut conn, Some(&b.id), &[node("shared"), node("only-b")], &[edge("shared", "only-b")]).unwrap();

        session_delete(&mut conn, &a.id).unwrap();
        let g = graph_get(&conn).unwrap();
        let mut ids: Vec<_> = g.nodes.iter().map(|n| n.id.as_str()).collect();
        ids.sort();
        assert_eq!(ids, ["only-b", "shared"]);
        assert!(g.edges.iter().all(|e| e.dst != "only-a"));
        assert_eq!(g.edges.len(), 1);

        session_delete(&mut conn, &b.id).unwrap();
        let g = graph_get(&conn).unwrap();
        assert!(g.nodes.is_empty() && g.edges.is_empty());
    }

    #[test]
    fn trashed_sessions_hide_until_restored_or_purged() {
        let mut conn = open(Path::new(":memory:")).unwrap();
        let a = session_create(&conn, "A", "g", "teach", vec![]).unwrap();
        message_add(&conn, &a.id, "user", &serde_json::json!({"text": "oi"})).unwrap();
        session_trash(&conn, &a.id).unwrap();
        assert!(sessions_list(&conn).unwrap().is_empty());
        session_restore(&conn, &a.id).unwrap();
        assert_eq!(sessions_list(&conn).unwrap()[0].message_count, 1, "restore keeps the messages");
        session_trash(&conn, &a.id).unwrap();
        sessions_purge(&mut conn).unwrap();
        assert!(session_get(&conn, &a.id).unwrap().is_none());
    }

    #[test]
    fn usage_stats_count_the_cache() {
        let conn = open(Path::new(":memory:")).unwrap();
        let row = |read, write, saved| UsageRow {
            session_id: None,
            model: "m",
            input: 1000,
            output: 10,
            cache_read: read,
            cache_write: write,
            cost: 0.01,
            saved,
        };
        usage_add(&conn, &row(0, 800, -0.002)).unwrap();
        usage_add(&conn, &row(800, 0, 0.0072)).unwrap();
        let s = usage_stats(&conn).unwrap();
        assert!(s.since.is_some());
        assert_eq!((s.prompt, s.cache_read, s.cache_write, s.calls), (2000, 800, 800, 2));
        assert!((s.saved - 0.0052).abs() < 1e-9 && (s.total_cost - 0.02).abs() < 1e-9);
    }

    #[test]
    fn learned_nodes_are_scheduled_and_reviews_move_them() {
        let mut conn = open(Path::new(":memory:")).unwrap();
        let s = session_create(&conn, "A", "g", "teach", vec![]).unwrap();
        let node = Node { id: "n".into(), label: "n".into(), statement: "n".into(), session_id: None, created_at: 0, grade: None };
        graph_upsert(&mut conn, Some(&s.id), &[node], &[]).unwrap();
        let now = now_ms();
        assert!(reviews_due(&conn, now, now, 10).unwrap().is_empty(), "not due right after being taught");
        let later = now + 30 * fsrs::DAY_MS;
        let cards = reviews_due(&conn, later, later, 10).unwrap();
        assert_eq!(cards.len(), 1);
        assert!(cards[0].intervals[0] < cards[0].intervals[3]);
        let due = review_grade(&mut conn, "n", 3, later).unwrap();
        assert!(due > later + fsrs::DAY_MS);
        let st = review_stats(&conn, later, later - 1).unwrap();
        assert_eq!((st.due, st.done_today, st.total), (0, 1, 1));
        // Deleting the session removes the node and its schedule.
        session_delete(&mut conn, &s.id).unwrap();
        assert_eq!(review_stats(&conn, later, 0).unwrap().total, 0);
    }

    #[test]
    fn how_firmly_it_was_learned_sets_the_first_review() {
        let mut conn = open(Path::new(":memory:")).unwrap();
        let s = session_create(&conn, "A", "g", "teach", vec![]).unwrap();
        let node = |id: &str, grade: Option<u8>| Node { id: id.into(), label: id.into(), statement: id.into(), session_id: None, created_at: 0, grade };
        graph_upsert(&mut conn, Some(&s.id), &[node("shaky", Some(2)), node("said", None), node("solid", Some(4)), node("odd", Some(9))], &[]).unwrap();
        let now = now_ms();
        let due_by = |days: i64| -> Vec<String> {
            let at = now + days * fsrs::DAY_MS + 60_000;
            let mut ids: Vec<String> = reviews_due(&conn, at, at, 10).unwrap().into_iter().map(|c| c.node.id).collect();
            ids.sort();
            ids
        };
        assert_eq!(due_by(1), ["shaky"]);
        // Not said, or out of range: as before, a 3.
        assert_eq!(due_by(3), ["odd", "said", "shaky"]);
        assert_eq!(due_by(15).len(), 3);
        assert_eq!(due_by(16).len(), 4);
    }
}
