using System.Drawing;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;

namespace CatCursorWin;

internal sealed class OverlayForm : Form
{
    private DirectCompHost? _dcomp;
    private CoreWebView2CompositionController? _compController;
    private CoreWebView2Controller? _controller;
    private CoreWebView2? _core;
    private bool _isReady;
    private bool _usingFallback;
    private readonly string _webAssetsPath;

    public event Action? WebReady;
    public bool IsWebReady => _isReady;
    public string RenderMode => _usingFallback ? "DWM Fallback" : "DirectComposition";

    public OverlayForm(string webAssetsPath)
    {
        _webAssetsPath = webAssetsPath;

        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        BackColor = Color.Black;

        Rectangle vs = SystemInformation.VirtualScreen;
        Bounds = vs;

        SystemEvents.DisplaySettingsChanged += OnDisplaySettingsChanged;
    }

    protected override CreateParams CreateParams
    {
        get
        {
            CreateParams cp = base.CreateParams;
            cp.ExStyle |= NativeMethods.WS_EX_NOREDIRECTIONBITMAP
                        | NativeMethods.WS_EX_LAYERED
                        | NativeMethods.WS_EX_TRANSPARENT
                        | NativeMethods.WS_EX_TOPMOST
                        | NativeMethods.WS_EX_TOOLWINDOW
                        | NativeMethods.WS_EX_NOACTIVATE;
            return cp;
        }
    }

    protected override bool ShowWithoutActivation => true;

    public async Task InitializeAsync(CoreWebView2Environment env)
    {
        // Ensure handle is created
        _ = Handle;
        SyncBounds();

        try
        {
            _dcomp = new DirectCompHost(Handle);
            _compController = await env.CreateCoreWebView2CompositionControllerAsync(Handle);
            _controller = _compController;
            _compController.RootVisualTarget = _dcomp.Visual;
            _dcomp.Commit();
            _usingFallback = false;
        }
        catch
        {
            // Fallback to standard CoreWebView2Controller + DWM extended frame
            _dcomp?.Dispose();
            _dcomp = null;
            _compController = null;
            _usingFallback = true;

            var margins = new NativeMethods.MARGINS
            {
                cxLeftWidth = -1,
                cxRightWidth = -1,
                cyTopHeight = -1,
                cyBottomHeight = -1,
            };
            NativeMethods.DwmExtendFrameIntoClientArea(Handle, ref margins);
            _controller = await env.CreateCoreWebView2ControllerAsync(Handle);
        }

        _controller.DefaultBackgroundColor = Color.Transparent;
        _controller.Bounds = new Rectangle(0, 0, Width, Height);
        _controller.IsVisible = true;
        _dcomp?.Commit();

        _core = _controller.CoreWebView2;
        _core.Settings.AreDefaultContextMenusEnabled = false;
        _core.Settings.IsStatusBarEnabled = false;
        _core.Settings.IsZoomControlEnabled = false;
        _core.Settings.AreDevToolsEnabled = false;

        _core.SetVirtualHostNameToFolderMapping(
            "app.local",
            _webAssetsPath,
            CoreWebView2HostResourceAccessKind.Allow);

        _core.WebMessageReceived += OnWebMessageReceived;
        _core.Navigate("https://app.local/overlay.html");
    }

    private void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            if (doc.RootElement.TryGetProperty("type", out var t) && t.GetString() == "ready")
            {
                _isReady = true;
                WebReady?.Invoke();
            }
        }
        catch
        {
            // ignore malformed message
        }
    }

    public void SendMessage(object payload)
    {
        if (!_isReady || _core == null) return;
        try
        {
            string json = JsonSerializer.Serialize(payload);
            _core.PostWebMessageAsJson(json);
        }
        catch
        {
            // ignore transient disposal races
        }
    }

    public void AssertTopMost()
    {
        if (IsDisposed || !IsHandleCreated) return;
        NativeMethods.SetWindowPos(
            Handle,
            NativeMethods.HWND_TOPMOST,
            0, 0, 0, 0,
            NativeMethods.SWP_NOMOVE | NativeMethods.SWP_NOSIZE | NativeMethods.SWP_NOACTIVATE);
    }

    public void SyncBounds()
    {
        Rectangle vs = SystemInformation.VirtualScreen;
        Bounds = vs;
        if (_controller != null)
        {
            _controller.Bounds = new Rectangle(0, 0, Width, Height);
        }
        _dcomp?.Commit();
    }

    private void OnDisplaySettingsChanged(object? sender, EventArgs e)
    {
        if (IsDisposed) return;
        if (InvokeRequired) BeginInvoke(SyncBounds);
        else SyncBounds();
    }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        if (_controller != null)
        {
            _controller.Bounds = new Rectangle(0, 0, Width, Height);
        }
        _dcomp?.Commit();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            SystemEvents.DisplaySettingsChanged -= OnDisplaySettingsChanged;
            if (_core != null)
            {
                _core.WebMessageReceived -= OnWebMessageReceived;
                _core = null;
            }
            if (_controller != null)
            {
                _controller.Close();
                _controller = null;
            }
            _compController = null;
            _dcomp?.Dispose();
            _dcomp = null;
        }
        base.Dispose(disposing);
    }
}
