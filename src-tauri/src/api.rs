use std::{fmt, io, sync::Arc};

use axum::{
    body::Body,
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Path, Request, State,
    },
    http::{header, HeaderValue, Method, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use serde_json::{json, Value};
use tokio_util::io::ReaderStream;

use crate::{
    files,
    patch::Patch,
    schema::{Asset, PinRecord},
    store::Store,
    Result, ADDRESS,
};

#[derive(Debug)]
pub struct Error(StatusCode, String);

impl Error {
    pub fn bad(msg: &str) -> Self {
        Self(StatusCode::BAD_REQUEST, msg.into())
    }
    pub fn missing(msg: &str) -> Self {
        Self(StatusCode::NOT_FOUND, msg.into())
    }
    pub fn conflict(msg: &str) -> Self {
        Self(StatusCode::CONFLICT, msg.into())
    }
    pub fn internal(msg: &str) -> Self {
        Self(StatusCode::INTERNAL_SERVER_ERROR, msg.into())
    }
}
impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        self.1.fmt(f)
    }
}
impl std::error::Error for Error {}
impl From<io::Error> for Error {
    fn from(e: io::Error) -> Self {
        Self::internal(&e.to_string())
    }
}
impl From<serde_json::Error> for Error {
    fn from(e: serde_json::Error) -> Self {
        Self::internal(&e.to_string())
    }
}
impl IntoResponse for Error {
    fn into_response(self) -> Response {
        (self.0, Json(json!({ "error": self.1 }))).into_response()
    }
}

pub fn router(store: Arc<Store>) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/pins", get(list).post(upsert))
        .route("/pins/{slug}/resolve", post(resolve))
        .route("/pins/{slug}/writeback", post(writeback))
        .route("/assets/{name}", get(download).post(upload))
        .route("/ws", get(websocket))
        .layer(middleware::from_fn(local_access))
        .with_state(store)
}

fn allowed(origin: &HeaderValue) -> bool {
    let Ok(value) = origin.to_str() else {
        return false;
    };
    matches!(
        value,
        "http://127.0.0.1:5173"
            | "http://localhost:5173"
            | "tauri://localhost"
            | "http://tauri.localhost"
            | "https://tauri.localhost"
    ) || (value.contains("://") && std::env::var("PINPOINT_ALLOWED_ORIGIN").as_deref() == Ok(value))
}

/// Enforce the browser boundary before dispatching even simple POSTs and WS
/// upgrades. The exact Host check also blocks arbitrary DNS-rebinding hosts.
/// Local non-browser clients (e.g. MCP stdio) normally omit Origin.
async fn local_access(request: Request, next: Next) -> Response {
    let headers = request.headers();
    let origin = headers.get(header::ORIGIN).cloned();
    if headers.get(header::HOST).is_none_or(|v| v != ADDRESS)
        || headers.get_all(header::ORIGIN).iter().count() > 1
        || origin.as_ref().is_some_and(|o| !allowed(o))
        || (origin.is_none()
            && headers.contains_key("sec-fetch-site")
            && request.method() != Method::GET)
    {
        return StatusCode::FORBIDDEN.into_response();
    }

    let mut response = if request.method() == Method::OPTIONS {
        StatusCode::NO_CONTENT.into_response()
    } else {
        next.run(request).await
    };
    let headers = response.headers_mut();
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    headers.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    if let Some(origin) = origin {
        headers.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, origin);
        headers.insert(header::VARY, HeaderValue::from_static("Origin"));
        headers.insert(
            header::ACCESS_CONTROL_ALLOW_METHODS,
            HeaderValue::from_static("GET, POST, OPTIONS"),
        );
        headers.insert(
            header::ACCESS_CONTROL_ALLOW_HEADERS,
            HeaderValue::from_static("Content-Type"),
        );
    }
    response
}

async fn health(State(store): State<Arc<Store>>) -> Json<Value> {
    let path = store.workspace.to_string_lossy();
    #[cfg(windows)]
    let workspace = match path.strip_prefix(r"\\?\UNC\") {
        Some(share) => format!(r"\\{share}"),
        None => path.strip_prefix(r"\\?\").unwrap_or(&path).to_owned(),
    };
    #[cfg(not(windows))]
    let workspace = path;
    Json(json!({ "ok": true, "workspace": workspace }))
}

async fn list(State(store): State<Arc<Store>>) -> Json<Vec<PinRecord>> {
    Json(store.pins.borrow().clone())
}

async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T> + Send + 'static,
) -> Result<Json<T>> {
    tokio::task::spawn_blocking(f)
        .await
        .map_err(|_| Error::internal("Local storage worker failed"))?
        .map(Json)
}

async fn upsert(
    State(store): State<Arc<Store>>,
    Json(pin): Json<PinRecord>,
) -> Result<Json<PinRecord>> {
    blocking(move || store.upsert(pin)).await
}

async fn resolve(
    State(store): State<Arc<Store>>,
    Path(slug): Path<String>,
) -> Result<Json<PinRecord>> {
    blocking(move || store.resolve(&slug)).await
}

async fn writeback(
    State(store): State<Arc<Store>>,
    Path(slug): Path<String>,
) -> Result<Json<Patch>> {
    blocking(move || store.writeback(&slug)).await
}

async fn upload(
    State(store): State<Arc<Store>>,
    Path(name): Path<String>,
    body: Body,
) -> Result<Json<Asset>> {
    files::upload(&store.home, name, body).await.map(Json)
}

async fn download(State(store): State<Arc<Store>>, Path(name): Path<String>) -> Result<Response> {
    let path = files::staged(&store.home, &name)?;
    let file = tokio::fs::File::open(path).await?;
    let body = Body::from_stream(ReaderStream::new(file));
    Ok(([(header::CONTENT_TYPE, files::mime(&name)?)], body).into_response())
}

async fn websocket(State(store): State<Arc<Store>>, ws: WebSocketUpgrade) -> Response {
    ws.on_upgrade(move |socket| subscribe(store, socket))
}

async fn subscribe(store: Arc<Store>, mut socket: WebSocket) {
    // Send an initial snapshot on each (re)connect. A slow client only needs
    // the latest committed state, so updates coalesce without a backlog.
    let mut pins = store.pins.subscribe();
    let mut toggles = store.toggles.subscribe();
    pins.mark_changed();
    loop {
        let event = tokio::select! {
            update = pins.changed() => {
                if update.is_err() { break; }
                json!({ "type": "pins", "pins": &*pins.borrow_and_update() })
            }
            update = toggles.recv() => {
                if update.is_err() { continue; }
                json!({ "type": "toggle" })
            }
            incoming = socket.recv() => match incoming {
                Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                _ => continue,
            }
        };
        if socket
            .send(Message::Text(event.to_string().into()))
            .await
            .is_err()
        {
            break;
        }
    }
}
