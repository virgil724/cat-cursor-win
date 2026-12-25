using System.Runtime.InteropServices;

namespace CatCursorWin;

internal sealed class DirectCompHost : IDisposable
{
    private NativeMethods.IDCompositionDevice? _device;
    private NativeMethods.IDCompositionTarget? _target;
    private NativeMethods.IDCompositionVisual? _visual;

    public NativeMethods.IDCompositionVisual Visual =>
        _visual ?? throw new ObjectDisposedException(nameof(DirectCompHost));

    public DirectCompHost(IntPtr hwnd)
    {
        NativeMethods.DCompositionCreateDevice(
            IntPtr.Zero,
            typeof(NativeMethods.IDCompositionDevice).GUID,
            out _device);

        _device.CreateTargetForHwnd(hwnd, topmost: true, out _target);
        _device.CreateVisual(out _visual);
        _target.SetRoot(_visual);
        _device.Commit();
    }

    public void Commit()
    {
        _device?.Commit();
    }

    public void Dispose()
    {
        if (_visual != null)
        {
            Marshal.ReleaseComObject(_visual);
            _visual = null;
        }
        if (_target != null)
        {
            Marshal.ReleaseComObject(_target);
            _target = null;
        }
        if (_device != null)
        {
            Marshal.ReleaseComObject(_device);
            _device = null;
        }
    }
}
