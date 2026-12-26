use serde::{Deserialize, Serialize};

pub type Vec3 = [f64; 3];

macro_rules! record {
    ($name:ident { $($(#[$attr:meta])* $key:ident: $ty:ty),* $(,)? }) => {
        #[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
        #[serde(rename_all = "camelCase", deny_unknown_fields)]
        pub struct $name { $($(#[$attr])* pub $key: $ty),* }
    };
}

macro_rules! diff {
    ($name:ident { $($key:ident: $ty:ty),* $(,)? }) => {
        #[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
        #[serde(rename_all = "camelCase", deny_unknown_fields)]
        pub struct $name { $(#[serde(skip_serializing_if = "Option::is_none")] pub $key: Option<$ty>),* }
    };
}

macro_rules! values {
    ($name:ident { $($value:ident),* }) => {
        #[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
        #[serde(rename_all = "lowercase")]
        pub enum $name { $($value),* }
    };
}

values!(Status { Open, Resolved });
values!(Color {
    Vermilion,
    Cobalt,
    Ochre,
    Sage,
    Slate
});
values!(FontStyle { Normal, Italic });
values!(TextTransform { None, Uppercase });
values!(ObjectFit { Cover, Contain });
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub enum Display {
    #[serde(rename = "inline-block")]
    InlineBlock,
}
record!(CameraBookmark {
    position: Vec3,
    target: Vec3,
    zoom: f64
});
record!(Rect {
    x: f64,
    y: f64,
    width: f64,
    height: f64
});
record!(Viewport {
    width: f64,
    height: f64,
    scroll_x: f64,
    scroll_y: f64
});
record!(Geometry { before: Rect, after: Rect, delta: Rect, handles_used: Vec<String>, viewport: Viewport });
record!(Asset {
    name: String,
    path: String
});

record!(UiaNode {
    automation_id: String,
    class_name: String,
    control_type: i32,
    name: String,
    index: u32
});
record!(WindowsUiaTarget {
    version: u8,
    process_id: u32,
    executable: String,
    window_class: String,
    window_handle: String,
    runtime_id: Vec<i32>,
    path: Vec<UiaNode>,
    dpi: u32,
    physical_bounds: Rect
});

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "UPPERCASE")]
pub enum Perspective {
    Persp,
    Ortho,
    Camera,
}
record!(ViewBookmark {
    location: Vec3,
    rotation: [f64; 4],
    distance: f64,
    lens: f64,
    perspective: Perspective
});
record!(ObjectTransform {
    scale: Vec3,
    rotation: Vec3
});
record!(BlenderTarget {
    version: u8,
    scene_name: String,
    scene_id: String,
    object_name: String,
    object_id: String,
    object_path: String,
    mesh_name: String,
    face_index: i32,
    world_point: Vec3,
    local_point: Vec3,
    normal: Vec3,
    view_bookmark: ViewBookmark,
    #[serde(skip_serializing_if = "Option::is_none")]
    object_transform: Option<ObjectTransform>
});

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(tag = "kind", rename_all_fields = "camelCase", deny_unknown_fields)]
pub enum Target {
    #[serde(rename = "windows-uia")]
    WindowsUia(WindowsUiaTarget),
    #[serde(rename = "blender-3d")]
    Blender3d(BlenderTarget),
    #[serde(rename = "web-dom")]
    WebDom {
        selector: String,
        tag_name: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        source_hint: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        url: Option<String>,
    },
    #[serde(rename = "threejs-3d")]
    Threejs3d {
        mesh_name: String,
        node_path: String,
        world_point: Vec3,
        local_point: Vec3,
        normal: Vec3,
        camera_bookmark: CameraBookmark,
    },
}

diff!(Typography {
    font_family: String,
    uploaded_font: Asset,
    font_size: f64,
    font_weight: f64,
    font_style: FontStyle,
    text_transform: TextTransform,
    letter_spacing: f64,
    line_height: f64,
    color: String
});
diff!(Media {
    src: String,
    replaced_src: Asset,
    zoom: f64,
    object_position: [f64; 2],
    object_fit: ObjectFit,
    border_radius: f64,
    opacity: f64
});
diff!(Layout {
    display: Display,
    padding: f64,
    margin: f64,
    gap: f64,
    background_color: String,
    border_radius: f64
});
diff!(Transform3d {
    scale: Vec3,
    rotation: Vec3,
    color: String,
    wireframe: bool
});
diff!(PropertyDiff {
    typography: Typography,
    media: Media,
    layout: Layout,
    transform3d: Transform3d
});
record!(PinRecord { id: String, slug: String, status: Status, color: Color, tags: Vec<String>,
    comment: String, target: Target, geometry: Geometry, property_diff: PropertyDiff });
