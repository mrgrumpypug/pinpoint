#![cfg_attr(
    all(feature = "desktop", not(debug_assertions)),
    windows_subsystem = "windows"
)]

mod api;
mod files;
mod patch;
mod schema;
mod store;
#[cfg(test)]
mod tests;
#[cfg(all(windows, feature = "desktop"))]
mod uia;

use std::{env, io, net::TcpListener, path::PathBuf, sync::Arc};
use store::Store;

const ADDRESS: &str = "127.0.0.1:47821";
type Result<T> = std::result::Result<T, api::Error>;

fn start() -> Result<(TcpListener, Arc<Store>)> {
    // Take the port before touching the store. A second host must never
    // race the active authority with an out-of-date in-memory snapshot.
    let listener = TcpListener::bind(ADDRESS)?;
    listener.set_nonblocking(true)?;
    let workspace = env::var_os("PINPOINT_WORKSPACE")
        .map(PathBuf::from)
        .unwrap_or(env::current_dir()?);
    let home = env::home_dir().ok_or_else(|| io::Error::other("Missing home directory"))?;
    let store = Store::open(&workspace, &home)?;
    eprintln!(
        "Pinpoint listening on http://{ADDRESS} for {}",
        store.workspace.display()
    );
    Ok((listener, Arc::new(store)))
}

async fn serve(listener: TcpListener, store: Arc<Store>) -> io::Result<()> {
    axum::serve(
        tokio::net::TcpListener::from_std(listener)?,
        api::router(store),
    )
    .await
}

#[cfg(not(feature = "desktop"))]
#[tokio::main]
async fn main() -> Result<()> {
    let (listener, store) = start()?;
    tokio::select! {
        result = serve(listener, store) => result?,
        result = tokio::signal::ctrl_c() => result?,
    }
    Ok(())
}

#[cfg(feature = "desktop")]
fn main() -> std::result::Result<(), Box<dyn std::error::Error>> {
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

    let (listener, store) = start()?;
    let builder =
        tauri::Builder::default().plugin(tauri_plugin_global_shortcut::Builder::new().build());
    #[cfg(windows)]
    let builder = builder.invoke_handler(tauri::generate_handler![uia::locate_uia]);
    builder
        .setup(move |app| {
            #[cfg(windows)]
            uia::install(app, store.clone())?;
            let events = store.toggles.clone();
            if let Err(e) = app
                .global_shortcut()
                .on_shortcut("Alt+Shift+P", move |_, _, event| {
                    if event.state == ShortcutState::Pressed {
                        let _ = events.send(());
                    }
                })
            {
                eprintln!("Global Alt+Shift+P unavailable: {e}");
            }
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                if let Err(e) = serve(listener, store).await {
                    eprintln!("Pinpoint IPC failed: {e}");
                    handle.exit(1);
                }
            });
            Ok(())
        })
        .run(tauri::generate_context!())?;
    Ok(())
}
