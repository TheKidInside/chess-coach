"""Makes Chess Coach's launchers (no Desktop shortcut by design):
  - Start menu > Chess Coach     (search "Chess" from the Windows key; pin it to the taskbar from there)
  - C:\\Artificial\\scripts\\Chess Coach.lnk

Run: C:\\Artificial\\.venvs\\gabriel\\Scripts\\python.exe app\\install_shortcuts.py
"""
import os
from pathlib import Path

import pythoncom
import win32com.client
from win32com.propsys import propsys, pscon

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
PYTHONW = Path(r"C:\Artificial\.venvs\gabriel\Scripts\pythonw.exe")   # the venv that has pywebview
ICON = HERE / "chess.ico"
APP_ID = "Artificial.ChessCoach.Desktop"   # same as chess_app.APP_ID: the pinned icon and the window share a button


def shortcut(path, args, description):
    path.parent.mkdir(parents=True, exist_ok=True)
    sc = win32com.client.Dispatch("WScript.Shell").CreateShortcut(str(path))
    sc.TargetPath = str(PYTHONW)
    sc.Arguments = args
    sc.WorkingDirectory = str(ROOT)
    sc.IconLocation = f"{ICON},0"
    sc.Description = description
    sc.Save()
    store = propsys.SHGetPropertyStoreFromParsingName(str(path), None, 2, propsys.IID_IPropertyStore)   # GPS_READWRITE
    store.SetValue(pscon.PKEY_AppUserModel_ID, propsys.PROPVARIANTType(APP_ID, pythoncom.VT_LPWSTR))
    store.Commit()
    print("made", path)


if __name__ == "__main__":
    app = f'"{HERE / "chess_app.py"}"'
    start_menu = Path(os.environ["APPDATA"]) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / "Chess Coach.lnk"
    shortcut(start_menu, app, "Chess Coach: Stockfish, openings and a coach")
    shortcut(Path(r"C:\Artificial\scripts\Chess Coach.lnk"), app, "Chess Coach: Stockfish, openings and a coach")
