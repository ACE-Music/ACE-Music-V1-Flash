//! Desktop network mirror probing for GitHub, HuggingFace, HF Mirror, and ModelScope.

use serde::Serialize;
use std::time::{Duration, Instant};

#[derive(Serialize)]
pub struct NetworkTarget {
    pub name: &'static str,
    pub url: &'static str,
    pub ok: bool,
    pub status: Option<u16>,
    pub latency_ms: u64,
    pub error: Option<String>,
}

#[derive(Serialize)]
pub struct NetworkProbeReport {
    pub targets: Vec<NetworkTarget>,
    pub recommended_source: &'static str,
    pub recommended_hf_endpoint: Option<&'static str>,
}

fn probe_one(name: &'static str, url: &'static str) -> NetworkTarget {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(6)))
        .http_status_as_error(false)
        .build()
        .into();
    let start = Instant::now();
    match agent.head(url).call() {
        Ok(resp) => {
            let status = resp.status().as_u16();
            NetworkTarget {
                name,
                url,
                ok: status < 500,
                status: Some(status),
                latency_ms: start.elapsed().as_millis() as u64,
                error: None,
            }
        }
        Err(err) => NetworkTarget {
            name,
            url,
            ok: false,
            status: None,
            latency_ms: start.elapsed().as_millis() as u64,
            error: Some(err.to_string()),
        },
    }
}

pub fn recommend_source(targets: &[NetworkTarget]) -> (&'static str, Option<&'static str>) {
    let hf_ok = targets.iter().find(|t| t.name == "HuggingFace").is_some_and(|t| t.ok);
    let mirror_ok = targets.iter().find(|t| t.name == "HF Mirror").is_some_and(|t| t.ok);
    let ms_ok = targets.iter().find(|t| t.name == "ModelScope").is_some_and(|t| t.ok);

    if hf_ok {
        ("huggingface", None)
    } else if ms_ok {
        (
            "modelscope",
            if mirror_ok { Some("https://hf-mirror.com") } else { None },
        )
    } else if mirror_ok {
        ("huggingface", Some("https://hf-mirror.com"))
    } else {
        ("huggingface", None)
    }
}

pub fn probe_network() -> NetworkProbeReport {
    let targets = vec![
        probe_one("GitHub Releases", "https://github.com"),
        probe_one("HuggingFace", "https://huggingface.co"),
        probe_one("HF Mirror", "https://hf-mirror.com"),
        probe_one("ModelScope", "https://modelscope.cn"),
    ];
    let (recommended_source, recommended_hf_endpoint) = recommend_source(&targets);
    NetworkProbeReport {
        targets,
        recommended_source,
        recommended_hf_endpoint,
    }
}

#[cfg(test)]
mod tests {
    use super::{NetworkTarget, recommend_source};

    fn target(name: &'static str, ok: bool) -> NetworkTarget {
        NetworkTarget {
            name,
            url: "https://example.com",
            ok,
            status: if ok { Some(200) } else { None },
            latency_ms: 10,
            error: None,
        }
    }

    #[test]
    fn recommends_fastest_reachable_mirror() {
        assert_eq!(
            recommend_source(&[target("HuggingFace", true), target("ModelScope", true)]),
            ("huggingface", None)
        );
        assert_eq!(
            recommend_source(&[
                target("HuggingFace", false),
                target("HF Mirror", true),
                target("ModelScope", true),
            ]),
            ("modelscope", Some("https://hf-mirror.com"))
        );
        assert_eq!(
            recommend_source(&[
                target("HuggingFace", false),
                target("HF Mirror", true),
                target("ModelScope", false),
            ]),
            ("huggingface", Some("https://hf-mirror.com"))
        );
    }
}
