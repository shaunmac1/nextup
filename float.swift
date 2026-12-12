// Next Up floating window: stays on top of Virtual DJ.
import Cocoa
import WebKit

class App: NSObject, NSApplicationDelegate {
    var win: NSWindow!
    func applicationDidFinishLaunching(_ n: Notification) {
        let screen = NSScreen.main!.visibleFrame
        let w: CGFloat = 400, h: CGFloat = min(screen.height, 980)
        let rect = NSRect(x: screen.maxX - w, y: screen.maxY - h, width: w, height: h)
        win = NSWindow(contentRect: rect, styleMask: [.titled, .closable, .resizable, .miniaturizable], backing: .buffered, defer: false)
        win.title = "Next Up"
        win.level = .floating                      // always on top
        win.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        win.isReleasedWhenClosed = false
        let web = WKWebView(frame: rect)
        web.load(URLRequest(url: URL(string: "http://localhost:8787")!))
        win.contentView = web
        win.setFrameAutosaveName("NextUpWindow")   // remembers where you put it
        win.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }
}
let app = NSApplication.shared
let d = App()
app.delegate = d
app.setActivationPolicy(.regular)
app.run()
