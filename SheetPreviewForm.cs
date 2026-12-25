using System.Drawing;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace CatCursorWin;

internal sealed class SheetPreviewForm : Form
{
    private readonly WebView2 _webView;
    private readonly CoreWebView2Environment _env;
    private readonly string _webAssetsPath;
    private readonly string _initialCoat;
    private bool _initialized;

    public event Action<string>? CoatSelected;

    public SheetPreviewForm(CoreWebView2Environment env, string webAssetsPath, string initialCoat, Icon appIcon)
    {
        _env = env;
        _webAssetsPath = webAssetsPath;
        _initialCoat = initialCoat;

        Text = "CatCursorWin — 角色動作預覽 (#sheet)";
        Icon = appIcon;
        Size = new Size(1080, 760);
        MinimumSize = new Size(760, 560);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(234, 234, 234);

        _webView = new WebView2
        {
            Dock = DockStyle.Fill,
            DefaultBackgroundColor = Color.FromArgb(234, 234, 234),
        };
        Controls.Add(_webView);

        Load += OnLoad;
    }

    private async void OnLoad(object? sender, EventArgs e)
    {
        if (_initialized) return;
        _initialized = true;
        try
        {
            await _webView.EnsureCoreWebView2Async(_env);
            _webView.CoreWebView2.SetVirtualHostNameToFolderMapping(
                "app.local",
                _webAssetsPath,
                CoreWebView2HostResourceAccessKind.Allow);
            _webView.CoreWebView2.WebMessageReceived += OnWebMessageReceived;
            _webView.CoreWebView2.NavigationCompleted += (_, _) => SetCoat(_initialCoat);
            _webView.CoreWebView2.Navigate("https://app.local/preview.html");
        }
        catch (Exception ex)
        {
            MessageBox.Show(this, $"預覽視窗初始化失敗：\n{ex.Message}", "CatCursorWin", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            if (doc.RootElement.TryGetProperty("type", out var t) && t.GetString() == "selectCoat"
                && doc.RootElement.TryGetProperty("coat", out var c))
            {
                string? coat = c.GetString();
                if (!string.IsNullOrWhiteSpace(coat)) CoatSelected?.Invoke(coat);
            }
        }
        catch
        {
            // ignore
        }
    }

    public void SetCoat(string coat)
    {
        if (_webView.CoreWebView2 == null) return;
        try
        {
            string json = JsonSerializer.Serialize(new { type = "setCoat", coat });
            _webView.CoreWebView2.PostWebMessageAsJson(json);
        }
        catch
        {
            // ignore
        }
    }
}
