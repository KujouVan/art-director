// Executed only by --test against a disposable project, or --smoke (read only).
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed partial class Workspace {
    DialogResult closeChoice = DialogResult.Cancel;
    string LogPath { get { return Path.Combine(session.qa, "test.log"); } }
    void Check(bool ok, string label) {
        if (!ok) throw new Exception("FAIL " + label);
        if (session.qa != "") File.AppendAllText(LogPath, "PASS " + label + "\n");
    }
    async Task ToolbarClick(string key) {
        await bar.ExecuteScriptAsync("document.querySelector('[data-cmd=\"" + key + "\"]').click()");
        await Task.Delay(330);
    }
    async Task Key(string key, string code, int vk, int modifiers = 0) {
        foreach (var type in new[] { "keyDown", "keyUp" }) {
            await Core.CallDevToolsProtocolMethodAsync("Input.dispatchKeyEvent",
                json.Serialize(new { type, key, code, windowsVirtualKeyCode = vk, modifiers }));
        }
    }
    static async Task<Bitmap> CaptureView(WebView2 view) {
        using (var stream = new MemoryStream()) {
            await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, stream);
            stream.Position = 0;
            using (var im = Image.FromStream(stream)) return new Bitmap(im);
        }
    }
    async Task Shot(string name) {
        using (var deck = await CaptureView(stage))
        using (var head = bar.Visible ? await CaptureView(bar) : null)
        using (var all = new Bitmap(deck.Width, deck.Height + (head == null ? 0 : head.Height))) {
            using (var g = Graphics.FromImage(all)) {
                if (head != null) g.DrawImageUnscaled(head, 0, 0);
                g.DrawImageUnscaled(deck, 0, head == null ? 0 : head.Height);
            }
            all.Save(Path.Combine(session.qa, name + ".png"), ImageFormat.Png);
        }
    }
    const string Sonar = "w-0000000000000401";
    const string City = "w-0000000000000402";
    const string Quiet = "w-0000000000000403";
    async Task HomeShot(string name) {
        await Task.Delay(450);
        using (var image = await CaptureView(library))
            image.Save(Path.Combine(session.qa, name + ".png"), ImageFormat.Png);
    }
    async Task WaitForView(bool onStage, string label) {
        var clock = Stopwatch.StartNew();
        while (!mayClose && (ready != onStage || opening || closing) && clock.ElapsedMilliseconds < 15000)
            await Task.Delay(95);
        Check(ready == onStage && !opening && !closing, label);
        await Task.Delay(300);
    }
    async Task OpenFromShelf(string id, bool edit) {
        if (edit) {
            if (id == Sonar && session.mode == "exercise") {
                await HomeUntil("document.querySelector('.ad-hero-actions .ad-play')?.href?.endsWith('/"+id+"') && !!document.querySelector('.m4-edit')", "hero quick edit");
                await HomeEval("document.querySelector('.m4-edit').click()");
            } else {
                await HomeEval("document.getElementById('ad-open-" + id + "').click()");
                await HomeUntil("!!document.querySelector('#project-panel.inspecting .selected-project')","open detail");
                await HomeEval("[...document.querySelectorAll('.selected-project .actions button')].find(b=>b.textContent==='编辑并保存').click()");
            }
            await HomeUntil("!!document.querySelector('#editor[open] a[href*=\"edit=\"]')","trust prompt");
            await HomeEval("document.querySelector('#editor[open] a[href*=\"edit=\"]').click()");
        } else {
            await HomeEval("document.querySelector('[data-key=\"" + id + "\"] .ad-view').click()");
        }
        await WaitForView(true, edit ? "enter editor" : "enter viewer");
        Check(viewer != edit && !library.Visible && pane.Visible, "one window");
    }
    async Task CheckHosts() {
        await HomeEval("document.querySelector('.ad-local').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))");
        await HomeUntil("[...document.querySelectorAll('[role=menuitem]')].some(b=>b.textContent==='宿主与交接')", "environment menu");
        await HomeEval("[...document.querySelectorAll('[role=menuitem]')].find(b=>b.textContent==='宿主与交接').click()");
        await HomeUntil("document.querySelectorAll('#host-panel[open] .hosts-row').length===2 && !document.querySelector('#hosts-body').hidden", "host bindings", 18000);
        string shown = json.Deserialize<string>(await HomeEval("document.getElementById('hosts-workspace').textContent"));
        Check(Path.GetFullPath(shown) == Path.GetFullPath(session.data), "host panel targets the desktop workspace");
        if (session.mode == "exercise")
            Check(await HomeEval("document.querySelectorAll('#host-panel [data-registration=missing]').length===2") == "true", "test profile isolated from installed hosts");
        await HomeShot("hosts");
        await HomeEval("document.getElementById('host-panel').close()");
    }

    async Task LibraryChecks() {
        await HomeEval(Resource("flow-check.js"));
        await HomeEval("testDesk.nav('风格图集')");
        await HomeUntil("testDesk.active('library')", "style gallery");
        Check(await HomeEval("!document.querySelector('#styles .style-choice') && !!document.querySelector('#gallery .empty button') && document.querySelector('.lookbook').hidden") == "true", "no empty bundled styles, import remains available");
        await HomeEval("testDesk.nav('动效图集')");
        await HomeUntil("testDesk.active('atlas') && !!document.querySelector('#atlas-frame').contentDocument?.querySelector('button')","motion gallery");
        await HomeEval("document.querySelector('#atlas-modes [data-view=text]').click()");
        await HomeUntil("!!document.querySelector('#text-frame').contentDocument?.querySelector('button')", "text gallery");
        await HomeEval("testDesk.nav('字体库')");
        await HomeUntil("testDesk.active('font') && document.getElementById('font-panel').innerText.length>10", "fonts");
        await HomeEval("testDesk.nav('资源库')");
        await HomeUntil("!!testDesk.open('asset-browser')", "asset browser");
        await HomeEval("document.querySelector('#res-close').click();testDesk.nav('我的项目')");
        await HomeUntil("!!document.querySelector('.ad-create') && testDesk.active('project')","projects");
        Check(true, "style gallery, motion + text gallery, fonts, assets");
        await HomeEval("document.querySelector('.ad-theme').click()");
        await HomeUntil("document.querySelector('#ad-root').dataset.theme==='dark'", "theme");
        await HomeShot("library-night");
        await HomeEval("document.querySelector('.ad-theme').click()");
        await HomeEval("testDesk.openForm('pptx')");
        await HomeUntil("testDesk.open('studio-create') && document.querySelector('#studio-form [name=output]:checked').value==='pptx'","PPTX choice");
        Check(await HomeEval("document.getElementById('style-options').hidden && !document.querySelector('#studio-form [name=style]').value") == "true", "no unbundled style assigned to PPTX");
        await HomeEval("document.getElementById('studio-close').click()");
        await HomeEval("testDesk.openForm('html')");
        await HomeUntil("testDesk.open('studio-create') && !document.getElementById('studio-details').hidden", "HTML choice");
        Check(await HomeEval("document.getElementById('style-options').hidden && !document.querySelector('#studio-form [name=style]').value") == "true", "no unbundled style assigned to HTML");
        await HomeShot("new-project");
        await HomeEval("document.getElementById('studio-close').click()");
        await HomeEval("document.querySelector('.ad-filters [data-kind=html]').click();testDesk.search('树荫')");
        await HomeUntil("testDesk.selected()==='树荫' && document.querySelectorAll('.ad-tile').length===1", "search by title");
        Check(true,"two output formats and project search");
    }

    async Task CreateDraft(string format) {
        await HomeEval("testDesk.openForm('" + format + "')");
        await HomeUntil("testDesk.open('studio-create') && !document.getElementById('studio-details').hidden", "new "+format);
        await HomeEval("testDesk.fill()");
        await HomeUntil("testDesk.ready()", "ready to submit");
        await HomeEval("testDesk.submit()");
        await HomeUntil("!testDesk.open('studio-create')", "create project", 12000);
        await HomeUntil("!!testDesk.created('" + format + "')", "new project listed");
        await HomeUntil(format == "html" ? "!!testDesk.created('html').play" :
            "testDesk.created('pptx').commands.some(action=>action.label.includes('下载 PPTX'))", "draft ready " + format, 42000);
        Check(true, format + " quick creation");
    }

    async Task Exercise() {
        await HomeUntil("document.documentElement.classList.contains('ad-ready') && portfolio.read().pptReady", "React home");
        await Task.Delay(650);
        if (session.mode == "exercise" || session.mode == "smoke") {
            await HomeShot("library");
            await CheckHosts();
        }
        if (session.mode == "smoke") { Close(); return; }
        Check(await HomeEval("document.querySelectorAll('.ad-tile').length>=3") == "true", "three projects");
        if (session.mode == "exercise") {
            await LibraryChecks();
            await OpenFromShelf(City, false);
            await Until("m4Desktop.state().count===3", "read-only three pages");
            File.AppendAllText(LogPath,await Eval("({editor:!!window.editor, active:!!window.editor?.isActive, motion:!!window.ClickPresenter?.motion?.active, ready:document.readyState, css:document.adoptedStyleSheets.length})")+"\n");
            await Key("e","KeyE",69);
            await Key("m","KeyM",77);
            File.AppendAllText(LogPath,await Eval("({editor:!!window.editor, active:!!window.editor?.isActive, motion:!!window.ClickPresenter?.motion?.active, ready:document.readyState, css:document.adoptedStyleSheets.length})")+"\n");
            Check(await Eval("!window.editor?.isActive && !window.ClickPresenter?.motion?.active") == "true", "no editor hotkeys on viewer");
            Check(await Eval(@"(() => {
                const pen = document.querySelector('#dadInkToggle');
                if (!pen || pen.checked || !pen.offsetWidth || document.querySelector('#dadEditBtn')?.offsetWidth) return false;
                pen.click();
                const shown = !!document.querySelector('.dad-ink-layer canvas')?.offsetWidth;
                pen.click();
                return shown && !document.querySelector('.dad-ink-layer');
            })()") == "true", "read-only viewer exposes temporary ink only");
            await ToolbarClick("next");
            await Until("m4Desktop.state().index===1", "viewer page two");
            await Task.Delay(1100);
            await Shot("viewer");
            await ToolbarClick("home");
            await WaitForView(false, "return to shelf");
            Check(await HomeEval("testDesk.selected()==='树荫' && portfolio.read().format==='html' && document.querySelectorAll('.ad-tile').length===1") == "true", "search and filter survived viewing");
            await HomeEval("testDesk.search('');document.querySelector('.ad-filters [data-kind=all]').click()");
            await HomeUntil("document.querySelectorAll('.ad-tile').length===3", "all cards");
            ClientSize=new Size(1920,840);
            await Task.Delay(600);
            await HomeEval("window.scrollTo(0, 105)");
            await HomeUntil("window.scrollY > 50", "scroll gallery");
            await HomeEval("window.startY=window.scrollY");
        }
        await OpenFromShelf(Sonar, true);
        await Until("editor.isActive", "opens in E");
        if (session.mode == "exercise") {
            await ToolbarClick("home");
            await WaitForView(false, "return from hero");
            Check(await HomeEval("Math.abs(window.scrollY - window.startY)<2")=="true","scroll position restored");
            ClientSize=new Size(1920,1080+bar.Height);
            await Task.Delay(400);
            await HomeEval("window.scrollTo(0,0)");
            await OpenFromShelf(Sonar,true);
        }
        await ToolbarClick("preview");
        await Eval("ClickPresenter.replay()");

        const string frame = "document.querySelector('section[data-deck-active] canvas').toDataURL('image/jpeg',.48)";
        const string inspect = "ClickPresenter.motion.inspect()";
        if (session.qa != "") File.AppendAllText(LogPath, await Eval("({state:m4Desktop.state(),hasGsap:ClickPresenter.hasGsap,grant:location.hash.includes('edit='),gsap:typeof gsap, width:innerWidth, height:innerHeight})") + "\n");
        await Until("ClickPresenter.hasGsap && m4Desktop.state().count===3 && m4Desktop.state().mode==='preview' && !location.hash.includes('edit=')",
                    "three slides, editor grant cleared");
        Check(!Core.Settings.AreHostObjectsAllowed && !Core.Settings.IsWebMessageEnabled,
              "WebView without host objects or a message channel");

        if (session.mode == "handoff") {
            Check(session.revision == 3 && await Eval("document.querySelector('h1').textContent") == "\"浏览器接力\"",
                  "browser v3 opened in desktop");
            await Key("e", "KeyE", 69);
            await Until("editor.isActive", "E shortcut");
            await Eval("editor.select(document.querySelector('h1'));editor.controls.text.value='关窗保存';editor.controls.text.dispatchEvent(new Event('change'))");
            await Until("editor.hasUnsavedChanges()", "edit before close");
            closeChoice = DialogResult.Yes;
            Close();
            return;
        }
        if (session.mode == "reopen") {
            Check(dark,"theme survived restart");
            Check(session.revision == 2 && await Eval("document.querySelector('h1').textContent") == "\"声呐验证\"",
                  "v2 window reopened");
            Check(await Eval("document.querySelector('h1').dataset.fx") == "\"wipe\"", "saved M setting restored");
            await Key("m", "KeyM", 77);
            await Until("ClickPresenter.motion.active", "reopen M");
            await ToolbarClick("preview");
            await Until("!ClickPresenter.motion.active", "reopen preview");
            Check(!(bool)(await State())["dirty"], "no phantom edits");
            Close();
            return;
        }
        Check(await Eval("getComputedStyle(editor.toggle).display==='none'") == "true", "preview free of floating E button");
        await Task.Delay(2450);
        await Shot("workspace");
        await Eval("window.__frame=" + frame + ";void 0");
        await Task.Delay(450);
        Check(await Eval("window.__frame!==" + frame) == "true", "live sonar Canvas");
        await ToolbarClick("theme");
        Check(dark, "dark theme via header");
        await Task.Delay(400);
        await Shot("night");
        await Task.Delay(3000);
        await Eval("window.__frame=" + frame + ";void 0");
        await Task.Delay(420);
        Check(await Eval("window.__frame!==" + frame + " && m4Desktop.state().index===0") == "true",
              "Canvas still moving after intro, no slide advance");
        await ToolbarClick("next");
        await Until("m4Desktop.state().index===1", "page two");
        await Task.Delay(850);
        await ToolbarClick("next");
        await Until("m4Desktop.state().index===2", "page three");
        await Task.Delay(900);
        await ToolbarClick("prev");
        await Until("m4Desktop.state().index===1", "back to two");
        await Task.Delay(750);
        await ToolbarClick("prev");
        await Until("m4Desktop.state().index===0", "back to one");
        await Task.Delay(800);
        Check(true, "slide navigation 1-2-3-2-1");
        await ToolbarClick("motion");
        await Until("ClickPresenter.motion.active", "M");
        await Eval("ClickPresenter.motion.seek(1,0,76)");
        await Task.Delay(250);
        string a = await Eval(inspect);
        await Shot("motion");
        await Eval("ClickPresenter.motion.frame(151)");
        Check(await Eval(inspect + ".frame") == "151", "seek 151");
        await Eval("ClickPresenter.motion.frame(76)");
        Check(await Eval(inspect) == a, "return to 76");
        await Eval("dmTarget.value=Array.from(dmTarget.options).find(o=>o.textContent.includes('深海声呐')).value;dmTarget.dispatchEvent(new Event('change'));dmFx.value='wipe';dmFx.dispatchEvent(new Event('change'))");
        await Until("document.querySelector('h1').dataset.fx==='wipe' && editor.hasUnsavedChanges()", "M change effect");
        Check(await Eval("getComputedStyle(dmSave).display==='none'") == "true", "edited motion, single save button");
        await ToolbarClick("next");
        await Until("ClickPresenter.motion.active && m4Desktop.state().index===1", "M next");
        await ToolbarClick("prev");
        await Until("ClickPresenter.motion.active && m4Desktop.state().index===0", "M prev");
        await ToolbarClick("fullscreen");
        await Until("!!document.fullscreenElement && m4Desktop.state().mode==='preview'", "full screen from M");
        await Task.Delay(1200);
        Check(fullscreen && !bar.Visible && FormBorderStyle == FormBorderStyle.None && Bounds == Screen.FromControl(this).Bounds,
              "borderless fullscreen, toolbar hidden");
        await Shot("fullscreen");
        await Key("Escape", "Escape", 27);
        await Until("!document.fullscreenElement", "Esc");
        await Task.Delay(300);
        Check(!fullscreen && bar.Visible && FormBorderStyle == FormBorderStyle.Sizable, "restore from fullscreen");
        await ToolbarClick("edit");
        await Until("editor.isActive && !ClickPresenter.motion.active", "E");
        await Eval("editor.select(document.querySelector('section.slide h1'))");
        await Task.Delay(450);
        await Shot("editor");
        await Eval("editor.controls.text.value='声呐验证';editor.controls.text.dispatchEvent(new Event('change'))");
        await Until("editor.hasUnsavedChanges() && document.querySelector('h1').textContent==='声呐验证'", "edit Chinese title");
        closeChoice = DialogResult.Cancel;
        await ToolbarClick("home");
        Check(ready && !closing && (bool)(await State())["dirty"], "cancel return kept edits");
        Close();
        await Task.Delay(320);
        Check(!mayClose && !closing && (bool)(await State())["dirty"], "cancel close kept changes");
        await ToolbarClick("save");
        await Until("!editor.savingHtml && !editor.hasUnsavedChanges()", "write through M1", 10000);
        await Task.Delay(350);
        Check(session.revision == 2, "confirmed revision 2");
        await ToolbarClick("export");
        var watch = Stopwatch.StartNew();
        string show = Path.Combine(session.qa, "show.html");
        while (watch.ElapsedMilliseconds < 22000 && (downloading || !File.Exists(show))) await Task.Delay(120);
        if (!File.Exists(show)) File.AppendAllText(LogPath, await Eval("editor.toast.textContent") + "\n");
        Check(File.Exists(show) && new FileInfo(show).Length > 100000, "standalone HTML download");
        await ToolbarClick("preview");
        await Until("m4Desktop.state().mode==='preview'", "preview after export");
        Check(!(bool)(await State())["dirty"], "no unsaved work after export");
        await Key("S", "KeyS", 83, 10);
        watch.Restart();
        string zip = Path.Combine(session.qa, "copy.zip");
        while (watch.ElapsedMilliseconds < 18000 && (downloading || !File.Exists(zip))) await Task.Delay(130);
        Check(File.Exists(zip) && session.revision == 2, "Ctrl+Shift+S project ZIP, revision unchanged");
        await ToolbarClick("home");
        await WaitForView(false, "back from editor");
        await HomeUntil("m4Library.revision('"+Sonar+"')===2 && !testDesk.$('#project-panel').classList.contains('inspecting')", "updated revision");
        await HomeUntil("!!portfolio.read().items.find(i=>i.id==='"+Sonar+"').cover && !m4Library.updating('"+Sonar+"')","updated cover",40000);
        Check(true, "project version and cover refreshed");
        await HomeShot("updated");
        await OpenFromShelf(Quiet,true);
        Check(title == "闭馆前的九十分钟" && session.revision == 1 && !(bool)(await State())["dirty"], "different project, clean state");
        await ToolbarClick("home");
        await WaitForView(false, "back from second editor");
        await CreateDraft("pptx");
        await HomeEval("testDesk.created('pptx').commands.find(action=>action.label.includes('下载 PPTX')).run()");
        watch.Restart();
        string draft = Path.Combine(session.qa, "draft.pptx");
        while (watch.ElapsedMilliseconds < 6500 && (downloading || !File.Exists(draft))) await Task.Delay(100);
        Check(File.Exists(draft), "download PowerPoint draft");
        await CreateDraft("html");
        string created = json.Deserialize<string>(await HomeEval("testDesk.created('html').id"));
        await OpenFromShelf(created, true);
        await Until("editor.isActive && m4Desktop.state().count>=2", "edit new HTML");
        await ToolbarClick("home");
        await WaitForView(false, "back from new project");
        Close();
    }
}
