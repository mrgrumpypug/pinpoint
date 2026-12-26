use super::{
    native::{Automation, Pick},
    *,
};
use crate::schema::UiaNode;
use serde_json::json;
use windows::{
    core::w,
    Win32::{
        Foundation::{HWND, POINT, RECT},
        UI::{
            HiDpi::{SetThreadDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2},
            WindowsAndMessaging::*,
        },
    },
};

#[test]
fn logical_geometry_retains_physical_coordinates_on_left_monitor() {
    let capture = Capture::new(
        WindowsUiaTarget {
            version: 1,
            process_id: 45,
            executable: "fixture.exe".into(),
            window_class: "Dialog".into(),
            window_handle: "0xa1".into(),
            runtime_id: vec![42, 161],
            dpi: 144,
            path: vec![UiaNode {
                automation_id: "ok".into(),
                class_name: "Button".into(),
                control_type: 50000,
                name: "OK".into(),
                index: 0,
            }],
            physical_bounds: Rect {
                x: -300.,
                y: -90.,
                width: 120.,
                height: 45.,
            },
        },
        3840,
        2160,
    );
    let expected = Rect {
        x: -200.,
        y: -60.,
        width: 80.,
        height: 30.,
    };
    assert_eq!(capture.geometry.before, expected);
    assert_eq!(capture.geometry.after, expected);
    assert_eq!(capture.geometry.viewport.width, 2560.);
    assert_eq!(capture.geometry.viewport.height, 1440.);
    let event = json!(capture);
    assert_eq!(event["target"]["kind"], "windows-uia");
    assert_eq!(event["target"]["physicalBounds"]["x"], -300.);
    assert_eq!(event["target"]["path"][0]["automationId"], "ok");
}

#[test]
fn detached_response_contains_no_last_known_bounds() {
    assert_eq!(
        json!(Location::Detached { reason: "closed" }),
        json!({"state":"detached","reason":"closed"})
    );
}

#[test]
fn missing_window_cannot_attach_to_a_replacement_at_saved_coordinates() {
    let invalid = WindowsUiaTarget {
        version: 1,
        process_id: 45,
        executable: "fixture.exe".into(),
        window_class: "Dialog".into(),
        window_handle: "0x0".into(),
        runtime_id: vec![],
        dpi: 96,
        path: vec![],
        physical_bounds: Rect {
            x: 10.,
            y: 10.,
            width: 120.,
            height: 45.,
        },
    };
    let result = Automation::run(Instant::now() + TIMEOUT, |uia| uia.locate(&invalid));
    assert!(result.is_err());
}

fn center(hwnd: HWND) -> POINT {
    let mut r = RECT::default();
    // SAFETY: hwnd belongs to this test's still-live scratch dialog.
    unsafe { GetWindowRect(hwnd, &mut r) }.unwrap();
    POINT {
        x: (r.left + r.right) / 2,
        y: (r.top + r.bottom) / 2,
    }
}

// No keyboard or mouse simulation. The adapter only receives actual control
// centers from the scratch window after verifying that window owns each point.
#[test]
#[ignore = "requires an unlocked, interactive Windows desktop"]
fn native_dialog_hit_test_move_password_and_destroy() {
    let (ready, receive) = mpsc::channel();
    let (stop, stopped) = mpsc::channel::<()>();
    let dialog = thread::spawn(move || {
        // SAFETY: all test windows belong to this thread and are destroyed
        // together by DestroyWindow, or by Windows when the thread exits.
        unsafe {
            SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
            let root = CreateWindowExW(
                WS_EX_TOPMOST | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW,
                w!("#32770"),
                w!("Never persist this test window title"),
                WS_OVERLAPPEDWINDOW,
                64,
                64,
                380,
                300,
                None,
                None,
                None,
                None,
            )
            .unwrap();
            let make = |class, label, y, id: usize, style| {
                CreateWindowExW(
                    WINDOW_EX_STYLE(0),
                    class,
                    label,
                    WS_CHILD | WS_VISIBLE | style,
                    24,
                    y,
                    220,
                    32,
                    Some(root),
                    Some(HMENU(id as *mut _)),
                    None,
                    None,
                )
                .unwrap()
            };
            make(w!("BUTTON"), w!("Cancel"), 12, 41, WS_TABSTOP);
            let button = make(w!("BUTTON"), w!("Pinpoint fixture"), 52, 42, WS_TABSTOP);
            let password = make(w!("EDIT"), w!(""), 92, 43, WINDOW_STYLE(ES_PASSWORD as u32));
            let edit = make(w!("EDIT"), w!("Private input"), 132, 44, WS_TABSTOP);
            let label = make(w!("STATIC"), w!("Private text"), 172, 45, WINDOW_STYLE(0));
            let _ = ShowWindow(root, SW_SHOWNOACTIVATE);
            ready
                .send((
                    root.0 as usize,
                    center(button),
                    center(password),
                    center(edit),
                    center(label),
                ))
                .unwrap();
            let mut message = MSG::default();
            while matches!(stopped.try_recv(), Err(mpsc::TryRecvError::Empty)) {
                while PeekMessageW(&mut message, None, 0, 0, PM_REMOVE).as_bool() {
                    let _ = TranslateMessage(&message);
                    DispatchMessageW(&message);
                }
                thread::sleep(Duration::from_millis(5));
            }
            DestroyWindow(root).unwrap();
        }
    });
    let (hwnd, button, password, edit, label) = receive.recv_timeout(TIMEOUT).unwrap();
    let root = HWND(hwnd as *mut _);
    let pick = |point| {
        // SAFETY: only inspect our own disposable window, even if another
        // program opened a topmost notification during this test.
        assert_eq!(
            unsafe { GetAncestor(WindowFromPhysicalPoint(point), GA_ROOT) },
            root
        );
        Pick::at(point).unwrap()
    };
    let target = Automation::run(Instant::now() + TIMEOUT, |uia| {
        let captured = uia.capture(pick(button))?;
        let Target::WindowsUia(target) = captured.target else {
            panic!("expected UIA target")
        };
        let leaf = target.path.last().unwrap();
        assert_eq!(target.process_id, std::process::id());
        assert_eq!(leaf.name, "Pinpoint fixture");
        assert_eq!(leaf.automation_id, "42");
        assert_eq!(leaf.index, 1);
        assert!(target.path[0].name.is_empty());
        assert!(!target.runtime_id.is_empty());
        assert_eq!(uia.locate(&target)?.0, target.physical_bounds);
        let mut wrong = target.clone();
        wrong.runtime_id.push(-1);
        assert!(uia.locate(&wrong).is_err());
        let mut wrong = target.clone();
        wrong.process_id += 1;
        assert!(uia.locate(&wrong).is_err());
        let mut wrong = target.clone();
        wrong.path.last_mut().unwrap().index = 0;
        assert!(uia.locate(&wrong).is_err());
        let result = uia.capture(pick(password));
        assert!(matches!(
            result,
            Err(native::Error("Password controls cannot be pinned."))
        ));
        for (point, id) in [(edit, "44"), (label, "45")] {
            let capture = uia.capture(pick(point))?;
            assert!(!serde_json::to_string(&capture).unwrap().contains("Private"));
            let Target::WindowsUia(control) = capture.target else {
                panic!("expected UIA target")
            };
            let leaf = control.path.last().unwrap();
            assert_eq!(leaf.automation_id, id);
            assert!(leaf.name.is_empty());
        }
        Ok(target)
    })
    .unwrap();
    // SAFETY: move only the dialog created by the test.
    unsafe {
        MoveWindow(root, 94, 84, 380, 300, true).unwrap();
    }
    let (bounds, _) = Automation::run(Instant::now() + TIMEOUT, |uia| uia.locate(&target)).unwrap();
    assert_eq!(bounds.x, target.physical_bounds.x + 30.);
    assert_eq!(bounds.y, target.physical_bounds.y + 20.);
    drop(stop);
    dialog.join().unwrap();
    assert!(Automation::run(Instant::now() + TIMEOUT, |uia| uia.locate(&target)).is_err());
}

// The WebView test invokes this fixture in a separate test process. Keep the
// window outside Pinpoint's process, just like a real native control. There is
// no capture command or alternate capture path compiled into the application.
#[test]
#[ignore = "fixture for node scripts/test-windows.mjs"]
fn desktop_hotkey_fixture() {
    use tauri_plugin_global_shortcut::Shortcut;
    use windows::Win32::Foundation::{LPARAM, WPARAM};

    let Ok(owner) = std::env::var("PINPOINT_TEST_DESKTOP_PID") else {
        return;
    };
    let owner = owner.parse::<u32>().unwrap();
    assert_ne!(owner, 0);
    let shortcut: Shortcut = "Alt+Shift+U".parse().unwrap();
    let (end, stopped) = mpsc::channel();
    thread::spawn(move || {
        let _ = std::io::stdin().read_line(&mut String::new());
        let _ = end.send(());
    });
    // SAFETY: the manager must belong to the desktop child just launched by
    // the test. Send only its registered shortcut message, never keys or mouse
    // input. Verify the stationary pointer is over our own button first.
    unsafe {
        SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let mut after = None;
        let manager = loop {
            let handle = FindWindowExW(None, after, w!("global_hotkey_app"), None)
                .expect("Pinpoint's hotkey manager was not found");
            let mut pid = 0;
            GetWindowThreadProcessId(handle, Some(&mut pid));
            if pid == owner {
                break handle;
            }
            after = Some(handle);
        };
        let mut point = POINT::default();
        GetPhysicalCursorPos(&mut point).unwrap();
        let root = CreateWindowExW(
            WS_EX_TOPMOST | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW,
            w!("#32770"),
            w!("Private test window title"),
            WS_POPUP,
            point.x - 120,
            point.y - 36,
            240,
            72,
            None,
            None,
            None,
            None,
        )
        .unwrap();
        let button = CreateWindowExW(
            WINDOW_EX_STYLE(0),
            w!("BUTTON"),
            w!("Pinpoint sample button"),
            WS_CHILD | WS_VISIBLE,
            0,
            0,
            240,
            72,
            Some(root),
            Some(HMENU(42 as *mut _)),
            None,
            None,
        )
        .unwrap();
        let _ = ShowWindow(root, SW_SHOWNOACTIVATE);
        GetPhysicalCursorPos(&mut point).unwrap();
        assert_eq!(WindowFromPhysicalPoint(point), button);
        let result = SendMessageTimeoutW(
            manager,
            WM_HOTKEY,
            WPARAM(shortcut.id() as usize),
            LPARAM((0x55 << 16) | 0x05), // VK_U, MOD_ALT | MOD_SHIFT
            SMTO_ABORTIFHUNG,
            2000,
            None,
        );
        assert_ne!(result.0, 0);
        let mut message = MSG::default();
        let deadline = Instant::now() + Duration::from_secs(30);
        while matches!(stopped.try_recv(), Err(mpsc::TryRecvError::Empty)) {
            assert!(
                Instant::now() < deadline,
                "WebView test did not finish in time"
            );
            while PeekMessageW(&mut message, None, 0, 0, PM_REMOVE).as_bool() {
                let _ = TranslateMessage(&message);
                DispatchMessageW(&message);
            }
            thread::sleep(Duration::from_millis(5));
        }
        DestroyWindow(root).unwrap();
    }
}
