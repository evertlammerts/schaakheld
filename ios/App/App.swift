import UIKit
import WebKit

/* WebKit bewaart de voortgang van een kind onder dit adres. Met een ander
   schema of een andere host begint elk kind na de update opnieuw. */
let paginaAdres = URL(string: "schaakheld://app/")!

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = PaginaController()
        window.makeKeyAndVisible()
        self.window = window
    }
}

final class PaginaController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private(set) var web: WKWebView!

    override func loadView() {
        let instellingen = WKWebViewConfiguration()
        instellingen.setURLSchemeHandler(PaginaUitDeApp(), forURLScheme: paginaAdres.scheme!)
        instellingen.allowsInlineMediaPlayback = true

        web = WKWebView(frame: .zero, configuration: instellingen)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.isOpaque = false
        web.backgroundColor = UIColor(named: "Lucht")
        view = web
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        web.load(URLRequest(url: paginaAdres))
    }

    /* Uit zichzelf herlaadt WebKit een gestopte pagina maar één keer: stopt iOS
       haar kort daarna weer, dan blijft de app leeg. */
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(type == .camera ? .grant : .deny)
    }
}

final class PaginaUitDeApp: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView, start taak: WKURLSchemeTask) {
        guard let adres = taak.request.url, adres.path == "/",
              let bestand = Bundle.main.url(forResource: "index", withExtension: "html"),
              let html = try? Data(contentsOf: bestand) else {
            taak.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        taak.didReceive(URLResponse(url: adres, mimeType: "text/html",
                                    expectedContentLength: html.count, textEncodingName: "utf-8"))
        taak.didReceive(html)
        taak.didFinish()
    }

    func webView(_ webView: WKWebView, stop taak: WKURLSchemeTask) {}
}
