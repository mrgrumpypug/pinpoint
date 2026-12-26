//! All paths below a trusted workspace or home directory are derived locally.
//! Client-provided asset names are metadata only.
use std::{
    fmt::Write as _,
    fs::{self, File},
    io::{self, Read, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};

use axum::body::Body;
use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use tokio::io::AsyncWriteExt;

use crate::{api::Error, schema::Asset, Result};

fn link(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        // Reject junctions and other reparse points as well as symlinks.
        meta.file_attributes() & 0x400 != 0
    }
    #[cfg(not(windows))]
    meta.is_symlink()
}

/// Create/check each component in order, never following an existing link.
pub fn directory(base: &Path, components: &[&str]) -> Result<PathBuf> {
    let mut path = base.to_owned();
    for component in components {
        path.push(component);
        match fs::create_dir(&path) {
            Err(e) if e.kind() != io::ErrorKind::AlreadyExists => return Err(e.into()),
            _ => {}
        }
        let meta = fs::symlink_metadata(&path)?;
        if link(&meta) || !meta.is_dir() {
            return Err(Error::bad("Unsafe storage directory"));
        }
    }
    Ok(path)
}

pub fn regular(path: &Path) -> Result<bool> {
    match fs::symlink_metadata(path) {
        Ok(meta) if !link(&meta) && meta.is_file() => Ok(true),
        Ok(_) => Err(Error::bad("Unsafe file path")),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(e.into()),
    }
}

/// A temporary sibling allows a single rename to publish a whole file. Any
/// cancellation, invalid upload or failed write drops the unpublished sibling.
struct Pending(PathBuf);
impl Drop for Pending {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

impl Pending {
    fn create(dir: &Path) -> Result<(Self, File)> {
        static NEXT: AtomicU64 = AtomicU64::new(0);
        loop {
            let path = dir.join(format!(
                ".upload-{}-{}.tmp",
                std::process::id(),
                NEXT.fetch_add(1, Ordering::Relaxed)
            ));
            match File::create_new(&path) {
                Ok(file) => return Ok((Self(path), file)),
                Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
                Err(e) => return Err(e.into()),
            }
        }
    }

    fn publish(self, target: &Path) -> Result<()> {
        regular(target)?;
        fs::rename(&self.0, target)?;
        Ok(())
    }
}

pub fn replace(path: &Path, bytes: &[u8]) -> Result<()> {
    let (pending, mut file) = Pending::create(path.parent().expect("store file has a parent"))?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    pending.publish(path)
}

fn extension(name: &str) -> &str {
    name.rsplit_once('.').map_or("", |(_, ext)| ext)
}

pub fn mime(name: &str) -> Result<&'static str> {
    match extension(name) {
        "woff2" => Ok("font/woff2"),
        "ttf" => Ok("font/ttf"),
        "otf" => Ok("font/otf"),
        "png" => Ok("image/png"),
        "jpg" | "jpeg" => Ok("image/jpeg"),
        "gif" => Ok("image/gif"),
        "webp" => Ok("image/webp"),
        "avif" => Ok("image/avif"),
        "bmp" => Ok("image/bmp"),
        _ => Err(Error::bad("Unsupported asset type")),
    }
}

fn signature(ext: &str, data: &[u8]) -> bool {
    match ext {
        "woff2" => data.starts_with(b"wOF2"),
        "ttf" => data.starts_with(b"\x00\x01\x00\x00") || data.starts_with(b"true"),
        "otf" => data.starts_with(b"OTTO"),
        "png" => data.starts_with(b"\x89PNG\r\n\x1a\n"),
        "jpg" | "jpeg" => data.starts_with(b"\xff\xd8\xff"),
        "gif" => data.starts_with(b"GIF87a") || data.starts_with(b"GIF89a"),
        "webp" => data.starts_with(b"RIFF") && data.get(8..12) == Some(b"WEBP"),
        "avif" => matches!(data.get(4..12), Some(b"ftypavif" | b"ftypavis")),
        "bmp" => data.starts_with(b"BM"),
        _ => false,
    }
}

pub fn validate_asset_path(name: &str) -> Result<()> {
    let (hash, _) = name
        .rsplit_once('.')
        .ok_or(Error::bad("Missing asset extension"))?;
    if hash.len() != 64 || !hash.bytes().all(|c| c.is_ascii_hexdigit()) {
        return Err(Error::bad("Invalid staged asset identifier"));
    }
    mime(name)?;
    Ok(())
}

pub fn staged(home: &Path, name: &str) -> Result<PathBuf> {
    validate_asset_path(name)?;
    let path = directory(home, &[".pinpoint", "assets"])?.join(name);
    if !regular(&path)? {
        return Err(Error::missing("Staged asset not found"));
    }
    Ok(path)
}

fn digest(hash: Sha256) -> String {
    let mut result = String::with_capacity(64);
    for byte in hash.finalize() {
        write!(&mut result, "{byte:02x}").expect("writing to a String");
    }
    result
}

pub async fn upload(home: &Path, name: String, body: Body) -> Result<Asset> {
    if name.contains(['/', '\\', ':']) || name.chars().any(char::is_control) {
        return Err(Error::bad("Invalid upload name"));
    }
    mime(&name.to_ascii_lowercase())?;
    let ext = extension(&name).to_ascii_lowercase();
    let dir = directory(home, &[".pinpoint", "assets"])?;
    let (pending, file) = Pending::create(&dir)?;
    let mut file = tokio::fs::File::from_std(file);
    let mut hash = Sha256::new();
    let mut header = Vec::new();
    let mut chunks = body.into_data_stream();
    while let Some(chunk) = chunks.next().await {
        let chunk = chunk.map_err(|_| Error::bad("Incomplete upload"))?;
        header.extend_from_slice(&chunk[..(12 - header.len()).min(chunk.len())]);
        hash.update(&chunk);
        file.write_all(&chunk).await?;
    }
    if !signature(&ext, &header) {
        return Err(Error::bad("File signature does not match extension"));
    }
    file.flush().await?;
    file.sync_all().await?;
    drop(file);
    let path = format!("{}.{ext}", digest(hash));
    let dir = directory(home, &[".pinpoint", "assets"])?;
    pending.publish(&dir.join(&path))?;
    Ok(Asset { name, path })
}

/// Copy in bounded chunks and verify the source still matches its identifier
/// before publishing it. A modified staged file cannot corrupt an old patch.
pub fn copy_asset(home: &Path, asset: &Asset, dir: &Path) -> Result<()> {
    let mut input = File::open(staged(home, &asset.path)?)?;
    let (pending, mut output) = Pending::create(dir)?;
    let mut hash = Sha256::new();
    let mut buf = [0; 32 * 1024];
    loop {
        let n = input.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hash.update(&buf[..n]);
        output.write_all(&buf[..n])?;
    }
    if !asset.path.starts_with(&digest(hash)) {
        return Err(Error::bad("Staged asset changed after upload"));
    }
    output.sync_all()?;
    drop(output);
    pending.publish(&dir.join(&asset.path))
}
