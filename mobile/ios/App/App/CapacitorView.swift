import SwiftUI
import WebKit
import Capacitor

// Capacitor's web view, plus the iPhone's own swipe from the left edge to
// go back
class SyncStockViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        webView?.allowsBackForwardNavigationGestures = true
        // The opening animation (mobile/public/reveal.js), on the app's own
        // screens and on a store's site alike
        if let file = Bundle.main.url(forResource: "reveal", withExtension: "js", subdirectory: "public"),
           let code = try? String(contentsOf: file, encoding: .utf8) {
            webView?.configuration.userContentController.addUserScript(
                WKUserScript(source: code, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        SyncStockViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
