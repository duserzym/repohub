//! Speech-to-text and on-device writing, through the `repohub-voice` helper
//! (src-tauri/voice, macOS only). The helper is started for one dictation or one
//! formatting request and exits afterwards. Its JSON lines are passed on to the
//! UI as `voice` events, tagged with the dictation they belong to.

use serde::Deserialize;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, State};

const COMPOSE_TIMEOUT: Duration = Duration::from_secs(120);

#[derive(Default)]
pub struct VoiceState {
    /// The running dictation: its id and the pipe that takes "stop" / "cancel".
    session: Arc<Mutex<Option<(u32, ChildStdin)>>>,
}

#[derive(Deserialize)]
pub struct ListenConfig {
    id: u32,
    locale: String,
    words: Vec<String>,
    engine: String,
}

fn helper() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let path = exe.with_file_name("repohub-voice");
    if cfg!(target_os = "macos") && path.exists() {
        Ok(path)
    } else {
        Err("Voice isn't available in this build of RepoHub.".into())
    }
}

fn spawn(arg: &str) -> Result<Child, String> {
    Command::new(helper()?)
        .arg(arg)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Couldn't start the voice helper: {e}"))
}

/// What this Mac supports: `{speech, model}`, where `model` is why Apple's
/// language model can't be used (empty when it can). None without the helper.
#[tauri::command]
pub async fn voice_probe() -> Option<Value> {
    tauri::async_runtime::spawn_blocking(|| request("probe", "", Duration::from_secs(10)).ok())
        .await
        .ok()
        .flatten()
}

#[tauri::command]
pub fn voice_start(app: AppHandle, state: State<'_, VoiceState>, config: ListenConfig) -> Result<(), String> {
    let mut slot = state.session.lock().map_err(|e| e.to_string())?;
    if let Some((_, mut old)) = slot.take() {
        let _ = old.write_all(b"cancel\n");
    }
    let mut child = spawn("listen")?;
    let mut stdin = child.stdin.take().ok_or("no stdin")?;
    let stdout = child.stdout.take().ok_or("no stdout")?;
    let line = json!({ "locale": config.locale, "words": config.words, "engine": config.engine }).to_string() + "\n";
    stdin.write_all(line.as_bytes()).map_err(|e| e.to_string())?;
    let id = config.id;
    *slot = Some((id, stdin));

    let session = state.session.clone();
    std::thread::spawn(move || {
        let mut done = false;
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            let Ok(mut v) = serde_json::from_str::<Value>(&line) else { continue };
            done = v["t"] == "done";
            v["id"] = id.into();
            let _ = app.emit_to("main", "voice", v);
        }
        let _ = child.wait();
        if !done {
            // The helper died: what was heard so far is already in the UI.
            let _ = app.emit_to("main", "voice", json!({ "id": id, "t": "error", "code": "failed", "message": "Dictation stopped unexpectedly." }));
            let _ = app.emit_to("main", "voice", json!({ "id": id, "t": "done" }));
        }
        if let Ok(mut s) = session.lock() {
            if s.as_ref().is_some_and(|(i, _)| *i == id) {
                *s = None;
            }
        }
    });
    Ok(())
}

/// Ends the dictation: "stop" finishes the last words first, "cancel" drops them.
#[tauri::command]
pub fn voice_end(state: State<'_, VoiceState>, id: u32, cancel: bool) -> Result<(), String> {
    let mut slot = state.session.lock().map_err(|e| e.to_string())?;
    if let Some((i, stdin)) = slot.as_mut() {
        if *i == id {
            let _ = stdin.write_all(if cancel { b"cancel\n" } else { b"stop\n" });
        }
    }
    Ok(())
}

/// Runs a prompt on Apple's on-device model.
#[tauri::command]
pub async fn voice_compose(instructions: String, prompt: String) -> Result<String, String> {
    let input = json!({ "instructions": instructions, "prompt": prompt }).to_string();
    let v = tauri::async_runtime::spawn_blocking(move || request("compose", &input, COMPOSE_TIMEOUT))
        .await
        .map_err(|e| e.to_string())??;
    v["text"].as_str().map(str::to_owned).ok_or_else(|| "The model returned nothing.".into())
}

/// One request, one answer: the first line that isn't an error.
fn request(arg: &str, input: &str, timeout: Duration) -> Result<Value, String> {
    let mut child = spawn(arg)?;
    let mut stdin = child.stdin.take().ok_or("no stdin")?;
    let stdout = child.stdout.take().ok_or("no stdout")?;
    stdin.write_all(input.as_bytes()).map_err(|e| e.to_string())?;
    drop(stdin);

    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if tx.send(line).is_err() {
                break;
            }
        }
    });
    let deadline = Instant::now() + timeout;
    let mut result = Err("The voice helper gave no answer.".to_string());
    while let Ok(line) = rx.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
        let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
        if v["t"] == "error" {
            result = Err(v["message"].as_str().unwrap_or("Failed").to_string());
        } else if v["t"] != "done" {
            result = Ok(v);
        }
        break;
    }
    let _ = child.kill();
    let _ = child.wait();
    result
}
