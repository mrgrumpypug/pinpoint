//! Trusted desktop boundary. Native hit testing is available exclusively to
//! the global shortcut. Webviews can only request rechecking an existing slug.
mod native;
mod outline;
#[cfg(test)]
mod tests;

use crate::{
    schema::{Geometry, Rect, Target, Viewport, WindowsUiaTarget},
    store::Store,
};
use serde::Serialize;
use std::{
    sync::{mpsc, Arc},
    thread,
    time::{Duration, Instant},
};
use tauri::{Emitter, Manager, State, WebviewWindow};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tokio::sync::oneshot;

const TIMEOUT: Duration = Duration::from_secs(5);
const TIMEOUT_MESSAGE: &str = "The Windows accessibility provider timed out. Try again.";
type Job = Box<dyn FnOnce() + Send>;
type Worker = mpsc::SyncSender<Job>;

pub(super) struct Bridge {
    worker: Worker,
    store: Arc<Store>,
}

#[derive(Clone, Serialize)]
struct Capture {
    target: Target,
    geometry: Geometry,
}

impl Capture {
    fn new(target: WindowsUiaTarget, desktop_width: i32, desktop_height: i32) -> Self {
        // One 96-DPI coordinate system at the selected monitor's scale.
        // Keep the original desktop pixels (including negative origins) on the target.
        let k = 96.0 / f64::from(target.dpi);
        let b = &target.physical_bounds;
        let logical = Rect {
            x: b.x * k,
            y: b.y * k,
            width: b.width * k,
            height: b.height * k,
        };
        Self {
            target: Target::WindowsUia(target),
            geometry: Geometry {
                before: logical.clone(),
                after: logical,
                delta: Rect {
                    x: 0.,
                    y: 0.,
                    width: 0.,
                    height: 0.,
                },
                handles_used: vec![],
                viewport: Viewport {
                    width: f64::from(desktop_width) * k,
                    height: f64::from(desktop_height) * k,
                    scroll_x: 0.,
                    scroll_y: 0.,
                },
            },
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(tag = "state", rename_all = "lowercase")]
pub(super) enum Location {
    Attached { bounds: Rect, dpi: u32 },
    Detached { reason: &'static str },
}

// One worker owns all UIA interfaces. A broken or hung provider cannot spawn an
// unbounded set of COM threads or block Tauri's window event loop.
async fn on_worker<T: Send + 'static>(
    worker: &Worker,
    action: impl FnOnce(&native::Automation) -> native::Result<T> + Send + 'static,
) -> Result<T, &'static str> {
    let (send, receive) = oneshot::channel();
    let deadline = Instant::now() + TIMEOUT;
    worker
        .try_send(Box::new(move || {
            if !send.is_closed() {
                let result = native::Automation::run(deadline, action).map_err(|e| e.0);
                let _ = send.send(result);
            }
        }))
        .map_err(|_| "Windows inspection is busy. Try again.")?;
    tokio::time::timeout(TIMEOUT, receive)
        .await
        .map_err(|_| TIMEOUT_MESSAGE)?
        .map_err(|_| "Windows inspection stopped. Restart Pinpoint.")?
}

fn trusted(window: &WebviewWindow) -> bool {
    window.label() == "main"
        && window.url().is_ok_and(|url| {
            let local = matches!(
                (url.scheme(), url.host_str()),
                ("tauri", Some("localhost")) | ("http" | "https", Some("tauri.localhost"))
            ) && url.port().is_none();
            let dev = !cfg!(feature = "custom-protocol")
                && url.origin().ascii_serialization() == "http://127.0.0.1:5173";
            local || dev
        })
}

pub(super) fn install(app: &tauri::App, store: Arc<Store>) -> std::io::Result<()> {
    let (worker, queue) = mpsc::sync_channel::<Job>(1);
    thread::Builder::new()
        .name("pinpoint-uia".into())
        .spawn(move || {
            for run in queue {
                run();
            }
        })?;
    app.manage(Bridge {
        worker: worker.clone(),
        store,
    });
    if let Err(e) = app
        .global_shortcut()
        .on_shortcut("Alt+Shift+U", move |app, _, event| {
            if event.state != ShortcutState::Pressed {
                return;
            }
            let Some(window) = app.get_webview_window("main") else {
                return;
            };
            // Sample before any focus, z-order or UI changes.
            let at = native::cursor();
            let worker = worker.clone();
            tauri::async_runtime::spawn(async move {
                if !trusted(&window) {
                    return;
                }
                let result = on_worker(&worker, move |uia| uia.capture(at?)).await;
                if !trusted(&window) {
                    return;
                }
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
                let payload = match result {
                    Ok(capture) => serde_json::json!(capture),
                    Err(message) => serde_json::json!({ "error": message }),
                };
                let _ = window.emit_to("main", "pinpoint-uia", payload);
            });
        })
    {
        eprintln!("Global Alt+Shift+U unavailable: {e}");
    }
    Ok(())
}

#[tauri::command]
pub(super) async fn locate_uia(
    window: WebviewWindow,
    state: State<'_, Bridge>,
    slug: String,
) -> Result<Location, &'static str> {
    if !trusted(&window) {
        return Err("Only the Pinpoint desktop window can locate a control.");
    }
    let anchor = state
        .store
        .pins
        .borrow()
        .iter()
        .find(|pin| pin.slug == slug)
        .and_then(|pin| match &pin.target {
            Target::WindowsUia(anchor) => Some(anchor.clone()),
            _ => None,
        })
        .ok_or("Save the Windows pin before locating it.")?;
    Ok(
        match on_worker(&state.worker, move |uia| uia.locate(&anchor)).await {
            Ok((bounds, dpi)) => {
                outline::flash(&bounds);
                Location::Attached { bounds, dpi }
            }
            Err(reason) => Location::Detached { reason },
        },
    )
}
