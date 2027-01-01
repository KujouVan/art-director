using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed partial class Workspace {
    const string HomeTitle = "Art Director    ·    工作台";
    readonly WebView2 library = new WebView2 { Dock = DockStyle.Fill };
    readonly Panel pane = new Panel { Dock = DockStyle.Fill, Visible = false };
    CoreWebView2Environment environment;
    bool opening, viewer, saved, libraryReady;
    string title = "";
    string Prefs { get { return session.portable ? Path.Combine(session.data, "Settings", "view.json")
                                                : Path.Combine(session.data, ".m4-view.json"); } }
    static readonly string[] Keys = { "studioTheme", "layout", "stars", "collapsed" };
    class ActionInfo {
        public string action, id, title, url;
        public int revision;
        public bool dark;
    }

    // The loopback service may change port at every start. Carry only the
    // existing UI choices between origins, never a token or an editing URL.
    Dictionary<string,string> Settings() {
        var values = new Dictionary<string,string>();
        try {
            var file = File.Exists(Prefs) ? Prefs : Path.Combine(session.data, ".m4-view.json");
            if (File.Exists(file)) {
                var input = json.Deserialize<Dictionary<string,string>>(File.ReadAllText(file));
                foreach (var name in Keys) {
                    string v;
                    if (input != null && input.TryGetValue(name, out v) && v != null && v.Length <= 50000)
                        values[name] = v;
                }
            }
        } catch (Exception) { /* A broken preference file must not block projects. */ }
        return values;
    }
    async Task StoreSettings() {
        if (!libraryReady || !HomeUrl(library.CoreWebView2.Source)) return;
        try {
            var data = await HomeEval("Object.fromEntries(" + json.Serialize(Keys) +
                ".map(key=>[key,localStorage.getItem('art-director.'+key)]))");
            if (data == "null" || data.Length > 100000) return;
            var scratch = Prefs + "." + Guid.NewGuid().ToString("N");
            File.WriteAllText(scratch, data, new UTF8Encoding(false));
            if (File.Exists(Prefs)) File.Replace(scratch, Prefs, null);
            else File.Move(scratch, Prefs);
        } catch (Exception) { /* The authoring state is stored separately. */ }
    }

    bool HomeUrl(string url) {
        Uri uri;
        return Uri.TryCreate(url, UriKind.Absolute, out uri) && uri.GetLeftPart(UriPartial.Path) == session.home
            && (uri.Query == "" || uri.Query == "?classic=1");
    }

    Task<string> HomeEval(string js) { return library.CoreWebView2.ExecuteScriptAsync(js); }

    async Task HomeUntil(string js, string label, int timeout = 8000) {
        var start = System.Diagnostics.Stopwatch.StartNew();
        do {
            if (await HomeEval(js) == "true") return;
            await Task.Delay(85);
        } while (start.ElapsedMilliseconds < timeout);
        if (Test && session.qa != "") {
            File.AppendAllText(LogPath, await HomeEval("window.testDesk?.failure()") + "\n");
            await HomeShot("timeout");
        }
        throw new TimeoutException(label);
    }

    async Task StartLibrary() {
        var view = library.CoreWebView2;
        Restrict(view, true);
        var boot = new TaskCompletionSource<bool>();
        view.NavigationStarting += (o, e) => {
            if (!HomeUrl(e.Uri) && !HasDownload(session.home, e.Uri)) e.Cancel = true;
        };
        view.NavigationCompleted += (o, e) => boot.TrySetResult(e.IsSuccess);
        view.DownloadStarting += Download;
        view.WebMessageReceived += async (o, e) => {
            if (!HomeUrl(e.Source) || !HomeUrl(view.Source) || mayClose || closing) return;
            try {
                var a = json.Deserialize<ActionInfo>(e.WebMessageAsJson);
                if (a == null) return;
                if (a.action == "theme") {
                    if (!ready) SetTheme(a.dark);
                    return;
                }
                if (!libraryReady || opening || ready) return;
                if (!Allowed(a)) {
                    await HomeEval("m4Library.resume(false,'这个项目入口已失效，请重新打开项目。')");
                    return;
                }
                await OpenDeck(a);
                return;
            } catch (Exception error) {
                if (Test) { Fail(error); return; }
            }
            if (!IsDisposed) await HomeEval("m4Library.resume(false,'打开失败，请重新在项目库选择这份稿件。')");
        };
        await view.AddScriptToExecuteOnDocumentCreatedAsync(Resource("library.js") +
            "(" + json.Serialize(session.home) + "," + json.Serialize(Settings()) + "," + json.Serialize(Resource("library.css")) + ");");
        view.Navigate(session.home);
        if (!await boot.Task) throw new Exception("工作台载入失败");
        await HomeUntil("!!(window.m4Library && window.studio && window.portfolio?.read().studioReady)", "工作台未就绪", 18000);
        libraryReady = true;
        library.Focus();
    }

    bool Allowed(ActionInfo a) {
        if (a.id == null || !Regex.IsMatch(a.id, "^[wd]-[a-f0-9]{16}$") ||
            String.IsNullOrEmpty(a.title) || a.title.Length > 500) return false;
        if (a.action == "play") return a.url == session.home + "api/studio/play/" + a.id;
        Uri uri;
        return a.action == "edit" && a.id.StartsWith("w-") && Uri.TryCreate(a.url, UriKind.Absolute, out uri)
            && LocalService(uri) && uri.AbsolutePath == "/" + a.id + "/index.html" && uri.Query == ""
            && Regex.IsMatch(uri.Fragment, "^#edit=[a-zA-Z0-9_-]{43}$");
    }
    bool LocalService(Uri uri) {
        return uri.Scheme == "http" && uri.Host == "127.0.0.1" && uri.UserInfo == ""
            && uri.Port != new Uri(session.home).Port && uri.Port > 0;
    }

    async Task OpenDeck(ActionInfo a) {
        opening = true;
        saved = false;
        last = notice = "";
        viewer = a.action == "play";
        session.url = a.url;
        session.revision = a.revision;
        title = a.title;
        SetTheme(a.dark);
        var web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = BackColor };
        stage = web;
        pane.Controls.Add(web);
        web.BringToFront();
        try {
            await web.EnsureCoreWebView2Async(environment);
            var core = web.CoreWebView2;
            Restrict(core, false);
            var loaded = new TaskCompletionSource<bool>();
            string initial = a.url.Split('#')[0];
            bool redirected = false;
            core.NavigationStarting += (o,e) => {
                if (loaded.Task.IsCompleted) {
                    e.Cancel = !(closing && e.Uri == "about:blank");
                    return;
                }
                if (e.Uri.Split('#')[0] == initial && !redirected) return;
                Uri dest;
                if (viewer && !redirected && e.IsRedirected && Uri.TryCreate(e.Uri, UriKind.Absolute, out dest)
                    && LocalService(dest) && dest.AbsolutePath == "/" + a.id + "/index.html"
                    && dest.Query == "" && dest.Fragment == "") {
                    redirected = true;
                    return;
                }
                e.Cancel = true;
            };
            core.NavigationCompleted += (o,e) => loaded.TrySetResult(e.IsSuccess && e.HttpStatusCode == 200);
            core.ContainsFullScreenElementChanged += (o,e) => {
                if (stage == web && ready) SetFullscreen(core.ContainsFullScreenElement);
            };
            if (viewer) {
                await core.AddScriptToExecuteOnDocumentCreatedAsync(Resource("viewer.js"));
                core.DownloadStarting += (o,e) => { e.Cancel = true; };
            } else {
                core.WebResourceResponseReceived += SaveResponse;
                core.DownloadStarting += Download;
            }
            core.Navigate(a.url);
            if (await Task.WhenAny(loaded.Task,Task.Delay(18000)) != loaded.Task || !await loaded.Task ||
                    (viewer && !redirected)) throw new Exception("无法读取项目");
            if (!viewer) await Until(Resource("controls.js"), "接入 E/M 编辑器", 7500);
            else await Until("!!window.m4Desktop", "进入放映视图");
            Text = title + (viewer ? "    /    放映" : "    /    编辑") + "    ·    Art Director";
            ready = true;
            await RefreshState();
            pane.Visible = true;
            pane.BringToFront();
            library.Visible = false;
            timer.Start();
            web.Focus();
        } catch {
            ReleaseStage();
            throw;
        } finally { opening = false; }
    }

    void ReleaseStage() {
        ready = false;
        timer.Stop();
        if (fullscreen) SetFullscreen(false);
        pane.Visible = false;
        library.Visible = true;
        library.BringToFront();
        var old = stage;
        stage = null;
        if (old != null) {
            pane.Controls.Remove(old);
            old.Dispose();
        }
        Text = HomeTitle;
        library.Focus();
    }

    async Task ReturnHome() {
        if (!ready || closing || opening) return;
        closing = true;
        try {
            if (!await CanLeave(false)) return;
            if (!viewer) {
                // Let the bundled editor release its temporary save grant.
                await Eval("window.dispatchEvent(new PageTransitionEvent('pagehide'))");
            }
            ReleaseStage();
            await HomeEval("m4Library.resume(" + (saved ? "true" : "false") + ")");
        } finally { closing = false; }
    }
}
