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

/* Met een poort of een gebruiker erbij is het een andere origin, met een eigen, lege opslag. */
func eigenPagina(_ adres: URL) -> Bool {
    adres.scheme == paginaAdres.scheme && adres.host == paginaAdres.host
        && adres.port == nil && adres.user == nil && adres.password == nil
}

func cameraBesluit(schema: String, host: String, poort: Int, soort: WKMediaCaptureType) -> WKPermissionDecision {
    soort == .camera && schema == paginaAdres.scheme && host == paginaAdres.host && poort == 0 ? .grant : .deny
}

/* De tests laden about:blank. WebKit meldt ook een klik uit een script als linkActivated: Safari opent dan zonder tik, wat alleen een script in de eigen pagina kan. */
func navigatieBesluit(adres: URL?, soort: WKNavigationType, hoofdvenster: Bool) -> Navigatie {
    guard let adres else { return .annuleren }
    if eigenPagina(adres) || adres.absoluteString == "about:blank" { return .toestaan }
    if adres.scheme == "https" && soort == .linkActivated && hoofdvenster { return .openInSafari(adres) }
    return .annuleren
}

final class PaginaController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private(set) var web: WKWebView!
    var naarSafari: (URL) -> Void = { UIApplication.shared.open($0) }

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
        decisionHandler(cameraBesluit(schema: origin.`protocol`, host: origin.host, poort: origin.port, soort: type))
    }

    func webView(_ webView: WKWebView, decidePolicyFor actie: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        switch navigatieBesluit(adres: actie.request.url, soort: actie.navigationType,
                                hoofdvenster: actie.targetFrame?.isMainFrame ?? true) {
        case .toestaan: decisionHandler(.allow)
        case .annuleren: decisionHandler(.cancel)
        case .openInSafari(let adres):
            naarSafari(adres)
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for actie: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if case .openInSafari(let adres) = navigatieBesluit(adres: actie.request.url, soort: actie.navigationType, hoofdvenster: true) {
            naarSafari(adres)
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
