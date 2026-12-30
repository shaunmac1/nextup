// Next Up for Windows: a small window that stays on top of your DJ software. Drag a song onto a deck.
using System; using System.Collections; using System.Collections.Generic; using System.Diagnostics; using System.Drawing; using System.Drawing.Drawing2D;
using System.IO; using System.Net; using System.Reflection; using System.Runtime.InteropServices; using System.Text; using System.Threading; using System.Web.Script.Serialization; using System.Windows.Forms;
[assembly: AssemblyTitle("Next Up")] [assembly: AssemblyProduct("Next Up")] [assembly: AssemblyCompany("StockTap")] [assembly: AssemblyVersion("1.5.0.0")]
[ComImport, Guid("00021401-0000-0000-C000-000000000046")] class ShellLink { }
[ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("000214F9-0000-0000-C000-000000000046")] interface IShellLinkW {
  void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder f, int n, IntPtr d, uint fl); void GetIDList(out IntPtr p); void SetIDList(IntPtr p);
  void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string s);
  void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string s);
  void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string s);
  void GetHotkey(out short k); void SetHotkey(short k); void GetShowCmd(out int c); void SetShowCmd(int c);
  void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n, out int i); void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string s, int i);
  void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string s, uint r); void Resolve(IntPtr h, uint f); void SetPath([MarshalAs(UnmanagedType.LPWStr)] string s); }
class Song { public string K, A, T, Cam, Why, File, KeyQ = ""; public int Bpm; public string D = ""; public int Fit = -1; public bool Star, Req; }
static class Program {
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int id); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, uint f);
  [DllImport("user32.dll", CharSet = CharSet.Auto)] public static extern int RegisterWindowMessage(string s);
  [DllImport("user32.dll", CharSet = CharSet.Auto)] public static extern bool PostMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  public static int SHOW; public const string Port = "8787";
  public static string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Next Up");
  public const string Ver = "1.5.0";
  // each version gets its own folder, so setting up never has to overwrite a copy that's open or being scanned
  public static string AppDir = Path.Combine(Home, "app-" + Ver), AppExe = Path.Combine(AppDir, "Next Up.exe"), Dir;
  public static void Log(string t) { try { Directory.CreateDirectory(Home); File.AppendAllText(Path.Combine(Home, "window-log.txt"), DateTime.Now.ToString("s") + "  " + t + "\r\n"); } catch { } }
  // Puts everything we'd need to know in one file on the Desktop, so nobody has to go looking for a log
  public static void Report(string why) { Log(why); try { var b = new StringBuilder(); b.AppendLine("Next Up " + Ver + " - please send us this file and we'll sort it").AppendLine().AppendLine("What happened: " + why).AppendLine("Windows " + Environment.OSVersion.Version + (Environment.Is64BitOperatingSystem ? " 64-bit" : " 32-bit") + ", .NET " + Environment.Version).AppendLine("Opened from: " + Dir);
      foreach (Screen c in Screen.AllScreens) b.AppendLine("Screen: " + c.Bounds + (c.Primary ? " main" : "")); foreach (string f in new[] { "Next Up.exe", "nextup-engine.exe" }) { var x = new FileInfo(Path.Combine(AppDir, f)); b.AppendLine(f + ": " + (x.Exists ? x.Length + " bytes" : "missing")); }
      string l = Path.Combine(Home, "window-log.txt"); if (File.Exists(l)) { string[] n = File.ReadAllLines(l); b.AppendLine().AppendLine("Log:"); for (int k = Math.Max(0, n.Length - 60); k < n.Length; k++) b.AppendLine(n[k]); }
      File.WriteAllText(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Next Up problem.txt"), b.ToString()); } catch { } }
  static void Oops(Exception e) { Splash.Done(); Report("Problem: " + e); MessageBox.Show("Next Up couldn't open.\n\nThere's a file on your Desktop called \"Next Up problem\". Send us that and we'll sort it.\n\n" + e.Message, "Next Up " + Ver, MessageBoxButtons.OK, MessageBoxIcon.None, MessageBoxDefaultButton.Button1, MessageBoxOptions.DefaultDesktopOnly); }
  [STAThread] static void Main(string[] a) {
    try { SetProcessDPIAware(); } catch { }
    Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
    Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException); Application.ThreadException += delegate (object o, ThreadExceptionEventArgs t) { Log("Problem: " + t.Exception); };
    AppDomain.CurrentDomain.UnhandledException += delegate (object o, UnhandledExceptionEventArgs t) { Report("Problem: " + t.ExceptionObject); };
    try { Run(a.Length > 0 && a[0] == "--from-setup"); } catch (Exception e) { Oops(e); }
  }
  // Another copy may have been started "as administrator", and then Windows won't let us share these with it. Carry on without rather than fail.
  static Mutex Lock(string name, out bool mine) { try { return new Mutex(true, name, out mine); } catch (Exception e) { Log(name + ": " + e.Message); mine = true; return new Mutex(true); } }
  static EventWaitHandle Signal() { try { return new EventWaitHandle(false, EventResetMode.AutoReset, "NextUpDJAlive"); } catch (Exception e) { Log("Signal: " + e.Message); return new EventWaitHandle(false, EventResetMode.AutoReset); } }
  static bool Take(Mutex m, int ms) { try { return m.WaitOne(ms); } catch (AbandonedMutexException) { return true; } }
  static void ShowOpenOne() { try { AllowSetForegroundWindow(-1); } catch { } PostMessage((IntPtr)0xffff, SHOW, IntPtr.Zero, IntPtr.Zero); }
  // An old download opened by mistake must never put Next Up back to the older version
  static string Newer() { string best = null; Version top = new Version(Ver); try { foreach (string d in Directory.GetDirectories(Home, "app-*")) { Version v; if (!Version.TryParse(Path.GetFileName(d).Substring(4), out v) || v <= top) continue;
        string x = Path.Combine(d, "Next Up.exe"); if (File.Exists(x) && File.Exists(Path.Combine(d, "nextup-engine.exe"))) { top = v; best = x; } } } catch (Exception e) { Log("Newer: " + e.Message); } return best; }
  public static bool FromSetup;
  static void Run(bool fromSetup) {
    FromSetup = fromSetup;
    string me = Path.GetFullPath(Application.ExecutablePath); Dir = Path.GetDirectoryName(me); Log("Opened " + Ver + " from " + Dir + " on " + Environment.OSVersion.Version);
    SHOW = RegisterWindowMessage("NextUpShowWindow"); Alive = Signal();
    bool installed = string.Equals(me, Path.GetFullPath(AppExe), StringComparison.OrdinalIgnoreCase);
    if (!installed) {
      string newer = Newer(); if (newer != null) try { Log("A newer one is already set up, opening that: " + newer); Process.Start(new ProcessStartInfo(newer) { WorkingDirectory = Path.GetDirectoryName(newer), UseShellExecute = false }); return; } catch (Exception e) { Log("Newer wouldn't open: " + e.Message); }
      if (!File.Exists(Path.Combine(Dir, "nextup-engine.exe"))) { MessageBox.Show("Nearly there. Close this, right-click the zip you downloaded, choose Extract All, then open Next Up from the new folder.", "Next Up"); return; }
      Splash.Open("Setting up Next Up…", "This can take a minute the first time. No need to click again.");
      bool mine; using (var setup = Lock("NextUpDJSetup", out mine)) {
        if (!mine && !Take(setup, 0)) { Log("Already being set up, left it to finish"); Thread.Sleep(2500); return; }   // an impatient second click must never undo the first
        if (Ready(Dir) && Showing(null, 1500)) { Log("Already open, brought to the front"); ShowOpenOne(); return; }
        try { Install(Dir); using (Process p = Process.Start(new ProcessStartInfo(AppExe, "--from-setup") { WorkingDirectory = AppDir, UseShellExecute = false })) { if (Showing(p, 60000)) { Log("Set up and open"); return; } Report("The set-up copy didn't show a window"); try { p.Kill(); p.WaitForExit(3000); } catch { } } }
        catch (Exception e) { Report("Set-up: " + e); }
        Log("Running from the download folder instead"); }   // never leave the DJ with nothing on screen
    } else if (!fromSetup) Splash.Open("Opening Next Up…", "Just a moment");
    bool first; using (var m = Lock("NextUpDJWindow", out first)) {
      if (!first) { ShowOpenOne(); if (Showing(null, 2500)) { Log("Already open, brought to the front"); return; }
        // it may only be slow to start, so give a new one a full minute before calling it stuck
        while (Newest() < 60) { if (Showing(null, 1000)) { Log("It was still opening"); ShowOpenOne(); return; } if (Others().Count == 0) break; }
        Log("A stuck copy was closed"); foreach (Process p in Others()) Kill(p); Take(m, 4000); }
      Stop(); Application.Run(new Win()); GC.KeepAlive(m); }
  }
  // Old downloads, in Downloads and on the Desktop. A folder only counts if every single file in it is one of ours.
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHGetKnownFolderPath([MarshalAs(UnmanagedType.LPStruct)] Guid id, uint f, IntPtr t, out IntPtr path);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct FileOp { public IntPtr hwnd; public uint func; public string from, to; public ushort flags; public int aborted; public IntPtr map; public string title; }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHFileOperationW(ref FileOp o);
  static string Downloads() { try { IntPtr p; if (SHGetKnownFolderPath(new Guid("374DE290-123F-4565-9164-39C4925E467B"), 0, IntPtr.Zero, out p) == 0) { string s = Marshal.PtrToStringUni(p); Marshal.FreeCoTaskMem(p); return s; } } catch { } return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads"); }
  static bool Ours(string dir) { bool app = false; foreach (string f in Directory.GetFiles(dir, "*", SearchOption.AllDirectories)) { string n = Path.GetFileName(f).ToLowerInvariant(); if (n == "next up.exe" || n == "nextup.exe" || n == "nextup-engine.exe") app = true; else if (n != "read me first.txt" && n != "desktop.ini") return false; } return app; }
  public static List<string> OldCopies() { var r = new List<string>(); foreach (string at in new[] { Downloads(), Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory) }) try {
        foreach (string f in Directory.GetFileSystemEntries(at, "Next*Up*for*Windows*")) try { if (!System.Text.RegularExpressions.Regex.IsMatch(Path.GetFileName(f), @"^Next[ -]Up[ -]for[ -]Windows( ?\(\d+\)| - Copy)?(\.zip)?$", System.Text.RegularExpressions.RegexOptions.IgnoreCase)) continue;
            if (Directory.Exists(f) ? Ours(f) : f.EndsWith(".zip", StringComparison.OrdinalIgnoreCase)) r.Add(f); } catch { } } catch { } return r; }
  public static bool Bin(IntPtr owner, List<string> l) { if (IntPtr.Size != 8) return false; var o = new FileOp { hwnd = owner, func = 3, from = string.Join("\0", l.ToArray()) + "\0", flags = 0x4454 }; int e = SHFileOperationW(ref o); Log("Old copies to the Recycle Bin: " + l.Count + ", result " + e); return e == 0 && o.aborted == 0; }   // recycle bin, not deleted for good
  static bool Ready(string dir) { try { foreach (string f in new[] { "Next Up.exe", "nextup-engine.exe" }) { string from = f == "Next Up.exe" ? Application.ExecutablePath : Path.Combine(dir, f), to = Path.Combine(AppDir, f); if (!File.Exists(to) || new FileInfo(to).Length != new FileInfo(from).Length) return false; } return true; } catch { return false; } }
  static double Newest() { double s = 1e9; foreach (Process p in Others()) try { s = Math.Min(s, (DateTime.Now - p.StartTime).TotalSeconds); } catch { } return s; }
  static List<Process> Others() { int id = Process.GetCurrentProcess().Id; var r = new List<Process>(); foreach (Process p in Process.GetProcessesByName("Next Up")) if (p.Id != id) r.Add(p); return r; }
  static void Kill(Process p) { try { p.Kill(); p.WaitForExit(3000); } catch (Exception e) { Log("Couldn't close " + p.Id + ": " + e.Message); } }
  // the open window ticks this twice a second, so a frozen copy is easy to tell from a healthy one
  public static EventWaitHandle Alive;
  static bool Showing(Process p, int ms) { Alive.Reset(); for (int t = 0; t < ms; t += 250) { if (Alive.WaitOne(250)) return true; try { if (p != null && p.HasExited) return false; } catch { } } return false; }
  // Closes an older copy (1.3 ran in the background as NextUp.exe) and any leftover engine
  public static void Stop() { int id = Process.GetCurrentProcess().Id;
    foreach (string n in new[] { "NextUp", "nextup-engine" }) foreach (Process p in Process.GetProcessesByName(n)) try { if (p.Id != id) { p.Kill(); p.WaitForExit(3000); } } catch { } }
  static void Install(string dir) {
    foreach (Process p in Others()) Kill(p); Stop(); Directory.CreateDirectory(AppDir);
    foreach (string f in new[] { "nextup-engine.exe", "Next Up.exe" }) { string from = f == "Next Up.exe" ? Application.ExecutablePath : Path.Combine(dir, f), to = Path.Combine(AppDir, f); Exception last = null; if (Ready(dir)) break;   // already there: copying 160MB again only sets the antivirus off
      for (int i = 0; i < 12; i++) { last = null; try { File.Copy(from, to, true); File.SetAttributes(to, FileAttributes.Normal); break; } catch (Exception e) { last = e; if (File.Exists(to) && new FileInfo(to).Length == new FileInfo(from).Length) { last = null; break; } Thread.Sleep(500); } }
      if (last != null) throw last; }
    Shortcut(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory)); Shortcut(Environment.GetFolderPath(Environment.SpecialFolder.Programs));
    foreach (string old in new[] { "Next Up.exe", "nextup-engine.exe" }) try { File.Delete(Path.Combine(Home, old)); } catch { }   // 1.4.0 lived one folder up
    foreach (string d in Directory.GetDirectories(Home, "app-*")) if (!string.Equals(d, AppDir, StringComparison.OrdinalIgnoreCase)) try { Directory.Delete(d, true); } catch { }
  }
  static void Shortcut(string folder) {
    try { var l = (IShellLinkW)new ShellLink(); l.SetPath(AppExe); l.SetWorkingDirectory(AppDir); l.SetDescription("What to play next"); l.SetIconLocation(AppExe, 0);
      ((System.Runtime.InteropServices.ComTypes.IPersistFile)l).Save(Path.Combine(folder, "Next Up.lnk"), true); }
    catch (Exception e) { Log("Shortcut " + folder + ": " + e.Message); }
  }
}
// Something on screen from the very first second
class Splash : Form { static Splash one; static volatile bool done; static ManualResetEvent up = new ManualResetEvent(false);
  Splash(string t, string s) { float z; using (Graphics g = CreateGraphics()) z = Math.Max(1f, g.DpiX / 96f); FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; TopMost = true; StartPosition = FormStartPosition.CenterScreen; BackColor = Win.Accent; Size = new Size((int)(400 * z), (int)(104 * z)); Text = "Opening";
    Controls.Add(new Label { Text = s, Dock = DockStyle.Fill, ForeColor = Color.White, Font = new Font("Segoe UI", 9.5f), TextAlign = ContentAlignment.TopCenter }); Controls.Add(new Label { Text = t, Dock = DockStyle.Top, Height = (int)(60 * z), ForeColor = Color.White, Font = new Font("Segoe UI", 15f, FontStyle.Bold), TextAlign = ContentAlignment.MiddleCenter }); }
  protected override bool ShowWithoutActivation { get { return true; } }
  public static void Open(string t, string s) { var th = new Thread(delegate () { try { one = new Splash(t, s); one.Shown += delegate { up.Set(); if (done) one.Close(); }; Application.Run(one); } catch (Exception e) { Program.Log("Splash: " + e.Message); up.Set(); } }) { IsBackground = true }; th.SetApartmentState(ApartmentState.STA); th.Start(); up.WaitOne(3000); }
  public static void Done() { done = true; try { if (one != null && one.IsHandleCreated) one.BeginInvoke((MethodInvoker)delegate { one.Close(); }); } catch { } } }
class Flat : Label { public bool On; public Flat(string t) { Text = t; AutoSize = false; TextAlign = ContentAlignment.MiddleCenter; Cursor = Cursors.Hand; ForeColor = Win.Soft; }
  protected override void OnPaint(PaintEventArgs e) { e.Graphics.Clear(On ? Win.Accent : Win.Panel2); TextRenderer.DrawText(e.Graphics, Text, Font, ClientRectangle, On ? Color.White : Win.Soft, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis); } }
class Rows : Control { public Rows() { SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw | ControlStyles.Selectable, true); } }
class Win : Form {
  public static Color Bg = Color.FromArgb(18, 16, 24), Panel = Color.FromArgb(30, 27, 38), Panel2 = Color.FromArgb(44, 40, 55), Ink = Color.FromArgb(244, 241, 248), Soft = Color.FromArgb(168, 160, 184), Accent = Color.FromArgb(214, 40, 110), Go = Color.FromArgb(92, 214, 140), Gold = Color.FromArgb(255, 200, 90), Bad = Color.FromArgb(255, 120, 120);
  float S = 1; int RowH, Off; List<Song> L = new List<Song>(); Rows list; Label now, foot; TextBox q; Flat down, keep, up, gems, pin, crateBtn; string crate = ""; Panel head, bar; ToolTip tip = new ToolTip();
  string dir = "keep", query = "", flash = ""; bool hidden, stop, wantTop = true; DateTime lastFront = DateTime.MinValue; Process engine; Point press; int pressRow = -1, hover = -1; volatile bool dirty = true; DateTime flashTill = DateTime.MinValue; System.Windows.Forms.Timer ft;
  string Cfg { get { return Path.Combine(Program.Home, "window.txt"); } }
  int Z(float v) { return (int)Math.Round(v * S); }
  public Win() {
    using (Graphics g = CreateGraphics()) S = Math.Max(1f, g.DpiX / 96f);
    Text = "Next Up"; try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
    AutoScaleMode = AutoScaleMode.None; BackColor = Bg; ForeColor = Ink; Font = new Font("Segoe UI", 9f); MinimumSize = new Size(Z(230), Z(170)); StartPosition = FormStartPosition.Manual; TopMost = true; MaximizeBox = false; KeyPreview = true;
    RowH = Z(42); Rectangle wa = Screen.PrimaryScreen.WorkingArea; Bounds = new Rectangle(wa.Right - Z(330), wa.Top + Z(20), Z(320), Z(380)); LoadCfg();
    head = new Panel { Dock = DockStyle.Top, Height = Z(26), BackColor = Bg };
    now = new Label { Dock = DockStyle.Fill, Text = "Starting…", ForeColor = Soft, TextAlign = ContentAlignment.MiddleLeft, AutoEllipsis = true, Padding = new Padding(Z(6), 0, 0, 0) };
    pin = new Flat("On top") { Dock = DockStyle.Right, Width = Z(52), On = wantTop }; pin.Click += delegate { pin.On = !pin.On; TopMost = pin.On; pin.Invalidate(); SaveCfg(); };
    head.Controls.Add(now); head.Controls.Add(pin);
    bar = new Panel { Dock = DockStyle.Top, Height = Z(26), BackColor = Bg };
    q = new TextBox { BorderStyle = BorderStyle.FixedSingle, BackColor = Panel, ForeColor = Ink }; q.TextChanged += delegate { query = q.Text.Trim(); Off = 0; dirty = true; };
    down = Dir("Calm", "down"); keep = Dir("Hold", "keep"); up = Dir("Lift", "up"); keep.On = true;
    gems = new Flat("Gems"); gems.Click += delegate { hidden = !hidden; gems.On = hidden; gems.Invalidate(); Off = 0; dirty = true; };
    tip.SetToolTip(q, "Search your library"); tip.SetToolTip(down, "Bring the energy down"); tip.SetToolTip(keep, "Keep the energy where it is"); tip.SetToolTip(up, "Lift the energy"); tip.SetToolTip(gems, "Good songs you own but hardly ever play"); tip.SetToolTip(pin, "Stay in front of your DJ software");
    bar.Controls.AddRange(new Control[] { q, down, keep, up, gems }); bar.Resize += delegate { LayBar(); };
    crateBtn = new Flat("") { Dock = DockStyle.Top, Height = Z(21) }; crateBtn.Click += delegate { PickCrate(); }; tip.SetToolTip(crateBtn, "Pick one of your crates, or use all your music"); try { crate = File.ReadAllText(Path.Combine(Program.Home, "crate.txt")).Trim(); } catch { } NameCrate();
    foot = new Label { Dock = DockStyle.Bottom, Height = Z(18), ForeColor = Soft, Font = new Font("Segoe UI", 7.5f), TextAlign = ContentAlignment.MiddleCenter, AutoEllipsis = true, Text = Hint };
    list = new Rows { Dock = DockStyle.Fill, BackColor = Bg, Font = Font }; list.Paint += Draw; list.MouseDown += Down; list.MouseMove += Move_; list.MouseUp += Up_; list.MouseLeave += delegate { hover = -1; list.Invalidate(); };
    MouseWheel += Wheel; list.MouseWheel += Wheel; list.Resize += delegate { Clamp(); };
    Controls.Add(list); Controls.Add(foot); Controls.Add(crateBtn); Controls.Add(bar); Controls.Add(head); LayBar();
    ft = new System.Windows.Forms.Timer { Interval = 500 }; ft.Tick += delegate { if (Visible) try { Program.Alive.Set(); } catch { } if (flash != "" && DateTime.Now > flashTill) { flash = ""; foot.Text = Hint; foot.ForeColor = Soft; } }; ft.Start();
    ResizeEnd += delegate { SaveCfg(); };
    FormClosing += delegate { stop = true; SaveCfg(); try { if (engine != null && !engine.HasExited) engine.Kill(); } catch { } };
    Shown += delegate { Program.Log("Window on screen at " + Bounds); Front(); Splash.Done(); try { Program.Alive.Set(); } catch { }
      new Thread(delegate () { StartEngine(); Loop(); }) { IsBackground = true }.Start(); if (Program.FromSetup) Tidy(); };
  }
  // Once it's set up the downloads aren't needed, and opening the wrong one is how people end up on an old version
  void Tidy() { var t = new System.Windows.Forms.Timer { Interval = 5000 }; t.Tick += delegate { t.Dispose(); List<string> l = Program.OldCopies(); Program.Log("Old copies found: " + l.Count); if (l.Count == 0) return;
      if (MessageBox.Show(this, "Next Up " + Program.Ver + " is ready. From now on, just use the Next Up icon on your desktop.\n\nYou don't need the downloads any more. Move " + (l.Count == 1 ? "it" : "all " + l.Count) + " to the Recycle Bin?\n\n" + string.Join("\n", l.ConvertAll(x => Path.GetFileName(x)).ToArray()), "Next Up", MessageBoxButtons.YesNo) != DialogResult.Yes) return;
      Flash(Program.Bin(Handle, l) ? "Old copies moved to the Recycle Bin" : "Couldn't move them all, you can delete them yourself", Go); }; t.Start(); }
  // comes up in front even if "On top" was switched off last time, so it can't open hidden behind the DJ software
  void Front() { Rectangle wa = Screen.FromControl(this).WorkingArea; if (Rectangle.Intersect(wa, Bounds).Height < Z(120) || Rectangle.Intersect(wa, Bounds).Width < Z(120)) { wa = Screen.PrimaryScreen.WorkingArea; Bounds = new Rectangle(wa.Right - Z(330), wa.Top + Z(20), Z(320), Z(380)); }
    if (!Visible) Show(); if (!TopMost) TopMost = true; try { Program.SetWindowPos(Handle, (IntPtr)(-1), 0, 0, 0, 0, 0x43); Program.SetForegroundWindow(Handle); } catch { } if (!pin.On) { var t = new System.Windows.Forms.Timer { Interval = 4000 }; t.Tick += delegate { t.Dispose(); if (!pin.On) TopMost = false; }; t.Start(); } }
  string Hint = "Drag a song onto a deck  ·  star = shortlist  ·  X = hide"; int total;
  Flat Dir(string t, string d) { var f = new Flat(t); f.Click += delegate { dir = d; down.On = d == "down"; keep.On = d == "keep"; up.On = d == "up"; bar.Invalidate(true); Off = 0; dirty = true; }; return f; }
  void LayBar() { int w = bar.ClientSize.Width, b = Z(42), x = w - 4 * (b + Z(2)); if (q == null || gems == null) return; q.SetBounds(Z(4), Z(1), Math.Max(Z(40), x - Z(8)), Z(22)); foreach (Flat f in new[] { down, keep, up, gems }) { f.SetBounds(x, Z(1), b, Z(22)); x += b + Z(2); } }
  static string Folders() { string v = ""; try { using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey("Software\\VirtualDJ")) if (k != null) v = (k.GetValue("HomeFolder") ?? "").ToString(); } catch { }
    return new JavaScriptSerializer().Serialize(new Dictionary<string, string> { { "Personal", Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments) }, { "My Music", Environment.GetFolderPath(Environment.SpecialFolder.MyMusic) }, { "HomeFolder", v } }); }
  void StartEngine() { try { var i = new ProcessStartInfo(Path.Combine(Program.Dir, "nextup-engine.exe")) { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Program.Dir };
      i.EnvironmentVariables["NEXTUP_NO_OPEN"] = "1"; i.EnvironmentVariables["NEXTUP_PARENT"] = Process.GetCurrentProcess().Id.ToString(); i.EnvironmentVariables["NEXTUP_DATA"] = Path.Combine(Program.Home, "data"); i.EnvironmentVariables["NEXTUP_FOLDERS"] = Folders(); engine = Process.Start(i); }
    catch (Exception e) { Program.Report("Engine: " + e); Ui(delegate { now.Text = "Couldn't start: " + e.Message; now.ForeColor = Bad; }); } }
  static string Get(string u) { var r = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + Program.Port + u); r.Proxy = null; r.Timeout = 8000; using (var s = new StreamReader(r.GetResponse().GetResponseStream(), Encoding.UTF8)) return s.ReadToEnd(); }
  static string Str(IDictionary<string, object> d, string k) { object v; return d != null && d.TryGetValue(k, out v) && v != null ? v.ToString() : ""; }
  static int Int(IDictionary<string, object> d, string k) { double x; return double.TryParse(Str(d, k), out x) ? (int)Math.Round(x) : 0; }
  void Loop() { string last = ""; int fails = 0; DateTime next = DateTime.MinValue;
    while (!stop) { if (!dirty && DateTime.Now < next) { Thread.Sleep(80); continue; } dirty = false; next = DateTime.Now.AddSeconds(2);
      try { string s = Get("/win?n=20&dir=" + dir + "&tab=" + (hidden ? "discover" : "proven") + "&q=" + Uri.EscapeDataString(query) + "&crate=" + Uri.EscapeDataString(crate)); fails = 0; if (s == last) continue; last = s;
        if (s.StartsWith("<")) { Ui(delegate { now.Text = "Looking for Virtual DJ, Serato or Traktor… open it and play a track"; }); continue; }
        var d = (IDictionary<string, object>)new JavaScriptSerializer { MaxJsonLength = 9999999 }.DeserializeObject(s); object o; var n = d.TryGetValue("now", out o) ? o as IDictionary<string, object> : null; var r = new List<Song>();
        foreach (object x in (IEnumerable)(d[n != null ? "next" : "found"])) { var t = (IDictionary<string, object>)x; var g = new Song { K = Str(t, "k"), A = Str(t, "a"), T = Str(t, "t"), Cam = Str(t, "cam"), Bpm = Int(t, "bpm"), Why = Str(t, "why"), KeyQ = Str(t, "keyq"), File = Str(t, "file").Replace('/', '\\'), Star = Str(t, "prep") == "True", Req = Str(t, "req") == "True" };
          if (n != null) { g.Fit = Str(t, "compat") == "" ? -1 : Int(t, "compat"); string db = Str(t, "dbpm"); if (db != "") g.D = (Int(t, "dbpm") > 0 ? "+" : "") + db; } r.Add(g); }
        string head = n == null ? Int(d, "songs") + " songs found. Play a track to start" : "Now: " + Str(n, "t") + (Int(n, "bpm") > 0 ? "  " + Int(n, "bpm") : "") + (Str(n, "cam") != "" ? "  " + Str(n, "cam") : "");
        int songs = Int(d, "songs"); Ui(delegate { if (songs != total && songs > 0) { total = songs; Hint = "Drag onto a deck  ·  " + songs.ToString("N0") + " songs ready"; if (flash == "") foot.Text = Hint; } L = r; now.Text = head; tip.SetToolTip(now, n == null ? head : Str(n, "t") + " - " + Str(n, "a")); now.ForeColor = n == null ? Soft : Go; Clamp(); }); }
      catch (Exception) { last = ""; if (++fails == 12) Ui(delegate { now.Text = "Restarting…"; try { if (engine == null || engine.HasExited) StartEngine(); } catch { } fails = 0; }); } } }
  void Ui(MethodInvoker f) { try { if (!stop && IsHandleCreated) BeginInvoke(f); } catch { } }
  void Flash(string t, Color c) { flash = t; flashTill = DateTime.Now.AddSeconds(4); foot.Text = t; foot.ForeColor = c; }
  void Clamp() { int max = Math.Max(0, L.Count * RowH - list.ClientSize.Height); Off = Math.Max(0, Math.Min(Off, max)); list.Invalidate(); }
  void Wheel(object s, MouseEventArgs e) { Off -= Math.Sign(e.Delta) * RowH * 2; Clamp(); }
  int RowAt(int y) { int i = (y + Off) / RowH; return i >= 0 && i < L.Count ? i : -1; }
  void Draw(object s, PaintEventArgs e) { Graphics g = e.Graphics; int w = list.ClientSize.Width; var one = TextFormatFlags.NoPrefix | TextFormatFlags.EndEllipsis | TextFormatFlags.SingleLine | TextFormatFlags.VerticalCenter;
    if (L.Count == 0) { TextRenderer.DrawText(g, query != "" ? "Nothing in your library matches that" : "Your next songs show here", Font, list.ClientRectangle, Soft, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.WordBreak); return; }
    using (var bold = new Font("Segoe UI", 9.5f, FontStyle.Bold)) using (var small = new Font("Segoe UI", 8f)) for (int i = Off / RowH; i < L.Count; i++) { int y = i * RowH - Off; if (y > list.ClientSize.Height) break; Song x = L[i];
      using (var b = new SolidBrush(i == hover ? Panel2 : Panel)) g.FillRectangle(b, Z(3), y + 1, w - Z(6), RowH - 2);
      using (var b = new SolidBrush(x.Fit > 0 ? Go : x.Fit == 0 ? Bad : Panel2)) g.FillRectangle(b, Z(3), y + 1, Z(3), RowH - 2);
      int bw = Z(24), rx = w - Z(6) - 2 * bw, ix = rx - Z(64);
      TextRenderer.DrawText(g, (x.Req ? "ASKED: " : "") + x.T, bold, new Rectangle(Z(9), y + Z(2), ix - Z(10), Z(20)), x.File == "" ? Soft : x.Req ? Gold : Ink, one);
      TextRenderer.DrawText(g, x.A, small, new Rectangle(Z(9), y + Z(21), ix - Z(10), Z(17)), Soft, one);
      TextRenderer.DrawText(g, x.Bpm > 0 ? x.Bpm + (x.D != "" && x.D != "0" ? " (" + x.D + ")" : "") : "-", small, new Rectangle(ix, y + Z(2), Z(64), Z(20)), Ink, one | TextFormatFlags.Right);
      TextRenderer.DrawText(g, x.Cam + (x.KeyQ != "" ? " ?" : ""), small, new Rectangle(ix, y + Z(21), Z(64), Z(17)), x.KeyQ != "" ? Gold : x.Fit > 0 ? Go : Soft, one | TextFormatFlags.Right);
      Star(g, rx + bw / 2f, y + RowH / 2f, x.Star);
      using (var p = new Pen(Soft, Z(2))) { float cx = rx + bw * 1.5f, cy = y + RowH / 2f, r = Z(4); g.SmoothingMode = SmoothingMode.AntiAlias; g.DrawLine(p, cx - r, cy - r, cx + r, cy + r); g.DrawLine(p, cx - r, cy + r, cx + r, cy - r); g.SmoothingMode = SmoothingMode.Default; } } }
  void Star(Graphics g, float cx, float cy, bool on) { var p = new PointF[10]; for (int i = 0; i < 10; i++) { double a = Math.PI * i / 5 - Math.PI / 2, r = Z(8) * (i % 2 == 0 ? 1 : .45); p[i] = new PointF(cx + (float)(r * Math.Cos(a)), cy + (float)(r * Math.Sin(a))); }
    g.SmoothingMode = SmoothingMode.AntiAlias; if (on) using (var b = new SolidBrush(Gold)) g.FillPolygon(b, p); else using (var n = new Pen(Soft, Z(1.4f))) g.DrawPolygon(n, p); g.SmoothingMode = SmoothingMode.Default; }
  void NameCrate() { crateBtn.Text = crate == "" ? "All my music  \u25BE" : crate.Substring(crate.LastIndexOf('/') + 1) + "  \u25BE"; crateBtn.On = crate != ""; crateBtn.Invalidate(); }
  void SetCrate(string id) { crate = id; NameCrate(); Off = 0; dirty = true; try { File.WriteAllText(Path.Combine(Program.Home, "crate.txt"), id); } catch { } }
  void PickCrate() { ThreadPool.QueueUserWorkItem(delegate { string s = "{}"; try { s = Get("/crates"); } catch { } Ui(delegate { var m = new ContextMenuStrip(); m.Items.Add("All my music", null, delegate { SetCrate(""); }); m.Items.Add(new ToolStripSeparator()); int n = 0; var subs = new Dictionary<string, ToolStripMenuItem>(); object o;
        try { var d = (IDictionary<string, object>)new JavaScriptSerializer { MaxJsonLength = 9999999 }.DeserializeObject(s); if (d.TryGetValue("crates", out o)) foreach (object x in (IEnumerable)o) { var c = (IDictionary<string, object>)x; n++; string id = Str(c, "id"), g = Str(c, "group"); int all = Int(c, "n"), own = Int(c, "own");
            var it = new ToolStripMenuItem((Str(c, "name") + "   (" + (own == all ? all + "" : "you own " + own + " of " + all) + ")").Replace("&", "&&"), null, delegate { SetCrate(id); }) { Checked = id == crate };
            if (g == "") m.Items.Add(it); else { ToolStripMenuItem h; if (!subs.TryGetValue(g, out h)) { h = new ToolStripMenuItem(g.Replace("&", "&&")); subs[g] = h; m.Items.Add(h); } h.DropDownItems.Add(it); } } } catch (Exception e) { Program.Log("Crates: " + e.Message); }
        if (n == 0) m.Items.Add(new ToolStripMenuItem("No crates found yet. Make a list in Virtual DJ and it shows here") { Enabled = false }); m.Show(crateBtn, new Point(0, crateBtn.Height)); }); }); }
  void Send(string u) { ThreadPool.QueueUserWorkItem(delegate { try { Get(u); } catch { Ui(delegate { Flash("That didn't save, try again", Bad); }); } dirty = true; }); }
  void Act(string a, Song s) { Send("/" + a + "?k=" + Uri.EscapeDataString(s.K));
    if (a == "prep") { s.Star = !s.Star; Flash(s.Star ? "Added to your “Next Up - Shortlist” list" : "Taken off your shortlist", Gold); } else { L.Remove(s); Flash(a == "ban" ? "Won't suggest that again" : "Hidden for tonight", Soft); } Clamp(); }
  void Down(object o, MouseEventArgs e) { list.Focus(); int i = RowAt(e.Y); pressRow = -1; if (i < 0) return; Song s = L[i];
    if (e.Button == MouseButtons.Right) { var m = new ContextMenuStrip(); m.Items.Add("I'm playing this one (practice, or another player)", null, delegate { Off = 0; Send("/playing?k=" + Uri.EscapeDataString(s.K)); }); m.Items.Add(s.Star ? "Take off shortlist" : "Add to shortlist", null, delegate { Act("prep", s); }); m.Items.Add("Copy name (paste into your DJ search)", null, delegate { try { Clipboard.SetText(s.A + " " + s.T); Flash("Copied. Paste it into your DJ software's search", Go); } catch { } });
      if (s.File != "") m.Items.Add("Show file in folder", null, delegate { try { Process.Start("explorer.exe", "/select,\"" + s.File + "\""); } catch { } }); m.Items.Add("Hide for tonight", null, delegate { Act("skip", s); }); m.Items.Add("Never suggest again", null, delegate { Act("ban", s); }); m.Show(list, e.Location); return; }
    int bw = Z(24), rx = list.ClientSize.Width - Z(6) - 2 * bw; if (e.X >= rx + bw) { Act("skip", s); return; } if (e.X >= rx) { Act("prep", s); return; }
    press = e.Location; pressRow = i; }
  void Move_(object o, MouseEventArgs e) { int i = RowAt(e.Y); if (i != hover) { hover = i; tip.SetToolTip(list, i >= 0 ? L[i].T + " - " + L[i].A + (L[i].Why != "" ? "\n" + L[i].Why : "") : ""); list.Invalidate(); }
    if (e.Button != MouseButtons.Left || pressRow < 0 || pressRow >= L.Count) return; Size d = SystemInformation.DragSize; if (Math.Abs(e.X - press.X) < d.Width && Math.Abs(e.Y - press.Y) < d.Height) return;
    Song s = L[pressRow]; pressRow = -1;
    if (s.File == "") { Flash("Online song: press the star, then drag it from \u201CNext Up - Shortlist\u201D in Virtual DJ", Gold); return; } if (!File.Exists(s.File)) { Flash("Can't find that file. Is your music drive plugged in?", Bad); return; }
    var data = new DataObject(); data.SetData(DataFormats.FileDrop, new[] { s.File }); var r = list.DoDragDrop(data, DragDropEffects.Copy | DragDropEffects.Link | DragDropEffects.Move & 0); if (r != DragDropEffects.None) Flash("Sent: " + s.T, Go); }
  void Up_(object o, MouseEventArgs e) { if (pressRow >= 0 && pressRow < L.Count) Flash("Drag it onto a deck to load it", Soft); pressRow = -1; }
  void LoadCfg() { try { string[] v = File.ReadAllText(Cfg).Split(new[] { ',' }); var r = new Rectangle(int.Parse(v[0]), int.Parse(v[1]), int.Parse(v[2]), int.Parse(v[3])); foreach (Screen s in Screen.AllScreens) if (s.WorkingArea.IntersectsWith(new Rectangle(r.X + 20, r.Y, 60, 20))) { Bounds = r; break; } wantTop = v[4] == "1"; } catch { } }
  void SaveCfg() { try { Rectangle r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds; File.WriteAllText(Cfg, r.X + "," + r.Y + "," + r.Width + "," + r.Height + "," + (pin == null || pin.On ? 1 : 0)); } catch { } }
  protected override void WndProc(ref Message m) { if (Program.SHOW != 0 && m.Msg == Program.SHOW) { if ((DateTime.Now - lastFront).TotalSeconds > 1.5) { lastFront = DateTime.Now; BeginInvoke((MethodInvoker)delegate { if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; Front(); }); } } base.WndProc(ref m); }
}
