using System.Reflection;
using System.Security.Cryptography;

namespace CatCursorWin;

internal static class WebAssetsExtractor
{
    private const string Prefix = "web/";

    public static string EnsureExtracted()
    {
        string targetDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "CatCursorWin",
            "web");
        Directory.CreateDirectory(targetDir);

        var assembly = Assembly.GetExecutingAssembly();
        foreach (string resName in assembly.GetManifestResourceNames())
        {
            if (!resName.StartsWith(Prefix, StringComparison.Ordinal))
                continue;

            string fileName = resName[Prefix.Length..];
            if (string.IsNullOrWhiteSpace(fileName))
                continue;

            using Stream? stream = assembly.GetManifestResourceStream(resName);
            if (stream == null)
                continue;

            using var ms = new MemoryStream();
            stream.CopyTo(ms);
            byte[] newBytes = ms.ToArray();
            string destPath = Path.Combine(targetDir, fileName);

            bool shouldWrite = true;
            if (File.Exists(destPath))
            {
                byte[] existingBytes = File.ReadAllBytes(destPath);
                byte[] existingHash = SHA256.HashData(existingBytes);
                byte[] newHash = SHA256.HashData(newBytes);
                if (existingHash.AsSpan().SequenceEqual(newHash))
                    shouldWrite = false;
            }

            if (shouldWrite)
                File.WriteAllBytes(destPath, newBytes);
        }

        return targetDir;
    }
}
