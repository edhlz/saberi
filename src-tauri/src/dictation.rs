//! Speech to text, on this computer: the microphone is captured with cpal and
//! transcribed by whisper.cpp. Nothing leaves the machine, and it needs no key.
//!
//! Recording runs on its own thread, which owns the audio stream (streams
//! aren't `Send` everywhere) and mixes every frame down to mono. On stop the
//! audio is resampled to the 16 kHz Whisper expects and transcribed with the
//! model kept loaded from the last time.

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, Sample, SampleFormat};
use futures_util::StreamExt;
use serde::Serialize;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;
use tauri::ipc::Channel;
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

pub type Result<T> = std::result::Result<T, String>;

const RATE: usize = 16_000;
/// Longer recordings stop by themselves.
const MAX_SECONDS: usize = 300;

pub struct ModelInfo {
    pub id: &'static str,
    file: &'static str,
    pub bytes: u64,
    /// As the Hugging Face repository publishes it (the file's LFS id): a download that doesn't
    /// match is thrown away, never loaded.
    sha256: &'static str,
}

/// The whisper.cpp repository at the revision these hashes were read from: a later change to a
/// file there can't reach the app unchecked.
const REVISION: &str = "5359861c739e955e79d9a303bcbc70fb988958b1";

/// Quantized ggml models from the whisper.cpp project, smallest first.
/// The build carries GPU shaders only for these formats, q5_0 and q5_1 (whisper-shaders.cmake).
pub const MODELS: [ModelInfo; 3] = [
    ModelInfo { id: "base", file: "ggml-base-q5_1.bin", bytes: 59_707_625, sha256: "422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898" },
    ModelInfo { id: "small", file: "ggml-small-q5_1.bin", bytes: 190_085_487, sha256: "ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb" },
    ModelInfo { id: "turbo", file: "ggml-large-v3-turbo-q5_0.bin", bytes: 574_041_195, sha256: "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2" },
];

/// Shows the text while it's spoken, when downloaded.
pub const LIVE_MODEL: &str = "base";

fn model(id: &str) -> Result<&'static ModelInfo> {
    MODELS.iter().find(|m| m.id == id).ok_or_else(|| format!("modelo de voz desconhecido: {id}"))
}

pub fn model_path(dir: &Path, id: &str) -> Result<PathBuf> {
    Ok(dir.join(model(id)?.file))
}

#[derive(Serialize)]
pub struct ModelStatus {
    pub id: &'static str,
    pub bytes: u64,
    pub installed: bool,
}

pub fn models(dir: &Path) -> Vec<ModelStatus> {
    MODELS
        .iter()
        .map(|m| ModelStatus { id: m.id, bytes: m.bytes, installed: dir.join(m.file).is_file() })
        .collect()
}

type Listeners = Arc<Mutex<Vec<Channel<u64>>>>;
type Fetch = futures_util::future::Shared<futures_util::future::BoxFuture<'static, Result<()>>>;

/// Downloads under way, by model: asking again joins the one running instead of
/// writing the same file twice (the page reloads, a second field asks).
static DOWNLOADS: Mutex<Vec<(&'static str, Fetch, Listeners)>> = Mutex::new(Vec::new());

/// Downloads a model; `progress` gets the bytes so far, about every megabyte.
pub async fn download(http: reqwest::Client, dir: &Path, id: &str, progress: Channel<u64>) -> Result<()> {
    use futures_util::FutureExt;
    let m = model(id)?;
    let fetch = {
        let mut active = DOWNLOADS.lock().map_err(|_| "lock poisoned")?;
        match active.iter().find(|(i, ..)| *i == m.id) {
            Some((_, fetch, listeners)) => {
                listeners.lock().map_err(|_| "lock poisoned")?.push(progress);
                fetch.clone()
            }
            None => {
                let listeners: Listeners = Arc::new(Mutex::new(vec![progress]));
                let fetch = fetch_model(http, dir.to_owned(), m, listeners.clone()).boxed().shared();
                active.push((m.id, fetch.clone(), listeners));
                fetch
            }
        }
    };
    let done = fetch.await;
    if let Ok(mut active) = DOWNLOADS.lock() {
        active.retain(|(i, ..)| *i != m.id);
    }
    done
}

/// Downloads next to the final name, then moves it in place, so a broken
/// download never looks installed.
async fn fetch_model(http: reqwest::Client, dir: PathBuf, m: &'static ModelInfo, listeners: Listeners) -> Result<()> {
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let url = format!("https://huggingface.co/ggerganov/whisper.cpp/resolve/{REVISION}/{}", m.file);
    let res = http.get(&url).send().await.map_err(|e| format!("Não consegui baixar o modelo: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("Não consegui baixar o modelo (HTTP {}).", res.status().as_u16()));
    }
    let part = dir.join(format!("{}.part", m.file));
    let mut file = std::fs::File::create(&part).map_err(|e| e.to_string())?;
    let mut body = res.bytes_stream();
    let (mut got, mut told) = (0u64, 0u64);
    let mut hash = <sha2::Sha256 as sha2::Digest>::new();
    while let Some(chunk) = body.next().await {
        let chunk = chunk.map_err(|e| format!("O download parou: {e}"))?;
        file.write_all(&chunk).map_err(|e| e.to_string())?;
        sha2::Digest::update(&mut hash, &chunk);
        got += chunk.len() as u64;
        if got - told >= 1 << 20 {
            told = got;
            if let Ok(ls) = listeners.lock() {
                for l in ls.iter() {
                    let _ = l.send(got);
                }
            }
        }
    }
    file.flush().map_err(|e| e.to_string())?;
    if got != m.bytes {
        let _ = std::fs::remove_file(&part);
        return Err("O download veio incompleto. Tente de novo.".into());
    }
    if hex(&sha2::Digest::finalize(hash)) != m.sha256 {
        let _ = std::fs::remove_file(&part);
        return Err("O modelo baixado não confere com o publicado e foi descartado. Tente de novo.".into());
    }
    std::fs::rename(&part, dir.join(m.file)).map_err(|e| e.to_string())
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

// ---------- recording ----------

/// What a dictation sends back while it runs.
#[derive(Serialize, Clone)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Event {
    /// Loudness of the last moment, 0 to 1, about twenty times a second.
    Level { value: f32 },
    /// The stretch still being spoken, as heard so far. Each one replaces the
    /// last, until the stretch ends with a `Text`.
    Partial { text: String },
    /// A finished stretch, in order: it replaces the partial text and stays.
    Text { text: String },
}

/// Audio from capture to the worker.
enum Chunk {
    /// The stretch so far, to show while it's being spoken; stale ones are skipped.
    Partial(Vec<f32>),
    /// A stretch that ended at a pause.
    Final(Vec<f32>),
}

/// What to transcribe with.
pub struct Setup {
    pub engine: Arc<Mutex<Engine>>,
    pub model: PathBuf,
    /// A lighter model for the live text, when there is one: the chosen model
    /// settles each stretch, this one keeps up while it's spoken.
    pub live: Option<PathBuf>,
    /// A Whisper code like "pt", or "auto".
    pub language: String,
    /// Primes the vocabulary, such as the lesson's topic.
    pub hint: String,
    /// Settles stretches with the quick encoder window too: the big model on a
    /// CPU, which would otherwise fall behind the speaker.
    pub quick_finals: bool,
}

/// A running dictation. The stretch being spoken is transcribed again every
/// moment so text shows up live; at each pause it's settled for good and the
/// next one starts, so stopping only waits for the last.
pub struct Recording {
    stop: Arc<AtomicBool>,
    cancel: Arc<AtomicBool>,
    capture: Option<std::thread::JoinHandle<Result<()>>>,
    worker: Option<std::thread::JoinHandle<Result<String>>>,
}

pub fn record(setup: Setup, events: Channel<Event>) -> Result<Recording> {
    if !setup.model.is_file() {
        return Err("Baixe um modelo de voz em Configurações › Voz.".into());
    }
    let stop = Arc::new(AtomicBool::new(false));
    let cancel = Arc::new(AtomicBool::new(false));
    let (ready_tx, ready_rx) = mpsc::channel::<Result<()>>();
    let (chunk_tx, chunk_rx) = mpsc::channel::<Chunk>();

    let (flag, ev) = (stop.clone(), events.clone());
    let capture = std::thread::spawn(move || capture(&flag, &ev, &ready_tx, chunk_tx));
    let flag = cancel.clone();
    let worker = std::thread::spawn(move || transcribe_chunks(setup, chunk_rx, &events, &flag));

    let rec = Recording { stop, cancel, capture: Some(capture), worker: Some(worker) };
    match ready_rx.recv_timeout(Duration::from_secs(5)) {
        Ok(Ok(())) => Ok(rec),
        Ok(Err(e)) => Err(e),
        Err(_) => Err("O microfone não respondeu.".into()),
    }
}

impl Recording {
    /// Stops listening, waits for the last stretch and returns the whole text.
    pub fn finish(mut self) -> Result<String> {
        self.stop.store(true, Ordering::Relaxed);
        let stuck = |_| "A gravação travou.".to_string();
        if let Some(h) = self.capture.take() {
            h.join().map_err(stuck)??;
        }
        match self.worker.take() {
            Some(h) => h.join().map_err(stuck)?,
            None => Ok(String::new()),
        }
    }
}

impl Drop for Recording {
    /// Dropped without `finish`: cancel. The threads see the flag and wind down.
    fn drop(&mut self) {
        if self.worker.is_some() {
            self.stop.store(true, Ordering::Relaxed);
            self.cancel.store(true, Ordering::Relaxed);
        }
    }
}

fn transcribe_chunks(setup: Setup, chunks: mpsc::Receiver<Chunk>, events: &Channel<Event>, cancel: &AtomicBool) -> Result<String> {
    let mut engine = setup.engine.lock().map_err(|_| "lock poisoned")?;
    // Loads while the learner is still speaking.
    engine.load(&setup.model)?;
    let live = match &setup.live {
        Some(p) if p != &setup.model && engine.load(p).is_ok() => p.clone(),
        _ => setup.model.clone(),
    };
    let mut text = String::new();
    while let Ok(mut chunk) = chunks.recv() {
        // When transcribing falls behind, only the newest partial matters; a final is never skipped.
        while matches!(chunk, Chunk::Partial(_)) {
            match chunks.try_recv() {
                Ok(next) => chunk = next,
                Err(_) => break,
            }
        }
        if cancel.load(Ordering::Relaxed) {
            break;
        }
        // The end of what came before keeps names and spelling consistent across cuts.
        let tail: String = text.chars().rev().take(200).collect::<Vec<_>>().into_iter().rev().collect();
        let prompt = format!("{} {} {}", punctuated(&setup.language), setup.hint, tail).trim().to_owned();
        let (audio, last, model, quick) = match &chunk {
            Chunk::Partial(a) => (a, false, &live, true),
            Chunk::Final(a) => (a, true, &setup.model, setup.quick_finals),
        };
        let part = engine.transcribe(model, audio, &setup.language, &prompt, quick)?;
        if cancel.load(Ordering::Relaxed) {
            break;
        }
        if !last {
            let _ = events.send(Event::Partial { text: part });
            continue;
        }
        if !part.is_empty() {
            if !text.is_empty() {
                text.push(' ');
            }
            text.push_str(&part);
        }
        // Sent even when empty: it clears whatever partial was showing.
        let _ = events.send(Event::Text { text: part });
    }
    Ok(text)
}

/// A bit of punctuated speech to start the prompt with. Whisper writes like its
/// prompt, and the big model, handed a stretch that starts mid-sentence, would
/// otherwise drop every comma, full stop and capital.
fn punctuated(language: &str) -> &'static str {
    match language {
        "pt" => "Olá, tudo bem? Sim, tudo ótimo. E você?",
        "en" => "Hello, how are you? Fine, thanks. And you?",
        "es" => "Hola, ¿qué tal? Bien, gracias. ¿Y tú?",
        "fr" => "Bonjour, ça va ? Oui, très bien. Et toi ?",
        "de" => "Hallo, wie geht's? Gut, danke. Und dir?",
        "it" => "Ciao, come stai? Bene, grazie. E tu?",
        _ => "",
    }
}

/// Decides where to cut a stretch of speech: at a pause once there's enough
/// to transcribe well, or anyway while it's still quick to redo live.
pub struct Chunker {
    rate: usize,
    cut: usize,
    loudest: f32,
}

impl Chunker {
    const MIN_S: f32 = 6.0;
    const MAX_S: f32 = 20.0;
    /// A pause this long ends a stretch; shorter ones fall inside words and phrases.
    const WINDOW_S: f32 = 0.5;

    pub fn new(rate: usize) -> Self {
        Chunker { rate, cut: 0, loudest: 0.0 }
    }

    /// The range to transcribe now, if any, given everything recorded so far.
    pub fn next(&mut self, samples: &[f32]) -> Option<std::ops::Range<usize>> {
        let window = (self.rate as f32 * Self::WINDOW_S) as usize;
        if samples.len() < self.cut + window {
            return None;
        }
        let tail = &samples[samples.len() - window..];
        let rms = (tail.iter().map(|s| s * s).sum::<f32>() / window as f32).sqrt();
        self.loudest = self.loudest.max(rms);
        let pending = (samples.len() - self.cut) as f32 / self.rate as f32;
        let pause = rms < self.loudest * 0.12;
        if pending >= Self::MAX_S || (pending >= Self::MIN_S && pause) {
            let r = self.cut..samples.len();
            self.cut = samples.len();
            return Some(r);
        }
        None
    }

    /// Whatever is left after the last cut.
    pub fn rest(&self, samples: &[f32]) -> std::ops::Range<usize> {
        self.cut.min(samples.len())..samples.len()
    }
}

fn capture(stop: &AtomicBool, events: &Channel<Event>, ready: &mpsc::Sender<Result<()>>, chunks: mpsc::Sender<Chunk>) -> Result<()> {
    let fail = |e: String| {
        let _ = ready.send(Err(e.clone()));
        e
    };
    let device = cpal::default_host()
        .default_input_device()
        .ok_or_else(|| fail("Nenhum microfone encontrado.".into()))?;
    let config = device.default_input_config().map_err(|e| fail(format!("Não consegui abrir o microfone: {e}")))?;
    let rate = config.sample_rate() as usize;
    let channels = config.channels() as usize;

    let samples = Arc::new(Mutex::new(Vec::<f32>::with_capacity(rate * 30)));
    let peak = Arc::new(AtomicU32::new(0));

    fn build<T: Sample + cpal::SizedSample>(
        device: &cpal::Device,
        config: &cpal::StreamConfig,
        channels: usize,
        samples: Arc<Mutex<Vec<f32>>>,
        peak: Arc<AtomicU32>,
    ) -> std::result::Result<cpal::Stream, cpal::Error>
    where
        f32: FromSample<T>,
    {
        device.build_input_stream(
            *config,
            move |data: &[T], _: &_| {
                let Ok(mut out) = samples.lock() else { return };
                let mut loud = f32::from_bits(peak.load(Ordering::Relaxed));
                for frame in data.chunks(channels) {
                    let v = frame.iter().map(|s| f32::from_sample(*s)).sum::<f32>() / channels as f32;
                    loud = loud.max(v.abs());
                    out.push(v);
                }
                peak.store(loud.to_bits(), Ordering::Relaxed);
            },
            |e| eprintln!("[dictation] {e}"),
            None,
        )
    }

    let cfg: cpal::StreamConfig = config.into();
    let (s, p) = (samples.clone(), peak.clone());
    let stream = match config.sample_format() {
        SampleFormat::F32 => build::<f32>(&device, &cfg, channels, s, p),
        SampleFormat::I16 => build::<i16>(&device, &cfg, channels, s, p),
        SampleFormat::I32 => build::<i32>(&device, &cfg, channels, s, p),
        SampleFormat::U16 => build::<u16>(&device, &cfg, channels, s, p),
        other => return Err(fail(format!("Formato de áudio sem suporte: {other}"))),
    }
    .map_err(|e| fail(format!("Não consegui abrir o microfone: {e}")))?;
    stream.play().map_err(|e| fail(format!("Não consegui gravar: {e}")))?;
    let _ = ready.send(Ok(()));

    let mut chunker = Chunker::new(rate);
    // Where the last partial ended: a new one goes out after this much more audio.
    let mut shown = 0;
    let every = rate * 2 / 5;
    let take = |all: &[f32], r: std::ops::Range<usize>| resample(&all[r], rate, RATE);
    while !stop.load(Ordering::Relaxed) {
        std::thread::sleep(Duration::from_millis(50));
        let loud = f32::from_bits(peak.swap(0, Ordering::Relaxed));
        // Speech peaks sit well under full scale; a square root spreads the meter out.
        let _ = events.send(Event::Level { value: loud.min(1.0).sqrt() });
        let all = samples.lock().map_err(|_| "audio lock poisoned")?;
        if all.len() >= rate * MAX_SECONDS {
            break;
        }
        if let Some(r) = chunker.next(&all) {
            let _ = chunks.send(Chunk::Final(take(&all, r)));
            shown = all.len();
        } else if all.len() >= shown + every && chunker.rest(&all).len() >= rate / 2 {
            let _ = chunks.send(Chunk::Partial(take(&all, chunker.rest(&all))));
            shown = all.len();
        }
    }
    drop(stream);
    let all = samples.lock().map_err(|_| "audio lock poisoned")?;
    let _ = chunks.send(Chunk::Final(take(&all, chunker.rest(&all))));
    Ok(())
}

/// Box-filter resampling: each output sample averages the input it covers,
/// which also keeps what's above the new Nyquist from folding back in.
pub fn resample(input: &[f32], from: usize, to: usize) -> Vec<f32> {
    if from == to || input.is_empty() {
        return input.to_vec();
    }
    let ratio = from as f64 / to as f64;
    let n = (input.len() as f64 / ratio) as usize;
    (0..n)
        .map(|i| {
            let a = (i as f64 * ratio) as usize;
            let b = (((i + 1) as f64 * ratio) as usize).clamp(a + 1, input.len());
            input[a..b].iter().sum::<f32>() / (b - a) as f32
        })
        .collect()
}

// ---------- transcription ----------

/// Whether a clip has something louder than its own background. Compares the
/// loud end of its 20 ms frames with the quiet end, so it holds at any
/// microphone volume, where a fixed threshold drops soft voices on quiet mics.
pub fn has_speech(audio: &[f32]) -> bool {
    let mut rms: Vec<f32> = audio
        .chunks(RATE / 50)
        .map(|f| (f.iter().map(|s| s * s).sum::<f32>() / f.len() as f32).sqrt())
        .collect();
    if rms.is_empty() {
        return false;
    }
    rms.sort_by(f32::total_cmp);
    let floor = rms[rms.len() / 10];
    let loud = rms[rms.len() * 19 / 20];
    // Digital silence, or no more than 8 dB over the background.
    loud > 0.001 && loud > floor * 2.5
}

/// The argument that makes the app print its GPU and leave, instead of opening.
pub const GPU_PROBE: &str = "--gpu-probe";

/// Prints what `find_gpu` finds, marked so nothing a driver prints is taken for it.
pub fn gpu_probe() {
    println!("{GPU_PROBE}={}", find_gpu().unwrap_or_default());
}

/// The GPU dictation runs on, by name; None on the CPU (or a build without GPU support).
///
/// Asked at every start, and looking loads each GPU's driver, about 100 MB that stay until the
/// app closes: a short-lived copy of the app looks instead, and dictating is what loads them here.
pub fn gpu_name() -> Option<String> {
    static NAME: std::sync::OnceLock<Option<String>> = std::sync::OnceLock::new();
    NAME.get_or_init(|| probe_apart().unwrap_or_else(find_gpu)).clone()
}

/// The answer from a copy of the app; None when it couldn't give one.
fn probe_apart() -> Option<Option<String>> {
    let out = std::process::Command::new(std::env::current_exe().ok()?)
        .arg(GPU_PROBE)
        .stdin(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .output()
        .ok()?;
    read_probe(&String::from_utf8_lossy(&out.stdout))
}

fn read_probe(out: &str) -> Option<Option<String>> {
    let name = out.lines().find_map(|l| l.strip_prefix(GPU_PROBE)?.strip_prefix('='))?.trim();
    Some((!name.is_empty()).then(|| name.to_owned()))
}

fn find_gpu() -> Option<String> {
    use whisper_rs_sys as sys;
    // SAFETY: as in `gpu_device`; descriptions are static C strings.
    unsafe {
        let gpus: Vec<_> = (0..sys::ggml_backend_dev_count())
            .map(|i| sys::ggml_backend_dev_get(i))
            .filter(|&d| {
                let t = sys::ggml_backend_dev_type(d);
                t == sys::ggml_backend_dev_type_GGML_BACKEND_DEVICE_TYPE_GPU || t == sys::ggml_backend_dev_type_GGML_BACKEND_DEVICE_TYPE_IGPU
            })
            .collect();
        let d = *gpus.get(gpu_device() as usize)?;
        let name = std::ffi::CStr::from_ptr(sys::ggml_backend_dev_description(d));
        Some(name.to_string_lossy().into_owned())
    }
}

/// The model to use when the learner hasn't picked one: the most accurate
/// where a GPU makes it fast, the balanced one on a CPU.
pub fn recommended(gpu: bool) -> &'static str {
    if gpu { "turbo" } else { "small" }
}

/// The GPU whisper.cpp should use. It numbers dedicated and integrated GPUs
/// together, in the order ggml lists them, and takes the first; a laptop often
/// lists its integrated one first, several times slower than the dedicated one.
fn gpu_device() -> i32 {
    use whisper_rs_sys as sys;
    let mut gpus = 0;
    let mut dedicated = None;
    // SAFETY: ggml's device registry is static; these only read it.
    unsafe {
        for i in 0..sys::ggml_backend_dev_count() {
            let kind = sys::ggml_backend_dev_type(sys::ggml_backend_dev_get(i));
            if kind == sys::ggml_backend_dev_type_GGML_BACKEND_DEVICE_TYPE_GPU {
                dedicated.get_or_insert(gpus);
            }
            if kind == sys::ggml_backend_dev_type_GGML_BACKEND_DEVICE_TYPE_GPU || kind == sys::ggml_backend_dev_type_GGML_BACKEND_DEVICE_TYPE_IGPU {
                gpus += 1;
            }
        }
    }
    dedicated.unwrap_or(0)
}

/// Models stay loaded between dictations: loading takes longer than a short
/// transcript. Two at most, the chosen one and the live one.
#[derive(Default)]
pub struct Engine {
    loaded: Vec<(PathBuf, WhisperContext)>,
    /// Counts uses, so a release knows whether the engine was used since.
    uses: u64,
}

/// How long models stay loaded after a dictation: hundreds of MB of memory,
/// against about a second to load them again.
const KEEP_LOADED: Duration = Duration::from_secs(180);

/// Frees the models once dictation has been idle for a while.
pub fn release_when_idle(engine: Arc<Mutex<Engine>>) {
    let Ok(uses) = engine.lock().map(|e| e.uses) else { return };
    std::thread::spawn(move || {
        std::thread::sleep(KEEP_LOADED);
        if let Ok(mut e) = engine.lock()
            && e.uses == uses
        {
            e.loaded.clear();
        }
    });
}

impl Engine {
    /// Frees the model if it's the loaded one, before its file goes away.
    pub fn unload(&mut self, path: &Path) {
        self.loaded.retain(|(p, _)| p != path);
    }

    pub fn load(&mut self, path: &Path) -> Result<&WhisperContext> {
        self.uses += 1;
        if !path.is_file() {
            return Err("Baixe um modelo de voz em Configurações › Voz.".into());
        }
        let i = match self.loaded.iter().position(|(p, _)| p == path) {
            Some(i) => i,
            None => {
                let params = WhisperContextParameters { gpu_device: gpu_device(), ..Default::default() };
                let ctx = WhisperContext::new_with_params(path, params)
                    .map_err(|e| format!("Não consegui carregar o modelo de voz: {e}"))?;
                if self.loaded.len() >= 2 {
                    self.loaded.remove(0);
                }
                self.loaded.push((path.to_owned(), ctx));
                self.loaded.len() - 1
            }
        };
        Ok(&self.loaded[i].1)
    }

    /// `audio` is 16 kHz mono. `language` is a Whisper code like "pt", or
    /// "auto"; `hint` primes the vocabulary. `quick` trades some accuracy for
    /// speed, for text that will be redone anyway.
    pub fn transcribe(&mut self, path: &Path, audio: &[f32], language: &str, hint: &str, quick: bool) -> Result<String> {
        let ctx = self.load(path)?;
        // Hiss alone: Whisper would invent a "thank you" out of it.
        if audio.len() < RATE / 4 || !has_speech(audio) {
            return Ok(String::new());
        }
        let peak = audio.iter().fold(0f32, |m, s| m.max(s.abs()));
        // Laptop microphones often record speech far under full scale, and Whisper
        // takes quiet stretches for silence and drops them: bring the peak up.
        let louder;
        let audio = if peak < 0.5 {
            let gain = (0.5 / peak).min(20.0);
            louder = audio.iter().map(|s| s * gain).collect::<Vec<_>>();
            &louder[..]
        } else {
            audio
        };
        let mut state = ctx.create_state().map_err(|e| e.to_string())?;

        let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
        let threads = std::thread::available_parallelism().map_or(4, |n| n.get()).min(8);
        params.set_n_threads(threads as i32);
        params.set_language(Some(language));
        params.set_translate(false);
        params.set_no_context(true);
        params.set_suppress_nst(true);
        params.set_print_special(false);
        params.set_print_progress(false);
        params.set_print_realtime(false);
        params.set_print_timestamps(false);
        if !hint.is_empty() {
            params.set_initial_prompt(hint);
        }

        // Whisper works on at least a second of audio.
        let mut padded;
        let audio = if audio.len() < RATE + RATE / 10 {
            padded = audio.to_vec();
            padded.resize(RATE + RATE / 10, 0.0);
            &padded[..]
        } else {
            audio
        };
        // The encoder pads every clip to 30 s; sizing its window to the clip
        // (50 frames a second, plus a margin) makes it several times faster, but
        // it loses punctuation and stumbles on words at the edges: only for `quick`.
        if quick && audio.len() < RATE * 30 {
            params.set_audio_ctx(((audio.len() * 50 / RATE) + 64).min(1500) as i32);
        }
        state.full(params, audio).map_err(|e| format!("A transcrição falhou: {e}"))?;

        let mut text = String::new();
        for seg in state.as_iter() {
            if seg.no_speech_probability() > 0.6 {
                continue;
            }
            if let Ok(t) = seg.to_str_lossy() {
                text.push_str(t.trim());
                text.push(' ');
            }
        }
        Ok(text.trim().to_owned())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn models_are_checked_by_their_published_hash() {
        // SHA-256 of "abc", as the standard gives it.
        let h = sha2::Digest::finalize(<sha2::Sha256 as sha2::Digest>::new_with_prefix(b"abc"));
        assert_eq!(hex(&h), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        for m in &MODELS {
            assert!(m.sha256.len() == 64 && m.sha256.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()), "{}", m.id);
        }
    }

    #[test]
    fn resampling_keeps_length_and_level() {
        let tone: Vec<f32> = (0..48_000).map(|i| (i as f32 * 0.01).sin() * 0.5).collect();
        let out = resample(&tone, 48_000, 16_000);
        assert_eq!(out.len(), 16_000);
        let peak = out.iter().fold(0f32, |m, s| m.max(s.abs()));
        assert!((peak - 0.5).abs() < 0.02, "{peak}");
        assert_eq!(resample(&[0.25; 441], 44_100, 16_000).len(), 160);
    }

    #[test]
    fn speech_is_cut_at_pauses_after_enough_of_it() {
        let rate = 1000;
        let mut c = Chunker::new(rate);
        let speech = |n: usize| (0..n).map(|i| if i % 2 == 0 { 0.3 } else { -0.3 }).collect::<Vec<f32>>();
        let mut audio = speech(2 * rate);
        audio.extend(vec![0.0; rate / 2]);
        assert_eq!(c.next(&audio), None, "a pause before six seconds doesn't cut");
        audio.extend(speech(4 * rate));
        assert_eq!(c.next(&audio), None, "no cut mid-speech");
        audio.extend(vec![0.001; rate * 6 / 10]);
        let cut = c.next(&audio).expect("cut at the pause");
        assert_eq!(cut, 0..audio.len());
        audio.extend(speech(21 * rate));
        assert_eq!(c.next(&audio), Some(cut.end..audio.len()), "long speech is cut anyway");
        assert!(c.rest(&audio).is_empty());
    }

    #[test]
    fn speech_is_told_from_background_at_any_volume() {
        let tone = |amp: f32, n: usize| (0..n).map(|i| amp * (i as f32 * 0.07).sin()).collect::<Vec<f32>>();
        let hiss = |amp: f32, n: usize| (0..n).map(|i| amp * (((i * 7919) % 1000) as f32 / 500.0 - 1.0)).collect::<Vec<f32>>();
        assert!(!has_speech(&[0.0; 16_000]), "silence");
        assert!(!has_speech(&hiss(0.02, 16_000)), "steady hiss");
        for amp in [0.5, 0.005] {
            // Words and gaps over the hiss, loud or very quiet.
            let mut a = hiss(amp / 50.0, 4_000);
            for _ in 0..3 {
                a.extend(tone(amp, 4_000).iter().zip(hiss(amp / 50.0, 4_000)).map(|(t, h)| t + h));
                a.extend(hiss(amp / 50.0, 4_000));
            }
            assert!(has_speech(&a), "speech at {amp}");
        }
    }

    #[test]
    fn the_gpu_probe_is_read_among_a_drivers_own_lines() {
        assert_eq!(read_probe("some driver: hello\n--gpu-probe=GeForce RTX 3060\r\n"), Some(Some("GeForce RTX 3060".into())));
        assert_eq!(read_probe("--gpu-probe=\n"), Some(None), "looked, and there is none");
        assert_eq!(read_probe("crashed"), None, "no answer: look here instead");
    }

    #[test]
    fn a_missing_model_is_reported() {
        assert!(Engine::default().transcribe(Path::new("/nonexistent"), &[0.0; 16_000], "pt", "", false).is_err());
    }

    fn read_wav(path: &str) -> (Vec<f32>, usize) {
        let wav = std::fs::read(path).unwrap();
        // 16-bit PCM WAV: rate at byte 24, channels at 22, data after the "data" chunk header.
        let rate = u32::from_le_bytes(wav[24..28].try_into().unwrap()) as usize;
        let channels = u16::from_le_bytes(wav[22..24].try_into().unwrap()) as usize;
        let data = wav.windows(4).position(|w| w == b"data").unwrap() + 8;
        let pcm = wav[data..]
            .chunks_exact(2 * channels)
            .map(|f| f.as_chunks::<2>().0.iter().map(|s| i16::from_le_bytes(*s) as f32 / 32768.0).sum::<f32>() / channels as f32)
            .collect();
        (pcm, rate)
    }

    /// `KX_WHISPER=model.bin KX_WAV=speech.wav cargo test -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn transcribes_a_wav() {
        let model = std::env::var("KX_WHISPER").unwrap();
        let (pcm, rate) = read_wav(&std::env::var("KX_WAV").unwrap());
        let audio = resample(&pcm, rate, RATE);
        let lang = std::env::var("KX_LANG").unwrap_or("auto".into());
        let mut engine = Engine::default();
        for run in ["loading the model", "model loaded"] {
            let t = std::time::Instant::now();
            let text = engine.transcribe(Path::new(&model), &audio, &lang, punctuated(&lang), false).unwrap();
            eprintln!("{:.1}s audio in {:.2?} ({run}): {text}", audio.len() as f32 / RATE as f32, t.elapsed());
            assert!(!text.is_empty());
        }
    }

    /// The recording path without a microphone: the WAV is fed in 50 ms at a
    /// time, cut at pauses like live speech, and transcribed stretch by stretch.
    #[test]
    #[ignore]
    fn transcribes_a_wav_in_stretches() {
        let model = PathBuf::from(std::env::var("KX_WHISPER").unwrap());
        let (pcm, rate) = read_wav(&std::env::var("KX_WAV").unwrap());
        let got = Arc::new(Mutex::new(Vec::<String>::new()));
        let sink = got.clone();
        let events = Channel::new(move |body| {
            if let tauri::ipc::InvokeResponseBody::Json(j) = body {
                sink.lock().unwrap().push(j);
            }
            Ok(())
        });
        let (tx, rx) = mpsc::channel();
        let live = std::env::var("KX_LIVE").ok().map(PathBuf::from);
        let language = std::env::var("KX_LANG").unwrap_or("auto".into());
        let setup = Setup { engine: Default::default(), model, live, language, hint: String::new(), quick_finals: false };
        let cancel = Arc::new(AtomicBool::new(false));
        let worker = std::thread::spawn(move || transcribe_chunks(setup, rx, &events, &cancel));
        let mut chunker = Chunker::new(rate);
        let step = rate / 20;
        let mut cuts = 0;
        for end in (step..=pcm.len()).step_by(step) {
            if let Some(r) = chunker.next(&pcm[..end]) {
                cuts += 1;
                tx.send(Chunk::Final(resample(&pcm[r], rate, RATE))).unwrap();
            } else if end % (rate / 2) < step {
                tx.send(Chunk::Partial(resample(&pcm[chunker.rest(&pcm[..end])], rate, RATE))).unwrap();
            }
            // Real time, so partials pile up and get skipped as they would live.
            std::thread::sleep(Duration::from_millis(50));
        }
        tx.send(Chunk::Final(resample(&pcm[chunker.rest(&pcm)], rate, RATE))).unwrap();
        drop(tx);
        let text = worker.join().unwrap().unwrap();
        eprintln!("{cuts} cut(s), events:\n{}\n=> {text}", got.lock().unwrap().join("\n"));
        assert!(cuts >= 1 && !text.is_empty());
    }

    /// Lists the default microphone without recording: `cargo test mic -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn mic() {
        let d = cpal::default_host().default_input_device().expect("no input device");
        eprintln!("{:?} {:?}", d.id(), d.default_input_config());
    }
}
