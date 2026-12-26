//! Render only fields with known CSS semantics. Never splice free text,
//! replacement source URLs or file display names into an override.
use crate::{
    api::Error,
    files,
    schema::{Asset, FontStyle, ObjectFit, PinRecord, Target, TextTransform},
    Result,
};
use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct Patch {
    pub path: String,
    /// Non-DOM targets carry JSON in the original v0.1 response field.
    pub css: String,
}

fn slug(value: &str) -> bool {
    value.split('-').all(|part| {
        !part.is_empty()
            && part
                .bytes()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
    })
}

fn color(value: &str) -> bool {
    value.len() == 7
        && value.starts_with('#')
        && value.bytes().skip(1).all(|c| c.is_ascii_hexdigit())
}

pub fn assets(pin: &PinRecord) -> impl Iterator<Item = &Asset> {
    let diff = &pin.property_diff;
    [
        diff.typography
            .as_ref()
            .and_then(|t| t.uploaded_font.as_ref()),
        diff.media.as_ref().and_then(|m| m.replaced_src.as_ref()),
    ]
    .into_iter()
    .flatten()
}

pub fn validate(pin: &PinRecord) -> Result<()> {
    if pin.id.is_empty()
        || !slug(&pin.slug)
        || pin.tags.iter().any(|tag| !slug(tag))
        || pin.geometry.handles_used.iter().any(String::is_empty)
    {
        return Err(Error::bad("Invalid pin id, slug, tag or handle"));
    }
    let diff = &pin.property_diff;
    match &pin.target {
        Target::WindowsUia(uia) => {
            let handle = uia
                .window_handle
                .strip_prefix("0x")
                .unwrap_or(&uia.window_handle);
            if uia.version != 1
                || uia.process_id == 0
                || uia.executable.trim().is_empty()
                || uia.executable.contains(['/', '\\'])
                || uia.window_class.trim().is_empty()
                || handle.len() > 16
                || !matches!(u64::from_str_radix(handle, 16), Ok(1..))
                || !handle.bytes().all(|ch| ch.is_ascii_hexdigit())
                || uia.dpi == 0
                || uia.path.is_empty()
                || uia.path.iter().any(|node| node.control_type <= 0)
                || uia.physical_bounds.width <= 0.0
                || uia.physical_bounds.height <= 0.0
            {
                return Err(Error::bad("Invalid Windows UI Automation anchor"));
            }
            if *diff != Default::default() {
                return Err(Error::bad("Windows UI Automation pins are read-only"));
            }
        }
        Target::Blender3d(target) => {
            let view = &target.view_bookmark;
            if target.version != 1
                || [
                    &target.scene_id,
                    &target.scene_name,
                    &target.object_id,
                    &target.object_name,
                    &target.object_path,
                    &target.mesh_name,
                ]
                .iter()
                .any(|s| s.trim().is_empty())
                || target.face_index < 0
                || target.normal == [0.0; 3]
                || view.rotation == [0.0; 4]
                || view.distance < 0.0
                || view.lens <= 0.0
            {
                return Err(Error::bad("Invalid Blender anchor or view"));
            }
            if diff.typography.is_some() || diff.media.is_some() || diff.layout.is_some() {
                return Err(Error::bad("A Blender pin cannot apply DOM properties"));
            }
            if diff.transform3d.as_ref().is_some_and(|change| {
                target.object_transform.is_none()
                    || change.color.is_some()
                    || change.wireframe.is_some()
            }) {
                return Err(Error::bad(
                    "Blender requires a transform snapshot and accepts only scale and rotation",
                ));
            }
        }
        Target::WebDom {
            selector,
            tag_name,
            source_hint,
            url,
        } => {
            if selector.trim().is_empty()
                || selector.contains([';', '{', '}', '@', '/', '<'])
                || selector.chars().any(char::is_control)
                || tag_name.is_empty()
                || source_hint.as_ref().is_some_and(String::is_empty)
                || url.as_ref().is_some_and(String::is_empty)
            {
                return Err(Error::bad("Invalid DOM selector or metadata"));
            }
            if diff.transform3d.is_some() {
                return Err(Error::bad("A DOM pin cannot apply a mesh transform"));
            }
        }
        Target::Threejs3d {
            mesh_name,
            node_path,
            camera_bookmark,
            ..
        } => {
            if mesh_name.is_empty() || node_path.is_empty() || camera_bookmark.zoom <= 0.0 {
                return Err(Error::bad("Invalid mesh anchor"));
            }
            if diff.typography.is_some() || diff.media.is_some() || diff.layout.is_some() {
                return Err(Error::bad("A mesh pin cannot apply DOM properties"));
            }
        }
    }
    for value in [
        diff.typography.as_ref().and_then(|t| t.color.as_deref()),
        diff.layout
            .as_ref()
            .and_then(|l| l.background_color.as_deref()),
        diff.transform3d.as_ref().and_then(|t| t.color.as_deref()),
    ]
    .into_iter()
    .flatten()
    {
        if !color(value) {
            return Err(Error::bad("Expected a six-digit hex color"));
        }
    }
    if let Some(t) = &diff.typography {
        if t.font_family.as_ref().is_some_and(|s| {
            s.trim().is_empty() || s.contains('<') || s.chars().any(char::is_control)
        }) {
            return Err(Error::bad("Invalid font family"));
        }
        if let Some(font) = &t.uploaded_font {
            if !files::mime(&font.path)?.starts_with("font/") {
                return Err(Error::bad("Expected a staged font"));
            }
        }
    }
    if let Some(m) = &diff.media {
        if m.opacity.is_some_and(|v| !(0.0..=1.0).contains(&v)) || m.zoom.is_some_and(|v| v <= 0.0)
        {
            return Err(Error::bad("Invalid image opacity or zoom"));
        }
        if let Some(image) = &m.replaced_src {
            if !files::mime(&image.path)?.starts_with("image/") {
                return Err(Error::bad("Expected a staged image"));
            }
        }
    }
    for asset in assets(pin) {
        if asset.name.is_empty() {
            return Err(Error::bad("Missing asset name"));
        }
        files::validate_asset_path(&asset.path)?;
    }
    Ok(())
}

pub fn render(pin: &PinRecord) -> Result<Patch> {
    validate(pin)?;
    let base = format!(".pinpoint/patches/{}", pin.slug);
    let diff = &pin.property_diff;
    let Target::WebDom { selector, .. } = &pin.target else {
        let json = if matches!(pin.target, Target::WindowsUia(_)) {
            serde_json::json!({ "target": pin.target, "geometry": pin.geometry })
        } else {
            serde_json::json!({
                "target": pin.target,
                "transform3d": diff.transform3d.clone().unwrap_or_default()
            })
        };
        return Ok(Patch {
            path: format!("{base}.json"),
            css: serde_json::to_string_pretty(&json)?,
        });
    };
    let mut css = String::new();
    let mut declarations = String::new();
    let mut property = |name: &str, value: &str| {
        declarations.push_str(&format!("  {name}: {value};\n"));
    };
    macro_rules! number {
        ($name:literal, $value:expr, $unit:literal) => {
            if let Some(n) = $value {
                property($name, &format!("{n}{}", $unit));
            }
        };
    }

    let delta = &pin.geometry.delta;
    let after = &pin.geometry.after;
    if delta.width != 0.0 || delta.height != 0.0 {
        property("box-sizing", "border-box");
        if delta.width != 0.0 {
            property("width", &format!("{}px", after.width));
        }
        if delta.height != 0.0 {
            property("height", &format!("{}px", after.height));
        }
    }
    if delta.x != 0.0 || delta.y != 0.0 {
        property("translate", &format!("{}px {}px", delta.x, delta.y));
    }
    if let Some(t) = &diff.typography {
        if t.font_family.is_some() || t.uploaded_font.is_some() {
            let font = t
                .font_family
                .clone()
                .unwrap_or_else(|| format!("pinpoint-{}", pin.slug));
            let family = format!("\"{}\"", font.replace('\\', "\\\\").replace('"', "\\\""));
            if let Some(asset) = &t.uploaded_font {
                css.push_str(&format!(
                    "@font-face {{\n  font-family: {family};\n  src: url(\"./assets/{}\");\n}}\n",
                    asset.path
                ));
            }
            property("font-family", &family);
        }
        number!("font-size", t.font_size, "px");
        number!("font-weight", t.font_weight, "");
        if let Some(v) = t.font_style {
            property(
                "font-style",
                match v {
                    FontStyle::Normal => "normal",
                    FontStyle::Italic => "italic",
                },
            );
        }
        if let Some(v) = t.text_transform {
            property(
                "text-transform",
                match v {
                    TextTransform::None => "none",
                    TextTransform::Uppercase => "uppercase",
                },
            );
        }
        number!("letter-spacing", t.letter_spacing, "px");
        number!("line-height", t.line_height, "");
        if let Some(v) = &t.color {
            property("color", v);
        }
    }
    if let Some(m) = &diff.media {
        if let Some(asset) = &m.replaced_src {
            property("content", &format!("url(\"./assets/{}\")", asset.path));
        }
        number!("scale", m.zoom, "");
        if let Some([x, y]) = m.object_position {
            property("object-position", &format!("{x}% {y}%"));
        }
        if let Some(v) = m.object_fit {
            property(
                "object-fit",
                match v {
                    ObjectFit::Cover => "cover",
                    ObjectFit::Contain => "contain",
                },
            );
        }
        number!("border-radius", m.border_radius, "px");
        number!("opacity", m.opacity, "");
    }
    if let Some(l) = &diff.layout {
        if l.display.is_some() {
            property("display", "inline-block");
        }
        number!("padding", l.padding, "px");
        number!("margin", l.margin, "px");
        number!("gap", l.gap, "px");
        if let Some(v) = &l.background_color {
            property("background-color", v);
        }
        number!("border-radius", l.border_radius, "px");
    }
    css.push_str(&format!("{selector} {{\n{declarations}}}\n"));
    Ok(Patch {
        path: format!("{base}.css"),
        css,
    })
}
