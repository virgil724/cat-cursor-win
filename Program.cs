namespace CatCursorWin;

internal static class Program
{
    [STAThread]
    static void Main()
    {
        using var mutex = new Mutex(initiallyOwned: true, "CatCursorWin_SingleInstance_Mutex", out bool isNew);
        if (!isNew)
        {
            MessageBox.Show("CatCursorWin 已經在背景執行中，請查看右下角系統匣圖示。", "CatCursorWin", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }

        // Must be set BEFORE any WebView2 environment creation to prevent white/black flash
        Environment.SetEnvironmentVariable("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", "0");

        ApplicationConfiguration.Initialize();
        Application.Run(new TrayAppContext());
    }
}
