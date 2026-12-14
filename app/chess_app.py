"""Chess Coach as a desktop app: its own window (Edge WebView2 via pywebview), no browser, no console. Modelled on
Gabriel's app (projects/outlook-triage/app/gabriel_app.py).

One process does everything: it runs server.py's HTTP server and Stockfish engines on a background thread, shows the
app in the window, and stops the engines when the window closes (no 10-minute idle wait).

Browser storage: the window keeps its own storage in data/webview/. static/local-backup.js copies the page's
'chess-coach-*' keys to data/local-backup.json and restores missing ones, so progress made in the old Edge window
comes across. On the first launch the app opens the old Edge window once with ?migrate=1 to take that copy; it
closes itself when done.

Run: C:\\Artificial\\.venvs\\gabriel\\Scripts\\pythonw.exe app\\chess_app.py   (the Start-menu "Chess Coach" shortcut)
"""
import ctypes
import os
import socket
import sys
import threading
import time
import traceback
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

TITLE = "Chess Coach"
APP_ID = "Artificial.ChessCoach.Desktop"   # the taskbar groups the window under this, not under Python
MUTEX = "Local\\ChessCoachDesktopApp"
ICON = HERE / "chess.ico"
DATA = Path(os.environ.get("CHESS_DATA_DIR") or ROOT / "data")
MIGRATED = DATA / "edge-migrated.txt"   # written once the old Edge window's storage has been copied across
PORT = int(os.environ.get("CHESS_PORT", "8765"))
URL = f"http://127.0.0.1:{PORT}/"

LOADING = """<!doctype html><html><body style="margin:0;height:100vh;display:grid;place-items:center;
background:#f3f4f6;font:600 18px system-ui,sans-serif;color:#374151">
<div style="text-align:center"><div style="font-size:64px;line-height:1">&#9822;</div>
<div id="m" style="margin-top:12px">Starting Stockfish&hellip;</div></div></body></html>"""


def log_error(where, exc):
    print(f"[{datetime.now():%H:%M:%S}] {where}: {type(exc).__name__}: {exc}")
    traceback.print_exc()


def already_running():
    """Single instance: a second launch brings the open window forward and quits."""
    kernel32 = ctypes.windll.kernel32
    kernel32.CreateMutexW(None, False, MUTEX)
    if kernel32.GetLastError() != 183:   # ERROR_ALREADY_EXISTS
        return False
    try:
        import win32gui
        found = []
        win32gui.EnumWindows(lambda h, _: found.append(h) if win32gui.GetWindowText(h) == TITLE
                             and win32gui.GetClassName(h).startswith("WindowsForms") else None, None)
        if found:
            ctypes.windll.user32.ShowWindow(found[0], 9)   # SW_RESTORE
            ctypes.windll.user32.SetForegroundWindow(found[0])
    except Exception:   # noqa: BLE001 - bringing it forward is a nicety
        pass
    return True


def port_open():
    with socket.socket() as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", PORT)) == 0


def set_window_icon(window):
    """pywebview leaves Python's icon on Windows; swap in the knight on the WinForms form."""
    if not ICON.exists():
        return
    try:
        import clr  # noqa: F401 - pythonnet, installed with pywebview
        from System import Action
        from System.Drawing import Icon
        form = window.native
        form.Invoke(Action(lambda: setattr(form, "Icon", Icon(str(ICON)))))
    except Exception as exc:   # noqa: BLE001 - cosmetic
        log_error("icon", exc)


class Backend:
    """server.py's server + engines, in this process."""

    def __init__(self):
        self.server = None
        self.mod = None

    def start(self):
        """Returns None when ready, else an error message for the window."""
        if port_open():   # a server from start-chess.cmd is already up: use it
            print(f"Using the Chess Coach server already on {URL}")
            return None
        import server
        self.mod = server
        try:
            self.server = server.Server(("127.0.0.1", PORT), server.Handler)
        except OSError as e:
            return f"Port {PORT} is busy ({e})."
        try:
            server.start_engines()
        except SystemExit as e:
            return str(e)
        except Exception as e:   # noqa: BLE001
            return f"Stockfish failed to start: {e}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        print(f"Chess Coach on {URL} (Claude: {'yes' if server.claude_available() else 'no'})")
        return None

    def stop(self):
        if not self.mod:
            return
        for eng in (self.mod.ANALYSER, self.mod.OPPONENT, *self.mod.AUX):
            try:
                eng.proc.kill()
            except Exception:   # noqa: BLE001
                pass


def migrate_from_edge():
    """Once: open the old Edge app window with ?migrate=1. static/local-backup.js posts its storage to the server
    and closes the window. Skipped if a backup already exists (the Edge window was used since this shipped)."""
    if MIGRATED.exists():
        return
    import server
    edge = next((p for p in (os.path.expandvars(r"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"),
                             os.path.expandvars(r"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"))
                 if Path(p).exists()), None)
    DATA.mkdir(parents=True, exist_ok=True)
    if edge and not server.LOCAL_BACKUP.exists():
        import subprocess
        subprocess.Popen([edge, f"--app={URL}?migrate=1", "--window-size=400,300"])
        for _ in range(60):   # up to a minute for the copy to arrive
            if server.LOCAL_BACKUP.exists():
                break
            time.sleep(1)
    if server.LOCAL_BACKUP.exists():
        MIGRATED.write_text(f"copied {datetime.now():%Y-%m-%d %H:%M}\n", encoding="utf-8")


def boot(window, backend):
    """Runs once the window is up: start the server, migrate once, then load the app."""
    err = backend.start()
    if err:
        window.evaluate_js(f"document.getElementById('m').textContent = {err!r} + ' See server.log.'")
        return
    try:
        if backend.mod:   # an older server from start-chess.cmd may not have the backup route yet; try next launch
            migrate_from_edge()
    except Exception as exc:   # noqa: BLE001 - the app still works; only old browser-only progress would be missing
        log_error("migrate", exc)
    window.load_url(URL)


def main():
    if already_running():
        return
    try:
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(APP_ID)
    except (AttributeError, OSError):
        pass
    backend = Backend()
    try:   # importing server sends prints to server.log when there is no console (pythonw)
        import server  # noqa: F401
    except Exception as exc:   # noqa: BLE001
        log_error("import server", exc)
        raise
    import webview
    window = webview.create_window(TITLE, html=LOADING, width=1400, height=900, min_size=(900, 600),
                                   maximized=True, background_color="#f3f4f6", text_select=True)
    window.events.shown += lambda: set_window_icon(window)
    try:
        webview.start(boot, (window, backend), private_mode=False, storage_path=str(DATA / "webview"))
    finally:
        backend.stop()
        os._exit(0)


if __name__ == "__main__":
    main()
