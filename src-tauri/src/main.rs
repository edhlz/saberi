// Prevents an extra console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Asked by the app itself, in a process of its own (dictation.rs, gpu_name).
    if std::env::args().nth(1).as_deref() == Some(saberi_lib::GPU_PROBE) {
        return saberi_lib::gpu_probe();
    }
    saberi_lib::run()
}
