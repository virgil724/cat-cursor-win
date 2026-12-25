using System.Drawing;
using System.Drawing.Drawing2D;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;

namespace CatCursorWin;

internal sealed class AppSettings
{
    public string Coat { get; set; } = "cockatiel";
    public double Scale { get; set; } = 1.0;
    public bool SoundEnabled { get; set; } = true;
    public string Mode { get; set; } = "follow"; // "follow" | "tight"
    public bool YarnEnabled { get; set; } = false;
    public bool Paused { get; set; } = false;
    public bool StartWithWindows { get; set; } = false;
}

internal sealed class TrayAppContext : ApplicationContext
{
    private const string RunKeyPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string RunValueName = "CatCursorWin";

    private static readonly (string Key, string Label, string Group)[] Coats =
    [
        ("cockatiel", "玄鳳鸚鵡 (Cockatiel)", "鳥類"),
        ("bluebird",  "藍知更鳥 (Bluebird)",  "鳥類"),
        ("sparrow",   "肥麻雀 (Sparrow)",     "鳥類"),
        ("black",     "黑貓 (Black cat)",     "貓咪"),
        ("orange",    "橘條紋貓 (Orange cat)","貓咪"),
        ("dog",       "棕狗 (Brown dog)",     "其他動物"),
        ("pug",       "巴哥犬 (Pug)",         "其他動物"),
        ("dachshund", "臘腸狗 (Dachshund)",   "其他動物"),
        ("hamster",   "黃金鼠 (Hamster)",     "其他動物"),
        ("rabbit",    "灰兔 (Grey rabbit)",   "其他動物"),
    ];

    private static readonly (double Value, string Label)[] Scales =
    [
        (0.75, "小 (0.75x)"),
        (1.0,  "標準 (1.0x)"),
        (1.35, "大 (1.35x)"),
        (1.7,  "超大 (1.7x)"),
    ];

    private readonly string _settingsPath;
    private readonly string _webAssetsPath;
    private readonly AppSettings _settings;
    private readonly Icon _trayIconImage;
    private readonly NotifyIcon _notifyIcon;
    private readonly OverlayForm _overlay;
    private readonly GlobalMouseHook _hook;
    private readonly System.Windows.Forms.Timer _moveTimer;
    private readonly System.Windows.Forms.Timer _topMostTimer;
    private CoreWebView2Environment? _env;
    private SheetPreviewForm? _previewForm;
    private bool _loading;

    private readonly Dictionary<string, ToolStripMenuItem> _coatItems = new();
    private readonly Dictionary<double, ToolStripMenuItem> _scaleItems = new();
    private ToolStripMenuItem? _modeFollowItem;
    private ToolStripMenuItem? _modeTightItem;
    private ToolStripMenuItem? _soundItem;
    private ToolStripMenuItem? _yarnItem;
    private ToolStripMenuItem? _loadingItem;
    private ToolStripMenuItem? _pausedItem;
    private ToolStripMenuItem? _startupItem;

    public TrayAppContext()
    {
        string appData = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "CatCursorWin");
        Directory.CreateDirectory(appData);
        _settingsPath = Path.Combine(appData, "settings.json");
        _settings = LoadSettings();

        _webAssetsPath = WebAssetsExtractor.EnsureExtracted();
        _trayIconImage = BuildTrayIcon();

        _overlay = new OverlayForm(_webAssetsPath);
        _overlay.WebReady += PushConfig;

        _hook = new GlobalMouseHook();
        _hook.MouseClick += OnGlobalClick;
        _hook.MouseWheel += OnGlobalWheel;

        _moveTimer = new System.Windows.Forms.Timer { Interval = 8 }; // ~120Hz coalesced move polling
        _moveTimer.Tick += OnMoveTick;

        _topMostTimer = new System.Windows.Forms.Timer { Interval = 2500 };
        _topMostTimer.Tick += (_, _) => _overlay.AssertTopMost();

        _notifyIcon = new NotifyIcon
        {
            Icon = _trayIconImage,
            Text = "CatCursorWin — 桌面寵物",
            Visible = true,
            ContextMenuStrip = BuildMenu(),
        };
        _notifyIcon.DoubleClick += (_, _) => OpenPreview();

        SyncMenuChecks();
        _ = StartAsync();
    }

    private async Task StartAsync()
    {
        try
        {
            string udf = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "CatCursorWin", "WebView2");
            Directory.CreateDirectory(udf);
            var options = new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required");
            _env = await CoreWebView2Environment.CreateAsync(null, udf, options);

            _overlay.Show();
            await _overlay.InitializeAsync(_env);

            _moveTimer.Start();
            _topMostTimer.Start();
            _notifyIcon.Text = $"CatCursorWin ({_overlay.RenderMode})";
        }
        catch (Exception ex)
        {
            MessageBox.Show(
                $"CatCursorWin 無法初始化 WebView2：\n{ex.Message}",
                "CatCursorWin",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error);
            ExitThread();
        }
    }

    private ContextMenuStrip BuildMenu()
    {
        var menu = new ContextMenuStrip();

        // 切換角色 submenu grouped by species
        var petMenu = new ToolStripMenuItem("切換角色");
        string? lastGroup = null;
        foreach (var (key, label, group) in Coats)
        {
            if (lastGroup != null && group != lastGroup)
            {
                petMenu.DropDownItems.Add(new ToolStripSeparator());
            }
            if (group != lastGroup)
            {
                var header = new ToolStripMenuItem($"— {group} —") { Enabled = false };
                petMenu.DropDownItems.Add(header);
                lastGroup = group;
            }
            var item = new ToolStripMenuItem(label);
            string capturedKey = key;
            item.Click += (_, _) => SelectCoat(capturedKey);
            petMenu.DropDownItems.Add(item);
            _coatItems[key] = item;
        }
        menu.Items.Add(petMenu);

        // 互動動作 submenu
        var actMenu = new ToolStripMenuItem("互動動作");
        void AddAction(string text, string action)
        {
            var mi = new ToolStripMenuItem(text);
            mi.Click += (_, _) => _overlay.SendMessage(new { type = "action", name = action });
            actMenu.DropDownItems.Add(mi);
        }
        AddAction("叫一聲 / 啾啾叫", "meow");
        AddAction("睡覺 (毛球模式)", "sleep");
        AddAction("伸懶腰 / 伸翅拉腿", "stretch");
        AddAction("轉圈撒嬌 / 跳舞", "purr360");
        AddAction("暈頭轉向", "spinFall");
        AddAction("翻滾", "roll");
        AddAction("雙爪 / 拍翅跳", "pawBoth");
        actMenu.DropDownItems.Add(new ToolStripSeparator());
        _yarnItem = new ToolStripMenuItem("顯示毛線球") { CheckOnClick = true };
        _yarnItem.Click += (_, _) =>
        {
            _settings.YarnEnabled = _yarnItem.Checked;
            SaveSettings();
            PushConfig();
        };
        actMenu.DropDownItems.Add(_yarnItem);

        _loadingItem = new ToolStripMenuItem("切換載入中圖示") { CheckOnClick = true };
        _loadingItem.Click += (_, _) =>
        {
            _loading = _loadingItem.Checked;
            PushConfig();
        };
        actMenu.DropDownItems.Add(_loadingItem);
        menu.Items.Add(actMenu);

        // 大小 submenu
        var scaleMenu = new ToolStripMenuItem("大小");
        foreach (var (val, label) in Scales)
        {
            var mi = new ToolStripMenuItem(label);
            double capturedVal = val;
            mi.Click += (_, _) =>
            {
                _settings.Scale = capturedVal;
                SaveSettings();
                SyncMenuChecks();
                PushConfig();
            };
            scaleMenu.DropDownItems.Add(mi);
            _scaleItems[val] = mi;
        }
        menu.Items.Add(scaleMenu);

        // 跟隨模式 submenu
        var modeMenu = new ToolStripMenuItem("跟隨模式");
        _modeFollowItem = new ToolStripMenuItem("桌面寵物跟隨 (標準)");
        _modeFollowItem.Click += (_, _) => SetMode("follow");
        _modeTightItem = new ToolStripMenuItem("貼身游標模式 (緊貼)");
        _modeTightItem.Click += (_, _) => SetMode("tight");
        modeMenu.DropDownItems.Add(_modeFollowItem);
        modeMenu.DropDownItems.Add(_modeTightItem);
        menu.Items.Add(modeMenu);

        menu.Items.Add(new ToolStripSeparator());

        _soundItem = new ToolStripMenuItem("音效") { CheckOnClick = true };
        _soundItem.Click += (_, _) =>
        {
            _settings.SoundEnabled = _soundItem.Checked;
            SaveSettings();
            PushConfig();
        };
        menu.Items.Add(_soundItem);

        var previewItem = new ToolStripMenuItem("動作預覽 / 角色表 (#sheet)...");
        previewItem.Click += (_, _) => OpenPreview();
        menu.Items.Add(previewItem);

        _pausedItem = new ToolStripMenuItem("暫停 / 隱藏寵物") { CheckOnClick = true };
        _pausedItem.Click += (_, _) =>
        {
            _settings.Paused = _pausedItem.Checked;
            SaveSettings();
            PushConfig();
        };
        menu.Items.Add(_pausedItem);

        _startupItem = new ToolStripMenuItem("開機自動啟動") { CheckOnClick = true };
        _startupItem.Click += (_, _) =>
        {
            _settings.StartWithWindows = _startupItem.Checked;
            SetAutoStart(_settings.StartWithWindows);
            SaveSettings();
        };
        menu.Items.Add(_startupItem);

        menu.Items.Add(new ToolStripSeparator());

        var exitItem = new ToolStripMenuItem("結束程式");
        exitItem.Click += (_, _) => ExitThread();
        menu.Items.Add(exitItem);

        return menu;
    }

    private void SelectCoat(string coat)
    {
        _settings.Coat = coat;
        SaveSettings();
        SyncMenuChecks();
        PushConfig();
        _previewForm?.SetCoat(coat);
    }

    private void SetMode(string mode)
    {
        _settings.Mode = mode;
        SaveSettings();
        SyncMenuChecks();
        PushConfig();
    }

    private void SyncMenuChecks()
    {
        foreach (var (key, item) in _coatItems)
            item.Checked = string.Equals(key, _settings.Coat, StringComparison.OrdinalIgnoreCase);

        foreach (var (val, item) in _scaleItems)
            item.Checked = Math.Abs(val - _settings.Scale) < 0.02;

        if (_modeFollowItem != null) _modeFollowItem.Checked = _settings.Mode != "tight";
        if (_modeTightItem != null) _modeTightItem.Checked = _settings.Mode == "tight";
        if (_soundItem != null) _soundItem.Checked = _settings.SoundEnabled;
        if (_yarnItem != null) _yarnItem.Checked = _settings.YarnEnabled;
        if (_loadingItem != null) _loadingItem.Checked = _loading;
        if (_pausedItem != null) _pausedItem.Checked = _settings.Paused;
        if (_startupItem != null) _startupItem.Checked = _settings.StartWithWindows;
    }

    private void PushConfig()
    {
        _overlay.SendMessage(new
        {
            type = "config",
            coat = _settings.Coat,
            scale = _settings.Scale,
            sound = _settings.SoundEnabled,
            mode = _settings.Mode,
            yarn = _settings.YarnEnabled,
            loading = _loading,
            paused = _settings.Paused,
        });
    }

    private void OnMoveTick(object? sender, EventArgs e)
    {
        if (!_overlay.IsWebReady || _settings.Paused) return;
        if (_hook.TryConsumeMove(out int px, out int py, out long ts))
        {
            double nx = (px - _overlay.Left) / (double)Math.Max(1, _overlay.Width);
            double ny = (py - _overlay.Top) / (double)Math.Max(1, _overlay.Height);
            _overlay.SendMessage(new { type = "move", nx, ny, ts });
        }
    }

    private void OnGlobalClick(string side, int px, int py, long ts)
    {
        if (!_overlay.IsWebReady || _settings.Paused) return;
        double nx = (px - _overlay.Left) / (double)Math.Max(1, _overlay.Width);
        double ny = (py - _overlay.Top) / (double)Math.Max(1, _overlay.Height);
        if (_overlay.IsHandleCreated)
        {
            _overlay.BeginInvoke(() => _overlay.SendMessage(new { type = "click", side, nx, ny, ts }));
        }
    }

    private void OnGlobalWheel(int dx, int dy, long ts)
    {
        if (!_overlay.IsWebReady || _settings.Paused) return;
        if (_overlay.IsHandleCreated)
        {
            _overlay.BeginInvoke(() => _overlay.SendMessage(new { type = "wheel", dx, dy, ts }));
        }
    }

    private void OpenPreview()
    {
        if (_env == null) return;
        if (_previewForm != null && !_previewForm.IsDisposed)
        {
            _previewForm.WindowState = FormWindowState.Normal;
            _previewForm.BringToFront();
            _previewForm.Activate();
            return;
        }
        _previewForm = new SheetPreviewForm(_env, _webAssetsPath, _settings.Coat, _trayIconImage);
        _previewForm.CoatSelected += SelectCoat;
        _previewForm.FormClosed += (_, _) => _previewForm = null;
        _previewForm.Show();
    }

    private AppSettings LoadSettings()
    {
        try
        {
            if (File.Exists(_settingsPath))
            {
                var loaded = JsonSerializer.Deserialize<AppSettings>(File.ReadAllText(_settingsPath));
                if (loaded != null) return loaded;
            }
        }
        catch
        {
            // ignore corrupted settings
        }
        return new AppSettings();
    }

    private void SaveSettings()
    {
        try
        {
            string json = JsonSerializer.Serialize(_settings, new JsonSerializerOptions { WriteIndented = true });
            File.WriteAllText(_settingsPath, json);
        }
        catch
        {
            // ignore
        }
    }

    private static void SetAutoStart(bool enable)
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(RunKeyPath, writable: true);
            if (key == null) return;
            if (enable)
            {
                string exe = Environment.ProcessPath ?? Application.ExecutablePath;
                key.SetValue(RunValueName, $"\"{exe}\"");
            }
            else
            {
                key.DeleteValue(RunValueName, throwOnMissingValue: false);
            }
        }
        catch
        {
            // ignore
        }
    }

    private static Icon BuildTrayIcon()
    {
        using var bmp = new Bitmap(32, 32);
        using (var g = Graphics.FromImage(bmp))
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.Clear(Color.Transparent);

            // Cute cockatiel-inspired sticker icon!
            using var white = new SolidBrush(Color.FromArgb(246, 246, 243));
            using var yellow = new SolidBrush(Color.FromArgb(247, 229, 139));
            using var grey = new SolidBrush(Color.FromArgb(184, 189, 196));
            using var orange = new SolidBrush(Color.FromArgb(238, 107, 59));
            using var dark = new SolidBrush(Color.FromArgb(24, 24, 24));
            using var beak = new SolidBrush(Color.FromArgb(217, 164, 65));

            // Outer white sticker
            g.FillEllipse(white, 3, 7, 26, 23);
            g.FillPolygon(white, [new Point(11, 10), new Point(15, 0), new Point(21, 9)]);

            // Crest & head
            g.FillPolygon(yellow, [new Point(13, 10), new Point(15, 2), new Point(19, 10)]);
            g.FillEllipse(grey, 6, 15, 20, 13);
            g.FillEllipse(yellow, 7, 9, 18, 15);

            // Orange cheek
            g.FillEllipse(orange, 17, 16, 6, 6);
            // Eye
            g.FillEllipse(dark, 12, 13, 4, 4);
            // Beak
            g.FillPolygon(beak, [new Point(7, 15), new Point(3, 18), new Point(8, 20)]);
        }

        IntPtr hIcon = bmp.GetHicon();
        try
        {
            using var temp = Icon.FromHandle(hIcon);
            return (Icon)temp.Clone();
        }
        finally
        {
            NativeMethods.DestroyIcon(hIcon);
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _moveTimer.Stop();
            _moveTimer.Dispose();
            _topMostTimer.Stop();
            _topMostTimer.Dispose();
            _hook.Dispose();
            _previewForm?.Close();
            _previewForm?.Dispose();
            _overlay.Close();
            _overlay.Dispose();
            _notifyIcon.Visible = false;
            _notifyIcon.Dispose();
            _trayIconImage.Dispose();
        }
        base.Dispose(disposing);
    }
}
