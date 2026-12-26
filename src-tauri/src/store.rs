use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};

use tokio::sync::{broadcast, watch};

use crate::{
    api::Error,
    files,
    patch::{self, Patch},
    schema::{Color, PinRecord, Status},
    Result,
};

pub struct Store {
    pub workspace: PathBuf,
    pub home: PathBuf,
    pub pins: watch::Sender<Vec<PinRecord>>,
    pub toggles: broadcast::Sender<()>,
    /// Mutations run on blocking workers. Serializing here makes the disk
    /// contents and the watch snapshot represent the same ordered updates.
    writer: Mutex<()>,
}

impl Store {
    pub fn open(workspace: &Path, home: &Path) -> Result<Self> {
        let workspace = fs::canonicalize(workspace)?;
        let home = fs::canonicalize(home)?;
        let path = files::directory(&workspace, &[".pinpoint"])?.join("pins.json");
        let pins: Vec<PinRecord> = if files::regular(&path)? {
            serde_json::from_slice(&fs::read(path)?)?
        } else {
            files::replace(&path, b"[]\n")?;
            Vec::new()
        };
        // A corrupt store must never be treated as an empty workspace.
        let mut ids = HashSet::new();
        let mut slugs = HashSet::new();
        for pin in &pins {
            patch::validate(pin)?;
            if !ids.insert(&pin.id) || !slugs.insert(&pin.slug) {
                return Err(Error::conflict("Duplicate id or slug in pins.json"));
            }
        }
        Ok(Self {
            workspace,
            home,
            pins: watch::channel(pins).0,
            toggles: broadcast::channel(16).0,
            writer: Mutex::new(()),
        })
    }

    fn mutate(
        &self,
        edit: impl FnOnce(&mut Vec<PinRecord>) -> Result<PinRecord>,
    ) -> Result<PinRecord> {
        let _lock = self
            .writer
            .lock()
            .map_err(|_| Error::internal("Store writer unavailable"))?;
        let mut next = self.pins.borrow().clone();
        let saved = edit(&mut next)?;
        let path = files::directory(&self.workspace, &[".pinpoint"])?.join("pins.json");
        files::replace(&path, &serde_json::to_vec_pretty(&next)?)?;
        self.pins.send_replace(next);
        Ok(saved)
    }

    pub fn upsert(&self, pin: PinRecord) -> Result<PinRecord> {
        patch::validate(&pin)?;
        for asset in patch::assets(&pin) {
            files::staged(&self.home, &asset.path)?;
        }
        self.mutate(|pins| {
            if pins
                .iter()
                .any(|other| other.slug == pin.slug && other.id != pin.id)
            {
                return Err(Error::conflict("Pin slug is already in use"));
            }
            if let Some(old) = pins.iter_mut().find(|old| old.id == pin.id) {
                *old = pin.clone();
            } else {
                pins.push(pin.clone());
            }
            Ok(pin)
        })
    }

    pub fn resolve(&self, slug: &str) -> Result<PinRecord> {
        self.mutate(|pins| {
            let pin = pins
                .iter_mut()
                .find(|p| p.slug == slug)
                .ok_or(Error::missing("Pin not found"))?;
            pin.status = Status::Resolved;
            pin.color = Color::Sage;
            Ok(pin.clone())
        })
    }

    pub fn writeback(&self, slug: &str) -> Result<Patch> {
        let _lock = self
            .writer
            .lock()
            .map_err(|_| Error::internal("Store writer unavailable"))?;
        let pin = self
            .pins
            .borrow()
            .iter()
            .find(|p| p.slug == slug)
            .cloned()
            .ok_or(Error::missing("Pin not found"))?;
        let patch = patch::render(&pin)?;
        // Assets are content-addressed. Only publish the final patch after all
        // referenced files have been verified and successfully installed.
        for asset in patch::assets(&pin) {
            let dir = files::directory(&self.workspace, &[".pinpoint", "patches", "assets"])?;
            files::copy_asset(&self.home, asset, &dir)?;
        }
        let dir = files::directory(&self.workspace, &[".pinpoint", "patches"])?;
        let filename = Path::new(&patch.path)
            .file_name()
            .expect("patch has a file name");
        files::replace(&dir.join(filename), patch.css.as_bytes())?;
        Ok(patch)
    }
}
