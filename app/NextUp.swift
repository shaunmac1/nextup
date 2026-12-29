// Next Up for Mac: a small window that stays on top of your DJ software. Drag a song onto a deck.
import Cocoa

let PORT = "8797"
let ENV = ProcessInfo.processInfo.environment
let HOME = ENV["HOME"] ?? NSHomeDirectory()
let bg = rgb(18,16,24), row1 = rgb(30,27,38), panel2 = rgb(44,40,55), ink = rgb(244,241,248), soft = rgb(168,160,184), accent = rgb(214,40,110), go = rgb(92,214,140), gold = rgb(255,200,90), bad = rgb(255,120,120)
func rgb(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat) -> NSColor { NSColor(srgbRed: r/255, green: g/255, blue: b/255, alpha: 1) }
let HINT = "Drag a song onto a deck  ·  star = shortlist  ·  X = hide"

struct Song { var k = "", a = "", t = "", cam = "", why = "", file = "", d = ""; var bpm = 0, fit = -1, star = false, req = false }

func text(_ s: String, _ r: NSRect, _ size: CGFloat, _ c: NSColor, bold: Bool = false, right: Bool = false, center: Bool = false) {
    let p = NSMutableParagraphStyle(); p.lineBreakMode = .byTruncatingTail; p.alignment = center ? .center : right ? .right : .left
    (s as NSString).draw(with: r, options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine], attributes: [.font: bold ? NSFont.boldSystemFont(ofSize: size) : NSFont.systemFont(ofSize: size), .foregroundColor: c, .paragraphStyle: p])
}

class Flat: NSView {
    var title: String, act: () -> Void = {}
    var on = false { didSet { needsDisplay = true } }
    init(_ t: String, _ tip: String) { title = t; super.init(frame: .zero); toolTip = tip; setAccessibilityElement(true); setAccessibilityRole(.button); setAccessibilityLabel(t) }
    required init?(coder: NSCoder) { fatalError() }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override func draw(_ r: NSRect) { (on ? accent : panel2).setFill(); NSBezierPath(roundedRect: bounds, xRadius: 4, yRadius: 4).fill(); text(title, NSRect(x: 0, y: (bounds.height - 14) / 2, width: bounds.width, height: 15), 11, on ? .white : soft, center: true) }
    override func mouseUp(with e: NSEvent) { if bounds.contains(convert(e.locationInWindow, from: nil)) { act() } }
    override func accessibilityPerformPress() -> Bool { act(); return true }
}

class List: NSView, NSDraggingSource {
    var songs: [Song] = [] { didSet { layoutRows() } }
    var empty = "Your next songs show here", hover = -1, pressRow = -1, press = NSPoint.zero, area: NSTrackingArea?
    var act: (String, Int) -> Void = { _, _ in }, say: (String, NSColor) -> Void = { _, _ in }, dragging = ""
    let H: CGFloat = 42
    override var isFlipped: Bool { true }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override var mouseDownCanMoveWindow: Bool { false }
    func layoutRows() { let v = enclosingScrollView?.contentView.bounds.size ?? .zero; setFrameSize(NSSize(width: v.width, height: max(v.height, CGFloat(songs.count) * H))); needsDisplay = true }
    override func updateTrackingAreas() { if let a = area { removeTrackingArea(a) }; area = NSTrackingArea(rect: .zero, options: [.mouseMoved, .mouseEnteredAndExited, .activeAlways, .inVisibleRect], owner: self); addTrackingArea(area!) }
    func row(_ y: CGFloat) -> Int { let i = Int(y / H); return y >= 0 && i < songs.count ? i : -1 }
    override func draw(_ r: NSRect) {
        bg.setFill(); r.fill(); let w = bounds.width
        if songs.isEmpty { text(empty, NSRect(x: 10, y: 30, width: w - 20, height: 60), 12, soft, center: true); return }
        for (i, x) in songs.enumerated() { let y = CGFloat(i) * H; if y > r.maxY || y + H < r.minY { continue }
            (i == hover ? panel2 : row1).setFill(); NSRect(x: 3, y: y + 1, width: w - 6, height: H - 2).fill()
            (x.fit > 0 ? go : x.fit == 0 ? bad : panel2).setFill(); NSRect(x: 3, y: y + 1, width: 3, height: H - 2).fill()
            let rx = w - 54, ix = rx - 56
            text((x.req ? "ASKED: " : "") + x.t, NSRect(x: 11, y: y + 4, width: ix - 12, height: 17), 12.5, x.file.isEmpty ? soft : x.req ? gold : ink, bold: true)
            text(x.a, NSRect(x: 11, y: y + 22, width: ix - 12, height: 15), 11, soft)
            text(x.bpm > 0 ? "\(x.bpm)" + (x.d.isEmpty || x.d == "0" ? "" : " (\(x.d))") : "-", NSRect(x: ix, y: y + 5, width: 54, height: 15), 11, ink, right: true)
            text(x.cam, NSRect(x: ix, y: y + 22, width: 54, height: 15), 11, x.fit > 0 ? go : soft, right: true)
            let c = NSPoint(x: rx + 12, y: y + H / 2), s = NSBezierPath(); for j in 0..<10 { let a = CGFloat.pi * CGFloat(j) / 5 - .pi / 2, q: CGFloat = j % 2 == 0 ? 8 : 3.6, p = NSPoint(x: c.x + q * cos(a), y: c.y + q * sin(a)); j == 0 ? s.move(to: p) : s.line(to: p) }; s.close()
            if x.star { gold.setFill(); s.fill() } else { soft.setStroke(); s.lineWidth = 1.3; s.stroke() }
            let z = NSBezierPath(), m = NSPoint(x: rx + 37, y: y + H / 2); z.move(to: NSPoint(x: m.x - 4, y: m.y - 4)); z.line(to: NSPoint(x: m.x + 4, y: m.y + 4)); z.move(to: NSPoint(x: m.x - 4, y: m.y + 4)); z.line(to: NSPoint(x: m.x + 4, y: m.y - 4)); z.lineWidth = 2; soft.setStroke(); z.stroke() } }
    override func mouseMoved(with e: NSEvent) { let i = row(convert(e.locationInWindow, from: nil).y); if i != hover { hover = i; toolTip = i < 0 ? nil : "\(songs[i].t) - \(songs[i].a)\n\(songs[i].why)"; needsDisplay = true } }
    override func mouseExited(with e: NSEvent) { hover = -1; needsDisplay = true }
    override func mouseDown(with e: NSEvent) { let p = convert(e.locationInWindow, from: nil), i = row(p.y); pressRow = -1; if i < 0 { return }
        if e.modifierFlags.contains(.control) { rightMouseDown(with: e); return }
        if p.x >= bounds.width - 29 { act("skip", i); return }; if p.x >= bounds.width - 54 { act("prep", i); return }; press = p; pressRow = i }
    override func mouseUp(with e: NSEvent) { if pressRow >= 0 { say("Drag it onto a deck to load it", soft) }; pressRow = -1 }
    override func mouseDragged(with e: NSEvent) { let p = convert(e.locationInWindow, from: nil); guard pressRow >= 0, pressRow < songs.count, hypot(p.x - press.x, p.y - press.y) > 4 else { return }
        let s = songs[pressRow]; pressRow = -1
        if s.file.isEmpty { say("Streaming song: right-click, Copy name, then search it", gold); return }
        if !FileManager.default.fileExists(atPath: s.file) { say("Can't find that file. Is your music drive plugged in?", bad); return }
        let img = NSImage(size: NSSize(width: 210, height: 26)); img.lockFocus(); accent.setFill(); NSBezierPath(roundedRect: NSRect(x: 0, y: 0, width: 210, height: 26), xRadius: 6, yRadius: 6).fill(); text(s.t, NSRect(x: 8, y: 5, width: 194, height: 16), 12, .white, bold: true); img.unlockFocus()
        let it = NSDraggingItem(pasteboardWriter: URL(fileURLWithPath: s.file) as NSURL); it.setDraggingFrame(NSRect(x: p.x - 20, y: p.y - 13, width: 210, height: 26), contents: img); dragging = s.t
        // Virtual DJ for Mac only reads the older list-of-files kind, so put that on the drag as well
        let session = beginDraggingSession(with: [it], event: e, source: self), names = NSPasteboard.PasteboardType("NSFilenamesPboardType")
        session.draggingPasteboard.addTypes([names], owner: nil); session.draggingPasteboard.setPropertyList([s.file], forType: names)
        if ENV["NEXTUP_DEBUG"] != nil { NSLog("drag %@ %@", "\(session.draggingPasteboard.types ?? [])", "\(String(describing: session.draggingPasteboard.propertyList(forType: names)))") } }
    func draggingSession(_ s: NSDraggingSession, sourceOperationMaskFor c: NSDraggingContext) -> NSDragOperation { c == .outsideApplication ? [.copy, .link, .generic, .private] : [] }
    func draggingSession(_ s: NSDraggingSession, endedAt p: NSPoint, operation o: NSDragOperation) { if !o.isEmpty { say("Sent: " + dragging, go) } }
    override func rightMouseDown(with e: NSEvent) { let i = row(convert(e.locationInWindow, from: nil).y); if i < 0 { return }; let s = songs[i], m = NSMenu()
        func add(_ t: String, _ f: @escaping () -> Void) { let x = Item(t, f); m.addItem(x) }
        add(s.star ? "Take off shortlist" : "Add to shortlist") { self.act("prep", i) }
        add("Copy name (paste into your DJ search)") { NSPasteboard.general.clearContents(); NSPasteboard.general.setString(s.a + " " + s.t, forType: .string); self.say("Copied. Paste it into your DJ software's search", go) }
        if !s.file.isEmpty { add("Show in Finder") { NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: s.file)]) } }
        add("Hide for tonight") { self.act("skip", i) }; add("Never suggest again") { self.act("ban", i) }; NSMenu.popUpContextMenu(m, with: e, for: self) }
}
class Item: NSMenuItem { let f: () -> Void; init(_ t: String, _ f: @escaping () -> Void) { self.f = f; super.init(title: t, action: #selector(run), keyEquivalent: ""); target = self }; required init(coder: NSCoder) { fatalError() }; @objc func run() { f() } }

class Root: NSView { var lay: () -> Void = {}; override func resizeSubviews(withOldSize o: NSSize) { lay() }; override func draw(_ r: NSRect) { bg.setFill(); r.fill() } }

class App: NSObject, NSApplicationDelegate, NSTextFieldDelegate {
    var win: NSPanel!, root = Root(), engine: Process?, list = List(), scroll = NSScrollView(), now = NSTextField(labelWithString: "Starting…"), foot = NSTextField(labelWithString: HINT), q = NSTextField()
    var dir = "keep", hidden = false, last = "", fails = 0, busy = false, again = false, flash = Date.distantPast, dirs: [(Flat, String)] = [], gems: Flat!, pin: Flat!
    let ses: URLSession = { let c = URLSessionConfiguration.ephemeral; c.timeoutIntervalForRequest = 8; c.connectionProxyDictionary = [:]; return URLSession(configuration: c) }()
    func applicationDidFinishLaunching(_ n: Notification) { menu(); start()
        let s = (NSScreen.main ?? NSScreen.screens[0]).visibleFrame
        win = NSPanel(contentRect: NSRect(x: s.maxX - 330, y: s.maxY - 400, width: 320, height: 370), styleMask: [.titled, .closable, .miniaturizable, .resizable, .nonactivatingPanel], backing: .buffered, defer: false)
        win.title = "Next Up"; win.hidesOnDeactivate = false; win.isFloatingPanel = true; win.becomesKeyOnlyIfNeeded = true; win.appearance = NSAppearance(named: .darkAqua); win.minSize = NSSize(width: 230, height: 180); win.isReleasedWhenClosed = false; win.isMovableByWindowBackground = false; win.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        for (t, d, tip) in [("Calm", "down", "Bring the energy down"), ("Hold", "keep", "Keep the energy where it is"), ("Lift", "up", "Lift the energy")] { let f = Flat(t, tip); f.on = d == "keep"; f.act = { self.dir = d; self.dirs.forEach { $0.0.on = $0.1 == d }; self.top(); self.tick() }; dirs.append((f, d)); root.addSubview(f) }
        gems = Flat("Gems", "Good songs you own but hardly ever play"); gems.act = { self.hidden.toggle(); self.gems.on = self.hidden; self.top(); self.tick() }
        pin = Flat("On top", "Stay in front of your DJ software"); let on = UserDefaults.standard.object(forKey: "top") as? Bool ?? true; pin.on = on; win.level = on ? .floating : .normal; win.isFloatingPanel = on
        pin.act = { self.pin.on.toggle(); self.win.isFloatingPanel = self.pin.on; self.win.level = self.pin.on ? .floating : .normal; UserDefaults.standard.set(self.pin.on, forKey: "top") }
        for l in [now, foot] { l.textColor = soft; l.lineBreakMode = .byTruncatingTail; root.addSubview(l) }; now.font = .systemFont(ofSize: 12, weight: .medium); foot.font = .systemFont(ofSize: 10); foot.alignment = .center
        q.placeholderString = "Search your library"; q.font = .systemFont(ofSize: 11.5); q.delegate = self; q.focusRingType = .none
        list.act = act; list.say = say; scroll.documentView = list; scroll.drawsBackground = true; scroll.backgroundColor = bg; scroll.hasVerticalScroller = true; scroll.scrollerStyle = .overlay; scroll.autohidesScrollers = true
        [q, gems, pin, scroll].forEach { root.addSubview($0!) }
        root.lay = { let w = self.root.bounds.width, h = self.root.bounds.height; self.pin.frame = NSRect(x: w - 54, y: h - 25, width: 50, height: 21); self.now.frame = NSRect(x: 6, y: h - 23, width: w - 66, height: 17)
            var x = w - 4 * 44; self.q.frame = NSRect(x: 5, y: h - 50, width: max(40, x - 10), height: 21); for f in self.dirs.map({ $0.0 }) + [self.gems!] { f.frame = NSRect(x: x, y: h - 50, width: 41, height: 21); x += 43.5 }
            self.foot.frame = NSRect(x: 4, y: 2, width: w - 8, height: 14); self.scroll.frame = NSRect(x: 0, y: 18, width: w, height: h - 72); self.list.layoutRows() }
        win.contentView = root; root.lay(); win.setFrameAutosaveName("NextUpSmall"); win.orderFrontRegardless(); NSApp.activate(ignoringOtherApps: true)
        Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { _ in self.tick(); if Date() > self.flash && self.foot.stringValue != HINT { self.foot.stringValue = HINT; self.foot.textColor = soft } }; tick() }
    func menu() { let m = NSMenu(), a = NSMenuItem(), e = NSMenuItem(); m.addItem(a); m.addItem(e); let am = NSMenu(); am.addItem(withTitle: "Quit Next Up", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"); a.submenu = am
        let em = NSMenu(title: "Edit"); for (t, s, k) in [("Cut", "cut:", "x"), ("Copy", "copy:", "c"), ("Paste", "paste:", "v"), ("Select All", "selectAll:", "a")] { em.addItem(withTitle: t, action: Selector(s), keyEquivalent: k) }; e.submenu = em; NSApp.mainMenu = m }
    func start() { let p = Process(); p.executableURL = Bundle.main.bundleURL.appendingPathComponent("Contents/MacOS/nextup-engine"); var env = ENV; env["NEXTUP_NO_OPEN"] = "1"; env["NEXTUP_PORT"] = PORT; env["NEXTUP_PARENT"] = "\(ProcessInfo.processInfo.processIdentifier)"; env["NEXTUP_DATA"] = HOME + "/Library/Application Support/Next Up"; env["NEXTUP_MOVE_FROM"] = HOME + "/Documents/Next Up"
        p.environment = env; p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice; do { try p.run(); engine = p } catch { now.stringValue = "Couldn't start: \(error.localizedDescription)" } }
    func get(_ path: String, _ q: [String: String], _ done: @escaping (Data?) -> Void) { var c = URLComponents(string: "http://127.0.0.1:\(PORT)\(path)")!; var ok = CharacterSet.urlQueryAllowed; ok.remove(charactersIn: "&+=;?/"); c.percentEncodedQuery = q.map { "\($0)=" + ($1.addingPercentEncoding(withAllowedCharacters: ok) ?? "") }.joined(separator: "&")
        ses.dataTask(with: c.url!) { d, r, _ in DispatchQueue.main.async { done((r as? HTTPURLResponse)?.statusCode == 200 ? d : nil) } }.resume() }
    func top() { list.scroll(.zero) }
    func controlTextDidChange(_ n: Notification) { top(); tick() }
    func say(_ s: String, _ c: NSColor) { foot.stringValue = s; foot.textColor = c; flash = Date().addingTimeInterval(4) }
    func act(_ a: String, _ i: Int) { guard i < list.songs.count else { return }; let s = list.songs[i]; if a == "prep" { list.songs[i].star.toggle(); say(!s.star ? "Added to your “Next Up - Shortlist” list" : "Taken off your shortlist", gold) } else { list.songs.remove(at: i); say(a == "ban" ? "Won't suggest that again" : "Hidden for tonight", soft) }
        get("/" + a, ["k": s.k]) { d in if d == nil { self.say("That didn't save, try again", bad) }; self.last = ""; self.tick() } }
    func tick() { if busy { again = true; return }; busy = true; let query = q.stringValue.trimmingCharacters(in: .whitespaces)
        get("/win", ["n": "20", "dir": dir, "tab": hidden ? "discover" : "proven", "q": query]) { d in self.busy = false; self.show(d, query); if self.again { self.again = false; self.tick() } } }
    func show(_ d: Data?, _ query: String) {
        guard let d = d, let s = String(data: d, encoding: .utf8) else { last = ""; fails += 1; if fails > 8 { fails = 0; if engine?.isRunning != true { now.stringValue = "Restarting…"; start() } }; return }
        fails = 0; if s == last { return }; last = s
        guard let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] else { now.stringValue = "Open Virtual DJ, Serato or Traktor and play a track"; now.textColor = soft; return }
        func str(_ o: [String: Any], _ k: String) -> String { if let v = o[k] as? String { return v }; if let v = o[k] as? NSNumber { return v.stringValue }; return "" }
        let n = j["now"] as? [String: Any]; let rows = (j[n != nil ? "next" : "found"] as? [[String: Any]]) ?? []
        list.empty = !query.isEmpty ? "Nothing in your library matches that" : "Your next songs show here"
        list.songs = rows.map { o in var g = Song(); g.k = str(o, "k"); g.a = str(o, "a"); g.t = str(o, "t"); g.cam = str(o, "cam"); g.why = str(o, "why"); g.file = str(o, "file"); g.bpm = (o["bpm"] as? NSNumber)?.intValue ?? 0; g.star = o["prep"] as? Bool ?? false; g.req = o["req"] as? Bool ?? false
            if n != nil { g.fit = (o["compat"] as? NSNumber)?.intValue ?? -1; if let b = o["dbpm"] as? NSNumber { g.d = (b.intValue > 0 ? "+" : "") + "\(b.intValue)" } }; return g }
        if let n = n { now.stringValue = "Now: " + str(n, "t") + "  " + str(n, "bpm") + "  " + str(n, "cam"); now.toolTip = str(n, "t") + " - " + str(n, "a"); now.textColor = go } else { now.stringValue = str(j, "songs") + " songs found. Play a track to start"; now.textColor = soft } }
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }
    func applicationShouldHandleReopen(_ s: NSApplication, hasVisibleWindows f: Bool) -> Bool { win.deminiaturize(nil); win.orderFrontRegardless(); return true }
    func applicationWillTerminate(_ n: Notification) { engine?.terminate() }
}
let app = NSApplication.shared, d = App(); app.delegate = d; app.setActivationPolicy(.regular); app.run()
