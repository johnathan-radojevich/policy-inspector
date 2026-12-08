// Policy lookups and the ServiceNow and Agility calls will live here as Tauri
// commands; the UI still reads mock data for those from `src/domain/source.ts`.
// The HTTP client below is real.

use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
struct HttpRequest {
    method: String,
    url: String,
    headers: Vec<(String, String)>,
    body: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct HttpResponse {
    status: u16,
    status_text: String,
    headers: Vec<(String, String)>,
    body: String,
    elapsed_ms: u64,
}

/// Sends one request for the built-in HTTP client and returns whatever comes
/// back, whatever its status. Fails only when there is no response at all.
#[tauri::command]
async fn http_send(request: HttpRequest) -> Result<HttpResponse, String> {
    let method = reqwest::Method::from_bytes(request.method.as_bytes())
        .map_err(|_| format!("\"{}\" is not an HTTP method.", request.method))?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())?;

    let mut call = client.request(method, &request.url);
    for (name, value) in &request.headers {
        call = call.header(name, value);
    }
    if let Some(body) = request.body {
        call = call.body(body);
    }

    let started = Instant::now();
    let response = call.send().await.map_err(describe)?;
    let status = response.status();
    let headers = response
        .headers()
        .iter()
        .map(|(name, value)| (name.to_string(), String::from_utf8_lossy(value.as_bytes()).into_owned()))
        .collect();
    let bytes = response.bytes().await.map_err(describe)?;

    Ok(HttpResponse {
        status: status.as_u16(),
        status_text: status.canonical_reason().unwrap_or("").to_string(),
        headers,
        body: String::from_utf8_lossy(&bytes).into_owned(),
        elapsed_ms: started.elapsed().as_millis() as u64,
    })
}

/// Writes the files of an exported collection into `parent/name`, creating
/// folders as needed and replacing files of the same name. Returns the folder.
#[tauri::command]
fn write_collection(parent: String, name: String, files: Vec<(String, String)>) -> Result<String, String> {
    use std::path::{Component, Path};

    // Every path must stay inside the collection folder.
    let inside = |path: &str| Path::new(path).components().all(|c| matches!(c, Component::Normal(_)));
    if !inside(&name) || files.iter().any(|(path, _)| !inside(path)) {
        return Err("The collection contains a file path that is not allowed.".into());
    }

    let folder = Path::new(&parent).join(&name);
    for (path, content) in &files {
        let target = folder.join(path);
        if let Some(dir) = target.parent() {
            std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
        }
        std::fs::write(&target, content).map_err(|e| format!("{}: {e}", target.display()))?;
    }
    Ok(folder.display().to_string())
}

/// The error with its causes, since the top-level message alone ("error
/// sending request") does not say what went wrong.
fn describe(error: reqwest::Error) -> String {
    let mut message = error.to_string();
    let mut source = std::error::Error::source(&error);
    while let Some(cause) = source {
        message.push_str(": ");
        message.push_str(&cause.to_string());
        source = cause.source();
    }
    message
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![http_send, write_collection])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
