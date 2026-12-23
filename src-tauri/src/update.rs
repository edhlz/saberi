// Updates, on two channels. Stable follows the version tags (v0.2.0) and rolling every push to
// main; the CI publishes each as a GitHub Release with a latest.json the updater reads
// (.github/workflows/build.yml). An update is signed with the project's key and checked against
// the public key in tauri.conf.json before it is installed.
//
// Rolling builds are numbered after the next version, 0.1.1-57 while 0.1.0 is out: a rolling
// build takes whatever is newest on its channel, and someone who goes back to stable waits for
// the next stable version rather than being taken backwards.
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, Url};
use tauri_plugin_updater::{Update, UpdaterExt};

const REPO: &str = "https://github.com/edhlz/saberi";

/// Set once the updater plugin is in: not inside the Oficina, which has its own.
pub static READY: AtomicBool = AtomicBool::new(false);
/// The update last found, kept for when the learner says yes.
static PENDING: Mutex<Option<Update>> = Mutex::new(None);

fn endpoint(channel: &str) -> Result<Url, String> {
    let url = match channel {
        "stable" => format!("{REPO}/releases/latest/download/latest.json"),
        "rolling" => format!("{REPO}/releases/download/rolling/latest.json"),
        _ => return Err(format!("Canal de atualização desconhecido: {channel}")),
    };
    Url::parse(&url).map_err(|e| e.to_string())
}

/// Whether this copy can update itself: "ok", "dev" (a development build), "package" (Linux
/// installed by a package manager, which updates it instead) or "embedded" (in the Oficina).
#[tauri::command]
pub fn update_support() -> &'static str {
    if !READY.load(Ordering::Relaxed) {
        "embedded"
    } else if cfg!(debug_assertions) {
        "dev"
    } else if cfg!(target_os = "linux") && std::env::var_os("APPIMAGE").is_none() {
        // Only the AppImage replaces itself; a .deb, .rpm or the AUR package is the system's.
        "package"
    } else {
        "ok"
    }
}

#[derive(Serialize)]
pub struct Found {
    version: String,
    notes: Option<String>,
    date: Option<String>,
}

/// Looks for a newer build on `channel`; None when this one is the latest.
#[tauri::command]
pub async fn update_check(app: AppHandle, channel: String) -> Result<Option<Found>, String> {
    if update_support() != "ok" {
        return Ok(None);
    }
    let rolling = channel == "rolling";
    let mut builder = app.updater_builder().endpoints(vec![endpoint(&channel)?]).map_err(|e| e.to_string())?;
    if rolling {
        // Any other build on the channel is the one to have: it is the latest push to main.
        builder = builder.version_comparator(|current, remote| remote.version != current);
    }
    let update = builder.build().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?;
    let found = update.as_ref().map(|u| Found { version: u.version.clone(), notes: u.body.clone(), date: u.date.map(|d| d.to_string()) });
    *PENDING.lock().map_err(|_| "lock poisoned")? = update;
    Ok(found)
}

/// Downloads the update found last (the bytes so far and the total, as they arrive), installs it
/// and starts the new version.
#[tauri::command]
pub async fn update_install(app: AppHandle, on_progress: Channel<(u64, Option<u64>)>) -> Result<(), String> {
    let update = PENDING.lock().map_err(|_| "lock poisoned")?.clone().ok_or("Nenhuma atualização para instalar.")?;
    let mut got = 0u64;
    let bytes = update
        .download(
            |chunk, total| {
                got += chunk as u64;
                let _ = on_progress.send((got, total));
            },
            || {},
        )
        .await
        .map_err(|e| format!("Não consegui baixar a atualização: {e}"))?;
    // The tutor's bridge goes before the files under it are replaced (on Windows the installer
    // closes the app itself).
    crate::plano::stop();
    update.install(bytes).map_err(|e| format!("Não consegui instalar a atualização: {e}"))?;
    app.restart();
}
