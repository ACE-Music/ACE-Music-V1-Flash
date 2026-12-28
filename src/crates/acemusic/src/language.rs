//! Language models that run on this computer: found where Ollama and LM Studio answer, or at an
//! address the user entered (llama.cpp, vLLM, Jan and others speak the same protocol), and asked
//! for one reply at a time. Nothing here goes to the internet: Ollama's cloud models are left out.
use anyhow::{Context, Result, bail, ensure};
use serde_json::{Value, json};
use std::{
    env,
    io::{BufRead, BufReader},
    time::Duration,
};

/// What a conversation may fill. Ollama gives a model far less unless it is asked for more, and
/// then forgets the tools without a word.
const CONTEXT: u64 = 16_384;

/// Models worth having for this work: small, able to use tools and to see. Sizes in GB.
/// Each was tried with the tools of this program; see docs/APP.md.
pub const SUGGESTED: [(&str, f64); 3] = [
    ("qwen3.5:4b", 3.3),
    ("qwen3.5:9b", 6.6),
    ("gpt-oss:20b", 13.8),
];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Ollama,
    /// `/v1/chat/completions`, as LM Studio, llama.cpp and vLLM have it.
    OpenAi,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Model {
    pub server: String,
    pub kind: Kind,
    pub id: String,
    pub tools: bool,
    pub vision: bool,
    pub thinks: bool,
    pub context: Option<u64>,
    pub size: Option<u64>,
}

impl Model {
    fn shown(&self) -> Value {
        json!({"id": self.id, "tools": self.tools, "vision": self.vision, "size": self.size})
    }

    pub fn window(&self) -> u64 {
        self.context.map_or(CONTEXT, |most| most.min(CONTEXT))
    }
}

pub struct Server {
    pub name: &'static str,
    pub address: String,
    kind: Option<Kind>,
}

fn agent(longest: Duration) -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(Some(longest))
        .timeout_connect(Some(Duration::from_secs(2)))
        .http_status_as_error(false)
        // This computer is never behind the proxy.
        .proxy(None)
        .user_agent("acemusic")
        .build()
        .into()
}

fn get(url: &str) -> Option<Value> {
    let mut reply = agent(Duration::from_secs(4)).get(url).call().ok()?;
    reply.status().is_success().then_some(())?;
    reply.body_mut().read_json().ok()
}

fn post(url: &str, body: &Value) -> Option<Value> {
    let mut reply = agent(Duration::from_secs(4))
        .post(url)
        .send_json(body)
        .ok()?;
    reply.status().is_success().then_some(())?;
    reply.body_mut().read_json().ok()
}

/// An address as somebody types it: without a scheme, with a trailing `/v1` or slash.
pub fn address(typed: &str) -> Result<String> {
    let typed = typed.trim().trim_end_matches('/');
    let typed = typed.strip_suffix("/v1").unwrap_or(typed);
    let full = if typed.contains("://") {
        typed.to_owned()
    } else {
        format!("http://{typed}")
    };
    let url = url::Url::parse(&full).ok().filter(|url| {
        matches!(url.scheme(), "http" | "https")
            && url.host_str().is_some()
            && url.username().is_empty()
            && url.query().is_none()
    });
    ensure!(url.is_some(), "This is not an address: {typed}");
    Ok(full)
}

/// Where Ollama answers. `OLLAMA_HOST` may name what it listens on, `0.0.0.0` for example.
fn ollama() -> String {
    let named = env::var("OLLAMA_HOST").unwrap_or_default();
    let port = |text: &str| {
        text.rsplit(':')
            .next()
            .and_then(|port| port.parse::<u16>().ok())
    };
    match named.trim() {
        "" => "http://127.0.0.1:11434".into(),
        text if text.contains("0.0.0.0") || text.starts_with(':') => {
            format!("http://127.0.0.1:{}", port(text).unwrap_or(11434))
        }
        text => address(text)
            .map(|full| {
                if port(&full).is_some() {
                    full
                } else {
                    format!("{full}:11434")
                }
            })
            .unwrap_or_else(|_| "http://127.0.0.1:11434".into()),
    }
}

/// The places to look at. `own` is the address the user entered.
pub fn servers(own: Option<&str>) -> Vec<Server> {
    let mut list = vec![
        Server {
            name: "Ollama",
            address: ollama(),
            kind: Some(Kind::Ollama),
        },
        Server {
            name: "LM Studio",
            address: "http://127.0.0.1:1234".into(),
            kind: Some(Kind::OpenAi),
        },
    ];
    if let Some(address) = own
        && list.iter().all(|one| one.address != address)
    {
        list.push(Server {
            name: "",
            address: address.into(),
            kind: None,
        });
    }
    list
}

impl Server {
    /// Its models, or nothing when no such program answers.
    pub fn models(&self) -> Option<Vec<Model>> {
        match self.kind {
            Some(Kind::Ollama) => self.of_ollama(),
            Some(Kind::OpenAi) => self.of_openai(),
            None => self.of_ollama().or_else(|| self.of_openai()),
        }
    }

    fn of_ollama(&self) -> Option<Vec<Model>> {
        let list = get(&format!("{}/api/tags", self.address))?;
        let models = list["models"].as_array()?.iter().filter_map(|one| {
            let id = one["name"].as_str()?;
            // These run on Ollama's computers.
            if !one["remote_host"].is_null() || id.ends_with("-cloud") || id.ends_with(":cloud") {
                return None;
            }
            // Older versions tell what a model can do only when asked for it alone.
            let (mut able, mut context) = (
                one["capabilities"].clone(),
                one["details"]["context_length"].as_u64(),
            );
            if !able.is_array() || context.is_none() {
                let more = post(&format!("{}/api/show", self.address), &json!({"model": id}))
                    .unwrap_or_default();
                if !able.is_array() {
                    able = more["capabilities"].clone();
                }
                context = context.or_else(|| {
                    more["model_info"]
                        .as_object()?
                        .iter()
                        .find(|(name, _)| name.ends_with(".context_length"))?
                        .1
                        .as_u64()
                });
            }
            let can = |what: &str| {
                able.as_array()
                    .is_some_and(|list| list.iter().any(|one| one == what))
            };
            // Embedding models write nothing.
            if able.is_array() && !can("completion") {
                return None;
            }
            Some(Model {
                server: self.address.clone(),
                kind: Kind::Ollama,
                id: id.into(),
                tools: can("tools"),
                vision: can("vision"),
                thinks: can("thinking"),
                context,
                size: one["size"].as_u64(),
            })
        });
        Some(models.collect())
    }

    fn of_openai(&self) -> Option<Vec<Model>> {
        // LM Studio's own list tells what a model can do.
        let list = get(&format!("{}/api/v0/models", self.address))
            .filter(|list| list["data"].is_array())
            .or_else(|| get(&format!("{}/v1/models", self.address)))?;
        let models = list["data"].as_array()?.iter().filter_map(|one| {
            let id = one["id"].as_str()?;
            if one["type"] == "embeddings" || id.contains("embed") {
                return None;
            }
            let able = one["capabilities"].as_array();
            Some(Model {
                server: self.address.clone(),
                kind: Kind::OpenAi,
                id: id.into(),
                // Without word of it, trying is the only way to know.
                tools: able.is_none_or(|list| list.iter().any(|one| one == "tool_use")),
                vision: one["type"] == "vlm",
                thinks: false,
                context: one["loaded_context_length"]
                    .as_u64()
                    .or(one["max_context_length"].as_u64())
                    .or(one["meta"]["n_ctx"].as_u64())
                    .or(one["max_model_len"].as_u64()),
                size: None,
            })
        });
        Some(models.collect())
    }

    pub fn shown(&self, models: Option<&[Model]>) -> Value {
        json!({"name": self.name, "address": self.address, "found": models.is_some(),
            "models": models.unwrap_or_default().iter().map(Model::shown).collect::<Vec<_>>()})
    }
}

/// Every model here, with the servers they are on.
pub fn all(own: Option<&str>) -> Vec<(Server, Option<Vec<Model>>)> {
    let list = servers(own);
    let found: Vec<_> = std::thread::scope(|scope| {
        let asked: Vec<_> = list
            .iter()
            .map(|server| scope.spawn(|| server.models()))
            .collect();
        asked
            .into_iter()
            .map(|one| one.join().unwrap_or_default())
            .collect()
    });
    list.into_iter().zip(found).collect()
}

/// The model the user chose, while it is there; else the first that can use tools, else any.
pub fn choose(found: &[(Server, Option<Vec<Model>>)], saved: &Value) -> Option<Model> {
    let models = || found.iter().filter_map(|(_, list)| list.as_ref()).flatten();
    models()
        .find(|one| saved["model"] == one.id && saved["server"] == one.server)
        .or_else(|| models().find(|one| one.tools))
        .or_else(|| models().next())
        .cloned()
}

/// A call of a tool, as the model wrote it.
#[derive(Clone, Debug, PartialEq)]
pub struct Call {
    pub id: String,
    pub name: String,
    pub given: Value,
}

#[derive(Clone, Debug, Default)]
pub struct Message {
    /// `system`, `user`, `assistant` or `tool`.
    pub role: &'static str,
    pub text: String,
    /// What the model thought, which some want back while they use tools.
    pub thought: String,
    pub calls: Vec<Call>,
    /// The call a tool answers, and its name.
    pub answers: Option<(String, String)>,
    /// JPEG pictures as base64.
    pub pictures: Vec<String>,
}

impl Message {
    pub fn new(role: &'static str, text: impl Into<String>) -> Self {
        Self {
            role,
            text: text.into(),
            ..Self::default()
        }
    }

    fn to(&self, kind: Kind) -> Value {
        let mut out = json!({"role": self.role, "content": self.text});
        match kind {
            Kind::Ollama => {
                if !self.calls.is_empty() {
                    out["tool_calls"] = self
                        .calls
                        .iter()
                        .map(|call| json!({"function": {"name": call.name, "arguments": call.given}}))
                        .collect();
                    if !self.thought.is_empty() {
                        out["thinking"] = json!(self.thought);
                    }
                }
                if let Some((_, name)) = &self.answers {
                    out["tool_name"] = json!(name);
                }
                if !self.pictures.is_empty() {
                    out["images"] = json!(self.pictures);
                }
            }
            Kind::OpenAi => {
                if !self.calls.is_empty() {
                    out["tool_calls"] = self
                        .calls
                        .iter()
                        .map(|call| {
                            json!({"id": call.id, "type": "function",
                                "function": {"name": call.name, "arguments": call.given.to_string()}})
                        })
                        .collect();
                }
                if let Some((id, _)) = &self.answers {
                    out["tool_call_id"] = json!(id);
                }
                if !self.pictures.is_empty() {
                    let mut parts = vec![json!({"type": "text", "text": self.text})];
                    parts.extend(self.pictures.iter().map(|data| {
                        json!({"type": "image_url", "image_url": {"url": format!("data:image/jpeg;base64,{data}")}})
                    }));
                    out["content"] = json!(parts);
                }
            }
        }
        out
    }

    /// About how many tokens it takes. Chinese has about one for a letter, English for four.
    fn weight(&self) -> u64 {
        let text = |text: &str| {
            text.chars()
                .map(|letter| if letter.is_ascii() { 2 } else { 7 })
                .sum::<u64>()
                / 7
        };
        let calls: u64 = self
            .calls
            .iter()
            .map(|call| text(&call.given.to_string()) + 20)
            .sum();
        text(&self.text) + text(&self.thought) + calls + self.pictures.len() as u64 * 1200 + 8
    }
}

/// The messages that fit: the first (the instructions) and the newest. A tool's answer never
/// stands without its call, so what is left begins with something the user said.
pub fn fitting(messages: &[Message], room: u64) -> Vec<Message> {
    let Some((first, rest)) = messages.split_first() else {
        return Vec::new();
    };
    let mut left = room.saturating_sub(first.weight());
    let mut from = rest.len();
    for (at, one) in rest.iter().enumerate().rev() {
        let weight = one.weight();
        if weight > left {
            break;
        }
        left -= weight;
        if one.role == "user" && one.pictures.is_empty() {
            from = at;
        }
    }
    if from == rest.len() {
        // The last request alone is longer than that: its steps go, the request stays.
        from = rest
            .iter()
            .rposition(|one| one.role == "user" && one.pictures.is_empty())
            .unwrap_or(0);
        let mut kept = vec![first.clone()];
        kept.extend(rest.get(from).cloned());
        left = room.saturating_sub(kept.iter().map(Message::weight).sum());
        let mut tail = rest.len();
        for (at, one) in rest.iter().enumerate().skip(from + 1).rev() {
            let weight = one.weight();
            if weight > left {
                break;
            }
            left -= weight;
            if one.role == "assistant" {
                tail = at;
            }
        }
        kept.extend_from_slice(&rest[tail..]);
        return kept;
    }
    let mut kept = vec![first.clone()];
    kept.extend_from_slice(&rest[from..]);
    kept
}

/// A piece of a reply while it is written.
pub enum Piece<'a> {
    Text(&'a str),
    Thought(&'a str),
}

/// Ask for one reply. `tools` are described as MCP describes them. `hear` gets every piece and
/// ends the reply by returning false; what was written until then is returned.
pub fn reply(
    model: &Model,
    messages: &[Message],
    tools: &[Value],
    think: bool,
    mut hear: impl FnMut(Piece) -> bool,
) -> Result<Message> {
    let tools: Vec<Value> = tools
        .iter()
        .map(|tool| {
            json!({"type": "function", "function": {"name": tool["name"],
                "description": tool["description"], "parameters": tool["inputSchema"]}})
        })
        .collect();
    let written = json!(tools).to_string().len() as u64 / 4;
    // Room for the reply itself is left free.
    let room = model.window().saturating_sub(written + model.window() / 4);
    let messages: Vec<Value> = fitting(messages, room)
        .iter()
        .map(|message| message.to(model.kind))
        .collect();
    let mut body = json!({"model": model.id, "messages": messages, "stream": true});
    if !tools.is_empty() {
        body["tools"] = json!(tools);
    }
    let path = match model.kind {
        Kind::Ollama => {
            body["options"] = json!({"num_ctx": model.window()});
            body["keep_alive"] = json!("10m");
            if model.thinks && !think {
                // gpt-oss cannot stop thinking, only think less.
                body["think"] = if model.id.starts_with("gpt-oss") {
                    json!("low")
                } else {
                    json!(false)
                };
            }
            "/api/chat"
        }
        Kind::OpenAi => "/v1/chat/completions",
    };
    let mut answer = agent(Duration::from_secs(1800))
        .post(format!("{}{path}", model.server))
        .send_json(&body)
        .with_context(|| format!("{} does not answer at {}", model.id, model.server))?;
    if !answer.status().is_success() {
        let text = answer.body_mut().read_to_string().unwrap_or_default();
        let told = serde_json::from_str::<Value>(&text).unwrap_or_default();
        let told = told["error"]["message"]
            .as_str()
            .or(told["error"].as_str())
            .unwrap_or(text.trim());
        bail!(
            "{}: {}",
            model.id,
            told.chars().take(400).collect::<String>()
        );
    }
    let mut out = Message::new("assistant", "");
    let mut parts: Vec<(String, String, String)> = Vec::new();
    for line in BufReader::new(answer.body_mut().as_reader()).lines() {
        let line = line.context("The language model stopped in the middle of its reply")?;
        let line = line.strip_prefix("data:").unwrap_or(&line).trim();
        if line.is_empty() || line == "[DONE]" {
            continue;
        }
        let Ok(piece) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        if let Some(error) = piece["error"]
            .as_str()
            .or(piece["error"]["message"].as_str())
        {
            bail!("{}: {error}", model.id);
        }
        let new = match model.kind {
            Kind::Ollama => &piece["message"],
            Kind::OpenAi => &piece["choices"][0]["delta"],
        };
        let mut going = true;
        for thought in [
            &new["thinking"],
            &new["reasoning_content"],
            &new["reasoning"],
        ] {
            if let Some(text) = thought.as_str().filter(|text| !text.is_empty()) {
                out.thought.push_str(text);
                going &= hear(Piece::Thought(text));
                break;
            }
        }
        if let Some(text) = new["content"].as_str().filter(|text| !text.is_empty()) {
            out.text.push_str(text);
            going &= hear(Piece::Text(text));
        }
        for call in new["tool_calls"].as_array().into_iter().flatten() {
            let given = &call["function"]["arguments"];
            if model.kind == Kind::Ollama {
                parts.push((
                    String::new(),
                    call["function"]["name"].as_str().unwrap_or_default().into(),
                    given.to_string(),
                ));
                continue;
            }
            // A call comes in pieces, each with its place in the list.
            let at = call["index"].as_u64().unwrap_or(parts.len() as u64) as usize;
            ensure!(at <= 64, "The language model wrote an unreadable call");
            if parts.len() <= at {
                parts.resize(at + 1, Default::default());
            }
            let (id, name, arguments) = &mut parts[at];
            for (part, text) in [
                (id, &call["id"]),
                (name, &call["function"]["name"]),
                (arguments, given),
            ] {
                part.push_str(text.as_str().unwrap_or_default());
            }
        }
        if !going {
            return Ok(out);
        }
        if piece["done"] == true {
            break;
        }
    }
    out.calls = parts
        .into_iter()
        .filter(|(_, name, _)| !name.is_empty())
        .enumerate()
        .map(|(at, (id, name, given))| Call {
            id: if id.is_empty() {
                format!("call_{at}")
            } else {
                id
            },
            name,
            // What cannot be read is told to the model by the tool.
            given: serde_json::from_str(if given.trim().is_empty() {
                "{}"
            } else {
                &given
            })
            .unwrap_or(Value::Null),
        })
        .collect();
    // Some servers leave the thoughts of a model in its text.
    if let Some((thought, text)) = out.text.split_once("</think>") {
        out.thought = thought.trim_start_matches("<think>").trim().into();
        out.text = text.trim_start().into();
    }
    Ok(out)
}

/// Give the memory of the graphics card back before something else needs it. Only Ollama can.
pub fn unload(model: &Model) {
    if model.kind == Kind::Ollama {
        let _ = post(
            &format!("{}/api/generate", model.server),
            &json!({"model": model.id, "keep_alive": 0}),
        );
    }
}

/// Have Ollama download a model. `told` gets the bytes there are and all of them, and ends the
/// download by returning false; Ollama goes on from there the next time.
pub fn pull(id: &str, mut told: impl FnMut(u64, u64) -> bool) -> Result<bool> {
    let mut answer = agent(Duration::from_secs(24 * 3600))
        .post(format!("{}/api/pull", ollama()))
        .send_json(json!({"model": id, "stream": true}))
        .context("Ollama does not answer. Open it first")?;
    ensure!(
        answer.status().is_success(),
        "Ollama cannot download {id}: {}",
        answer
            .body_mut()
            .read_to_string()
            .unwrap_or_default()
            .trim()
    );
    let mut layers: Vec<(String, u64, u64)> = Vec::new();
    for line in BufReader::new(answer.body_mut().as_reader()).lines() {
        let piece: Value = serde_json::from_str(&line.context("The download was interrupted")?)?;
        if let Some(error) = piece["error"].as_str() {
            bail!("Ollama cannot download {id}: {error}");
        }
        if piece["status"] == "success" {
            return Ok(true);
        }
        if let (Some(layer), Some(total)) = (piece["digest"].as_str(), piece["total"].as_u64()) {
            let done = piece["completed"].as_u64().unwrap_or(0);
            match layers.iter_mut().find(|(name, ..)| name == layer) {
                Some(one) => one.1 = done,
                None => layers.push((layer.into(), done, total)),
            }
        }
        let sum = |part: fn(&(String, u64, u64)) -> u64| layers.iter().map(part).sum();
        if !told(sum(|one| one.1), sum(|one| one.2)) {
            return Ok(false);
        }
    }
    bail!("The download was interrupted")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::{Read, Write},
        net::TcpListener,
        sync::mpsc,
    };

    /// Answers every request with what `reply` gives for its path and body.
    fn stand_in(
        reply: impl Fn(&str, &Value) -> (u16, String) + Send + 'static,
    ) -> (String, mpsc::Receiver<(String, Value)>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let (told, asked) = mpsc::channel();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let mut stream = stream.unwrap();
                let mut lines = BufReader::new(stream.try_clone().unwrap());
                let mut first = String::new();
                lines.read_line(&mut first).unwrap();
                let (mut length, mut line) = (0, String::new());
                while lines.read_line(&mut line).unwrap() > 2 {
                    if let Some(size) = line.to_lowercase().strip_prefix("content-length:") {
                        length = size.trim().parse().unwrap();
                    }
                    line.clear();
                }
                let mut body = vec![0; length];
                lines.read_exact(&mut body).unwrap();
                let path = first.split(' ').nth(1).unwrap().to_owned();
                let body = serde_json::from_slice(&body).unwrap_or_default();
                let (status, text) = reply(&path, &body);
                let _ = told.send((path, body));
                let _ = write!(
                    stream,
                    "HTTP/1.1 {status} X\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{text}",
                    text.len()
                );
            }
        });
        (address, asked)
    }

    #[test]
    fn addresses_are_read_as_people_write_them() {
        assert_eq!(
            address("localhost:8080/v1/").unwrap(),
            "http://localhost:8080"
        );
        assert_eq!(address(" http://10.0.0.2:1 ").unwrap(), "http://10.0.0.2:1");
        for wrong in ["", "file:///etc/passwd", "http://a:b@c", "http://a/?q=1"] {
            assert!(address(wrong).is_err(), "{wrong}");
        }
    }

    #[test]
    fn ollama_tells_its_models_and_cloud_models_are_left_out() {
        let (server, _) = stand_in(|path, body| {
            (200, match (path, body["model"].as_str()) {
                ("/api/tags", _) => json!({"models": [
                    {"name": "old:1b", "size": 5},
                    {"name": "new:9b", "capabilities": ["completion", "tools", "vision", "thinking"], "details": {"context_length": 262144}},
                    {"name": "far:cloud"}, {"name": "x", "remote_host": "https://ollama.com"},
                    {"name": "embed", "capabilities": ["embedding"], "details": {"context_length": 1}}]}).to_string(),
                ("/api/show", Some("old:1b")) => json!({"capabilities": ["completion"], "model_info": {"llama.context_length": 4096}}).to_string(),
                _ => "{}".into(),
            })
        });
        let server = Server {
            name: "",
            address: server,
            kind: None,
        };
        let models = server.models().unwrap();
        assert_eq!(
            models.iter().map(|one| one.id.as_str()).collect::<Vec<_>>(),
            ["old:1b", "new:9b"]
        );
        assert_eq!((models[0].tools, models[0].window()), (false, 4096));
        assert_eq!(
            (models[1].tools, models[1].vision, models[1].window()),
            (true, true, CONTEXT)
        );
        let found = vec![(server, Some(models))];
        assert_eq!(choose(&found, &Value::Null).unwrap().id, "new:9b");
        let saved = json!({"model": "old:1b", "server": found[0].0.address});
        assert_eq!(choose(&found, &saved).unwrap().id, "old:1b");
    }

    fn model(server: String, kind: Kind) -> Model {
        Model {
            server,
            kind,
            id: "m".into(),
            tools: true,
            vision: true,
            thinks: true,
            context: None,
            size: None,
        }
    }

    #[test]
    fn a_reply_of_ollama_has_its_thoughts_words_and_calls() {
        let (server, asked) = stand_in(|_, _| {
            (200, [
                json!({"message": {"thinking": "hm"}}),
                json!({"message": {"content": "On "}}),
                json!({"message": {"content": "it", "tool_calls": [{"function": {"name": "list_songs", "arguments": {"limit": 3}}}]}}),
                json!({"message": {"content": ""}, "done": true}),
            ].map(|one| one.to_string()).join("\n"))
        });
        let mut heard = String::new();
        let tools =
            [json!({"name": "list_songs", "description": "d", "inputSchema": {"type": "object"}})];
        let said = reply(
            &model(server, Kind::Ollama),
            &[Message::new("system", "s"), Message::new("user", "u")],
            &tools,
            false,
            |piece| {
                if let Piece::Text(text) = piece {
                    heard.push_str(text);
                }
                true
            },
        )
        .unwrap();
        assert_eq!(
            (said.text.as_str(), said.thought.as_str(), heard.as_str()),
            ("On it", "hm", "On it")
        );
        assert_eq!(
            said.calls,
            [Call {
                id: "call_0".into(),
                name: "list_songs".into(),
                given: json!({"limit": 3})
            }]
        );
        let (path, body) = asked.recv().unwrap();
        assert_eq!(path, "/api/chat");
        assert_eq!(body["options"]["num_ctx"], CONTEXT);
        assert_eq!(body["think"], false);
        assert_eq!(body["tools"][0]["function"]["parameters"]["type"], "object");
    }

    #[test]
    fn a_call_in_pieces_is_put_together() {
        let (server, asked) = stand_in(|_, _| {
            let piece =
                |delta: Value| format!("data: {}\n\n", json!({"choices": [{"delta": delta}]}));
            (200, [
                piece(json!({"tool_calls": [{"index": 0, "id": "a", "function": {"name": "show_song", "arguments": "{\"so"}}]})),
                piece(json!({"tool_calls": [{"index": 0, "function": {"arguments": "ng\":\"x\"}"}}]})),
                piece(json!({"tool_calls": [{"index": 1, "id": "b", "function": {"name": "status", "arguments": "{oops"}}]})),
                "data: [DONE]\n\n".into(),
            ].concat())
        });
        let mut picture = Message::new("user", "look");
        picture.pictures.push("QUJD".into());
        let said = reply(
            &model(server, Kind::OpenAi),
            &[
                Message::new("system", "s"),
                Message::new("user", "u"),
                picture,
            ],
            &[],
            true,
            |_| true,
        )
        .unwrap();
        assert_eq!(
            said.calls[0],
            Call {
                id: "a".into(),
                name: "show_song".into(),
                given: json!({"song": "x"})
            }
        );
        assert!(said.calls[1].given.is_null());
        let (path, body) = asked.recv().unwrap();
        assert_eq!(path, "/v1/chat/completions");
        assert_eq!(
            body["messages"][2]["content"][1]["image_url"]["url"],
            "data:image/jpeg;base64,QUJD"
        );
    }

    #[test]
    fn a_refusal_says_why() {
        let (server, _) = stand_in(|_, _| (404, r#"{"error":"model 'm' not found"}"#.into()));
        let failure = reply(
            &model(server, Kind::Ollama),
            &[Message::new("user", "u")],
            &[],
            true,
            |_| true,
        )
        .unwrap_err();
        assert_eq!(failure.to_string(), "m: model 'm' not found");
    }

    #[test]
    fn a_long_conversation_keeps_its_instructions_and_never_an_answer_without_its_call() {
        let long = "word ".repeat(400);
        let mut talk = vec![Message::new("system", "rules")];
        for turn in 0..5 {
            talk.push(Message::new("user", format!("{turn} {long}")));
            let mut call = Message::new("assistant", "");
            call.calls.push(Call {
                id: "1".into(),
                name: "t".into(),
                given: json!({}),
            });
            talk.push(call);
            talk.push(Message {
                answers: Some(("1".into(), "t".into())),
                ..Message::new("tool", &*long)
            });
        }
        let kept = fitting(&talk, 2_800);
        assert!(kept.len() < talk.len());
        assert_eq!((kept[0].text.as_str(), kept[1].role), ("rules", "user"));
        // One request with more steps than fit keeps the request and the newest steps.
        let mut steps = talk[..2].to_vec();
        for _ in 0..6 {
            steps.extend_from_slice(&talk[2..4]);
        }
        let kept = fitting(&steps, 2_800);
        assert_eq!(
            kept.iter().take(3).map(|one| one.role).collect::<Vec<_>>(),
            ["system", "user", "assistant"]
        );
        assert!(kept.len() < steps.len());
    }
}
