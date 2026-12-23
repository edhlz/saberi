//! Backups: everything studied (the database and the imported PDFs) in one `.saberi` file, a zip
//! holding `saberi.db`, `docs/<id>.pdf` and `manifest.json`. API keys never go in: a copy is
//! meant to be carried around, to a pen drive or a synced folder, and the keys stay on this
//! computer. Restoring puts back the copy's database and PDFs and keeps this computer's keys.
//!
//! Besides the copies the learner saves, one is made a day as the app opens, the last `KEEP` kept
//! in `<data>/copias`, and one before every restore: they undo a mistake, not the loss of the
//! computer.

use crate::db;
use rusqlite::Connection;
use serde::Serialize;
use serde_json::Value;
use std::fs::File;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

pub type Result<T> = std::result::Result<T, String>;

/// The extension, and the folder of automatic copies inside the data folder.
pub const EXT: &str = "saberi";
pub const AUTO_DIR: &str = "copias";
/// Automatic copies kept.
pub const KEEP: usize = 7;
/// A new automatic copy once the newest is this old.
const DAILY_MS: i64 = 20 * 3600 * 1000;
/// A copy's database or one PDF, at most (a zip bomb stops here).
const MAX_ENTRY: u64 = 4 * 1024 * 1024 * 1024;

const DB_NAME: &str = "saberi.db";
const MANIFEST: &str = "manifest.json";

/// What a copy holds, written into it and read back before restoring.
#[derive(Serialize, serde::Deserialize, Clone, Default)]
pub struct Manifest {
    pub app: String,
    pub version: String,
    pub created_at: i64,
    pub sessions: i64,
    pub ideas: i64,
    pub docs: i64,
}

/// An automatic copy, as the list shows it.
#[derive(Serialize)]
pub struct Snapshot {
    pub name: String,
    pub created_at: i64,
    pub bytes: u64,
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

fn count(conn: &Connection, sql: &str) -> i64 {
    conn.query_row(sql, [], |r| r.get(0)).unwrap_or(0)
}

fn manifest_of(conn: &Connection, version: &str) -> Manifest {
    Manifest {
        app: "saberi".into(),
        version: version.into(),
        created_at: db::now_ms(),
        sessions: count(conn, "SELECT COUNT(*) FROM sessions WHERE deleted_at IS NULL"),
        ideas: count(conn, "SELECT COUNT(*) FROM nodes"),
        docs: count(conn, "SELECT COUNT(*) FROM documents"),
    }
}

/// Every provider's key emptied, in the settings stored in `conn`.
fn strip_keys(conn: &Connection) -> Result<()> {
    let Some(raw) = db::kv_get(conn, "settings")? else { return Ok(()) };
    let mut v: Value = serde_json::from_str(&raw).map_err(err)?;
    if let Some(ps) = v.get_mut("providers").and_then(Value::as_array_mut) {
        for p in ps {
            p["api_key"] = Value::String(String::new());
        }
    }
    db::kv_set(conn, "settings", &v.to_string())
}

/// The keys of `from`'s providers put into the restored settings in `conn`, by provider id.
fn keep_keys(conn: &Connection, from: &Value) -> Result<()> {
    let Some(raw) = db::kv_get(conn, "settings")? else { return Ok(()) };
    let mut v: Value = serde_json::from_str(&raw).map_err(err)?;
    let mine = from.get("providers").and_then(Value::as_array).cloned().unwrap_or_default();
    if let Some(ps) = v.get_mut("providers").and_then(Value::as_array_mut) {
        for p in ps {
            if let Some(m) = mine.iter().find(|m| m["id"] == p["id"]) {
                p["api_key"] = m["api_key"].clone();
            }
        }
    }
    db::kv_set(conn, "settings", &v.to_string())
}

/// A file removed when this goes.
pub struct Gone(PathBuf);
impl Gone {
    pub fn new(p: PathBuf) -> Self {
        Gone(p)
    }
}
impl Drop for Gone {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

/// The database's part of a copy, taken while holding it: a consistent copy of it beside `dest`,
/// and the PDFs it lists.
pub struct Taken {
    db: Gone,
    ids: Vec<String>,
}

pub fn take(conn: &Connection, dest: &Path) -> Result<Taken> {
    let parent = dest.parent().ok_or("Escolha uma pasta para a cópia.")?;
    let db = Gone(parent.join(format!(".saberi-{}.db", uuid::Uuid::new_v4())));
    conn.execute("VACUUM INTO ?1", [db.0.to_string_lossy()]).map_err(|e| format!("Não consegui copiar o banco: {e}"))?;
    let ids: Vec<String> = {
        let mut st = conn.prepare("SELECT id FROM documents").map_err(err)?;
        st.query_map([], |r| r.get(0)).map_err(err)?.filter_map(|r| r.ok()).collect()
    };
    Ok(Taken { db, ids })
}

/// Writes a copy of `conn`'s database and the PDFs in `docs_dir` to `dest`.
pub fn write(conn: &Connection, docs_dir: &Path, dest: &Path, version: &str) -> Result<Manifest> {
    pack(take(conn, dest)?, docs_dir, dest, version)
}

/// Packs what `take` took, without the keys, with the PDFs, into `dest`, through a file beside
/// it, so a copy cut short never takes the name.
pub fn pack(taken: Taken, docs_dir: &Path, dest: &Path, version: &str) -> Result<Manifest> {
    let Taken { db, ids } = taken;
    let tmp_db = &db.0;
    let parent = dest.parent().ok_or("Escolha uma pasta para a cópia.")?;
    let tmp_zip = Gone(parent.join(format!(".saberi-{}.part", uuid::Uuid::new_v4())));
    let tmp_zip = &tmp_zip.0;
    let manifest = {
        let copy = Connection::open(tmp_db).map_err(err)?;
        strip_keys(&copy)?;
        copy.execute_batch("VACUUM").map_err(err)?;
        manifest_of(&copy, version)
    };

    let mut zip = zip::ZipWriter::new(File::create(tmp_zip).map_err(|e| format!("Não consegui gravar a cópia: {e}"))?);
    let packed = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated).large_file(true);
    // PDFs are compressed already.
    let stored = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored).large_file(true);
    zip.start_file(MANIFEST, packed).map_err(err)?;
    zip.write_all(serde_json::to_string_pretty(&manifest).map_err(err)?.as_bytes()).map_err(err)?;
    zip.start_file(DB_NAME, packed).map_err(err)?;
    std::io::copy(&mut File::open(tmp_db).map_err(err)?, &mut zip).map_err(err)?;
    for id in ids {
        let Ok(mut f) = File::open(docs_dir.join(format!("{id}.pdf"))) else { continue };
        zip.start_file(format!("docs/{id}.pdf"), stored).map_err(err)?;
        std::io::copy(&mut f, &mut zip).map_err(err)?;
    }
    zip.finish().map_err(err)?.sync_all().map_err(err)?;
    std::fs::rename(tmp_zip, dest).map_err(|e| format!("Não consegui gravar a cópia: {e}"))?;
    Ok(manifest)
}

/// What the copy at `path` holds, after checking it is one: a manifest, and a database that
/// opens whole and has the app's tables.
pub fn inspect(path: &Path) -> Result<Manifest> {
    let not_one = "Este arquivo não é uma cópia do Saberi.";
    let mut zip = zip::ZipArchive::new(File::open(path).map_err(|e| format!("Não consegui abrir o arquivo: {e}"))?).map_err(|_| not_one)?;
    let mut raw = String::new();
    zip.by_name(MANIFEST).map_err(|_| not_one)?.take(64 * 1024).read_to_string(&mut raw).map_err(|_| not_one)?;
    let m: Manifest = serde_json::from_str(&raw).map_err(|_| not_one)?;
    if m.app != "saberi" {
        return Err(not_one.into());
    }
    zip.by_name(DB_NAME).map_err(|_| not_one)?;
    Ok(m)
}

/// Extracts the copy's database to `out` and checks it.
fn extract_db(zip: &mut zip::ZipArchive<File>, out: &Path) -> Result<()> {
    let mut entry = zip.by_name(DB_NAME).map_err(|_| "A cópia não tem o banco.")?;
    let mut f = File::create(out).map_err(err)?;
    let n = std::io::copy(&mut (&mut entry).take(MAX_ENTRY + 1), &mut f).map_err(err)?;
    if n > MAX_ENTRY {
        return Err("A cópia é grande demais.".into());
    }
    drop(f);
    let c = Connection::open(out).map_err(err)?;
    let ok: String = c.query_row("PRAGMA integrity_check", [], |r| r.get(0)).map_err(|_| "O banco da cópia está danificado.")?;
    let tables = count(&c, "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name IN ('sessions', 'messages', 'nodes', 'kv')");
    if ok != "ok" || tables < 4 {
        return Err("O banco da cópia está danificado.".into());
    }
    Ok(())
}

/// Puts the copy at `path` in place of the database at `db_path` (whose connection `conn` is) and
/// the PDFs in `docs_dir`, keeping this computer's keys. The caller makes a copy of what is there
/// first. On success `conn` is the restored database, opened (and migrated) again.
pub fn restore(conn: &mut Connection, db_path: &Path, docs_dir: &Path, path: &Path) -> Result<Manifest> {
    let manifest = inspect(path)?;
    let mut zip = zip::ZipArchive::new(File::open(path).map_err(err)?).map_err(err)?;
    let dir = db_path.parent().ok_or("pasta de dados")?;
    let staged = dir.join(format!(".restaurando-{}.db", uuid::Uuid::new_v4()));
    let cleanup = |p: &Path| {
        for ext in ["", "-wal", "-shm"] {
            let _ = std::fs::remove_file(format!("{}{ext}", p.display()));
        }
    };
    if let Err(e) = extract_db(&mut zip, &staged) {
        cleanup(&staged);
        return Err(e);
    }
    let keys: Value = db::kv_get(conn, "settings")?.and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(Value::Null);

    // The PDFs, each to a file beside its place, then moved in once all are out.
    let mut pdfs: Vec<(PathBuf, PathBuf)> = Vec::new();
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(err)?;
        let Ok(full) = entry.name().map(|n| n.into_owned()) else { continue };
        let Some(name) = full.strip_prefix("docs/").and_then(|n| n.strip_suffix(".pdf")).map(str::to_string) else { continue };
        if uuid::Uuid::parse_str(&name).is_err() {
            continue;
        }
        let part = docs_dir.join(format!(".{name}.pdf.part"));
        let mut f = File::create(&part).map_err(err)?;
        let n = std::io::copy(&mut (&mut entry).take(MAX_ENTRY + 1), &mut f).map_err(err)?;
        pdfs.push((part.clone(), docs_dir.join(format!("{name}.pdf"))));
        if n > MAX_ENTRY {
            for (p, _) in &pdfs {
                let _ = std::fs::remove_file(p);
            }
            cleanup(&staged);
            return Err("A cópia é grande demais.".into());
        }
    }

    // The database: this connection closed, the copy moved in, opened again.
    let old = std::mem::replace(conn, Connection::open_in_memory().map_err(err)?);
    drop(old);
    cleanup(db_path);
    if let Err(e) = std::fs::rename(&staged, db_path) {
        // The file is gone only if the rename half-happened; the copy made before is the way back.
        *conn = db::open(db_path)?;
        return Err(format!("Não consegui trocar o banco: {e}"));
    }
    *conn = db::open(db_path)?;
    keep_keys(conn, &keys)?;

    // The PDFs: the copy's in place, any other removed.
    let kept: Vec<PathBuf> = pdfs.iter().map(|(_, to)| to.clone()).collect();
    for (from, to) in pdfs {
        let _ = std::fs::rename(from, to);
    }
    if let Ok(rd) = std::fs::read_dir(docs_dir) {
        for e in rd.flatten() {
            let p = e.path();
            if p.extension().is_some_and(|x| x == "pdf") && !kept.contains(&p) {
                let _ = std::fs::remove_file(p);
            }
        }
    }
    Ok(manifest)
}

// ---------- automatic copies ----------

/// "2026-12-19", the day of `ms` in UTC.
pub fn day(ms: i64) -> String {
    stamp(ms)[..10].to_string()
}

/// A sortable UTC stamp names an automatic copy; the list shows its time on the learner's clock.
fn stamp(ms: i64) -> String {
    let secs = ms / 1000;
    let days = secs.div_euclid(86400);
    let (h, m) = ((secs.rem_euclid(86400)) / 3600, (secs.rem_euclid(3600)) / 60);
    // Civil date from days since 1970 (Howard Hinnant's algorithm).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let mo = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(mo <= 2);
    format!("{y:04}-{mo:02}-{d:02} {h:02}{m:02}")
}

/// The automatic copies, newest first.
pub fn list(auto_dir: &Path) -> Vec<Snapshot> {
    let mut out: Vec<Snapshot> = std::fs::read_dir(auto_dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            if !name.ends_with(&format!(".{EXT}")) || name.starts_with('.') {
                return None;
            }
            let meta = e.metadata().ok()?;
            let created_at = meta.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as i64;
            Some(Snapshot { name, created_at, bytes: meta.len() })
        })
        .collect();
    out.sort_by_key(|s| std::cmp::Reverse(s.created_at));
    out
}

/// The automatic copy named `name`, refusing anything that isn't one of them.
pub fn snapshot_path(auto_dir: &Path, name: &str) -> Result<PathBuf> {
    if name.contains(['/', '\\']) || name.starts_with('.') || !name.ends_with(&format!(".{EXT}")) {
        return Err("Cópia desconhecida.".into());
    }
    let p = auto_dir.join(name);
    if p.is_file() { Ok(p) } else { Err("Essa cópia não existe mais.".into()) }
}

/// Where the next automatic copy goes (`why` in its name: "" for the daily one).
pub fn snapshot_dest(auto_dir: &Path, why: &str) -> Result<PathBuf> {
    std::fs::create_dir_all(auto_dir).map_err(err)?;
    let mut name = format!("Saberi {}", stamp(db::now_ms()));
    if !why.is_empty() {
        name = format!("{name} {why}");
    }
    let mut dest = auto_dir.join(format!("{name}.{EXT}"));
    for n in 2.. {
        if !dest.exists() {
            break;
        }
        dest = auto_dir.join(format!("{name} ({n}).{EXT}"));
    }
    Ok(dest)
}

/// Keeps the last `KEEP` automatic copies.
pub fn prune(auto_dir: &Path) {
    for old in list(auto_dir).into_iter().skip(KEEP) {
        let _ = std::fs::remove_file(auto_dir.join(old.name));
    }
}

/// Makes an automatic copy and keeps the last `KEEP`.
pub fn snapshot(conn: &Connection, docs_dir: &Path, auto_dir: &Path, version: &str, why: &str) -> Result<PathBuf> {
    let dest = snapshot_dest(auto_dir, why)?;
    write(conn, docs_dir, &dest, version)?;
    prune(auto_dir);
    Ok(dest)
}

/// Whether the daily copy is due: the newest is old enough and there is anything to keep.
pub fn daily_due(conn: &Connection, auto_dir: &Path) -> bool {
    !list(auto_dir).first().is_some_and(|s| db::now_ms() - s.created_at < DAILY_MS)
        && (count(conn, "SELECT COUNT(*) FROM messages") > 0 || count(conn, "SELECT COUNT(*) FROM nodes") > 0)
}

/// What a copy would weigh about now: the database and the PDFs.
pub fn size_now(db_path: &Path, docs_dir: &Path) -> u64 {
    let f = |p: PathBuf| std::fs::metadata(p).map(|m| m.len()).unwrap_or(0);
    let pdfs: u64 = std::fs::read_dir(docs_dir).into_iter().flatten().flatten().map(|e| e.metadata().map(|m| m.len()).unwrap_or(0)).sum();
    f(db_path.to_path_buf()) + f(PathBuf::from(format!("{}-wal", db_path.display()))) + pdfs
}

#[cfg(test)]
mod tests {
    use super::*;

    fn data(dir: &Path) -> (Connection, PathBuf, PathBuf) {
        let db_path = dir.join(DB_NAME);
        let docs = dir.join("docs");
        std::fs::create_dir_all(&docs).unwrap();
        let conn = db::open(&db_path).unwrap();
        (conn, db_path, docs)
    }

    fn settings(key: &str) -> String {
        serde_json::json!({ "providers": [{ "id": "anthropic", "kind": "anthropic", "name": "A", "base_url": "x", "api_key": key }] }).to_string()
    }

    #[test]
    fn a_copy_goes_back_whole_without_keys() {
        let root = std::env::temp_dir().join(format!("saberi-copia-{}", uuid::Uuid::new_v4()));
        let (here, there) = (root.join("aqui"), root.join("outro"));
        std::fs::create_dir_all(&here).unwrap();
        std::fs::create_dir_all(&there).unwrap();

        // Here: a setting with a key, an idea, a PDF.
        let (conn, _, docs) = data(&here);
        db::kv_set(&conn, "settings", &settings("sk-segredo")).unwrap();
        conn.execute("INSERT INTO kv(key, value) VALUES ('marca', 'daqui')", []).unwrap();
        let id = uuid::Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO documents(id, title, file_name, pages, chars, outline, created_at) VALUES (?1, 'Apostila', 'a.pdf', 1, 1, '[]', 0)",
            [&id],
        )
        .unwrap();
        std::fs::write(docs.join(format!("{id}.pdf")), b"%PDF-1.4 apostila").unwrap();
        let file = root.join("copia.saberi");
        let m = write(&conn, &docs, &file, "0.1.1").unwrap();
        assert_eq!((m.docs, m.app.as_str()), (1, "saberi"));

        // No key inside the copy.
        let mut zip = zip::ZipArchive::new(File::open(&file).unwrap()).unwrap();
        let mut bytes = Vec::new();
        zip.by_name(DB_NAME).unwrap().read_to_end(&mut bytes).unwrap();
        assert!(!bytes.windows(10).any(|w| w == b"sk-segredo"), "the key went into the copy");

        // There: another computer with its own key and data, restored from the copy.
        let (mut other, db_path, other_docs) = data(&there);
        db::kv_set(&other, "settings", &settings("sk-de-la")).unwrap();
        other.execute("INSERT INTO kv(key, value) VALUES ('marca', 'de la')", []).unwrap();
        std::fs::write(other_docs.join(format!("{}.pdf", uuid::Uuid::new_v4())), b"outro").unwrap();
        assert_eq!(inspect(&file).unwrap().docs, 1);
        restore(&mut other, &db_path, &other_docs, &file).unwrap();

        assert_eq!(db::kv_get(&other, "marca").unwrap().as_deref(), Some("daqui"));
        assert!(db::kv_get(&other, "settings").unwrap().unwrap().contains("sk-de-la"), "this computer's key stays");
        let pdfs: Vec<_> = std::fs::read_dir(&other_docs).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
        assert_eq!(pdfs, vec![format!("{id}.pdf")]);
        assert_eq!(std::fs::read(other_docs.join(format!("{id}.pdf"))).unwrap(), b"%PDF-1.4 apostila");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn anything_else_is_refused_and_nothing_changes() {
        let root = std::env::temp_dir().join(format!("saberi-copia-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let (mut conn, db_path, docs) = data(&root);
        conn.execute("INSERT INTO kv(key, value) VALUES ('marca', 'fica')", []).unwrap();
        let fake = root.join("nada.saberi");
        std::fs::write(&fake, b"isto nao e um zip").unwrap();
        assert!(inspect(&fake).is_err());
        assert!(restore(&mut conn, &db_path, &docs, &fake).is_err());
        assert_eq!(db::kv_get(&conn, "marca").unwrap().as_deref(), Some("fica"));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn automatic_copies_keep_the_last_ones() {
        let root = std::env::temp_dir().join(format!("saberi-copia-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let (conn, _, docs) = data(&root);
        let auto = root.join(AUTO_DIR);
        for _ in 0..KEEP + 2 {
            snapshot(&conn, &docs, &auto, "0", "").unwrap();
        }
        assert_eq!(list(&auto).len(), KEEP);
        assert!(snapshot_path(&auto, "../saberi.db").is_err());
        assert!(snapshot_path(&auto, &list(&auto)[0].name).is_ok());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn stamps_read_as_dates() {
        assert_eq!(stamp(0), "1970-01-01 0000");
        assert_eq!(stamp(1_797_727_302_000), "2026-12-20 0041");
        assert_eq!(stamp(951_782_400_000), "2000-02-29 0000");
        assert_eq!(day(951_782_400_000), "2000-02-29");
    }
}
