using System.Diagnostics;
using System.Runtime.InteropServices;

namespace CatCursorWin;

internal sealed class GlobalMouseHook : IDisposable
{
    private readonly NativeMethods.LowLevelMouseProc _proc;
    private IntPtr _hookId = IntPtr.Zero;

    // Volatile coalesced latest cursor position (read at 120Hz by timer)
    private int _latestX;
    private int _latestY;
    private long _latestMoveTick;
    private int _movePending;

    public event Action<string, int, int, long>? MouseClick;
    public event Action<int, int, long>? MouseWheel;

    public GlobalMouseHook()
    {
        _proc = HookCallback;
        using var curProcess = Process.GetCurrentProcess();
        using var curModule = curProcess.MainModule;
        IntPtr modHandle = curModule != null ? NativeMethods.GetModuleHandle(curModule.ModuleName) : IntPtr.Zero;
        _hookId = NativeMethods.SetWindowsHookEx(NativeMethods.WH_MOUSE_LL, _proc, modHandle, 0);
    }

    public bool TryConsumeMove(out int x, out int y, out long ts)
    {
        if (Interlocked.Exchange(ref _movePending, 0) == 1)
        {
            x = Volatile.Read(ref _latestX);
            y = Volatile.Read(ref _latestY);
            ts = Volatile.Read(ref _latestMoveTick);
            return true;
        }
        x = 0;
        y = 0;
        ts = 0;
        return false;
    }

    private IntPtr HookCallback(int nCode, IntPtr wParam, IntPtr lParam)
    {
        if (nCode >= 0)
        {
            int msg = wParam.ToInt32();
            var info = Marshal.PtrToStructure<NativeMethods.MSLLHOOKSTRUCT>(lParam);
            long ts = Environment.TickCount64;

            switch (msg)
            {
                case NativeMethods.WM_MOUSEMOVE:
                    Volatile.Write(ref _latestX, info.pt.X);
                    Volatile.Write(ref _latestY, info.pt.Y);
                    Volatile.Write(ref _latestMoveTick, ts);
                    Volatile.Write(ref _movePending, 1);
                    break;

                case NativeMethods.WM_LBUTTONDOWN:
                    MouseClick?.Invoke("left", info.pt.X, info.pt.Y, ts);
                    break;

                case NativeMethods.WM_RBUTTONDOWN:
                    MouseClick?.Invoke("right", info.pt.X, info.pt.Y, ts);
                    break;

                case NativeMethods.WM_MBUTTONDOWN:
                    MouseClick?.Invoke("both", info.pt.X, info.pt.Y, ts);
                    break;

                case NativeMethods.WM_MOUSEWHEEL:
                {
                    short delta = (short)((info.mouseData >> 16) & 0xFFFF);
                    MouseWheel?.Invoke(0, -delta, ts);
                    break;
                }

                case NativeMethods.WM_MOUSEHWHEEL:
                {
                    short delta = (short)((info.mouseData >> 16) & 0xFFFF);
                    MouseWheel?.Invoke(delta, 0, ts);
                    break;
                }
            }
        }

        return NativeMethods.CallNextHookEx(_hookId, nCode, wParam, lParam);
    }

    public void Dispose()
    {
        if (_hookId != IntPtr.Zero)
        {
            NativeMethods.UnhookWindowsHookEx(_hookId);
            _hookId = IntPtr.Zero;
        }
    }
}
