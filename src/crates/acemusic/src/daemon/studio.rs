//! Studio MusicXML (.mxl) extraction route.

use super::{App, api::Reply};
use anyhow::{Context, Result, bail};
use serde_json::{Value, json};
use std::{io::Write, process::Stdio, sync::Arc};

fn run_studio_python(op: &str, payload: &Value) -> Result<Value> {
    let mut command = crate::service::python_command();
    command
        .args(["-m", "acemusic.studio", op])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = command
        .spawn()
        .context("Cannot start Python for Studio helper; set ACEMUSIC_PYTHON")?;
    if let Some(mut stdin) = child.stdin.take() {
        let encoded = serde_json::to_vec(payload)?;
        stdin.write_all(&encoded)?;
    }
    let output = child.wait_with_output()?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        if let Ok(err_json) = serde_json::from_slice::<Value>(&output.stderr)
            && let Some(msg) = err_json["error"].as_str()
        {
            bail!("{msg}");
        }
        let trimmed = stderr.trim();
        bail!(
            "{}",
            if trimmed.is_empty() {
                format!("Studio helper '{op}' failed with status {}", output.status)
            } else {
                trimmed.to_string()
            }
        );
    }
    serde_json::from_slice(&output.stdout).context("Invalid JSON from Studio helper")
}

pub(super) fn dispatch(
    _app: &Arc<App>,
    method: &str,
    path: &str,
    data: &Value,
) -> Result<Option<Reply>> {
    if method == "POST" && path == "/api/studio/extract-mxl" {
        let b64 = data["data_b64"].as_str().context("Missing data_b64")?;
        return Ok(Some(Reply::json(run_studio_python(
            "extract_mxl",
            &json!({"data_b64": b64}),
        )?)?));
    }
    Ok(None)
}
