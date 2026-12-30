// Next Up for Mac: a small window that stays on top of your DJ software. Drag a song onto a deck.
import Cocoa
import AVFoundation
import CoreAudio

let PORT = "8797"
let ENV = ProcessInfo.processInfo.environment
let HOME = ENV["HOME"] ?? NSHomeDirectory()
let bg = rgb(18,16,24), row1 = rgb(30,27,38), panel2 = rgb(44,40,55), ink = rgb(244,241,248), soft = rgb(168,160,184), accent = rgb(214,40,110), go = rgb(92,214,140), gold = rgb(255,200,90), bad = rgb(255,120,120)
func rgb(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat) -> NSColor { NSColor(srgbRed: r/255, green: g/255, blue: b/255, alpha: 1) }
let HINT = "Drag a song onto a deck  ·  star = shortlist  ·  X = hide"

struct Song { var k = "", a = "", t = "", cam = "", why = "", file = "", d = "", keyq = ""; var bpm = 0, fit = -1, vers = 0, star = false, req = false }

func text(_ s: String, _ r: NSRect, _ size: CGFloat, _ c: NSColor, bold: Bool = false, right: Bool = false, center: Bool = false) {
    let p = NSMutableParagraphStyle(); p.lineBreakMode = .byTruncatingTail; p.alignment = center ? .center : right ? .right : .left
    (s as NSString).draw(with: r, options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine], attributes: [.font: bold ? NSFont.boldSystemFont(ofSize: size) : NSFont.systemFont(ofSize: size), .foregroundColor: c, .paragraphStyle: p])
}

// ---------- quick listen: plays a song in the headphones only, never on a deck ----------
struct Out { let id: AudioDeviceID, uid: String, name: String, channels: Int }
func outputs() -> [Out] {
    func addr(_ s: AudioObjectPropertySelector, _ sc: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal) -> AudioObjectPropertyAddress { AudioObjectPropertyAddress(mSelector: s, mScope: sc, mElement: 0) }
    var a = addr(kAudioHardwarePropertyDevices), n: UInt32 = 0; let sys = AudioObjectID(kAudioObjectSystemObject)
    guard AudioObjectGetPropertyDataSize(sys, &a, 0, nil, &n) == 0, n > 0 else { return [] }; var ids = [AudioDeviceID](repeating: 0, count: Int(n) / 4); guard AudioObjectGetPropertyData(sys, &a, 0, nil, &n, &ids) == 0 else { return [] }
    func str(_ id: AudioDeviceID, _ s: AudioObjectPropertySelector) -> String { var a = addr(s), n = UInt32(MemoryLayout<CFString?>.size), v: Unmanaged<CFString>?; return AudioObjectGetPropertyData(id, &a, 0, nil, &n, &v) == 0 ? (v?.takeRetainedValue() as String? ?? "") : "" }
    return ids.compactMap { id in var a = addr(kAudioDevicePropertyStreamConfiguration, kAudioObjectPropertyScopeOutput), n: UInt32 = 0; guard AudioObjectGetPropertyDataSize(id, &a, 0, nil, &n) == 0, n >= 8 else { return nil }
        let raw = UnsafeMutableRawPointer.allocate(byteCount: Int(n), alignment: 16); defer { raw.deallocate() }; guard AudioObjectGetPropertyData(id, &a, 0, nil, &n, raw) == 0 else { return nil }
        let ch = UnsafeMutableAudioBufferListPointer(raw.assumingMemoryBound(to: AudioBufferList.self)).reduce(0) { $0 + Int($1.mNumberChannels) }; return ch < 2 ? nil : Out(id: id, uid: str(id, kAudioDevicePropertyDeviceUID), name: str(id, kAudioObjectPropertyName), channels: ch) } }
func mainOutput() -> AudioDeviceID { var a = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyDefaultOutputDevice, mScope: kAudioObjectPropertyScopeGlobal, mElement: 0), n: UInt32 = 4, id: AudioDeviceID = 0; AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &a, 0, nil, &n, &id); return id }
struct Trouble: Error { let say: String; init(_ s: String) { say = s } }
class Listen {
    var engine: AVAudioEngine?, player: AVAudioPlayerNode?, turn = 0; static var big: [String: Double] = [:]
    // the loudest stretch that follows a quieter one: nearly always the chorus or the drop
    static func bigBit(_ path: String) -> Double { if let b = big[path] { return b }; guard let f = try? AVAudioFile(forReading: URL(fileURLWithPath: path)) else { return 0 }
        let sr = f.processingFormat.sampleRate, secs = Int(Double(f.length) / sr); guard secs > 30, secs < 1800, let b = AVAudioPCMBuffer(pcmFormat: f.processingFormat, frameCapacity: 4096) else { return 0 }; var e = [Float](repeating: 0, count: secs)
        for i in 0..<secs { f.framePosition = AVAudioFramePosition(Double(i) * sr); guard (try? f.read(into: b, frameCount: 4096)) != nil, let c = b.floatChannelData, b.frameLength > 0 else { continue }; var s: Float = 0; for j in 0..<Int(b.frameLength) { s += c[0][j] * c[0][j] }; e[i] = (s / Float(b.frameLength)).squareRoot() }
        func mean(_ a: Int, _ z: Int) -> Float { let r = max(0, a)..<min(secs, z); return r.isEmpty ? 0 : r.reduce(Float(0)) { $0 + e[$1] } / Float(r.count) }
        var best = secs / 3, top: Float = -9; for i in max(10, secs / 8)..<max(11, secs * 3 / 4) { let x = mean(i, i + 8), s = x + (x - mean(i - 8, i)); if s > top { top = s; best = i } }; let r = Double(max(0, best - 1)); big[path] = r; return r }
    func stop() { turn += 1; player?.stop(); engine?.stop(); player = nil; engine = nil }
    func play(_ path: String, uid: String, pair: Int, from: Double) throws { stop()
        guard let o = outputs().first(where: { $0.uid == uid }) else { throw Trouble("Your headphones aren't plugged in. Right-click a song to pick them again") }; guard pair * 2 + 1 < o.channels else { throw Trouble("Those headphones have changed. Right-click a song to pick them again") }
        guard let f = try? AVAudioFile(forReading: URL(fileURLWithPath: path)) else { throw Trouble("Can't listen to that kind of file") }
        let e = AVAudioEngine(), p = AVAudioPlayerNode(); guard let au = e.outputNode.audioUnit else { throw Trouble("No sound output found") }
        var id = o.id; guard AudioUnitSetProperty(au, kAudioOutputUnitProperty_CurrentDevice, kAudioUnitScope_Global, 0, &id, 4) == 0 else { throw Trouble("Couldn't open your headphones") }
        let rate = e.outputNode.outputFormat(forBus: 0).sampleRate; e.attach(p); e.connect(p, to: e.mainMixerNode, format: f.processingFormat); e.connect(e.mainMixerNode, to: e.outputNode, format: AVAudioFormat(standardFormatWithSampleRate: rate > 0 ? rate : 44100, channels: 2))
        // Send it to the headphone pair and nowhere else. If that can't be confirmed, stay silent: it must never come out of the speakers.
        var map = [Int32](repeating: -1, count: o.channels), back = map, n = UInt32(o.channels * 4); map[pair * 2] = 0; map[pair * 2 + 1] = 1; e.prepare()
        guard AudioUnitSetProperty(au, kAudioOutputUnitProperty_ChannelMap, kAudioUnitScope_Output, 0, &map, n) == 0, AudioUnitGetProperty(au, kAudioOutputUnitProperty_ChannelMap, kAudioUnitScope_Output, 0, &back, &n) == 0, back == map else { throw Trouble("Couldn't keep it to your headphones, so I haven't played it") }
        f.framePosition = min(max(0, f.length - 1), AVAudioFramePosition(from * f.processingFormat.sampleRate)); p.scheduleSegment(f, startingFrame: f.framePosition, frameCount: AVAudioFrameCount(max(1, f.length - f.framePosition)), at: nil)
        do { try e.start() } catch { throw Trouble("Your headphones are busy: \(error.localizedDescription)") }; back = map.map { _ in 9 }; n = UInt32(o.channels * 4)
        guard AudioUnitGetProperty(au, kAudioOutputUnitProperty_ChannelMap, kAudioUnitScope_Output, 0, &back, &n) == 0, back == map else { e.stop(); throw Trouble("Couldn't keep it to your headphones, so I haven't played it") }
        p.volume = 0.8; p.play(); engine = e; player = p }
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
    var empty = "Your next songs show here", hover = -1, pressRow = -1, press = NSPoint.zero, holding = false, listen: (Int, Bool) -> Void = { _, _ in }, more: (NSMenu, Int) -> Void = { _, _ in }, area: NSTrackingArea?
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
            let rx = w - 54, ix = rx - 25 - 56
            text((x.req ? "ASKED: " : "") + x.t, NSRect(x: 11, y: y + 4, width: ix - 12, height: 17), 12.5, x.file.isEmpty ? soft : x.req ? gold : ink, bold: true)
            text(x.a, NSRect(x: 11, y: y + 22, width: ix - 12, height: 15), 11, soft)
            text(x.bpm > 0 ? "\(x.bpm)" + (x.d.isEmpty || x.d == "0" ? "" : " (\(x.d))") : "-", NSRect(x: ix, y: y + 5, width: 54, height: 15), 11, ink, right: true)
            text(x.cam + (x.keyq.isEmpty ? "" : " ?"), NSRect(x: ix, y: y + 22, width: 54, height: 15), 11, !x.keyq.isEmpty ? gold : x.fit > 0 ? go : soft, right: true)
            if !x.file.isEmpty { let h = NSPoint(x: rx - 12, y: y + H / 2), b = NSBezierPath(), col = holding && i == hover ? go : soft; b.appendArc(withCenter: h, radius: 7, startAngle: 180, endAngle: 360); b.lineWidth = 1.6; col.setStroke(); b.stroke(); col.setFill(); NSBezierPath(roundedRect: NSRect(x: h.x - 9, y: h.y - 1, width: 4.5, height: 8), xRadius: 1.5, yRadius: 1.5).fill(); NSBezierPath(roundedRect: NSRect(x: h.x + 4.5, y: h.y - 1, width: 4.5, height: 8), xRadius: 1.5, yRadius: 1.5).fill() }
            let c = NSPoint(x: rx + 12, y: y + H / 2), s = NSBezierPath(); for j in 0..<10 { let a = CGFloat.pi * CGFloat(j) / 5 - .pi / 2, q: CGFloat = j % 2 == 0 ? 8 : 3.6, p = NSPoint(x: c.x + q * cos(a), y: c.y + q * sin(a)); j == 0 ? s.move(to: p) : s.line(to: p) }; s.close()
            if x.star { gold.setFill(); s.fill() } else { soft.setStroke(); s.lineWidth = 1.3; s.stroke() }
            let z = NSBezierPath(), m = NSPoint(x: rx + 37, y: y + H / 2); z.move(to: NSPoint(x: m.x - 4, y: m.y - 4)); z.line(to: NSPoint(x: m.x + 4, y: m.y + 4)); z.move(to: NSPoint(x: m.x - 4, y: m.y + 4)); z.line(to: NSPoint(x: m.x + 4, y: m.y - 4)); z.lineWidth = 2; soft.setStroke(); z.stroke() } }
    override func mouseMoved(with e: NSEvent) { let i = row(convert(e.locationInWindow, from: nil).y); if i != hover { hover = i; toolTip = i < 0 ? nil : "\(songs[i].t) - \(songs[i].a)\n\(songs[i].why)"; needsDisplay = true } }
    override func mouseExited(with e: NSEvent) { hover = -1; needsDisplay = true }
    override func mouseDown(with e: NSEvent) { let p = convert(e.locationInWindow, from: nil), i = row(p.y); pressRow = -1; if i < 0 { return }
        if e.modifierFlags.contains(.control) { rightMouseDown(with: e); return }
        if p.x >= bounds.width - 29 { act("skip", i); return }; if p.x >= bounds.width - 54 { act("prep", i); return }; if p.x >= bounds.width - 79, !songs[i].file.isEmpty { hover = i; holding = true; needsDisplay = true; listen(i, true); return }; press = p; pressRow = i }
    override func mouseUp(with e: NSEvent) { if holding { holding = false; needsDisplay = true; listen(-1, false); return }; if pressRow >= 0 { say("Drag it onto a deck to load it", soft) }; pressRow = -1 }
    override func mouseDragged(with e: NSEvent) { let p = convert(e.locationInWindow, from: nil); guard !holding, pressRow >= 0, pressRow < songs.count, hypot(p.x - press.x, p.y - press.y) > 4 else { return }
        let s = songs[pressRow]; pressRow = -1
        if s.file.isEmpty { say("Online song: press the star, then drag it from “Next Up - Shortlist” in Virtual DJ", gold); return }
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
        more(m, i); add("Hide for tonight") { self.act("skip", i) }; add("Never suggest again") { self.act("ban", i) }; NSMenu.popUpContextMenu(m, with: e, for: self) }
}
class Item: NSMenuItem { let f: () -> Void; init(_ t: String, _ f: @escaping () -> Void) { self.f = f; super.init(title: t, action: #selector(run), keyEquivalent: ""); target = self }; required init(coder: NSCoder) { fatalError() }; @objc func run() { f() } }

class Root: NSView { var lay: () -> Void = {}; override func resizeSubviews(withOldSize o: NSSize) { lay() }; override func draw(_ r: NSRect) { bg.setFill(); r.fill() } }

// Escape normally shuts this kind of window. Here it only clears the search
final class Win: NSPanel { var esc = {}; override func cancelOperation(_ s: Any?) { esc() } }
class App: NSObject, NSApplicationDelegate, NSTextFieldDelegate, NSWindowDelegate {
    var win: Win!, root = Root(), engine: Process?, list = List(), scroll = NSScrollView(), now = NSTextField(labelWithString: "Starting…"), foot = NSTextField(labelWithString: HINT), q = NSTextField()
    var dir = "keep", hidden = false, last = "", fails = 0, busy = false, again = false, flash = Date.distantPast, dirs: [(Flat, String)] = [], gems: Flat!, pin: Flat!
    let ear = Listen(); var armed = 0, crate = UserDefaults.standard.string(forKey: "crate") ?? "", crateBtn: Flat!
    let ses: URLSession = { let c = URLSessionConfiguration.ephemeral; c.timeoutIntervalForRequest = 8; c.connectionProxyDictionary = [:]; return URLSession(configuration: c) }()
    func applicationDidFinishLaunching(_ n: Notification) { menu(); start()
        let s = (NSScreen.main ?? NSScreen.screens[0]).visibleFrame
        win = Win(contentRect: NSRect(x: s.maxX - 330, y: s.maxY - 400, width: 320, height: 370), styleMask: [.titled, .closable, .miniaturizable, .resizable, .nonactivatingPanel], backing: .buffered, defer: false)
        win.title = "Next Up"; win.hidesOnDeactivate = false; win.isFloatingPanel = true; win.becomesKeyOnlyIfNeeded = true; win.appearance = NSAppearance(named: .darkAqua); win.minSize = NSSize(width: 230, height: 180); win.isReleasedWhenClosed = false; win.isMovableByWindowBackground = false; win.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        for (t, d, tip) in [("Calm", "down", "Bring the energy down"), ("Hold", "keep", "Keep the energy where it is"), ("Lift", "up", "Lift the energy")] { let f = Flat(t, tip); f.on = d == "keep"; f.act = { self.dir = d; self.dirs.forEach { $0.0.on = $0.1 == d }; self.top(); self.tick() }; dirs.append((f, d)); root.addSubview(f) }
        gems = Flat("Gems", "Good songs you own but hardly ever play"); gems.act = { self.hidden.toggle(); self.gems.on = self.hidden; self.top(); self.tick() }
        pin = Flat("On top", "Stay in front of your DJ software"); let on = UserDefaults.standard.object(forKey: "top") as? Bool ?? true; pin.on = on; win.level = on ? .floating : .normal; win.isFloatingPanel = on
        pin.act = { self.pin.on.toggle(); self.win.isFloatingPanel = self.pin.on; self.win.level = self.pin.on ? .floating : .normal; UserDefaults.standard.set(self.pin.on, forKey: "top") }
        for l in [now, foot] { l.textColor = soft; l.lineBreakMode = .byTruncatingTail; root.addSubview(l) }; now.font = .systemFont(ofSize: 12, weight: .medium); foot.font = .systemFont(ofSize: 10); foot.alignment = .center
        win.delegate = self; win.esc = { self.win.makeFirstResponder(nil); if !self.q.stringValue.isEmpty { self.q.stringValue = ""; self.top(); self.tick() } }
        q.placeholderString = "Search your library"; q.font = .systemFont(ofSize: 11.5); q.delegate = self; q.focusRingType = .none
        list.act = act; list.say = say; list.listen = { i, down in down ? self.hear(i) : self.hush() }; list.more = extras; scroll.documentView = list; scroll.drawsBackground = true; scroll.backgroundColor = bg; scroll.hasVerticalScroller = true; scroll.scrollerStyle = .overlay; scroll.autohidesScrollers = true
        crateBtn = Flat("", "Pick one of your crates, or use all your music"); crateBtn.act = pickCrate; nameCrate(); [q, gems, pin, scroll, crateBtn].forEach { root.addSubview($0!) }
        root.lay = { let w = self.root.bounds.width, h = self.root.bounds.height; self.pin.frame = NSRect(x: w - 54, y: h - 25, width: 50, height: 21); self.now.frame = NSRect(x: 6, y: h - 23, width: w - 66, height: 17)
            var x = w - 4 * 44; self.q.frame = NSRect(x: 5, y: h - 50, width: max(40, x - 10), height: 21); for f in self.dirs.map({ $0.0 }) + [self.gems!] { f.frame = NSRect(x: x, y: h - 50, width: 41, height: 21); x += 43.5 }
            self.foot.frame = NSRect(x: 4, y: 2, width: w - 8, height: 14); self.crateBtn.frame = NSRect(x: 5, y: h - 74, width: w - 10, height: 20); self.scroll.frame = NSRect(x: 0, y: 18, width: w, height: h - 96); self.list.layoutRows() }
        win.contentView = root; root.lay(); win.setFrameAutosaveName("NextUpSmall"); win.orderFrontRegardless(); NSApp.activate(ignoringOtherApps: true)
        Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { _ in self.tick(); if Date() > self.flash && self.foot.stringValue != HINT { self.foot.stringValue = HINT; self.foot.textColor = soft } }; tick() }
    func menu() { let m = NSMenu(), a = NSMenuItem(), e = NSMenuItem(); m.addItem(a); m.addItem(e); let am = NSMenu(); am.addItem(withTitle: "Quit Next Up", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"); a.submenu = am
        let em = NSMenu(title: "Edit"); for (t, s, k) in [("Cut", "cut:", "x"), ("Copy", "copy:", "c"), ("Paste", "paste:", "v"), ("Select All", "selectAll:", "a")] { em.addItem(withTitle: t, action: Selector(s), keyEquivalent: k) }; e.submenu = em; NSApp.mainMenu = m }
    func start() { let p = Process(); p.executableURL = Bundle.main.bundleURL.appendingPathComponent("Contents/MacOS/nextup-engine"); var env = ENV; env["NEXTUP_NO_OPEN"] = "1"; env["NEXTUP_PORT"] = PORT; env["NEXTUP_PARENT"] = "\(ProcessInfo.processInfo.processIdentifier)"; env["NEXTUP_DATA"] = HOME + "/Library/Application Support/Next Up"; env["NEXTUP_MOVE_FROM"] = HOME + "/Documents/Next Up"
        p.environment = env; p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice; do { try p.run(); engine = p } catch { now.stringValue = "Couldn't start: \(error.localizedDescription)" } }
    func get(_ path: String, _ q: [String: String], _ done: @escaping (Data?) -> Void) { var c = URLComponents(string: "http://127.0.0.1:\(PORT)\(path)")!; var ok = CharacterSet.urlQueryAllowed; ok.remove(charactersIn: "&+=;?/"); c.percentEncodedQuery = q.map { "\($0)=" + ($1.addingPercentEncoding(withAllowedCharacters: ok) ?? "") }.joined(separator: "&")
        ses.dataTask(with: c.url!) { d, r, _ in DispatchQueue.main.async { done((r as? HTTPURLResponse)?.statusCode == 200 ? d : nil) } }.resume() }
    func top() { list.scroll(.zero) }
    var phones: (String, Int)? { get { guard let u = UserDefaults.standard.string(forKey: "phones") else { return nil }; return (u, UserDefaults.standard.integer(forKey: "phonesPair")) } set { UserDefaults.standard.set(newValue?.0, forKey: "phones"); UserDefaults.standard.set(newValue?.1 ?? 0, forKey: "phonesPair") } }
    func nameCrate() { crateBtn.title = crate.isEmpty ? "All my music  ▾" : (crate as NSString).lastPathComponent + "  ▾"; crateBtn.on = !crate.isEmpty; crateBtn.setAccessibilityLabel("Crate: " + crateBtn.title) }
    func setCrate(_ id: String) { crate = id; UserDefaults.standard.set(id, forKey: "crate"); nameCrate(); last = ""; top(); tick() }
    func pickCrate() { get("/crates", [:]) { d in let m = NSMenu(), all = Item("All my music") { self.setCrate("") }; all.state = self.crate.isEmpty ? .on : .off; m.addItem(all); m.addItem(.separator())
        let l = (d.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any])?["crates"] as? [[String: Any]] ?? []; var subs: [String: NSMenu] = [:]
        for c in l { let id = c["id"] as? String ?? "", g = c["group"] as? String ?? "", n = (c["n"] as? NSNumber)?.intValue ?? 0, own = (c["own"] as? NSNumber)?.intValue ?? 0
            let x = Item("\(c["name"] as? String ?? "")   (\(own == n ? "\(n)" : "you own \(own) of \(n)"))") { self.setCrate(id) }; x.state = id == self.crate ? .on : .off
            if g.isEmpty { m.addItem(x) } else { if subs[g] == nil { let s = NSMenu(), h = NSMenuItem(title: g, action: nil, keyEquivalent: ""); h.submenu = s; m.addItem(h); subs[g] = s }; subs[g]!.addItem(x) } }
        if l.isEmpty { let x = NSMenuItem(title: "No crates found yet. Make a list in Virtual DJ and it shows here", action: nil, keyEquivalent: ""); x.isEnabled = false; m.addItem(x) }
        m.popUp(positioning: nil, at: NSPoint(x: 5, y: self.crateBtn.frame.minY), in: self.root) } }
    func hush() { armed += 1; ear.stop() }
    // from: -1 = the big bit. secs: stops by itself (for menu picks, where there's no button to hold)
    func hear(_ i: Int, file: String? = nil, from: Double = -1, secs: Double = 0) { guard i >= 0, i < list.songs.count else { return }; let s = list.songs[i], path = file ?? s.file; hush(); let me = armed
        guard let ph = phones else { list.holding = false; list.needsDisplay = true; pick(); return }; guard FileManager.default.fileExists(atPath: path) else { say("Can't find that file. Is your music drive plugged in?", bad); return }
        say("Listening in your headphones: " + s.t, go)
        DispatchQueue.global(qos: .userInitiated).async { let at = from < 0 ? Listen.bigBit(path) : from; DispatchQueue.main.async { guard me == self.armed else { return }   // let go already
            do { try self.ear.play(path, uid: ph.0, pair: ph.1, from: at) } catch { self.say((error as? Trouble)?.say ?? error.localizedDescription, bad) }
            if secs > 0 { DispatchQueue.main.asyncAfter(deadline: .now() + secs) { if me == self.armed { self.hush() } } } } } }
    func phonesMenu() -> NSMenu { let m = NSMenu(), h = NSMenuItem(title: "Where are your headphones plugged in?", action: nil, keyEquivalent: ""); h.isEnabled = false; m.addItem(h); let main = mainOutput(), now = phones
        for o in outputs() { for p in 0..<(o.channels / 2) { let x = Item(o.name + (o.channels > 2 ? "  -  outputs \(p * 2 + 1) and \(p * 2 + 2)" : "") + (o.id == main && p == 0 ? "  (your Mac's main sound)" : "")) { self.phones = (o.uid, p); self.say("Saved. Turn your speakers down and test it once", gold) }; x.state = now?.0 == o.uid && now?.1 == p ? .on : .off; m.addItem(x) } }
        let w = NSMenuItem(title: "Don't pick the one your speakers use. DJ kit is often: speakers 1 and 2, headphones 3 and 4", action: nil, keyEquivalent: ""); w.isEnabled = false; m.addItem(.separator()); m.addItem(w); m.addItem(Item("Turn quick listen off") { self.phones = nil }); return m }
    func pick() { phonesMenu().popUp(positioning: nil, at: NSPoint(x: 10, y: root.bounds.height - 60), in: root) }
    func extras(_ m: NSMenu, _ i: Int) { let s = list.songs[i]; m.addItem(Item("I'm playing this one (practice, or another player)") { self.get("/playing", ["k": s.k]) { _ in self.last = ""; self.top(); self.tick() } }); if s.file.isEmpty { return }
        m.addItem(Item("Listen to the start (10 seconds)") { self.hear(i, from: 0, secs: 10) }); m.addItem(Item("Listen to the big bit (10 seconds)") { self.hear(i, secs: 10) })
        if s.vers > 1 { let v = NSMenuItem(title: "Your versions of this", action: nil, keyEquivalent: ""), sub = NSMenu(); v.submenu = sub; m.addItem(v); let w = DispatchSemaphore(value: 0); var got: [[String: Any]] = []
            var c = URLComponents(string: "http://127.0.0.1:\(PORT)/versions")!; c.queryItems = [URLQueryItem(name: "k", value: s.k)]; ses.dataTask(with: c.url!) { d, _, _ in if let d = d, let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] { got = j["versions"] as? [[String: Any]] ?? [] }; w.signal() }.resume(); _ = w.wait(timeout: .now() + 1.5)
            for o in got { let f = o["file"] as? String ?? "", len = (o["len"] as? NSNumber)?.intValue ?? 0, b = (o["bpm"] as? NSNumber)?.intValue ?? 0, kq = o["keyq"] as? String ?? "", cam = o["cam"] as? String ?? ""
                let x = Item([(f as NSString).lastPathComponent, b > 0 ? "\(b)" : "", cam + (kq.isEmpty ? "" : " ?"), len > 0 ? String(format: "%d:%02d", len / 60, len % 60) : ""].filter { !$0.isEmpty }.joined(separator: "  -  ")) { guard i < self.list.songs.count, self.list.songs[i].k == s.k else { return }; self.list.songs[i].file = f; if b > 0 { self.list.songs[i].bpm = b }; self.list.songs[i].cam = cam; self.list.songs[i].keyq = kq; self.hear(i, file: f, from: 0, secs: 10) }; x.state = f == s.file ? .on : .off; sub.addItem(x) } }
        let p = NSMenuItem(title: "Headphones for quick listen", action: nil, keyEquivalent: ""); p.submenu = phonesMenu(); m.addItem(p) }
    func controlTextDidChange(_ n: Notification) { top(); tick() }
    func say(_ s: String, _ c: NSColor) { foot.stringValue = s; foot.textColor = c; flash = Date().addingTimeInterval(4) }
    func act(_ a: String, _ i: Int) { guard i < list.songs.count else { return }; let s = list.songs[i]; if a == "prep" { list.songs[i].star.toggle(); say(!s.star ? "Added to your “Next Up - Shortlist” list" : "Taken off your shortlist", gold) } else { list.songs.remove(at: i); say(a == "ban" ? "Won't suggest that again" : "Hidden for tonight", soft) }
        get("/" + a, ["k": s.k]) { d in if d == nil { self.say("That didn't save, try again", bad) }; self.last = ""; self.tick() } }
    func tick() { if busy { again = true; return }; busy = true; let query = q.stringValue.trimmingCharacters(in: .whitespaces)
        get("/win", ["n": "20", "dir": dir, "tab": hidden ? "discover" : "proven", "q": query, "crate": crate]) { d in self.busy = false; self.show(d, query); if self.again { self.again = false; self.tick() } } }
    func show(_ d: Data?, _ query: String) {
        guard let d = d, let s = String(data: d, encoding: .utf8) else { last = ""; fails += 1; if fails > 8 { fails = 0; if engine?.isRunning != true { now.stringValue = "Restarting…"; start() } }; return }
        fails = 0; if s == last { return }; last = s
        guard let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] else { now.stringValue = "Open Virtual DJ, Serato or Traktor and play a track"; now.textColor = soft; return }
        func str(_ o: [String: Any], _ k: String) -> String { if let v = o[k] as? String { return v }; if let v = o[k] as? NSNumber { return v.stringValue }; return "" }
        let n = j["now"] as? [String: Any]; let rows = (j[n != nil ? "next" : "found"] as? [[String: Any]]) ?? []
        list.empty = !query.isEmpty ? "Nothing in your library matches that" : "Your next songs show here"
        list.songs = rows.map { o in var g = Song(); g.k = str(o, "k"); g.a = str(o, "a"); g.t = str(o, "t"); g.cam = str(o, "cam"); g.why = str(o, "why"); g.file = str(o, "file"); g.keyq = str(o, "keyq"); g.vers = (o["vers"] as? NSNumber)?.intValue ?? 0; g.bpm = (o["bpm"] as? NSNumber)?.intValue ?? 0; g.star = o["prep"] as? Bool ?? false; g.req = o["req"] as? Bool ?? false
            if n != nil { g.fit = (o["compat"] as? NSNumber)?.intValue ?? -1; if let b = o["dbpm"] as? NSNumber { g.d = (b.intValue > 0 ? "+" : "") + "\(b.intValue)" } }; return g }
        if let n = n { now.stringValue = "Now: " + str(n, "t") + "  " + str(n, "bpm") + "  " + str(n, "cam"); now.toolTip = str(n, "t") + " - " + str(n, "a"); now.textColor = go } else { now.stringValue = !crate.isEmpty && !rows.isEmpty ? "\(rows.count) songs in this crate. Play one to start" : str(j, "songs") + " songs found. Play a track to start"; now.textColor = soft } }
    // Must be false: macOS doesn't count this window, so any menu closing looked like the last window going, and it quit mid-set
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { false }
    func windowShouldClose(_ w: NSWindow) -> Bool { NSApp.terminate(nil); return false }
    func applicationShouldHandleReopen(_ s: NSApplication, hasVisibleWindows f: Bool) -> Bool { win.deminiaturize(nil); win.orderFrontRegardless(); return true }
    func applicationWillTerminate(_ n: Notification) { engine?.terminate() }
}
// NextUp --listen-test <device uid> <pair> <file> <from> : lets the build prove the sound only goes where it should
if CommandLine.arguments.count > 1, CommandLine.arguments[1] == "--outputs" { for o in outputs() { print(o.uid, o.channels, o.name, separator: "\t") }; exit(0) }
if CommandLine.arguments.count > 5, CommandLine.arguments[1] == "--listen-test" { let a = CommandLine.arguments, l = Listen(); let at = Double(a[5])! < 0 ? Listen.bigBit(a[4]) : Double(a[5])!; do { try l.play(a[4], uid: a[2], pair: Int(a[3])!, from: at); print("playing from", at) } catch { print("REFUSED", (error as? Trouble)?.say ?? "\(error)"); exit(3) }; RunLoop.main.run(until: Date().addingTimeInterval(4)); l.stop(); exit(0) }
let app = NSApplication.shared, d = App(); app.delegate = d; app.setActivationPolicy(.regular); app.run()
