//! All UI Automation calls stay in a private multithreaded COM apartment.
//! No focus control, pattern invocation, text or value reads.
use super::{Capture, TIMEOUT_MESSAGE};
use crate::schema::{Rect, UiaNode, WindowsUiaTarget};
use std::time::Instant;
use windows::{
    core::{Error as WinError, PWSTR},
    Win32::{
        Foundation::{CloseHandle, HWND, POINT, RECT},
        Graphics::Gdi::{MonitorFromRect, MONITOR_DEFAULTTONEAREST},
        System::{
            Com::{
                CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER,
                COINIT_MULTITHREADED, SAFEARRAY,
            },
            Ole::{
                SafeArrayDestroy, SafeArrayGetDim, SafeArrayGetElement, SafeArrayGetElemsize,
                SafeArrayGetLBound, SafeArrayGetUBound,
            },
            Threading::{
                OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
                PROCESS_QUERY_LIMITED_INFORMATION,
            },
        },
        UI::{
            Accessibility::{
                CUIAutomation8, IUIAutomation2, IUIAutomationElement as Element,
                IUIAutomationTreeWalker, UIA_ButtonControlTypeId, UIA_CheckBoxControlTypeId,
                UIA_HyperlinkControlTypeId, UIA_MenuItemControlTypeId,
                UIA_RadioButtonControlTypeId, UIA_SplitButtonControlTypeId,
                UIA_TabItemControlTypeId,
            },
            HiDpi::{
                GetDpiForMonitor, GetDpiForWindow, SetThreadDpiAwarenessContext,
                DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, MDT_EFFECTIVE_DPI,
            },
            WindowsAndMessaging::{
                GetAncestor, GetClassNameW, GetPhysicalCursorPos, GetSystemMetrics,
                GetWindowThreadProcessId, IsIconic, IsWindowVisible, WindowFromPhysicalPoint,
                GA_ROOT, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN,
            },
        },
    },
};

#[derive(Debug)]
pub(super) struct Error(pub(super) &'static str);
pub(super) type Result<T> = std::result::Result<T, Error>;

const LOST: Error = Error("The control moved in the accessibility tree or is no longer available.");
const HIDDEN: Error = Error("The window or control is hidden. Show it and try again.");
const PROTECTED: Error = Error("Password controls cannot be pinned.");
const CHANGED: Error = Error("This is no longer the same window. Capture the control again.");

impl From<WinError> for Error {
    fn from(_: WinError) -> Self {
        // Do not leak provider-supplied errors into the draft.
        Self("Windows could not read this control. Check its availability and permissions.")
    }
}

pub(super) struct Pick {
    point: POINT,
    root: usize,
}

impl Pick {
    pub(super) fn at(point: POINT) -> Result<Self> {
        // SAFETY: POINT is in physical desktop pixels. HWND is opaque and checked again at use.
        let root = unsafe { GetAncestor(WindowFromPhysicalPoint(point), GA_ROOT) };
        if root.is_invalid() {
            return Err(CHANGED);
        }
        Ok(Self {
            point,
            root: root.0 as usize,
        })
    }
}

pub(super) fn cursor() -> Result<Pick> {
    let mut point = POINT::default();
    // SAFETY: Win32 writes one initialized POINT to stack storage.
    unsafe { GetPhysicalCursorPos(&mut point)? };
    Pick::at(point)
}

#[derive(Debug, PartialEq)]
struct Identity {
    pid: u32,
    executable: String,
    class: String,
}

fn identity(root: HWND) -> Result<Identity> {
    // SAFETY: these are read-only queries. All buffers match the supplied sizes,
    // and the sole process handle is closed even when querying its name fails.
    unsafe {
        let mut pid = 0;
        if GetWindowThreadProcessId(root, Some(&mut pid)) == 0 || pid == 0 {
            return Err(CHANGED);
        }
        if !IsWindowVisible(root).as_bool() || IsIconic(root).as_bool() {
            return Err(HIDDEN);
        }
        let mut class = [0; 256];
        let count = GetClassNameW(root, &mut class);
        if count <= 0 {
            return Err(CHANGED);
        }
        let mut path = vec![0u16; 32768];
        let mut length = path.len() as u32;
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid)?;
        let result = QueryFullProcessImageNameW(
            process,
            PROCESS_NAME_WIN32,
            PWSTR(path.as_mut_ptr()),
            &mut length,
        );
        let _ = CloseHandle(process);
        result?;
        let path = String::from_utf16_lossy(&path[..length as usize]);
        let executable = std::path::Path::new(&path)
            .file_name()
            .ok_or(CHANGED)?
            .to_string_lossy()
            .into_owned();
        Ok(Identity {
            pid,
            executable,
            class: String::from_utf16_lossy(&class[..count as usize]),
        })
    }
}

struct RuntimeId(*mut SAFEARRAY);
impl Drop for RuntimeId {
    fn drop(&mut self) {
        // SAFETY: ownership of the non-null array transfers to the UIA caller.
        unsafe {
            let _ = SafeArrayDestroy(self.0);
        }
    }
}

fn runtime_id(element: &Element) -> Result<Vec<i32>> {
    // SAFETY: GetRuntimeId returns a one-dimensional array of 32-bit integers.
    // Validate its shape before reading individual elements with checked indexes.
    unsafe {
        let id = element.GetRuntimeId()?;
        if id.is_null() {
            return Ok(vec![]);
        }
        let id = RuntimeId(id);
        if SafeArrayGetDim(id.0) != 1 || SafeArrayGetElemsize(id.0) != 4 {
            return Err(LOST);
        }
        let lo = SafeArrayGetLBound(id.0, 1)?;
        let hi = SafeArrayGetUBound(id.0, 1)?;
        let mut result = Vec::new();
        for index in lo..=hi {
            let mut value = 0i32;
            SafeArrayGetElement(id.0, &index, std::ptr::addr_of_mut!(value).cast())?;
            result.push(value);
        }
        Ok(result)
    }
}

fn visible_bounds(element: &Element, root: HWND) -> Result<(Rect, u32)> {
    // SAFETY: element belongs to this apartment, and monitor DPI outputs are
    // stack variables. Use monitor DPI even for DPI-unaware target applications.
    unsafe {
        if element.CurrentIsOffscreen()?.as_bool() {
            return Err(HIDDEN);
        }
        let bounds = element.CurrentBoundingRectangle()?;
        let RECT {
            top,
            bottom,
            left,
            right,
        } = bounds;
        if bottom <= top || right <= left {
            return Err(HIDDEN);
        }
        let monitor = MonitorFromRect(&bounds, MONITOR_DEFAULTTONEAREST);
        let (mut dpi, mut y) = (0, 0);
        if GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi, &mut y).is_err() || dpi == 0 {
            dpi = GetDpiForWindow(root);
        }
        if dpi == 0 {
            return Err(CHANGED);
        }
        Ok((
            Rect {
                x: left.into(),
                y: top.into(),
                width: f64::from(right) - f64::from(left),
                height: f64::from(bottom) - f64::from(top),
            },
            dpi,
        ))
    }
}

// Only request the accessible name of a selected action control. A provider
// can put arbitrary text in labels, so the HUD still requires explicit Save.
// Ignore ancestor names, window titles, generic text, edits and documents.
fn node(element: &Element, index: u32, leaf: bool) -> Result<UiaNode> {
    // SAFETY: only called on a live element inside the owning apartment.
    unsafe {
        if element.CurrentIsPassword()?.as_bool() {
            return Err(PROTECTED);
        }
        let role = element.CurrentControlType()?;
        let has_label = [
            UIA_ButtonControlTypeId,
            UIA_CheckBoxControlTypeId,
            UIA_HyperlinkControlTypeId,
            UIA_MenuItemControlTypeId,
            UIA_RadioButtonControlTypeId,
            UIA_SplitButtonControlTypeId,
            UIA_TabItemControlTypeId,
        ]
        .contains(&role);
        Ok(UiaNode {
            automation_id: element.CurrentAutomationId()?.to_string(),
            class_name: element.CurrentClassName()?.to_string(),
            control_type: role.0,
            name: if leaf && has_label {
                element.CurrentName()?.to_string()
            } else {
                String::new()
            },
            index,
        })
    }
}

pub(super) struct Automation {
    api: IUIAutomation2,
    tree: IUIAutomationTreeWalker,
    deadline: Instant,
}

impl Automation {
    pub(super) fn run<T>(deadline: Instant, work: impl FnOnce(&Self) -> Result<T>) -> Result<T> {
        struct Apartment;
        impl Drop for Apartment {
            fn drop(&mut self) {
                // SAFETY: balanced, on the same thread, after all COM objects drop.
                unsafe { CoUninitialize() };
            }
        }
        // SAFETY: the caller uses a dedicated non-UI thread. No COM pointer
        // leaves this stack. The thread retains per-monitor awareness for its lifetime.
        unsafe {
            SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
            CoInitializeEx(None, COINIT_MULTITHREADED).ok()?;
            let _apartment = Apartment;
            let api: IUIAutomation2 =
                CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER)?;
            api.SetConnectionTimeout(1500)?;
            api.SetTransactionTimeout(1500)?;
            let tree = api.RawViewWalker()?;
            // A named local drops before the apartment guard. A temporary
            // in the tail expression could instead outlive CoUninitialize.
            let automation = Self {
                api,
                tree,
                deadline,
            };
            work(&automation)
        }
    }

    fn check(&self) -> Result<()> {
        if Instant::now() >= self.deadline {
            Err(Error(TIMEOUT_MESSAGE))
        } else {
            Ok(())
        }
    }

    fn sibling_index(&self, control: &Element) -> Result<u32> {
        let mut index = 0;
        let mut current = control.clone();
        // SAFETY: the raw tree walker and all traversed elements share this apartment.
        unsafe {
            let role = control.CurrentControlType()?;
            loop {
                self.check()?;
                match self.tree.GetPreviousSiblingElement(&current) {
                    Ok(prev) => {
                        if prev.CurrentControlType()? == role {
                            index += 1;
                        }
                        current = prev;
                    }
                    // S_OK + null is the documented end of siblings. An actual
                    // provider error cannot be mistaken for the first child.
                    Err(e) if e.code().is_ok() => return Ok(index),
                    Err(e) => return Err(e.into()),
                }
            }
        }
    }

    pub(super) fn capture(&self, pick: Pick) -> Result<Capture> {
        let root = HWND(pick.root as *mut _);
        let owner = identity(root)?;
        // SAFETY: UIA is initialized on this thread. Verify the root before reading labels.
        unsafe {
            let window = self.api.ElementFromHandle(root)?;
            let hit = self.api.ElementFromPoint(pick.point)?;
            let mut current = hit.clone();
            let mut chain = Vec::new();
            loop {
                self.check()?;
                if current.CurrentIsPassword()?.as_bool() {
                    return Err(PROTECTED);
                }
                chain.push(current.clone());
                if self.api.CompareElements(&current, &window)?.as_bool() {
                    break;
                }
                current = self.tree.GetParentElement(&current)?;
            }
            if Pick::at(pick.point)?.root != pick.root {
                return Err(CHANGED);
            }
            let mut path = Vec::with_capacity(chain.len());
            for (i, element) in chain.iter().rev().enumerate() {
                let index = if i == 0 {
                    0
                } else {
                    self.sibling_index(element)?
                };
                path.push(node(element, index, i > 0 && i + 1 == chain.len())?);
            }
            let (physical_bounds, dpi) = visible_bounds(&hit, root)?;
            let runtime_id = runtime_id(&hit)?;
            if identity(root)? != owner {
                return Err(CHANGED);
            }
            Ok(Capture::new(
                WindowsUiaTarget {
                    version: 1,
                    process_id: owner.pid,
                    executable: owner.executable,
                    window_class: owner.class,
                    window_handle: format!("0x{:x}", pick.root),
                    runtime_id,
                    path,
                    physical_bounds,
                    dpi,
                },
                GetSystemMetrics(SM_CXVIRTUALSCREEN),
                GetSystemMetrics(SM_CYVIRTUALSCREEN),
            ))
        }
    }

    pub(super) fn locate(&self, target: &WindowsUiaTarget) -> Result<(Rect, u32)> {
        let hex = target
            .window_handle
            .strip_prefix("0x")
            .unwrap_or(&target.window_handle);
        let hwnd = usize::from_str_radix(hex, 16).map_err(|_| CHANGED)?;
        let root = HWND(hwnd as *mut _);
        let owner = identity(root)?;
        if owner.pid != target.process_id
            || owner.executable != target.executable
            || owner.class != target.window_class
        {
            return Err(CHANGED);
        }
        // SAFETY: walk only the recorded window. Never fall back to the original
        // pointer coordinates, a different process or a similarly named control.
        unsafe {
            let mut current = self.api.ElementFromHandle(root)?;
            let (first, rest) = target.path.split_first().ok_or(LOST)?;
            if node(&current, 0, false)? != *first {
                return Err(LOST);
            }
            for (i, expected) in rest.iter().enumerate() {
                let mut child = self.tree.GetFirstChildElement(&current)?;
                let mut index = 0;
                loop {
                    self.check()?;
                    if child.CurrentControlType()?.0 == expected.control_type {
                        if index == expected.index {
                            break;
                        }
                        index += 1;
                    }
                    child = self.tree.GetNextSiblingElement(&child)?;
                }
                if node(&child, index, i + 1 == rest.len())? != *expected {
                    return Err(LOST);
                }
                current = child;
            }
            if !target.runtime_id.is_empty() && runtime_id(&current)? != target.runtime_id {
                return Err(LOST);
            }
            if identity(root)? != owner {
                return Err(CHANGED);
            }
            visible_bounds(&current, root)
        }
    }
}
