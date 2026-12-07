<div align="center">

# Antigravity · Gemini Catgirl Boot Animation & Translucent Overlay

[简体中文](README.md) | **English**

[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-0ea5e9?style=flat-square)](https://www.microsoft.com/windows)
[![Renderer](https://img.shields.io/badge/Overlay-DirectComposition%20WebView2-38bdf8?style=flat-square)](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)
[![Non-Invasive](https://img.shields.io/badge/Binary-Non--Invasive%20Zero%20Patch-10b981?style=flat-square)](#core-design-principles)
[![License](https://img.shields.io/badge/License-MIT-f4f3ef?style=flat-square)](LICENSE)

A Frozen-inspired boot animation and persistent translucent anime companion overlay rendered directly over the live **Google Antigravity** window on Windows —<br/>
**zero binary patching**, **100% mouse & keyboard click-through**, **GPU DirectComposition rendering**, and an **always-on tray guardian** that automatically reattaches across app restarts.

</div>

---

## Preview

| 1. Frozen Ice-Magic Prelude (`0.00s - 1.40s`) | 2. Camera-Following Meteor Light-Brush (`1.40s - 3.95s`) |
| :---: | :---: |
| ![Frozen Prelude](docs/preview_frozen.png) | ![Light-Brush Sketch](docs/preview_sketch.png) |
| **3. Wink-Tossed Gemini Star & Emblem (`4.00s - 7.60s`)** | **4. Steady Translucent IDE Background (`7.60s+`)** |
| ![Gemini Finale](docs/preview_finale.png) | ![Translucent Background](docs/preview_background.png) |

---

## Highlights

### Visual Choreography
- **Frozen-Style Ice Prelude**: Dendritic corner frost ferns creep inward while twin frost-mist ribbons converge into a blooming 6-fold geometric ice mandala, shattering into crystalline shards as a 4-point Gemini star ignites and launches onto the meteor spline.
- **Camera-Tracking Meteor Light-Brush**: Smooth camera tracking (`1.46× → 1.32× → 1.00×`) follows the volumetric Gemini meteor along a B-spline path, revealing crisp `1024×1024` monochrome studio lineart via an offscreen light-brush mask amid multi-depth drifting snowflakes.
- **Wink-Tossed Star & Optical Sapphire Finale**: Full-color artwork awakens, winks, and playfully tosses a glowing Gemini star from the winking eye corner along a cubic Bezier arc into screen center, crystallizing into an optical sapphire-platinum **Gemini** / **Antigravity** emblem before the darkroom curtain dissolves seamlessly over the live IDE window.
- **Zero-Flicker Translucent Companion**: Offscreen `source-atop` alpha-conserving compositing plus idle frame caching completely eliminates brightness flashes during periodic idle winks (`11%` default opacity, leaving editor text razor-sharp).

### Core Design Principles
- **Strictly Non-Invasive**: Never patches, modifies, or unpacks `Antigravity.exe` or its signed application resources, keeping official updates and signatures intact.
- **100% Input Click-Through**: Combines Win32 `WS_EX_LAYERED | WS_EX_TRANSPARENT`, `SetLayeredWindowAttributes`, `DwmExtendFrameIntoClientArea`, and `WM_NCHITTEST -> HTTRANSPARENT` across both the top-level Form and WebView2 child HWNDs — dragging, clicking, scrolling, and typing pass straight through to Antigravity.
- **GPU DirectComposition Host**: Powered by Edge WebView2 transparent composition (`60 FPS` during choreography, zero-work idle pause when backgrounded or minimized).
- **Permanent Resident Tray Guardian**: Stays quietly resident in the Windows System Tray at `0%` GPU/CPU when Antigravity is closed or minimized, and automatically reattaches with the startup sequence whenever Antigravity opens again.

---

## Quick Start

### Requirements
- Windows 10 / Windows 11 (x64)
- **Microsoft Edge WebView2 Runtime** (pre-installed on Windows 11) and **.NET Framework 4.x** (built-in `csc.exe`, no Visual Studio required)
- **Google Antigravity** installed

### One-Click Install
Clone the repository and run the installer from PowerShell:

```powershell
git clone https://github.com/ZhengGao-30/antigravity-gemini-overlay.git
cd antigravity-gemini-overlay
powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1
```

What `install.ps1` does automatically:
1. Fetches `Microsoft.Web.WebView2` (`1.0.2420.47`) DLLs from NuGet (if missing) and compiles `AntigravityOverlay.exe` using Windows' built-in `.NET Framework 4.x x64` `csc.exe`.
2. Backs up your existing Desktop and Start Menu `Antigravity.lnk` shortcuts into `backup_shortcuts/` (without overwriting existing backups).
3. Updates those shortcuts to launch `AntigravityOverlay.exe` with the original Antigravity icon.
4. Registers `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\AntigravityGeminiOverlay` (`--no-launch`, silent tray standby on Windows login without auto-opening the IDE) and starts the tray guardian immediately.

Optional installer flags:
- `-SkipAutoStart`: Do not add the Windows login auto-start registry entry
- `-NoLaunch`: Install shortcuts without immediately starting the tray guardian

### Build Only
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build.ps1
```

### Browser Preview & `.webm` Export
Double-click `index.html` directly in any modern browser to preview the animation, or serve it locally if you want to use the **Export `.webm`** button:

```powershell
python -m http.server 8080
# Open http://localhost:8080/index.html
```

---

## System Tray Controls

Right-click the white 4-point star icon in the Windows notification area:
- **Replay Boot Animation** (`重播启动动画`)
- **Background Opacity** (`背景透明度`): `6%`, `11% (Default)`, `16%`, `22%`, `0% (Hidden)`
- **Position** (`显示位置`): `Bottom-Right Companion` / `Centered Watermark`
- **Idle Occasional Wink** (`待机偶尔眨眼`): Toggle on/off
- **Startup Sound** (`启动音效`): Toggle on/off
- **Auto-Start Resident Guardian** (`开机自动常驻守护`): Toggle HKCU Run entry on/off
- **Exit Overlay** (`退出背景叠加层`)

---

## Uninstall

Restore your original shortcuts, remove the auto-start registry value, and stop the overlay cleanly:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\uninstall.ps1
```

---

## Customizing the Character

Provide two consistently framed PNG portraits on a solid `#000000` background (default open-eyes + winking expression):

1. Install Python dependencies:
   ```powershell
   pip install -r scripts/requirements.txt
   ```
2. Replace:
   - `assets/raw_cat_open.png`
   - `assets/raw_cat_wink.png`
3. Run the asset pipeline:
   ```powershell
   python scripts/process_assets.py
   ```
   This performs sub-pixel ECC alignment, localized expression masking, alpha extraction, soft-feathered watermark generation, silver lineart extraction, and B-spline meteor trajectory computation (`assets/contours.json`).

---

## Repository Layout

```text
antigravity-gemini-overlay/
├── assets/
│   ├── contours.json              # Meteor B-spline path, eye toss anchor, and contour data
│   ├── gemini_cat_bg_open.png     # Feathered translucent companion layer (open)
│   ├── gemini_cat_bg_wink.png     # Feathered translucent companion layer (wink)
│   ├── gemini_cat_lineart.png     # 1024×1024 monochrome studio lineart
│   ├── gemini_cat_open_rgba.png   # Awakening foreground portrait RGBA (open)
│   ├── gemini_cat_wink_rgba.png   # Awakening foreground portrait RGBA (wink)
│   ├── raw_cat_open.png           # Source open-eyes portrait
│   └── raw_cat_wink.png           # Source winking portrait
├── docs/                          # Showcase screenshots
├── overlay/
│   └── AntigravityOverlay.cs      # DirectComposition WebView2 click-through host & tray guardian
├── scripts/
│   ├── build.ps1                  # Fetches WebView2 NuGet DLLs and compiles with csc.exe
│   ├── install.ps1                # Backs up shortcuts, builds, and enables tray guardian
│   ├── uninstall.ps1              # Restores original shortcuts and removes auto-start
│   ├── process_assets.py          # Python asset alignment, keying, lineart & spline pipeline
│   └── requirements.txt           # Python dependencies
├── animation.js                   # Canvas 2D choreography & procedural Web Audio engine
├── index.html                     # Animation stage & web preview entry point
├── styles.css                     # Darkroom styling & transparent overlay rules
├── .gitignore
└── LICENSE
```

---

## Disclaimer & License

- Unofficial community open-source project; not affiliated with Google, Gemini, or Antigravity. No official Antigravity binaries or proprietary resources are redistributed.
- Released under the [MIT License](LICENSE).
