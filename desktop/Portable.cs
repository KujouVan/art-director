using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Windows.Forms;

// The front door has no WebView2 dependency. Keep the server on its own
// interpreter so sys.executable continues to run the existing worker scripts.
internal static class Portable {
    // Check before starting Python, which resolves its own path. A normal
    // Cache can still be outside the chosen tree through a parent junction.
    static bool Redirected(string root) {
        for (var dir = new DirectoryInfo(root); dir != null; dir = dir.Parent)
            if ((dir.Attributes & FileAttributes.ReparsePoint) != 0) return true;
        return false;
    }

    [STAThread]
    static int Main(string[] args) {
        string mode = args.Length == 0 ? "" : args[0];
        bool interactive = mode == "" || mode == "--web";
        string root = AppDomain.CurrentDomain.BaseDirectory;
        try {
            if (Redirected(root))
                throw new IOException("请从真实目录启动便携版，路径中不能包含目录联接或符号链接。");
            if (args.Length > 1 || (!interactive && mode != "--test" && mode != "--check" && mode != "--smoke"))
                throw new ArgumentException("可用参数为 --web、--check、--smoke 或 --test。");
            var python = Path.Combine(root, @"Runtime\Python\python.exe");
            var app = Path.Combine(root, @"App\desktop\launch.py");
            if (!File.Exists(python) || !File.Exists(app) || !File.Exists(Path.Combine(root, @"App\portable.json")))
                throw new FileNotFoundException("缺少 App 或 Runtime 文件，请先完整解压压缩包。");
            var start = new ProcessStartInfo(python, "-E -s -B -X utf8 \"" + app + "\" " + mode) {
                WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true,
                RedirectStandardError = true, StandardErrorEncoding = Encoding.UTF8
            };
            using (var child = Process.Start(start)) {
                string error = child.StandardError.ReadToEnd().Trim();
                child.WaitForExit();
                if (child.ExitCode == 0) return 0;
                if (error.Length > 1200) error = error.Substring(error.Length - 1200);
                throw new Exception(error.Length == 0 ? "内置环境未能启动。请检查解压目录与系统组件。" : error);
            }
        } catch (Exception e) {
            if (interactive)
                MessageBox.Show(e.Message, "Art Director · 无法启动", MessageBoxButtons.OK, MessageBoxIcon.Error);
            else {
                try {
                    if (Redirected(root)) return 1;
                    string cache = Path.Combine(root, "Cache");
                    Directory.CreateDirectory(cache);
                    // Python may have rejected a redirected Cache. Never log through it.
                    if ((File.GetAttributes(cache) & FileAttributes.ReparsePoint) != 0) return 1;
                    string log = Path.Combine(cache, "startup-error.txt");
                    if (File.Exists(log) && (File.GetAttributes(log) & FileAttributes.ReparsePoint) != 0) return 1;
                    string pending = Path.Combine(cache, Path.GetRandomFileName());
                    var stream = new FileStream(pending, FileMode.CreateNew, FileAccess.Write);
                    try {
                        using (stream)
                        using (var writer = new StreamWriter(stream, Encoding.UTF8)) writer.Write(e.Message);
                        if (File.Exists(log)) File.Replace(pending, log, null);
                        else File.Move(pending, log);
                    } finally {
                        if (File.Exists(pending)) File.Delete(pending);
                    }
                } catch (IOException) { } catch (UnauthorizedAccessException) { }
            }
            return 1;
        }
    }
}
