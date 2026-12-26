//! A short-lived, input-transparent frame. No desktop DC, capture or input hooks.
use crate::schema::Rect;
use std::{
    thread,
    time::{Duration, Instant},
};
use windows::{
    core::w,
    Win32::{
        Foundation::COLORREF,
        Graphics::Gdi::{CreateSolidBrush, DeleteObject, FillRect, GetDC, ReleaseDC, UpdateWindow},
        UI::{
            HiDpi::{SetThreadDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2},
            WindowsAndMessaging::{
                CreateWindowExW, DestroyWindow, DispatchMessageW, GetClientRect, PeekMessageW,
                SetLayeredWindowAttributes, ShowWindow, LWA_ALPHA, MSG, PM_REMOVE,
                SW_SHOWNOACTIVATE, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
                WS_EX_TOPMOST, WS_EX_TRANSPARENT, WS_POPUP,
            },
        },
    },
};

pub(super) fn flash(rect: &Rect) {
    // All coordinates come from the live provider, never the serialized pin.
    let x = rect.x as i32;
    let y = rect.y as i32;
    let w = rect.width as i32;
    let h = rect.height as i32;
    let edges = [
        (x, y, w, 3),
        (x, y, 3, h),
        (x, y.saturating_add(h - 3), w, 3),
        (x.saturating_add(w - 3), y, 3, h),
    ];
    let _ = thread::Builder::new()
        .name("pinpoint-frame".into())
        .spawn(move || {
            // SAFETY: all four native bars, their client DCs and the solid brush
            // are created, used and destroyed entirely on this short-lived thread.
            unsafe {
                SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
                let brush = CreateSolidBrush(COLORREF(0x002a4ed9));
                if brush.is_invalid() {
                    return;
                }
                let mut bars = Vec::new();
                for (left, top, width, height) in edges {
                    let Ok(hwnd) = CreateWindowExW(
                        WS_EX_LAYERED
                            | WS_EX_TRANSPARENT
                            | WS_EX_NOACTIVATE
                            | WS_EX_TOOLWINDOW
                            | WS_EX_TOPMOST,
                        w!("STATIC"),
                        None,
                        WS_POPUP,
                        left,
                        top,
                        width,
                        height,
                        None,
                        None,
                        None,
                        None,
                    ) else {
                        continue;
                    };
                    bars.push(hwnd);
                    if SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA).is_err() {
                        continue;
                    }
                    let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                    let _ = UpdateWindow(hwnd);
                    let mut area = Default::default();
                    if GetClientRect(hwnd, &mut area).is_err() {
                        continue;
                    }
                    let dc = GetDC(Some(hwnd));
                    if !dc.is_invalid() {
                        FillRect(dc, &area, brush);
                        ReleaseDC(Some(hwnd), dc);
                    }
                }
                let _ = DeleteObject(brush.into());
                let end = Instant::now() + Duration::from_millis(900);
                let mut message = MSG::default();
                while Instant::now() < end {
                    while PeekMessageW(&mut message, None, 0, 0, PM_REMOVE).as_bool() {
                        DispatchMessageW(&message);
                    }
                    thread::sleep(Duration::from_millis(16));
                }
                for hwnd in bars {
                    let _ = DestroyWindow(hwnd);
                }
            }
        });
}
