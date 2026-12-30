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

enum Navigatie: Equatable {
    case toestaan
    case annuleren
    case openInSafari(URL)
}

/* De camera is er alleen voor de eigen pagina: een pagina die elders belandt, vraagt hem vergeefs. */
func cameraBesluit(schema: String, host: String, soort: WKMediaCaptureType) -> WKPermissionDecision {
    soort == .camera && schema == paginaAdres.scheme && host == paginaAdres.host ? .grant : .deny
}

/* Alleen de eigen pagina (en about:blank, dat de tests gebruiken) mag in de webview; een tik op een https-link gaat naar Safari. */
func navigatieBesluit(adres: URL?, soort: WKNavigationType) -> Navigatie {
    guard let adres else { return .annuleren }
    if adres.scheme == paginaAdres.scheme && adres.host == paginaAdres.host { return .toestaan }
    if adres.absoluteString == "about:blank" { return .toestaan }
    if adres.scheme == "https" && soort == .linkActivated { return .openInSafari(adres) }
    return .annuleren
}

final class PaginaController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private(set) var web: WKWebView!

    override func loadView() {
        let instellingen = WKWebViewConfiguration()
        instellingen.setURLSchemeHandler(PaginaUitDeApp(), forURLScheme: paginaAdres.scheme!)
        instellingen.allowsInlineMediaPlayback = true
        instellingen.userContentController.add(Kopie(), name: "kopie")
        instellingen.userContentController.addUserScript(Kopie.script)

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
        decisionHandler(cameraBesluit(schema: origin.`protocol`, host: origin.host, soort: type))
    }

    func webView(_ webView: WKWebView, decidePolicyFor actie: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        switch navigatieBesluit(adres: actie.request.url, soort: actie.navigationType) {
        case .toestaan: decisionHandler(.allow)
        case .annuleren: decisionHandler(.cancel)
        case .openInSafari(let adres):
            UIApplication.shared.open(adres)
            decisionHandler(.cancel)
        }
    }

    /* Een nieuw venster (_blank, window.open) komt er nooit; alleen een https-link gaat naar Safari. */
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for actie: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if case .openInSafari(let adres) = navigatieBesluit(adres: actie.request.url, soort: actie.navigationType) {
            UIApplication.shared.open(adres)
        }
        return nil
    }
}

final class PaginaUitDeApp: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView, start taak: WKURLSchemeTask) {
        guard let adres = taak.request.url, let (bestand, soort) = bestand(bij: adres.path),
              let inhoud = try? Data(contentsOf: bestand) else {
            taak.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        taak.didReceive(URLResponse(url: adres, mimeType: soort,
                                    expectedContentLength: inhoud.count, textEncodingName: "utf-8"))
        taak.didReceive(inhoud)
        taak.didFinish()
    }

    private func bestand(bij pad: String) -> (URL, String)? {
        switch pad {
        case "/": return Bundle.main.url(forResource: "index", withExtension: "html").map { ($0, "text/html") }
        case Kopie.adres: return (Kopie.bestand, "application/json")
        default: return nil
        }
    }

    func webView(_ webView: WKWebView, stop taak: WKURLSchemeTask) {}
}
