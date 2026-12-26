use std::{
    env, fs,
    path::PathBuf,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc,
    },
    time::Duration,
};

use axum::{
    body::{to_bytes, Body},
    http::{Request, StatusCode},
    response::Response,
};
use futures_util::StreamExt;
use serde_json::{json, Value};
use tower::ServiceExt;

use crate::{
    api, files, patch,
    schema::{Color, PinRecord, Status, Target},
    store::Store,
    ADDRESS,
};

struct Fixture(PathBuf);
impl Fixture {
    fn new() -> Self {
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let path = env::temp_dir().join(format!(
            "pinpoint-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir(&path).unwrap();
        Self(path)
    }
    fn store(&self) -> Arc<Store> {
        Arc::new(Store::open(&self.0, &self.0).unwrap())
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.0).unwrap();
    }
}

fn example() -> PinRecord {
    serde_json::from_value(json!({
        "id":"hero-1","slug":"hero-title","status":"open","color":"ochre","tags":["typography"],
        "comment":"keep me",
        "target":{"kind":"web-dom","tagName":"H1","selector":"#hero","sourceHint":"page.tsx"},
        "geometry":{
            "before":{"x":4,"y":1,"width":100,"height":40},
            "after":{"x":1,"y":3,"width":120,"height":40},
            "delta":{"x":-3,"y":2,"width":20,"height":0},
            "handlesUsed":["e","move"],
            "viewport":{"width":1280,"height":720,"scrollX":0,"scrollY":0}
        },
        "propertyDiff":{"typography":{"fontFamily":"Instrument Sans","fontSize":32,"fontStyle":"italic","color":"#121316"}}
    })).unwrap()
}

#[test]
fn persists_rename_and_resolution_without_duplicate_slugs() {
    let dir = Fixture::new();
    let store = dir.store();
    let mut pin = example();
    store.upsert(pin.clone()).unwrap();
    pin.slug = "new-slug".into();
    store.upsert(pin.clone()).unwrap();
    assert!(store.resolve("hero-title").is_err());
    pin.id = "other".into();
    assert!(store.upsert(pin).is_err());
    let saved = store.resolve("new-slug").unwrap();
    assert_eq!((saved.status, saved.color), (Status::Resolved, Color::Sage));
    drop(store);
    assert_eq!(*dir.store().pins.borrow(), vec![saved]);
}

#[test]
fn refuses_corrupt_json_and_keeps_old_snapshot_on_failed_write() {
    let dir = Fixture::new();
    let store = dir.store();
    let path = dir.0.join(".pinpoint/pins.json");
    fs::remove_file(&path).unwrap();
    fs::create_dir(&path).unwrap();
    assert!(store.upsert(example()).is_err());
    assert!(store.pins.borrow().is_empty());
    fs::remove_dir(&path).unwrap();
    fs::write(&path, "broken").unwrap();
    assert!(Store::open(&dir.0, &dir.0).is_err());
    assert_eq!(fs::read_to_string(path).unwrap(), "broken");
}

#[test]
fn serializes_concurrent_writers() {
    let dir = Fixture::new();
    let store = dir.store();
    std::thread::scope(|scope| {
        for i in 0..10 {
            let store = store.clone();
            scope.spawn(move || {
                let mut pin = example();
                pin.id = i.to_string();
                pin.slug = format!("pin-{i}");
                store.upsert(pin).unwrap();
            });
        }
    });
    let persisted = dir.store();
    assert_eq!(persisted.pins.borrow().len(), 10);
    assert_eq!(*store.pins.borrow(), *persisted.pins.borrow());
}

#[test]
fn deterministic_css_and_mesh_patches() {
    let dir = Fixture::new();
    let store = dir.store();
    let mut pin = example();
    store.upsert(pin.clone()).unwrap();
    let patch = store.writeback("hero-title").unwrap();
    assert_eq!(patch.path, ".pinpoint/patches/hero-title.css");
    assert_eq!(patch.css, "#hero {\n  box-sizing: border-box;\n  width: 120px;\n  translate: -3px 2px;\n  font-family: \"Instrument Sans\";\n  font-size: 32px;\n  font-style: italic;\n  color: #121316;\n}\n");
    assert_eq!(
        fs::read_to_string(dir.0.join(&patch.path)).unwrap(),
        patch.css
    );
    assert_eq!(store.writeback("hero-title").unwrap().css, patch.css);
    pin.target = serde_json::from_value(json!({
        "kind":"threejs-3d","meshName":"Rotor","nodePath":"assembly/Rotor",
        "worldPoint":[1,2,3],"localPoint":[1,0,0],"normal":[0,1,0],
        "cameraBookmark":{"position":[1,2,3],"target":[0,0,0],"zoom":1}
    }))
    .unwrap();
    pin.property_diff =
        serde_json::from_value(json!({"transform3d":{"scale":[2,1,1],"wireframe":true}})).unwrap();
    store.upsert(pin).unwrap();
    let mesh = store.writeback("hero-title").unwrap();
    assert_eq!(mesh.path, ".pinpoint/patches/hero-title.json");
    let parsed: Value = serde_json::from_str(&mesh.css).unwrap();
    assert_eq!(parsed["target"]["meshName"], "Rotor");
    assert_eq!(parsed["transform3d"]["wireframe"], true);
}

#[test]
fn rejects_traversal_and_css_escape_attempts() {
    for name in [
        "../bad.png",
        "C:\\system.png",
        "abc",
        "/root/path",
        "data:image/svg+xml",
    ] {
        assert!(files::validate_asset_path(name).is_err());
    }
    for slug in ["../x", "..", "Bad", "x--y", "x.", "a/b", "a\\b", "x:y"] {
        let mut pin = example();
        pin.slug = slug.into();
        assert!(patch::render(&pin).is_err());
    }
    for value in ["body{}#x", "@import 'bad';", "main/*", "</style>", " "] {
        let mut pin = example();
        if let Target::WebDom { selector, .. } = &mut pin.target {
            *selector = value.into();
        }
        assert!(patch::render(&pin).is_err());
    }
    let mut pin = example();
    pin.property_diff.typography.as_mut().unwrap().color = Some("#fff;display:none".into());
    assert!(patch::render(&pin).is_err());
}

#[test]
fn rejects_unsafe_patch_directory() {
    let dir = Fixture::new();
    let other = Fixture::new();
    let store = dir.store();
    store.upsert(example()).unwrap();
    let path = dir.0.join(".pinpoint/patches");
    #[cfg(unix)]
    std::os::unix::fs::symlink(&other.0, &path).unwrap();
    #[cfg(windows)]
    if let Err(e) = std::os::windows::fs::symlink_dir(&other.0, &path) {
        // Developer Mode or the create-symlink privilege is not universal.
        // Still exercise the non-directory failure on these machines.
        assert_eq!(e.raw_os_error(), Some(1314));
        eprintln!("No symlink privilege. Exercising non-directory failure.");
        fs::write(&path, "occupied").unwrap();
    }
    assert!(store.writeback("hero-title").is_err());
    assert!(fs::read_dir(&other.0).unwrap().next().is_none());
}

#[tokio::test]
async fn verifies_uploads_and_staged_bytes_before_replacing_patch() {
    let dir = Fixture::new();
    let store = dir.store();
    let font_data = &b"wOF2test-font"[..];
    let image_data = &b"\x89PNG\r\n\x1a\ntest-image"[..];
    let font = files::upload(&store.home, "My Font.WOFF2".into(), Body::from(font_data))
        .await
        .unwrap();
    let image = files::upload(&store.home, "test.png".into(), Body::from(image_data))
        .await
        .unwrap();
    assert!(
        files::upload(&store.home, "bad.png".into(), Body::from("<html>"))
            .await
            .is_err()
    );
    assert!(
        files::upload(&store.home, "bad.svg".into(), Body::from("<svg>"))
            .await
            .is_err()
    );
    assert!(
        files::upload(&store.home, "../test.png".into(), Body::from(image_data))
            .await
            .is_err()
    );
    let mut pin = example();
    pin.property_diff = serde_json::from_value(json!({
        "typography":{"uploadedFont":font},
        "media":{"replacedSrc":image,"objectPosition":[32,51],"zoom":1.5,"objectFit":"contain","opacity":0.8}
    })).unwrap();
    store.upsert(pin).unwrap();
    let patch = store.writeback("hero-title").unwrap();
    for (asset, bytes) in [(&font, font_data), (&image, image_data)] {
        assert!(patch
            .css
            .contains(&format!("url(\"./assets/{}\")", asset.path)));
        assert_eq!(
            fs::read(dir.0.join(".pinpoint/patches/assets").join(&asset.path)).unwrap(),
            bytes
        );
    }
    assert!(patch.css.contains("object-position: 32% 51%"));
    fs::write(
        files::staged(&store.home, &image.path).unwrap(),
        "corrupted",
    )
    .unwrap();
    assert!(store.writeback("hero-title").is_err());
    assert_eq!(
        fs::read_to_string(dir.0.join(patch.path)).unwrap(),
        patch.css
    );
    assert_eq!(
        fs::read(dir.0.join(".pinpoint/patches/assets").join(image.path)).unwrap(),
        image_data
    );
}

async fn call(
    store: Arc<Store>,
    method: &str,
    path: &str,
    host: &str,
    origin: Option<&str>,
    body: Body,
) -> Response {
    let mut req = Request::builder()
        .method(method)
        .uri(path)
        .header("host", host)
        .header("content-type", "application/json");
    if let Some(value) = origin {
        req = req.header("origin", value);
    }
    api::router(store)
        .oneshot(req.body(body).unwrap())
        .await
        .unwrap()
}

async fn parse(response: Response) -> Value {
    assert_eq!(response.status(), StatusCode::OK);
    let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

#[tokio::test]
async fn denies_unknown_origins_and_hosts_even_on_mutations_and_ws() {
    let dir = Fixture::new();
    let store = dir.store();
    for path in [
        "/pins",
        "/ws",
        "/pins/hero-title/resolve",
        "/assets/file.png",
    ] {
        for (host, origin) in [
            (ADDRESS, Some("https://untrusted.invalid")),
            (ADDRESS, Some("null")),
            ("rebind.invalid:47821", None),
        ] {
            let response = call(store.clone(), "POST", path, host, origin, Body::empty()).await;
            assert_eq!(response.status(), StatusCode::FORBIDDEN);
        }
    }
    let origin = "http://127.0.0.1:5173";
    let response = call(
        store.clone(),
        "OPTIONS",
        "/pins",
        ADDRESS,
        Some(origin),
        Body::empty(),
    )
    .await;
    assert_eq!(response.status(), StatusCode::NO_CONTENT);
    assert_eq!(response.headers()["access-control-allow-origin"], origin);
    let info = parse(call(store, "GET", "/health", ADDRESS, None, Body::empty()).await).await;
    assert_eq!(info["ok"], true);
    assert_eq!(
        fs::canonicalize(info["workspace"].as_str().unwrap()).unwrap(),
        fs::canonicalize(&dir.0).unwrap()
    );
}

#[tokio::test]
async fn asset_routes_roundtrip_encoded_names_and_binary_content() {
    let dir = Fixture::new();
    let store = dir.store();
    let data = &b"\x89PNG\r\n\x1a\noriginal"[..];
    let origin = Some("http://127.0.0.1:5173");
    let asset = parse(
        call(
            store.clone(),
            "POST",
            "/assets/Logo%20one.PNG",
            ADDRESS,
            origin,
            Body::from(data),
        )
        .await,
    )
    .await;
    assert_eq!(asset["name"], "Logo one.PNG");
    let path = format!("/assets/{}", asset["path"].as_str().unwrap());
    let response = call(store.clone(), "GET", &path, ADDRESS, origin, Body::empty()).await;
    assert_eq!(response.headers()["content-type"], "image/png");
    assert_eq!(
        to_bytes(response.into_body(), usize::MAX).await.unwrap(),
        data
    );
    let invalid = call(
        store,
        "POST",
        "/assets/..%2fother.png",
        ADDRESS,
        origin,
        Body::from(data),
    )
    .await;
    assert_eq!(invalid.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn http_mutations_notify_a_real_websocket() {
    let dir = Fixture::new();
    let store = dir.store();
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let address = listener.local_addr().unwrap();
    let server = tokio::spawn(crate::serve(listener, store.clone()));
    let stream = tokio::net::TcpStream::connect(address).await.unwrap();
    let (mut socket, _) = tokio_tungstenite::client_async(format!("ws://{ADDRESS}/ws"), stream)
        .await
        .unwrap();
    macro_rules! event {
        () => {{
            let message = tokio::time::timeout(Duration::from_secs(3), socket.next())
                .await
                .unwrap()
                .unwrap()
                .unwrap();
            serde_json::from_str::<Value>(message.to_text().unwrap()).unwrap()
        }};
    }
    assert_eq!(event!(), json!({"type":"pins","pins":[]}));
    let create = serde_json::to_string(&example()).unwrap();
    let posted = parse(
        call(
            store.clone(),
            "POST",
            "/pins",
            ADDRESS,
            None,
            Body::from(create),
        )
        .await,
    )
    .await;
    assert_eq!(event!()["pins"][0], posted);
    let resolved = parse(
        call(
            store.clone(),
            "POST",
            "/pins/hero-title/resolve",
            ADDRESS,
            None,
            Body::empty(),
        )
        .await,
    )
    .await;
    assert_eq!(resolved["status"], "resolved");
    assert_eq!(event!()["pins"][0]["color"], "sage");
    store.toggles.send(()).unwrap();
    assert_eq!(event!(), json!({"type":"toggle"}));
    let patch = parse(
        call(
            store,
            "POST",
            "/pins/hero-title/writeback",
            ADDRESS,
            None,
            Body::empty(),
        )
        .await,
    )
    .await;
    assert_eq!(patch["path"], ".pinpoint/patches/hero-title.css");
    socket.close(None).await.unwrap();
    server.abort();
}
