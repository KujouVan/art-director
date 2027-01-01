using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal class Session {
    public string url, profile, home, mode, qa, data;
    public bool portable;
    public int revision;
}

internal sealed partial class Workspace : Form {
    [DllImport("user32.dll")]
    static extern bool SetProcessDpiAwarenessContext(IntPtr level);
    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr handle, int key, ref int value, int size);

    readonly Session session;
    readonly WebView2 bar = new WebView2 { Dock = DockStyle.Top };
    WebView2 stage;
    readonly Timer timer = new Timer { Interval = 300 };
    static readonly JavaScriptSerializer json = new JavaScriptSerializer();
    bool ready, polling, closing, mayClose, fullscreen, dark, downloading;
    string last = "", notice = "";
    Rectangle restoreBounds;
    FormWindowState restoreState;
    CoreWebView2 Core { get { return stage.CoreWebView2; } }
    bool Test { get { return !String.IsNullOrEmpty(session.mode); } }

    [STAThread]
    static int Main() {
        try {
            SetProcessDpiAwarenessContext(new IntPtr(-4));
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (var input = new StreamReader(Console.OpenStandardInput(), Encoding.ASCII)) {
                var options = json.Deserialize<Session>(input.ReadToEnd());
                if (options == null || !new Uri(options.home).IsLoopback || new Uri(options.home).Scheme != "http")
                    return 2;
                using (var window = new Workspace(options)) Application.Run(window);
            }
            return Environment.ExitCode;
        } catch (Exception e) {
            if (Environment.GetEnvironmentVariable("AD_TEST") == "1") return 3;
            MessageBox.Show("桌面窗口启动失败。请从工作台入口启动并检查 WebView2 运行时。\n" +
                            e.GetType().Name, "Art Director");
            return 1;
        }
    }

    Workspace(Session options) {
        session = options;
        Text = HomeTitle;
        AutoScaleMode = AutoScaleMode.None;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(6, 16, 23);
        library.DefaultBackgroundColor = Color.FromArgb(250, 250, 248);
        pane.BackColor = BackColor;
        bar.DefaultBackgroundColor = Color.FromArgb(250, 250, 248);
        var screen = Screen.PrimaryScreen.WorkingArea;
        using (var g = CreateGraphics()) {
            double scale = g.DpiX / 96.0;
            bar.Height = (int)(60 * scale);
            MinimumSize = new Size((int)Math.Min(760 * scale, screen.Width), (int)Math.Min(540 * scale, screen.Height));
            int width = (int)Math.Min(1440 * scale, screen.Width * .92);
            int height = Math.Min(width * 9 / 16 + bar.Height, (int)(screen.Height * .90));
            ClientSize = new Size(width, height);
        }
        StartPosition = FormStartPosition.CenterScreen;
        if (Test) {
            ShowInTaskbar = false;
            Opacity = 0.01;
            StartPosition = FormStartPosition.Manual;
            Location = new Point(-Width - 200, 50);
            ClientSize = new Size(1920, 1080 + bar.Height);
        }
        pane.Controls.Add(bar);
        Controls.Add(pane);
        Controls.Add(library);
        Shown += async delegate { await Initialize(); };
        FormClosing += Guard;
        FormClosed += delegate { timer.Dispose(); };
        timer.Tick += async delegate { await RefreshState(); };
    }

    static string Resource(string name) {
        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        using (var reader = new StreamReader(stream, Encoding.UTF8)) return reader.ReadToEnd();
    }

    static void Restrict(CoreWebView2 view, bool trusted) {
        var s = view.Settings;
        s.AreHostObjectsAllowed = false;
        s.IsWebMessageEnabled = trusted;
        s.AreDevToolsEnabled = false;
        s.AreDefaultContextMenusEnabled = false;
        s.IsStatusBarEnabled = false;
        s.IsZoomControlEnabled = false;
        s.AreBrowserAcceleratorKeysEnabled = false;
        view.NewWindowRequested += (sender, e) => { e.Handled = true; };
        view.PermissionRequested += (sender, e) => { e.State = CoreWebView2PermissionState.Deny; };
    }

    async Task Initialize() {
        try {
            environment = await CoreWebView2Environment.CreateAsync(null, session.profile);
            await Task.WhenAll(bar.EnsureCoreWebView2Async(environment), library.EnsureCoreWebView2Async(environment));
            Restrict(bar.CoreWebView2, true);
            var header = new TaskCompletionSource<bool>();
            bar.CoreWebView2.NavigationCompleted += (o, e) => header.TrySetResult(e.IsSuccess);
            bar.CoreWebView2.NavigationStarting += (o, e) => { if (header.Task.IsCompleted) e.Cancel = true; };
            bar.CoreWebView2.WebMessageReceived += async (o, e) => {
                if (ready && !opening && !closing && e.Source == bar.CoreWebView2.Source) {
                    try { await Command(e.TryGetWebMessageAsString()); }
                    catch (Exception error) { Fail(error); }
                }
            };
            bar.NavigateToString(Resource("toolbar.html"));
            if (!await header.Task) throw new Exception("工具栏载入失败");
            await StartLibrary();
            if (Test) await Exercise();
        } catch (Exception error) { Fail(error); }
    }

    async Task<string> Eval(string script) { return await Core.ExecuteScriptAsync(script); }
    async Task Until(string script, string label, int timeout = 5000) {
        var watch = Stopwatch.StartNew();
        do {
            if (await Eval(script) == "true") return;
            await Task.Delay(80);
        } while (watch.ElapsedMilliseconds < timeout);
        throw new TimeoutException(label);
    }

    async Task<Dictionary<string,object>> State() {
        string state = await Eval("window.m4Desktop?.state()");
        var data = json.Deserialize<Dictionary<string,object>>(state);
        if (data == null) throw new Exception("编辑器连接已断开");
        return data;
    }

    async Task RefreshState() {
        var active = stage;
        if (polling || !ready || closing || fullscreen || IsDisposed) return;
        polling = true;
        try {
            var state = await State();
            if (stage != active || !ready) return;
            state["title"] = title;
            state["viewer"] = viewer;
            state["revision"] = session.revision;
            state["dark"] = dark;
            state["notice"] = notice;
            state["busy"] = downloading || (bool)state["busy"];
            string message = json.Serialize(state);
            if (message != last && !IsDisposed) {
                bar.CoreWebView2.PostWebMessageAsJson(message);
                last = message;
            }
        } catch (Exception ex) { if (!IsDisposed && !mayClose && stage == active) Fail(ex); }
        finally { polling = false; }
    }

    async void SaveResponse(object sender, CoreWebView2WebResourceResponseReceivedEventArgs e) {
        if (stage == null || sender != Core || e.Request.Uri != new Uri(new Uri(session.url), "/save").AbsoluteUri) return;
        if (e.Response.StatusCode != 200) {
            notice = e.Response.StatusCode == 409 ? "版本冲突" : "保存失败";
            return;
        }
        saved = true;
        try {
            using (var stream = await e.Response.GetContentAsync())
            using (var r = new StreamReader(stream, Encoding.UTF8)) {
                var result = json.Deserialize<Dictionary<string,object>>(await r.ReadToEndAsync());
                if (stage == null || sender != Core) return;
                session.revision = (int)result["revision"];
                notice = "";
            }
        } catch { notice = "版本待确认"; }
    }

    async Task Command(string key) {
        switch (key) {
            case "home":
                await ReturnHome();
                return;
            case "theme":
                SetTheme(!dark);
                await HomeEval("m4Library.theme(" + (dark ? "true" : "false") + ")");
                break;
            case "fullscreen":
                // The originating click is in the separate, trusted toolbar.
                // Give just this fixed expression a browser user gesture.
                await Core.CallDevToolsProtocolMethodAsync("Runtime.evaluate",
                    json.Serialize(new { expression = "m4Desktop.command('fullscreen')", userGesture = true }));
                break;
            case "edit": case "motion": case "preview": case "next": case "prev":
            case "save": case "export": case "replay":
                await Eval("m4Desktop.command(" + json.Serialize(key) + ")");
                break;
            default: return;
        }
        stage.Focus();
        await RefreshState();
    }

    void SetTheme(bool value) {
        dark = value;
        int flag = dark ? 1 : 0;
        DwmSetWindowAttribute(Handle, 20, ref flag, 4);
    }

    void SetFullscreen(bool enabled) {
        if (fullscreen == enabled) return;
        fullscreen = enabled;
        SuspendLayout();
        if (enabled) {
            var screen = Screen.FromControl(this);
            restoreState = WindowState;
            restoreBounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            bar.Visible = false;
            WindowState = FormWindowState.Normal;
            FormBorderStyle = FormBorderStyle.None;
            Bounds = screen.Bounds;
        } else {
            FormBorderStyle = FormBorderStyle.Sizable;
            Bounds = restoreBounds;
            WindowState = restoreState;
            bar.Visible = true;
        }
        ResumeLayout(true);
        stage.Focus();
    }

    static bool HasDownload(string home, string url) {
        return url.StartsWith(home + "api/", StringComparison.Ordinal) ||
               url.StartsWith(home + "files/", StringComparison.Ordinal) ||
               url.StartsWith("blob:" + home, StringComparison.Ordinal);
    }

    void Download(object sender, CoreWebView2DownloadStartingEventArgs e) {
        var op = e.DownloadOperation;
        string ext = Path.GetExtension(e.ResultFilePath).ToLowerInvariant();
        bool fromHome = sender == library.CoreWebView2;
        bool source = fromHome ? HasDownload(session.home, op.Uri) :
            !viewer && stage != null && sender == Core &&
            op.Uri.StartsWith("blob:" + new Uri(session.url).GetLeftPart(UriPartial.Authority) + "/", StringComparison.Ordinal);
        const string formats = "|.html|.zip|.json|.png|.jpg|.jpeg|.pdf|.md|.webp|.pptx|.txt|.gif|.svg|.woff2|.woff|.ttf|.otf|";
        if (downloading || !source || ext == "" || !formats.Contains("|" + ext + "|")) {
            e.Cancel = true;
            return;
        }
        downloading = true;
        var defer = e.GetDeferral();
        e.Handled = true;
        BeginInvoke(new Action(delegate {
            try {
                if (Test) {
                    if (session.mode != "exercise" || (ext != ".html" && ext != ".zip" && ext != ".pptx")) { e.Cancel = true; return; }
                    e.ResultFilePath = Path.Combine(session.qa, ext == ".html" ? "show.html" : ext == ".pptx" ? "draft.pptx" : "copy.zip");
                } else {
                    using (var dialog = new SaveFileDialog()) {
                        dialog.FileName = Path.GetFileName(e.ResultFilePath);
                        dialog.DefaultExt = ext.Substring(1);
                        dialog.Filter = ext.Substring(1).ToUpperInvariant() + " 文件|*" + ext;
                        dialog.OverwritePrompt = true;
                        dialog.RestoreDirectory = true;
                        if (dialog.ShowDialog(this) != DialogResult.OK) { e.Cancel = true; return; }
                        if (!String.Equals(Path.GetExtension(dialog.FileName), ext, StringComparison.OrdinalIgnoreCase)) {
                            MessageBox.Show(this, "请选择 " + ext + " 文件名。", Text);
                            e.Cancel = true;
                            return;
                        }
                        if (Path.GetFullPath(dialog.FileName).StartsWith(session.data + Path.DirectorySeparatorChar,
                            StringComparison.OrdinalIgnoreCase)) {
                            MessageBox.Show(this, "请将成品保存到试用项目目录以外的位置，以免覆盖工程文件。", Text);
                            e.Cancel = true;
                            return;
                        }
                        e.ResultFilePath = dialog.FileName;
                    }
                }
                op.StateChanged += delegate {
                    if (op.State == CoreWebView2DownloadState.InProgress) return;
                    downloading = false;
                    if (op.State == CoreWebView2DownloadState.Interrupted) notice = "下载中断";
                    if (op.State == CoreWebView2DownloadState.Completed && notice == "下载中断") notice = "";
                };
            } finally {
                if (e.Cancel) downloading = false;
                defer.Complete();
            }
        }));
    }

    async Task<bool> CanLeave(bool exit) {
        if (downloading) {
            if (!Test) MessageBox.Show(this, "请等下载完成后再离开。", Text);
            return false;
        }
        if (!ready || viewer) return true;
        await Eval("m4Desktop.commitField()");
        var state = await State();
        if ((bool)state["busy"]) {
            if (!Test) MessageBox.Show(this, "请等保存或导出完成后再离开。", Text);
            return false;
        }
        if (!(bool)state["dirty"]) return true;
        var decision = Test ? closeChoice : MessageBox.Show(this,
            "《" + title + "》还有未保存的修改。" + (exit ? "关闭前" : "返回工作台前") + "保存到当前项目吗？",
            "Art Director", MessageBoxButtons.YesNoCancel, MessageBoxIcon.Question,
            MessageBoxDefaultButton.Button1);
        if (decision == DialogResult.Cancel) return false;
        if (decision == DialogResult.No) return true;
        await Eval("m4Desktop.command('save')");
        await Until("!m4Desktop.state().busy", "等待保存", 30000);
        if ((bool)(await State())["dirty"]) return false;
        saved = true;
        return true;
    }

    async void Guard(object sender, FormClosingEventArgs e) {
        if (mayClose || !libraryReady) return;
        e.Cancel = true;
        if (closing || opening) return;
        closing = true;
        try {
            if (!await CanLeave(true)) return;
            await StoreSettings();
            mayClose = true;
            BeginInvoke(new Action(Close));
        } catch (Exception error) {
            if (Test) Fail(error);
            else if (MessageBox.Show(this, "无法确认是否保存。仍要关闭吗？", Text,
                MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes) {
                mayClose = true;
                BeginInvoke(new Action(Close));
            }
        } finally { closing = false; }
    }

    void Fail(Exception error) {
        if (mayClose || IsDisposed) return;
        timer.Stop();
        if (Test) {
            if (!String.IsNullOrEmpty(session.qa))
                File.AppendAllText(Path.Combine(session.qa, "test.log"), error.ToString().Replace(session.url ?? "no-editor-url", "[session]") + "\n");
        } else {
            MessageBox.Show(this, "窗口遇到问题，已保存的版本仍在本地。\n" + error.Message,
                            "Art Director", MessageBoxButtons.OK, MessageBoxIcon.Error);
            if (ready || libraryReady) return;
        }
        Environment.ExitCode = 1;
        mayClose = true;
        BeginInvoke(new Action(Close));
    }
}
