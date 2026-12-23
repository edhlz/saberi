//! Model providers. Two wire formats cover everything:
//! - `anthropic`: the Messages API
//! - `openai`: any OpenAI-compatible endpoint (OpenAI, OpenRouter, DeepSeek, Groq,
//!   and local runtimes: Ollama, LM Studio, llama.cpp server, vLLM)
//!
//! Keys stay in the backend. The webview names a provider by id and never sees them.

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::ipc::Channel;

#[derive(Serialize, Deserialize, Clone, Default)]
pub struct Provider {
    pub id: String,
    pub kind: String, // "anthropic" | "openai"
    pub name: String,
    pub base_url: String,
    #[serde(default)]
    pub api_key: String,
}

#[derive(Deserialize, Clone)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Part {
    /// `cache` marks the end of a prompt prefix the provider may cache (Anthropic).
    Text {
        text: String,
        #[serde(default)]
        cache: bool,
    },
    /// Base64 payload without the `data:` prefix.
    Image { media_type: String, data: String },
}

#[derive(Deserialize, Clone)]
pub struct ChatMessage {
    pub role: String, // "user" | "assistant"
    pub content: Vec<Part>,
}

#[derive(Deserialize)]
pub struct ChatRequest {
    pub provider_id: String,
    pub model: String,
    #[serde(default)]
    pub system: String,
    pub messages: Vec<ChatMessage>,
    #[serde(default = "default_max_tokens")]
    pub max_tokens: u32,
    /// Lets the provider cache the system prompt (Anthropic).
    #[serde(default)]
    pub cache_system: bool,
}

fn default_max_tokens() -> u32 {
    4096
}

#[derive(Serialize, Clone)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum LlmEvent {
    Delta { text: String },
    /// `input` counts uncached prompt tokens; cache reads and writes are billed differently.
    Usage { input: u64, output: u64, cache_read: u64, cache_write: u64 },
    Done,
    Error { message: String },
}

fn trim_base(url: &str) -> &str {
    url.trim_end_matches('/')
}

// ---------- request bodies ----------

fn anthropic_body(req: &ChatRequest) -> Value {
    let messages: Vec<Value> = req
        .messages
        .iter()
        .map(|m| {
            let content: Vec<Value> = m
                .content
                .iter()
                .map(|p| match p {
                    Part::Text { text, cache } => {
                        let mut b = json!({ "type": "text", "text": text });
                        if *cache {
                            b["cache_control"] = json!({ "type": "ephemeral" });
                        }
                        b
                    }
                    Part::Image { media_type, data } => json!({
                        "type": "image",
                        "source": { "type": "base64", "media_type": media_type, "data": data }
                    }),
                })
                .collect();
            json!({ "role": m.role, "content": content })
        })
        .collect();
    let mut body = json!({
        "model": req.model,
        "max_tokens": req.max_tokens,
        "messages": messages,
        "stream": true
    });
    if !req.system.is_empty() {
        body["system"] = if req.cache_system {
            json!([{ "type": "text", "text": req.system, "cache_control": { "type": "ephemeral" } }])
        } else {
            json!(req.system)
        };
    }
    body
}

fn openai_body(req: &ChatRequest, base_url: &str) -> Value {
    let mut messages = vec![json!({ "role": "system", "content": req.system })];
    for m in &req.messages {
        let text_only = m.content.iter().all(|p| matches!(p, Part::Text { .. }));
        let content = if text_only {
            // Plain strings are the most portable form for local runtimes.
            Value::String(
                m.content
                    .iter()
                    .filter_map(|p| match p {
                        Part::Text { text, .. } => Some(text.as_str()),
                        _ => None,
                    })
                    .collect::<Vec<_>>()
                    .join("\n\n"),
            )
        } else {
            Value::Array(
                m.content
                    .iter()
                    .map(|p| match p {
                        Part::Text { text, .. } => json!({ "type": "text", "text": text }),
                        Part::Image { media_type, data } => json!({
                            "type": "image_url",
                            "image_url": { "url": format!("data:{media_type};base64,{data}") }
                        }),
                    })
                    .collect(),
            )
        };
        messages.push(json!({ "role": m.role, "content": content }));
    }
    let mut body = json!({
        "model": req.model,
        "messages": messages,
        "stream": true,
        "stream_options": { "include_usage": true }
    });
    // OpenAI's current models reject `max_tokens`; everyone else expects it.
    let key = if base_url.contains("api.openai.com") { "max_completion_tokens" } else { "max_tokens" };
    body[key] = json!(req.max_tokens);
    body
}

// ---------- streaming ----------

#[derive(Default)]
struct Usage {
    input: u64,
    output: u64,
    cache_read: u64,
    cache_write: u64,
}

/// Parses one SSE `data:` payload. Returns false when the stream is finished.
fn handle_payload(kind: &str, data: &str, ch: &Channel<LlmEvent>, usage: &mut Usage) -> Result<bool, String> {
    if data == "[DONE]" {
        return Ok(false);
    }
    let v: Value = match serde_json::from_str(data) {
        Ok(v) => v,
        Err(_) => return Ok(true), // keep-alives and comments
    };
    if let Some(e) = v.get("error") {
        let msg = e.get("message").and_then(Value::as_str).unwrap_or("provider error");
        return Err(msg.to_owned());
    }
    if kind == "anthropic" {
        match v.get("type").and_then(Value::as_str) {
            Some("content_block_delta") => {
                if let Some(t) = v.pointer("/delta/text").and_then(Value::as_str) {
                    let _ = ch.send(LlmEvent::Delta { text: t.to_owned() });
                }
            }
            Some("message_start") => {
                let n = |k: &str| v.pointer(&format!("/message/usage/{k}")).and_then(Value::as_u64).unwrap_or(0);
                usage.input = n("input_tokens");
                usage.cache_read = n("cache_read_input_tokens");
                usage.cache_write = n("cache_creation_input_tokens");
            }
            Some("message_delta") => {
                if let Some(o) = v.pointer("/usage/output_tokens").and_then(Value::as_u64) {
                    usage.output = o;
                }
            }
            Some("message_stop") => return Ok(false),
            _ => {}
        }
    } else {
        if let Some(t) = v.pointer("/choices/0/delta/content").and_then(Value::as_str) {
            if !t.is_empty() {
                let _ = ch.send(LlmEvent::Delta { text: t.to_owned() });
            }
        }
        if let Some(u) = v.get("usage").filter(|u| !u.is_null()) {
            usage.input = u.get("prompt_tokens").and_then(Value::as_u64).unwrap_or(usage.input);
            usage.output = u.get("completion_tokens").and_then(Value::as_u64).unwrap_or(usage.output);
        }
    }
    Ok(true)
}

pub async fn stream_chat(http: reqwest::Client, provider: Provider, req: ChatRequest, ch: Channel<LlmEvent>) {
    if let Err(message) = stream_inner(&http, &provider, &req, &ch).await {
        let _ = ch.send(LlmEvent::Error { message });
    }
}

async fn stream_inner(http: &reqwest::Client, p: &Provider, req: &ChatRequest, ch: &Channel<LlmEvent>) -> Result<(), String> {
    let base = trim_base(&p.base_url);
    let builder = if p.kind == "anthropic" {
        http.post(format!("{base}/v1/messages"))
            .header("x-api-key", &p.api_key)
            .header("anthropic-version", "2023-06-01")
            .json(&anthropic_body(req))
    } else {
        let mut b = http.post(format!("{base}/chat/completions")).json(&openai_body(req, base));
        if !p.api_key.is_empty() {
            b = b.bearer_auth(&p.api_key);
        }
        b
    };

    let resp = builder.send().await.map_err(|e| format!("request failed: {e}"))?;
    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        let detail = serde_json::from_str::<Value>(&body)
            .ok()
            .and_then(|v| v.pointer("/error/message").and_then(Value::as_str).map(str::to_owned))
            .unwrap_or(body);
        return Err(format!("{status}: {detail}"));
    }

    let mut usage = Usage::default();
    let mut buf: Vec<u8> = Vec::with_capacity(8192);
    let mut stream = resp.bytes_stream();
    'outer: while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| format!("stream error: {e}"))?;
        buf.extend_from_slice(&chunk);
        // Process complete lines; keep the remainder for the next chunk.
        let mut start = 0;
        while let Some(pos) = buf[start..].iter().position(|&b| b == b'\n') {
            let line = &buf[start..start + pos];
            start += pos + 1;
            let line = std::str::from_utf8(line).unwrap_or("").trim_end_matches('\r');
            if let Some(data) = line.strip_prefix("data:") {
                if !handle_payload(&p.kind, data.trim_start(), ch, &mut usage)? {
                    break 'outer;
                }
            }
        }
        buf.drain(..start);
    }

    let _ = ch.send(LlmEvent::Usage {
        input: usage.input,
        output: usage.output,
        cache_read: usage.cache_read,
        cache_write: usage.cache_write,
    });
    let _ = ch.send(LlmEvent::Done);
    Ok(())
}

pub async fn list_models(http: &reqwest::Client, p: &Provider) -> Result<Vec<String>, String> {
    let base = trim_base(&p.base_url);
    let url = if p.kind == "anthropic" { format!("{base}/v1/models?limit=100") } else { format!("{base}/models") };
    let mut b = http.get(url);
    if p.kind == "anthropic" {
        b = b.header("x-api-key", &p.api_key).header("anthropic-version", "2023-06-01");
    } else if !p.api_key.is_empty() {
        b = b.bearer_auth(&p.api_key);
    }
    let resp = b.send().await.map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("{}", resp.status()));
    }
    let v: Value = resp.json().await.map_err(|e| e.to_string())?;
    let mut ids: Vec<String> = v
        .get("data")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(|m| m.get("id").and_then(Value::as_str).map(str::to_owned)).collect())
        .unwrap_or_default();
    ids.sort();
    Ok(ids)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn req(v: Value) -> ChatRequest {
        serde_json::from_value(v).unwrap()
    }

    #[test]
    fn the_system_prompt_is_cached_as_a_block() {
        let r = req(json!({
            "provider_id": "anthropic", "model": "m", "system": "rules", "cache_system": true,
            "messages": []
        }));
        let b = anthropic_body(&r);
        assert_eq!(b["system"][0]["text"], "rules");
        assert_eq!(b["system"][0]["cache_control"]["type"], "ephemeral");
    }
}
