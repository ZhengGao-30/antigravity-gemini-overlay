using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

namespace AntigravityOverlayApp
{
    public static class NativeMethods
    {
        public const int GWL_EXSTYLE = -20;
        public const int WS_EX_TRANSPARENT = 0x00000020;
        public const int WS_EX_TOOLWINDOW = 0x00000080;
        public const int WS_EX_LAYERED = 0x00080000;
        public const int WS_EX_NOACTIVATE = 0x08000000;
        public const uint LWA_ALPHA = 0x00000002;

        public const int WM_NCHITTEST = 0x0084;
        public const int HTTRANSPARENT = -1;

        public const uint GW_HWNDPREV = 3;
        public const uint SWP_NOSIZE = 0x0001;
        public const uint SWP_NOMOVE = 0x0002;
        public const uint SWP_NOZORDER = 0x0004;
        public const uint SWP_NOACTIVATE = 0x0010;
        public const uint SWP_SHOWWINDOW = 0x0040;
        public static readonly IntPtr HWND_TOP = IntPtr.Zero;

        public const int SW_HIDE = 0;
        public const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct MARGINS
        {
            public int cxLeftWidth;
            public int cxRightWidth;
            public int cyTopHeight;
            public int cyBottomHeight;
        }

        public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        public static extern bool SetProcessDpiAwarenessContext(IntPtr value);

        [DllImport("user32.dll")]
        public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll")]
        public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

        [DllImport("user32.dll")]
        public static extern bool EnableWindow(IntPtr hWnd, bool bEnable);

        [DllImport("user32.dll")]
        public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern bool EnumChildWindows(IntPtr hWndParent, EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern bool IsWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool IsIconic(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("user32.dll")]
        public static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);

        [DllImport("user32.dll")]
        public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        [DllImport("user32.dll")]
        public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("dwmapi.dll")]
        public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

        [DllImport("dwmapi.dll")]
        public static extern int DwmExtendFrameIntoClientArea(IntPtr hWnd, ref MARGINS pMarInset);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool SetLayeredWindowAttributes(IntPtr hwnd, uint crKey, byte bAlpha, uint dwFlags);
    }

    public class OverlayForm : Form
    {
        public bool IsVerifyMode = false;

        public OverlayForm()
        {
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            BackColor = Color.Black;
            TopMost = false;
            SetStyle(ControlStyles.Opaque, false);
        }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ExStyle |= NativeMethods.WS_EX_LAYERED | NativeMethods.WS_EX_TRANSPARENT | NativeMethods.WS_EX_TOOLWINDOW | NativeMethods.WS_EX_NOACTIVATE;
                return cp;
            }
        }

        protected override bool ShowWithoutActivation
        {
            get { return true; }
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            bool lwaOk = NativeMethods.SetLayeredWindowAttributes(Handle, 0, 255, NativeMethods.LWA_ALPHA);
            var margins = new NativeMethods.MARGINS
            {
                cxLeftWidth = -1,
                cxRightWidth = -1,
                cyTopHeight = -1,
                cyBottomHeight = -1
            };
            NativeMethods.DwmExtendFrameIntoClientArea(Handle, ref margins);
            int ex = NativeMethods.GetWindowLong(Handle, NativeMethods.GWL_EXSTYLE);
            OverlayProgram.LogExternal(string.Format("OnHandleCreated lwaOk={0} exStyle=0x{1:X8}", lwaOk, ex));
        }

        protected override void OnPaintBackground(PaintEventArgs e)
        {
            e.Graphics.Clear(Color.FromArgb(0, 0, 0, 0));
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == NativeMethods.WM_NCHITTEST)
            {
                m.Result = (IntPtr)NativeMethods.HTTRANSPARENT;
                return;
            }
            base.WndProc(ref m);
        }
    }

    public static class OverlayProgram
    {
        private static readonly string AntigravityExe = ResolveAntigravityExe();
        private static string _logPath = Path.Combine(Path.GetTempPath(), "antigravity_overlay.log");
        private const string RunKeyPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string RunValueName = "AntigravityGeminiOverlay";

        private static OverlayForm _form;
        private static WebView2 _webView;
        private static NotifyIcon _trayIcon;
        private static System.Windows.Forms.Timer _trackTimer;

        private static IntPtr _targetHwnd = IntPtr.Zero;
        private static DateTime _lastEnumUtc = DateTime.MinValue;
        private static DateTime _lastSeenTargetUtc = DateTime.UtcNow;
        private static DateTime _bootStartUtc = DateTime.UtcNow;
        private static bool _everFoundTarget = false;
        private static bool _wasDisconnected = false;
        private static bool _webReady = false;
        private static bool _firstPlayStarted = false;
        private static bool _overlayVisible = false;
        private static NativeMethods.RECT _lastRect;

        private static double _bgOpacity = 0.11;
        private static string _posMode = "corner";
        private static bool _idleWink = true;
        private static bool _soundEnabled = true;

        private static string _verifyOutDir = null;

        public static void LogExternal(string msg)
        {
            Log(msg);
        }

        private static void Log(string msg)
        {
            try
            {
                File.AppendAllText(_logPath, DateTime.Now.ToString("HH:mm:ss.fff ") + msg + Environment.NewLine);
            }
            catch { }
        }

        private static string ResolveAntigravityExe()
        {
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string p1 = Path.Combine(local, "Programs", "antigravity", "Antigravity.exe");
            if (File.Exists(p1)) return p1;
            string p2 = Path.Combine(local, "Programs", "Antigravity", "Antigravity.exe");
            if (File.Exists(p2)) return p2;
            string progFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            return Path.Combine(progFiles, "Antigravity", "Antigravity.exe");
        }

        private static void ApplyClickThroughAll()
        {
            if (_form == null || !_form.IsHandleCreated) return;
            IntPtr h = _form.Handle;
            int ex = NativeMethods.GetWindowLong(h, NativeMethods.GWL_EXSTYLE);
            ex |= NativeMethods.WS_EX_LAYERED | NativeMethods.WS_EX_TRANSPARENT | NativeMethods.WS_EX_TOOLWINDOW | NativeMethods.WS_EX_NOACTIVATE;
            NativeMethods.SetWindowLong(h, NativeMethods.GWL_EXSTYLE, ex);
            NativeMethods.SetLayeredWindowAttributes(h, 0, 255, NativeMethods.LWA_ALPHA);

            NativeMethods.EnumChildWindows(h, delegate(IntPtr child, IntPtr lp)
            {
                int cex = NativeMethods.GetWindowLong(child, NativeMethods.GWL_EXSTYLE);
                cex |= NativeMethods.WS_EX_TRANSPARENT | NativeMethods.WS_EX_NOACTIVATE;
                NativeMethods.SetWindowLong(child, NativeMethods.GWL_EXSTYLE, cex);
                return true;
            }, IntPtr.Zero);

            int verifiedEx = NativeMethods.GetWindowLong(h, NativeMethods.GWL_EXSTYLE);
            Log(string.Format("ClickThrough applied exStyle=0x{0:X8}", verifiedEx));
        }

        private static IntPtr FindLargestAntigravityWindow()
        {
            IntPtr best = IntPtr.Zero;
            long bestArea = 0;

            NativeMethods.EnumWindows(delegate(IntPtr hWnd, IntPtr lParam)
            {
                if (!NativeMethods.IsWindowVisible(hWnd)) return true;

                uint pid;
                NativeMethods.GetWindowThreadProcessId(hWnd, out pid);
                if (pid == 0) return true;

                try
                {
                    using (var proc = Process.GetProcessById((int)pid))
                    {
                        if (!proc.ProcessName.Equals("Antigravity", StringComparison.OrdinalIgnoreCase))
                            return true;
                    }
                }
                catch
                {
                    return true;
                }

                NativeMethods.RECT r;
                if (NativeMethods.DwmGetWindowAttribute(
                        hWnd,
                        NativeMethods.DWMWA_EXTENDED_FRAME_BOUNDS,
                        out r,
                        Marshal.SizeOf(typeof(NativeMethods.RECT))) != 0)
                {
                    NativeMethods.GetWindowRect(hWnd, out r);
                }

                long w = r.Right - r.Left;
                long h = r.Bottom - r.Top;
                if (w < 300 || h < 200) return true;

                long area = w * h;
                if (area > bestArea)
                {
                    bestArea = area;
                    best = hWnd;
                }
                return true;
            }, IntPtr.Zero);

            return best;
        }

        private static bool TryGetDwmBounds(IntPtr hwnd, out NativeMethods.RECT r)
        {
            if (NativeMethods.DwmGetWindowAttribute(
                    hwnd,
                    NativeMethods.DWMWA_EXTENDED_FRAME_BOUNDS,
                    out r,
                    Marshal.SizeOf(typeof(NativeMethods.RECT))) == 0)
            {
                return true;
            }
            return NativeMethods.GetWindowRect(hwnd, out r);
        }

        private static bool AnyAntigravityProcessRunning()
        {
            var procs = Process.GetProcessesByName("Antigravity");
            bool any = procs != null && procs.Length > 0;
            if (procs != null)
            {
                for (int i = 0; i < procs.Length; i++) procs[i].Dispose();
            }
            return any;
        }

        private static void ExecJs(string script)
        {
            if (!_webReady || _webView == null || _webView.CoreWebView2 == null) return;
            try
            {
                _webView.CoreWebView2.ExecuteScriptAsync(script);
            }
            catch (Exception ex)
            {
                Log("ExecJs error: " + ex.Message);
            }
        }

        private static void SyncStateToJs()
        {
            string js = string.Format(
                System.Globalization.CultureInfo.InvariantCulture,
                "if(window.OVERLAY_API){{OVERLAY_API.setOpacity({0:0.###});OVERLAY_API.setPosition('{1}');OVERLAY_API.setIdleWink({2});OVERLAY_API.setSound({3});}}",
                _bgOpacity,
                _posMode,
                _idleWink ? "true" : "false",
                _soundEnabled ? "true" : "false");
            ExecJs(js);
        }

        private static Icon CreateTrayStarIcon()
        {
            using (var bmp = new Bitmap(32, 32))
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.Clear(Color.FromArgb(255, 7, 9, 14));
                using (var path = new GraphicsPath())
                {
                    float c = 16f;
                    float r = 11f;
                    float k = r * 0.17f;
                    path.AddBezier(c, c - r, c + k, c - k, c + k, c - k, c + r, c);
                    path.AddBezier(c + r, c, c + k, c + k, c + k, c + k, c, c + r);
                    path.AddBezier(c, c + r, c - k, c + k, c - k, c + k, c - r, c);
                    path.AddBezier(c - r, c, c - k, c - k, c - k, c - k, c, c - r);
                    using (var brush = new SolidBrush(Color.FromArgb(255, 244, 243, 239)))
                    {
                        g.FillPath(brush, path);
                    }
                }
                return Icon.FromHandle(bmp.GetHicon());
            }
        }

        private static bool IsAutoStartEnabled()
        {
            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(RunKeyPath, false))
                {
                    if (key == null) return false;
                    object val = key.GetValue(RunValueName);
                    return !string.IsNullOrEmpty(val as string);
                }
            }
            catch (Exception ex)
            {
                Log("IsAutoStartEnabled error: " + ex.Message);
                return false;
            }
        }

        private static void SetAutoStartEnabled(bool enable)
        {
            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(RunKeyPath, true))
                {
                    if (key == null)
                    {
                        Log("SetAutoStartEnabled: Run key missing");
                        return;
                    }
                    if (enable)
                    {
                        string cmd = "\"" + Application.ExecutablePath + "\" --no-launch";
                        key.SetValue(RunValueName, cmd, RegistryValueKind.String);
                        Log("Auto-start enabled: " + cmd);
                    }
                    else
                    {
                        key.DeleteValue(RunValueName, false);
                        Log("Auto-start disabled");
                    }
                }
            }
            catch (Exception ex)
            {
                Log("SetAutoStartEnabled error: " + ex.Message);
            }
        }

        private static void SetupTray()
        {
            _trayIcon = new NotifyIcon();
            _trayIcon.Icon = CreateTrayStarIcon();
            _trayIcon.Text = "Antigravity · Gemini猫娘常驻守护";
            _trayIcon.Visible = true;

            var menu = new ContextMenuStrip();
            menu.Items.Add("重播启动动画", null, delegate
            {
                SyncStateToJs();
                ExecJs("if(window.OVERLAY_API)OVERLAY_API.replay();");
            });

            var opacityItem = new ToolStripMenuItem("背景透明度");
            var levels = new KeyValuePair<string, double>[]
            {
                new KeyValuePair<string, double>("极淡 (6%)", 0.06),
                new KeyValuePair<string, double>("柔和 (11% · 默认)", 0.11),
                new KeyValuePair<string, double>("清晰 (16%)", 0.16),
                new KeyValuePair<string, double>("偏亮 (22%)", 0.22),
                new KeyValuePair<string, double>("暂时隐藏 (0%)", 0.00),
            };
            var opacitySubItems = new List<ToolStripMenuItem>();
            foreach (var lv in levels)
            {
                double val = lv.Value;
                var mi = new ToolStripMenuItem(lv.Key);
                mi.Checked = Math.Abs(val - _bgOpacity) < 0.005;
                mi.Click += delegate
                {
                    _bgOpacity = val;
                    foreach (var s in opacitySubItems) s.Checked = false;
                    mi.Checked = true;
                    SyncStateToJs();
                };
                opacitySubItems.Add(mi);
                opacityItem.DropDownItems.Add(mi);
            }
            menu.Items.Add(opacityItem);

            var posItem = new ToolStripMenuItem("显示位置");
            var posCorner = new ToolStripMenuItem("右下角伴随 (不挡字)");
            var posCenter = new ToolStripMenuItem("居中淡雅水印");
            posCorner.Checked = true;
            posCorner.Click += delegate
            {
                _posMode = "corner";
                posCorner.Checked = true;
                posCenter.Checked = false;
                SyncStateToJs();
            };
            posCenter.Click += delegate
            {
                _posMode = "center";
                posCenter.Checked = true;
                posCorner.Checked = false;
                SyncStateToJs();
            };
            posItem.DropDownItems.Add(posCorner);
            posItem.DropDownItems.Add(posCenter);
            menu.Items.Add(posItem);

            var winkToggle = new ToolStripMenuItem("待机偶尔眨眼");
            winkToggle.Checked = true;
            winkToggle.Click += delegate
            {
                _idleWink = !_idleWink;
                winkToggle.Checked = _idleWink;
                SyncStateToJs();
            };
            menu.Items.Add(winkToggle);

            var sfxToggle = new ToolStripMenuItem("启动音效");
            sfxToggle.Checked = true;
            sfxToggle.Click += delegate
            {
                _soundEnabled = !_soundEnabled;
                sfxToggle.Checked = _soundEnabled;
                SyncStateToJs();
            };
            menu.Items.Add(sfxToggle);

            var autoStartToggle = new ToolStripMenuItem("开机自动常驻守护");
            autoStartToggle.Checked = IsAutoStartEnabled();
            autoStartToggle.Click += delegate
            {
                SetAutoStartEnabled(!autoStartToggle.Checked);
                autoStartToggle.Checked = IsAutoStartEnabled();
            };
            menu.Items.Add(autoStartToggle);

            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("退出背景叠加层", null, delegate
            {
                ShutdownOverlay();
            });

            _trayIcon.ContextMenuStrip = menu;
        }

        private static void ShutdownOverlay()
        {
            Log("ShutdownOverlay");
            if (_trackTimer != null) _trackTimer.Stop();
            if (_trayIcon != null)
            {
                _trayIcon.Visible = false;
                _trayIcon.Dispose();
            }
            Application.Exit();
        }

        private static async Task RunVerifyCapturesAsync()
        {
            try
            {
                if (!Directory.Exists(_verifyOutDir)) Directory.CreateDirectory(_verifyOutDir);
                IntPtr detectedAntigravity = FindLargestAntigravityWindow();
                Log("Detected Antigravity hwnd=" + detectedAntigravity.ToInt64());

                // Wait until JS finishes loading all PNG assets and sets __ANIMATION_READY__
                for (int w = 0; w < 30; w++)
                {
                    string ready = await _webView.CoreWebView2.ExecuteScriptAsync("Boolean(window.__ANIMATION_READY__)");
                    if (ready == "true") break;
                    await Task.Delay(100);
                }
                string diag = await _webView.CoreWebView2.ExecuteScriptAsync(
                    "(function(){var c=document.getElementById('boot-canvas');return JSON.stringify({ready:Boolean(window.__ANIMATION_READY__),w:c?c.width:0,h:c?c.height:0});})()");
                Log("JS diagnostics: " + diag);

                var shots = new KeyValuePair<string, double>[]
                {
                    new KeyValuePair<string, double>("live_1_frozen.png", 0.95),
                    new KeyValuePair<string, double>("live_2_shatter.png", 1.32),
                    new KeyValuePair<string, double>("live_3_sketch.png", 2.65),
                    new KeyValuePair<string, double>("live_4_bg_open.png", 8.85),
                    new KeyValuePair<string, double>("live_5_bg_wink.png", 12.20),
                };

                foreach (var kv in shots)
                {
                    string js = string.Format(
                        System.Globalization.CultureInfo.InvariantCulture,
                        "if(window.OVERLAY_API){{OVERLAY_API.setSound(false);OVERLAY_API.setPaused(true);OVERLAY_API.seek({0:0.###});}}",
                        kv.Value);
                    await _webView.CoreWebView2.ExecuteScriptAsync(js);
                    await Task.Delay(150);

                    string outFile = Path.Combine(_verifyOutDir, kv.Key);
                    using (var fs = new FileStream(outFile, FileMode.Create, FileAccess.Write))
                    {
                        await _webView.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, fs);
                    }
                    Log("Saved WebView2 preview: " + outFile);
                }

                string alphaCorner = await _webView.CoreWebView2.ExecuteScriptAsync(
                    "document.getElementById('boot-canvas').getContext('2d').getImageData(20, 20, 1, 1).data[3]");
                Log("Canvas top-left pixel alpha at t=7.60s: " + alphaCorner);
                Log("VERIFY_OK");
            }
            catch (Exception ex)
            {
                Log("Verify error: " + ex.ToString());
            }
            finally
            {
                ShutdownOverlay();
            }
        }

        private static async Task InitWebViewAsync()
        {
            try
            {
                Log("InitWebViewAsync start");
                string baseDir = AppDomain.CurrentDomain.BaseDirectory;
                string userData = _verifyOutDir != null
                    ? Path.Combine(_verifyOutDir, "_wv2_userdata")
                    : Path.Combine(Path.GetTempPath(), "antigravity_overlay_wv2");
                var opts = new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required");
                var env = await CoreWebView2Environment.CreateAsync(null, userData, opts);
                Log("CoreWebView2Environment created");

                await _webView.EnsureCoreWebView2Async(env);
                Log("EnsureCoreWebView2Async OK");

                _webView.DefaultBackgroundColor = Color.Transparent;
                _webView.Bounds = _form.ClientRectangle;
                _webView.CoreWebView2.Settings.AreDevToolsEnabled = false;
                _webView.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
                _webView.CoreWebView2.Settings.IsStatusBarEnabled = false;
                _webView.CoreWebView2.SetVirtualHostNameToFolderMapping(
                    "overlay.local",
                    baseDir,
                    CoreWebView2HostResourceAccessKind.Allow);

                _webView.NavigationCompleted += async delegate(object s, CoreWebView2NavigationCompletedEventArgs e)
                {
                    Log("NavigationCompleted success=" + e.IsSuccess + " status=" + e.WebErrorStatus);
                    _webReady = true;
                    ApplyClickThroughAll();
                    SyncStateToJs();

                    if (_verifyOutDir != null)
                    {
                        await RunVerifyCapturesAsync();
                        return;
                    }

                    if (_everFoundTarget && !_firstPlayStarted)
                    {
                        _firstPlayStarted = true;
                        ExecJs("if(window.OVERLAY_API)OVERLAY_API.replay();");
                        Log("Triggered initial replay on NavigationCompleted");
                    }
                    else if (!_overlayVisible)
                    {
                        ExecJs("if(window.OVERLAY_API)OVERLAY_API.setPaused(true);");
                    }
                };

                _webView.CoreWebView2.Navigate("https://overlay.local/index.html?mode=overlay");
            }
            catch (Exception ex)
            {
                Log("InitWebViewAsync FAILED: " + ex.ToString());
            }
        }

        private static void OnTrackTick(object sender, EventArgs e)
        {
            if (_verifyOutDir != null) return;

            if (_targetHwnd == IntPtr.Zero || !NativeMethods.IsWindow(_targetHwnd))
            {
                _targetHwnd = IntPtr.Zero;
                if (_trackTimer != null && _trackTimer.Interval != 500)
                {
                    _trackTimer.Interval = 500;
                }
                if ((DateTime.UtcNow - _lastEnumUtc).TotalMilliseconds >= 600)
                {
                    _lastEnumUtc = DateTime.UtcNow;
                    IntPtr found = FindLargestAntigravityWindow();
                    if (found != IntPtr.Zero)
                    {
                        _targetHwnd = found;
                        _everFoundTarget = true;
                        _lastSeenTargetUtc = DateTime.UtcNow;
                        if (_trackTimer != null) _trackTimer.Interval = 16;
                        Log("Target found hwnd=" + found.ToInt64());
                    }
                    else if (_everFoundTarget && !AnyAntigravityProcessRunning())
                    {
                        _wasDisconnected = true;
                    }
                }
            }
            else
            {
                _lastSeenTargetUtc = DateTime.UtcNow;
            }

            if (_targetHwnd != IntPtr.Zero && NativeMethods.IsWindowVisible(_targetHwnd) && !NativeMethods.IsIconic(_targetHwnd))
            {
                if (_trackTimer != null && _trackTimer.Interval != 16)
                {
                    _trackTimer.Interval = 16;
                }
                NativeMethods.RECT r;
                if (!TryGetDwmBounds(_targetHwnd, out r)) return;

                int w = r.Right - r.Left;
                int h = r.Bottom - r.Top;
                if (w >= 300 && h >= 200)
                {
                    bool boundsChanged = !_overlayVisible
                        || r.Left != _lastRect.Left
                        || r.Top != _lastRect.Top
                        || r.Right != _lastRect.Right
                        || r.Bottom != _lastRect.Bottom;

                    IntPtr prev = NativeMethods.GetWindow(_targetHwnd, NativeMethods.GW_HWNDPREV);
                    bool zChanged = (prev != _form.Handle);

                    if (boundsChanged || zChanged)
                    {
                        uint flags = NativeMethods.SWP_NOACTIVATE | NativeMethods.SWP_SHOWWINDOW;
                        if (!boundsChanged) flags |= NativeMethods.SWP_NOMOVE | NativeMethods.SWP_NOSIZE;
                        IntPtr insertAfter = zChanged
                            ? (prev == IntPtr.Zero ? NativeMethods.HWND_TOP : prev)
                            : NativeMethods.HWND_TOP;
                        if (!zChanged) flags |= NativeMethods.SWP_NOZORDER;

                        NativeMethods.SetWindowPos(_form.Handle, insertAfter, r.Left, r.Top, w, h, flags);
                        _lastRect = r;
                    }

                    if (!_overlayVisible)
                    {
                        _overlayVisible = true;
                        if (_webView != null) _webView.Bounds = _form.ClientRectangle;
                        ApplyClickThroughAll();
                        ExecJs("if(window.OVERLAY_API)OVERLAY_API.setPaused(false);");
                        if (_webReady && (!_firstPlayStarted || _wasDisconnected))
                        {
                            _firstPlayStarted = true;
                            _wasDisconnected = false;
                            SyncStateToJs();
                            ExecJs("if(window.OVERLAY_API)OVERLAY_API.replay();");
                            Log("Triggered replay on attach/reconnect");
                        }
                    }
                }
            }
            else
            {
                if (_overlayVisible)
                {
                    _overlayVisible = false;
                    NativeMethods.ShowWindow(_form.Handle, NativeMethods.SW_HIDE);
                    ExecJs("if(window.OVERLAY_API)OVERLAY_API.setPaused(true);");
                }
            }
        }

        [STAThread]
        public static int Main(string[] args)
        {
            try { NativeMethods.SetProcessDpiAwarenessContext((IntPtr)(-4)); }
            catch { try { NativeMethods.SetProcessDPIAware(); } catch { } }

            bool noLaunch = false;
            var passArgs = new List<string>();
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "--no-launch") noLaunch = true;
                else if (args[i] == "--verify-live" && i + 1 < args.Length)
                {
                    _verifyOutDir = args[++i];
                    noLaunch = true;
                }
                else passArgs.Add("\"" + args[i].Replace("\"", "\\\"") + "\"");
            }

            if (_verifyOutDir != null)
            {
                if (!Directory.Exists(_verifyOutDir)) Directory.CreateDirectory(_verifyOutDir);
                _logPath = Path.Combine(_verifyOutDir, "verify.log");
            }

            try { File.WriteAllText(_logPath, ""); } catch { }
            Log("Main start");

            if (_verifyOutDir != null)
            {
                RunHostLoop(false, null, passArgs);
                return 0;
            }

            bool createdNew;
            using (var mutex = new Mutex(true, "AntigravityGeminiWebViewOverlay_v5", out createdNew))
            using (var replayEvent = new EventWaitHandle(false, EventResetMode.AutoReset, "AntigravityGeminiWebViewReplay_v5"))
            {
                if (!noLaunch && File.Exists(AntigravityExe))
                {
                    var psi = new ProcessStartInfo(AntigravityExe);
                    psi.Arguments = string.Join(" ", passArgs.ToArray());
                    psi.UseShellExecute = true;
                    Process.Start(psi);
                    Log("Started Antigravity.exe");
                }

                if (!createdNew)
                {
                    Log("Existing instance detected, signaling replay");
                    replayEvent.Set();
                    return 0;
                }

                RunHostLoop(true, replayEvent, passArgs);
                return 0;
            }
        }

        private static void RunHostLoop(bool useTrayAndSignals, EventWaitHandle replayEvent, List<string> passArgs)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            _form = new OverlayForm();

            if (_verifyOutDir != null)
            {
                _form.IsVerifyMode = true;
                _form.TopMost = true;
                _form.Bounds = new Rectangle(120, 120, 960, 600);
            }
            else
            {
                IntPtr existing = FindLargestAntigravityWindow();
                NativeMethods.RECT er;
                if (existing != IntPtr.Zero && TryGetDwmBounds(existing, out er) && (er.Right - er.Left) >= 300)
                {
                    _targetHwnd = existing;
                    _everFoundTarget = true;
                    _lastSeenTargetUtc = DateTime.UtcNow;
                    _form.Bounds = new Rectangle(er.Left, er.Top, er.Right - er.Left, er.Bottom - er.Top);
                    _lastRect = er;
                    _overlayVisible = true;
                    Log("Attached immediately to existing hwnd=" + existing.ToInt64());
                }
                else
                {
                    _form.Bounds = new Rectangle(-32000, -32000, 1280, 800);
                }
            }

            _webView = new WebView2();
            _webView.Dock = DockStyle.Fill;
            _webView.DefaultBackgroundColor = Color.Transparent;
            _form.Controls.Add(_webView);
            _form.Resize += delegate
            {
                if (_webView != null) _webView.Bounds = _form.ClientRectangle;
            };

            if (useTrayAndSignals)
            {
                SetupTray();
                if (replayEvent != null)
                {
                    var signalThread = new Thread(delegate()
                    {
                        while (true)
                        {
                            replayEvent.WaitOne();
                            if (_form != null && _form.IsHandleCreated)
                            {
                                _form.BeginInvoke(new Action(delegate
                                {
                                    Log("Replay signal received");
                                    _lastEnumUtc = DateTime.MinValue;
                                    if (_trackTimer != null) _trackTimer.Interval = 16;
                                    if (_overlayVisible && _targetHwnd != IntPtr.Zero)
                                    {
                                        SyncStateToJs();
                                        ExecJs("if(window.OVERLAY_API)OVERLAY_API.replay();");
                                    }
                                    else
                                    {
                                        _firstPlayStarted = false;
                                    }
                                }));
                            }
                        }
                    });
                    signalThread.IsBackground = true;
                    signalThread.Start();
                }
            }

            _form.Shown += delegate
            {
                Log("Form.Shown fired");
                if (_verifyOutDir == null && !_overlayVisible)
                {
                    NativeMethods.ShowWindow(_form.Handle, NativeMethods.SW_HIDE);
                }
                var _ = InitWebViewAsync();
            };

            if (_verifyOutDir == null)
            {
                _trackTimer = new System.Windows.Forms.Timer();
                _trackTimer.Interval = 16;
                _trackTimer.Tick += OnTrackTick;
                _trackTimer.Start();
            }

            Application.Run(_form);
        }
    }
}
