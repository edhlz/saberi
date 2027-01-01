//! Pictures for the tutor's lessons (kx-image), from Wikimedia Commons: free photos and
//! illustrations, each with its author and licence. The search and the pictures are kept on disk,
//! so a session opened again shows the same ones, offline too. The webview names a search and a
//! place in its results, never an address: only what Commons answered is downloaded.

use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Wikimedia asks each program to say its name and where to reach who makes it.
const USER_AGENT: &str = concat!("Saberi/", env!("CARGO_PKG_VERSION"), " (", env!("CARGO_PKG_REPOSITORY"), ")");
const WAIT: Duration = Duration::from_secs(25);
/// One of the widths Commons keeps ready.
const WIDTH: &str = "1280";
/// Waits between the tries of a search the site was too busy for, in milliseconds.
const RETRY: [u64; 5] = [800, 1200, 1800, 2500, 3500];
static ASKING: futures_util::lock::Mutex<()> = futures_util::lock::Mutex::new(());
const MAX_BYTES: usize = 12_000_000;
/// The pictures kept; past it the oldest go, and are fetched again if a session needs them.
const MAX_KEPT: u64 = 200_000_000;
/// A photo smaller than this on either side is an icon or a button.
const MIN_SIDE: i64 = 280;

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Picture {
    title: String,
    /// What its author wrote about it.
    about: String,
    author: String,
    license: String,
    /// Its page on Commons.
    page: String,
    file: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Found {
    items: Vec<Picture>,
    /// The one shown: the first, until the learner asks for another.
    /// Past the last one when none of them fitted.
    picked: usize,
    /// The choice was made: by the model that looked at them, or by the learner.
    #[serde(default)]
    judged: bool,
}

fn key(s: &str) -> String {
    let h = <sha2::Sha256 as sha2::Digest>::digest(s.as_bytes());
    h.iter().take(16).map(|b| format!("{b:02x}")).collect()
}

fn list_path(dir: &Path, query: &str) -> PathBuf {
    dir.join(format!("{}.json", key(&query.trim().to_lowercase())))
}

/// The results kept for `query`.
pub fn kept(dir: &Path, query: &str) -> Option<Found> {
    serde_json::from_slice(&std::fs::read(list_path(dir, query)).ok()?).ok()
}

fn keep(dir: &Path, query: &str, found: &Found) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    std::fs::write(list_path(dir, query), serde_json::to_vec(found).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

pub fn pick(dir: &Path, query: &str, index: usize) -> Result<(), String> {
    let mut found = kept(dir, query).ok_or("Imagem não encontrada.")?;
    if index <= found.items.len() {
        found.picked = index;
        found.judged = true;
        keep(dir, query, &found)?;
    }
    Ok(())
}

/// Text out of the HTML that Commons describes a file with.
fn plain(html: &str, max: usize) -> String {
    let mut out = String::new();
    let mut tag = false;
    for c in html.chars() {
        match c {
            '<' => {
                tag = true;
                out.push(' ');
            }
            '>' if tag => tag = false,
            _ if !tag => out.push(c),
            _ => {}
        }
    }
    let out = out.replace("&nbsp;", " ").replace("&#160;", " ").replace("&quot;", "\"").replace("&#039;", "'").replace("&#39;", "'").replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&");
    out.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(max).collect()
}

fn on_commons(url: &str) -> bool {
    reqwest::Url::parse(url).is_ok_and(|u| u.scheme() == "https" && u.host_str().is_some_and(|h| h.ends_with(".wikimedia.org")))
}

/// The usable files of a Commons answer, best match first.
fn read(answer: &Value) -> Vec<Picture> {
    let mut pages: Vec<&Value> = answer["query"]["pages"].as_array().map(|p| p.iter().collect()).unwrap_or_default();
    pages.sort_by_key(|p| p["index"].as_i64().unwrap_or(i64::MAX));
    pages
        .into_iter()
        .filter_map(|p| {
            let i = &p["imageinfo"][0];
            let meta = |k: &str, max| plain(i["extmetadata"][k]["value"].as_str().unwrap_or(""), max);
            let mime = i["mime"].as_str()?;
            let vector = mime == "image/svg+xml";
            if !vector && !["image/jpeg", "image/png", "image/webp", "image/gif", "image/tiff"].contains(&mime) {
                return None;
            }
            let side = i["width"].as_i64()?.min(i["height"].as_i64()?);
            let file = i["thumburl"].as_str()?.to_string();
            let page = i["descriptionurl"].as_str()?.to_string();
            let license = meta("LicenseShortName", 60);
            if (!vector && side < MIN_SIDE) || license.is_empty() || !on_commons(&file) || !on_commons(&page) {
                return None;
            }
            let title = p["title"].as_str()?.trim_start_matches("File:");
            let title = title.rsplit_once('.').map_or(title, |(name, _)| name).replace('_', " ");
            Some(Picture { title, about: meta("ImageDescription", 600), author: meta("Artist", 120), license, page, file })
        })
        .collect()
}

async fn ask(http: &reqwest::Client, query: &str) -> Result<Vec<Picture>, String> {
    let url = reqwest::Url::parse_with_params(
        "https://commons.wikimedia.org/w/api.php",
        [
            ("action", "query"),
            ("format", "json"),
            ("formatversion", "2"),
            ("generator", "search"),
            ("gsrnamespace", "6"),
            ("gsrlimit", "12"),
            ("gsrsearch", &format!("filetype:bitmap|drawing {query}")),
            ("prop", "imageinfo"),
            ("iiprop", "url|size|mime|extmetadata"),
            ("iiurlwidth", WIDTH),
            ("iiextmetadatafilter", "LicenseShortName|Artist|ImageDescription"),
        ],
    )
    .map_err(|e| e.to_string())?;
    // Commons answers its own errors with a 200; a new search is often "too busy" for a few seconds.
    for pause in RETRY.iter().map(Some).chain([None]) {
        let r = http.get(url.clone()).header("user-agent", USER_AGENT).timeout(WAIT).send().await.map_err(offline)?;
        if matches!(r.status().as_u16(), 429 | 503) {
            eprintln!("[imagem] HTTP {}", r.status());
        } else {
            let answer: Value = r.error_for_status().map_err(offline)?.json().await.map_err(offline)?;
            if answer["error"].is_null() {
                return Ok(read(&answer));
            }
            eprintln!("[imagem] {}", answer["error"]["code"]);
        }
        if let Some(&ms) = pause {
            let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(Duration::from_millis(ms))).await;
        }
    }
    Err("O Wikimedia Commons está ocupado agora. Tente de novo em instantes.".into())
}

fn offline(e: reqwest::Error) -> String {
    eprintln!("[imagem] {e}");
    "Não consegui buscar a imagem. Confira a internet e tente de novo.".into()
}

/// Pictures for `query`. With no match it is asked again by its first words, since the tutor may
/// have been too precise. A search with no results isn't kept. `instead` are other words to look
/// for, whose results take the place of the ones kept for `query`.
pub async fn search(http: &reqwest::Client, dir: &Path, query: &str, instead: Option<&str>) -> Result<Found, String> {
    // One at a time: a session opened with several pictures would be turned away for asking at once.
    let _turn = ASKING.lock().await;
    if let (Some(found), None) = (kept(dir, query), instead) {
        return Ok(found);
    }
    let text = instead.unwrap_or(query);
    let words: Vec<&str> = text.split_whitespace().collect();
    let mut items = ask(http, text).await?;
    if items.is_empty() && words.len() > 2 {
        items = ask(http, &words[..words.len().div_ceil(2).max(2)].join(" ")).await?;
    }
    let found = Found { items, picked: 0, judged: false };
    if !found.items.is_empty() {
        keep(dir, query, &found)?;
    }
    Ok(found)
}

fn file_path(dir: &Path, p: &Picture) -> PathBuf {
    dir.join(format!("{}.img", key(&p.file)))
}

/// The picture at `index` of the results kept for `query`; `online` lets it be downloaded.
/// `small` is a thumbnail to choose by, which isn't kept.
pub async fn bytes(http: &reqwest::Client, dir: &Path, query: &str, index: usize, online: bool, small: bool) -> Result<Vec<u8>, String> {
    let found = kept(dir, query).ok_or("Imagem não encontrada.")?;
    let p = found.items.get(index).ok_or("Imagem não encontrada.")?;
    let path = file_path(dir, p);
    if let Ok(b) = std::fs::read(&path) {
        return Ok(b);
    }
    if !online || !on_commons(&p.file) {
        return Err("Imagem não encontrada.".into());
    }
    // A picture narrower than WIDTH has no thumbnail: its own file serves, and is kept.
    let thumb = p.file.replacen(&format!("/{WIDTH}px-"), "/500px-", 1);
    let small = small && thumb != p.file;
    let mut r = http.get(if small { &thumb } else { &p.file }).header("user-agent", USER_AGENT).timeout(WAIT).send().await.and_then(|r| r.error_for_status()).map_err(offline)?;
    let mut out = Vec::new();
    while let Some(chunk) = r.chunk().await.map_err(offline)? {
        out.extend_from_slice(&chunk);
        if out.len() > MAX_BYTES {
            return Err("A imagem é grande demais.".into());
        }
    }
    if small {
        return Ok(out);
    }
    std::fs::write(&path, &out).map_err(|e| e.to_string())?;
    prune(dir, MAX_KEPT, &path);
    Ok(out)
}

/// Deletes the oldest pictures past `max` bytes, sparing the one just written.
fn prune(dir: &Path, max: u64, spare: &Path) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    let mut files: Vec<_> = entries
        .flatten()
        .filter(|e| e.path().extension().is_some_and(|x| x == "img"))
        .filter_map(|e| e.metadata().ok().and_then(|m| Some((m.modified().ok()?, m.len(), e.path()))))
        .collect();
    files.sort();
    let mut total: u64 = files.iter().map(|f| f.1).sum();
    for (_, len, path) in files {
        if total <= max {
            break;
        }
        if path != spare && std::fs::remove_file(&path).is_ok() {
            total -= len;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn page(index: i64, title: &str, mime: &str, side: i64, file: &str, license: &str) -> Value {
        json!({ "index": index, "title": title, "imageinfo": [{ "mime": mime, "width": side, "height": side, "thumburl": file,
            "descriptionurl": "https://commons.wikimedia.org/wiki/File:X",
            "extmetadata": { "LicenseShortName": { "value": license }, "Artist": { "value": "<a href=\"x\">Ana &amp; Bia</a>." } } }] })
    }

    #[test]
    fn reads_results_in_order_and_drops_the_unusable() {
        let ok = "https://upload.wikimedia.org/a.png";
        let got = read(&json!({ "query": { "pages": [
            page(2, "File:Second_one.jpg", "image/jpeg", 900, ok, "CC0"),
            page(1, "File:Heart v1.2.svg", "image/svg+xml", 100, ok, "CC BY 4.0"),
            page(3, "File:Icon.png", "image/png", 60, ok, "CC0"),
            page(4, "File:No licence.png", "image/png", 900, ok, ""),
            page(5, "File:Elsewhere.png", "image/png", 900, "https://upload.wikimedia.org.evil.com/a.png", "CC0"),
            page(6, "File:Book.pdf", "application/pdf", 900, ok, "CC0"),
        ] } }));
        assert_eq!(got.iter().map(|p| p.title.as_str()).collect::<Vec<_>>(), ["Heart v1.2", "Second one"]);
        assert_eq!(got[0].author, "Ana & Bia .");
        assert!(read(&json!({ "batchcomplete": true })).is_empty());
    }

    /// Against the real site: cargo test --lib images -- --ignored --nocapture
    #[test]
    #[ignore]
    fn finds_and_downloads() {
        use tauri::async_runtime::block_on as wait;
        let dir = std::env::temp_dir().join(format!("images-{}", uuid::Uuid::new_v4()));
        let http = reqwest::Client::new();
        for q in ["human heart anatomy diagram", "Labrador retriever standing", "Taj Mahal"] {
            let found = wait(search(&http, &dir, q, None)).unwrap();
            let b = wait(bytes(&http, &dir, q, 0, true, false)).unwrap();
            let thumbs: Vec<usize> = (0..6).map(|i| wait(bytes(&http, &dir, q, i, true, true)).unwrap().len()).collect();
            println!("{thumbs:?}");
            println!("{q}: {} results, first {} ({} bytes)", found.items.len(), found.items[0].title, b.len());
            assert_eq!(wait(bytes(&http, &dir, q, 0, false, false)).unwrap(), b);
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn keeps_the_pick_and_prunes_the_oldest() {
        let dir = std::env::temp_dir().join(format!("images-{}", uuid::Uuid::new_v4()));
        let items = read(&json!({ "query": { "pages": [
            page(1, "File:A.png", "image/png", 900, "https://upload.wikimedia.org/a.png", "CC0"),
            page(2, "File:B.png", "image/png", 900, "https://upload.wikimedia.org/b.png", "CC0"),
        ] } }));
        keep(&dir, "Human heart", &Found { items, picked: 0, judged: false }).unwrap();
        pick(&dir, " human HEART ", 1).unwrap();
        pick(&dir, "human heart", 9).unwrap();
        let found = kept(&dir, "human heart").unwrap();
        assert!(found.picked == 1 && found.judged);
        // Past the last: none fitted.
        pick(&dir, "human heart", 2).unwrap();
        assert_eq!(kept(&dir, "human heart").unwrap().picked, 2);
        assert!(kept(&dir, "dog").is_none());

        let (a, b) = (dir.join("a.img"), dir.join("b.img"));
        std::fs::write(&a, [0; 10]).unwrap();
        std::thread::sleep(Duration::from_millis(20));
        std::fs::write(&b, [0; 10]).unwrap();
        prune(&dir, 12, &b);
        assert!(!a.exists() && b.exists() && kept(&dir, "human heart").is_some());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
