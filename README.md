<div align="center">

# Antigravity · Gemini 猫娘启动动画与常驻透明背景

**简体中文** | [English](README_EN.md)

[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-0ea5e9?style=flat-square)](https://www.microsoft.com/windows)
[![Renderer](https://img.shields.io/badge/Overlay-DirectComposition%20WebView2-38bdf8?style=flat-square)](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)
[![Non-Invasive](https://img.shields.io/badge/Binary-Non--Invasive%20Zero%20Patch-10b981?style=flat-square)](#原生窗口叠加与常驻守护)
[![License](https://img.shields.io/badge/License-MIT-f4f3ef?style=flat-square)](LICENSE)

直接覆盖在原生 **Google Antigravity** 窗口之上的冰雪奇缘风启动动画与常驻半透明猫娘伴随叠加层：<br/>
零改包、全鼠标点击穿透、GPU 合成、关闭软件后系统托盘静默待机并在下次打开时自动重连。

</div>

---

## 效果预览

| 1. 冰雪奇缘冰晶序幕 (`0.00s - 1.40s`) | 2. 镜头跟随流星光笔勾勒 (`1.40s - 3.95s`) |
| :---: | :---: |
| ![Frozen Prelude](docs/preview_frozen.png) | ![Light-Brush Sketch](docs/preview_sketch.png) |
| **3. 眨眼抛出 Gemini 星芒与谢幕 (`4.00s - 7.60s`)** | **4. 融出为稳态透明背景伴随 (`7.60s+`)** |
| ![Gemini Finale](docs/preview_finale.png) | ![Translucent Background](docs/preview_background.png) |

---

## 核心特性

### 视觉与动效编排
- **冰雪序幕（Frozen Ice-Magic Prelude）**：四角树枝状冰霜蔓生、双旋冰雾丝带向心汇聚、六瓣冰晶曼陀罗绽放后碎裂为冰屑，核心四芒星引燃并沿平滑样条轨道升空。
- **运镜流星光笔绘线**：摄影机锁定 Gemini 流星轨迹做动态缩放跟踪，通过离屏光笔遮罩逐段显影 `1024×1024` 精细银白线稿，伴随多景深几何雪花飘落。
- **眨眼抛星与光学徽章谢幕**：全彩 Gemini 猫娘苏醒并在俏皮眨眼瞬间从眼角抛出一颗旋转星芒，沿三次贝塞尔弧线落位屏幕中央，结晶为蓝宝石铂金质感 `Gemini` / `Antigravity` 徽标，随后背景幕布无痕溶解为实时 IDE 界面。
- **零闪烁稳态透明伴随**：通过离屏 `source-atop` 合成缓冲与空闲帧缓存，彻底消除待机偶尔眨眼时的透明度叠加变亮（双倍 Alpha 闪烁）问题，默认 `11%` 柔和透明度且完全不遮挡阅读代码。

### 原生窗口叠加与常驻守护
- **彻底非侵入（Non-Invasive）**：不修改、不反编译、不重打包 `Antigravity.exe` 或其任何签名资源文件，完整保留官方自动更新与签名校验。
- **全鼠标/键盘穿透**：采用 Win32 `WS_EX_LAYERED | WS_EX_TRANSPARENT` 扩展样式、`DwmExtendFrameIntoClientArea` 全域玻璃通道与 `WM_NCHITTEST -> HTTRANSPARENT`，叠加后窗口拖动、点击、滚轮、打字零拦截。
- **GPU DirectComposition 合成**：基于 Edge WebView2 原生透明宿主渲染 60 FPS Canvas 动效，动画结束后进入低功耗待机渲染，避免传统透明分层窗口的 CPU 掉帧问题。
- **永久常驻托盘守护**：即使关闭、重启 Antigravity 或切换工作区，叠加层也不会退出，而是自动隐藏并暂停渲染（0% GPU 占用）；一旦再次启动 Antigravity 即刻重新附着并播放开场动画。

---

## 快速开始

### 前置环境
- Windows 10 / Windows 11 (x64)
- 已安装 **Microsoft Edge WebView2 Runtime**（Windows 11 默认自带）与 **.NET Framework 4.x**（系统自带 `csc.exe` 编译器，无需安装 Visual Studio）
- 已安装 **Google Antigravity**

### 一键安装与启用
克隆仓库后在项目根目录打开 PowerShell 运行：

```powershell
git clone https://github.com/ZhengGao-30/antigravity-gemini-overlay.git
cd antigravity-gemini-overlay
powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1
```

安装脚本会自动完成以下步骤：
1. 若本地缺少编译产物或 WebView2 DLL，自动从 NuGet 拉取 `Microsoft.Web.WebView2` (`1.0.2420.47`) 并调用系统自带 `csc.exe` 编译 `AntigravityOverlay.exe`。
2. 自动备份你桌面与开始菜单原有的 `Antigravity.lnk` 到 `backup_shortcuts/`（若已有备份则不覆盖原备份）。
3. 更新桌面与开始菜单快捷方式指向叠加层启动器（保留官方原版图标）。
4. 写入 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` 开启 **开机自动常驻守护**（带 `--no-launch` 参数，仅在托盘静默待机，不自动弹出 IDE），并立即启动后台守护进程。

可选参数：
- `-SkipAutoStart`：不写入开机自启注册表项
- `-NoLaunch`：仅安装快捷方式，不立即启动守护进程

### 仅编译不修改快捷方式
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build.ps1
```

### 网页端独立预览 / 导出视频
可直接双击 `index.html` 在浏览器中预览开场动画与半透明效果；如需在预览栏点击 **导出 `.webm` 视频**（浏览器安全策略要求 `http://localhost` 同源），可通过本地静态服务器打开：

```powershell
python -m http.server 8080
# 浏览器访问 http://localhost:8080/index.html
```

右下角控制栏支持：**重播**、**模拟界面叠加开关**、**音效开关**、**全屏** 以及 **导出 `.webm` 视频**。

---

## 系统托盘控制菜单

运行后可在 Windows 右下角系统托盘找到白色四芒星图标，右键即可随时调整：
- **重播启动动画**
- **背景透明度**：`极淡 (6%)` / `柔和 (11% · 默认)` / `清晰 (16%)` / `偏亮 (22%)` / `暂时隐藏 (0%)`
- **显示位置**：`右下角伴随 (不挡字)` / `居中淡雅水印`
- **待机偶尔眨眼**：开 / 关
- **启动音效**：开 / 关
- **开机自动常驻守护**：开 / 关
- **退出背景叠加层**

---

## 卸载与恢复原状

随时运行一键卸载脚本即可彻底恢复桌面/开始菜单原始快捷方式、移除开机自启项并关闭叠加层：

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\uninstall.ps1
```

---

## 自定义你的角色立绘

如果你想替换成自己的二次元立绘或看板娘，只需要准备两张**纯黑背景 (`#000000`)**、构图一致的 PNG（睁眼图与眨眼图）：

1. 安装 Python 图像处理依赖：
   ```powershell
   pip install -r scripts/requirements.txt
   ```
2. 替换以下两个原始文件：
   - `assets/raw_cat_open.png`（睁眼默认态）
   - `assets/raw_cat_wink.png`（眨眼表情态）
3. 运行资产处理管线：
   ```powershell
   python scripts/process_assets.py
   ```
   脚本会自动执行 ECC 亚像素对齐、局部表情掩膜融合、暗底去背、边缘羽化水彩化、银白线稿提取、流星 B 样条轨道计算与 `assets/contours.json` 生成（同时可选生成本地单文件调试用 `assets_bundle.js`）。

---

## 目录结构

```text
antigravity-gemini-overlay/
├── assets/
│   ├── contours.json              # 流星 B 样条路径、眼角抛星锚点与轮廓数据
│   ├── gemini_cat_bg_open.png     # 柔化羽化背景伴随图层（睁眼）
│   ├── gemini_cat_bg_wink.png     # 柔化羽化背景伴随图层（眨眼）
│   ├── gemini_cat_lineart.png     # 1024×1024 银白精修线稿
│   ├── gemini_cat_open_rgba.png   # 前景唤醒立绘 RGBA（睁眼）
│   ├── gemini_cat_wink_rgba.png   # 前景唤醒立绘 RGBA（眨眼）
│   ├── raw_cat_open.png           # 原始睁眼立绘（供二次生成使用）
│   └── raw_cat_wink.png           # 原始眨眼立绘（供二次生成使用）
├── docs/                          # README 展示截图
├── overlay/
│   └── AntigravityOverlay.cs      # DirectComposition WebView2 透明穿透宿主与托盘守护
├── scripts/
│   ├── build.ps1                  # 自动拉取 WebView2 DLL 并使用系统 csc.exe 编译
│   ├── install.ps1                # 一键备份快捷方式、构建并启用常驻守护
│   ├── uninstall.ps1              # 一键卸载并还原原始快捷方式
│   ├── process_assets.py          # 角色对齐、抠图、线稿与路径提取 Python 管线
│   └── requirements.txt           # Python 图像处理依赖列表
├── animation.js                   # Canvas 2D 动效与 Web Audio 程序化音效引擎
├── index.html                     # 动画舞台与网页预览入口
├── styles.css                     # 暗室质感样式与透明叠加层布局
├── .gitignore
└── LICENSE
```

---

## 免责声明与开源协议

- 本项目为非官方社区开源作品，与 Google、Gemini 或 Antigravity 官方无关联；不包含任何 Antigravity 官方二进制或资源文件。
- 基于 [MIT License](LICENSE) 开源。
