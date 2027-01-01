import WebKit
import XCTest
@testable import SchaakHeld

@MainActor
class PaginaTest: XCTestCase {
    var web: WKWebView {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        return scenes.flatMap(\.windows).compactMap { $0.rootViewController as? PaginaController }.first!.web
    }

    func pagina(_ code: String, _ gegevens: [String: Any] = [:]) async throws -> Any? {
        try await web.callAsyncJavaScript(code, arguments: gegevens, in: nil, contentWorld: .page)
    }

    /* Elke schending van het beleid van de pagina, ook over een herlading heen: sessionStorage blijft staan waar window niet. */
    static let beleidScript = WKUserScript(source: """
        document.addEventListener('securitypolicyviolation', e => {
          const nu = JSON.parse(sessionStorage.getItem('beleidSchendingen') || '[]');
          nu.push(e.violatedDirective + ' ' + e.blockedURI);
          sessionStorage.setItem('beleidSchendingen', JSON.stringify(nu));
        }, true);
        """, injectionTime: .atDocumentStart, forMainFrameOnly: true)

    /* Een record dat niet te lezen is, laat de test falen: dan is niet gemeten of de pagina haar beleid hield. */
    func beleidVan(_ web: WKWebView) async -> [String] {
        do {
            let record = try await web.callAsyncJavaScript("""
                const t = sessionStorage.getItem('beleidSchendingen');
                sessionStorage.removeItem('beleidSchendingen');
                return JSON.parse(t || '[]');
                """, arguments: [:], in: nil, contentWorld: .page)
            if let lijst = record as? [String] { return lijst }
            XCTFail("het record van schendingen is geen lijst: \(String(describing: record))")
        } catch {
            XCTFail("het record van schendingen is niet te lezen: \(error)")
        }
        return []
    }

    var beleidGezien: [String] = []

    /* Een test die de pagina verlaat voor about:blank, leest haar record eerst: op about:blank is het er niet. */
    func naarLeeg() async {
        if web.url?.absoluteString != "about:blank" { beleidGezien += await beleidVan(web) }
        web.load(URLRequest(url: URL(string: "about:blank")!))
        await wacht(tot: "location.href === 'about:blank'")
    }

    /* De eerste lading van de app staat voor elke test: de herlading hier maakt dat elke test op een geregistreerde lading begint. */
    override func setUp() async throws {
        versScript()
        if web.url == paginaAdres { web.reload() } else { web.load(URLRequest(url: paginaAdres)) }
        await wacht(tot: "document.readyState === 'complete' && typeof P === 'object'")
    }

    override func tearDown() async throws {
        beleidGezien += await beleidVan(web)
        XCTAssertEqual(beleidGezien, [], "de pagina schond haar eigen beleid")
    }

    private func klopt(_ voorwaarde: String) async -> Bool {
        (try? await pagina("return !!(\(voorwaarde));")) as? Bool ?? false
    }

    func wacht(tot voorwaarde: String, _ regel: UInt = #line) async {
        let eind = Date().addingTimeInterval(20)
        while Date() < eind {
            if await klopt(voorwaarde) { return }
            try? await Task.sleep(nanoseconds: 50_000_000)
        }
        XCTFail("kwam niet: \(voorwaarde)", line: regel)
    }

    let staatEr = "document.readyState === 'complete' && typeof P === 'object' && !window.oud"

    func legeApp() async throws {
        if web.url != paginaAdres { web.load(URLRequest(url: paginaAdres)) }
        await wacht(tot: staatEr)
        _ = try await pagina("localStorage.clear(); window.oud = true;")
        web.reload()
        await wacht(tot: staatEr)
    }

    /* buiten de pagina om, zoals iOS het doet, en met geen pagina open */
    func startNadatIOSDeOpslagWiste() async throws {
        await naarLeeg()
        await WKWebsiteDataStore.default().removeData(ofTypes: [WKWebsiteDataTypeLocalStorage], modifiedSince: .distantPast)
        web.load(URLRequest(url: paginaAdres))
        await wacht(tot: staatEr)
    }

    /* het script draagt het teken van de telefoon, dus een nieuw teken vraagt een nieuw script */
    func startOpEenNieuweTelefoon(opslagKwamMee: Bool) async throws {
        await naarLeeg()
        try FileManager.default.removeItem(at: Kopie.teken)
        versScript()
        if !opslagKwamMee { return try await startNadatIOSDeOpslagWiste() }
        web.load(URLRequest(url: paginaAdres))
        await wacht(tot: staatEr)
    }

    func versScript() {
        let scripts = web.configuration.userContentController
        scripts.removeAllUserScripts()
        scripts.addUserScript(Kopie.script)
        scripts.addUserScript(Self.beleidScript)
    }
}

final class AppTests: PaginaTest {
    func testStartZonderFoutenOpHetWelkomscherm() async throws {
        let luister = """
            window.fouten = [];
            addEventListener('error', e => fouten.push(String(e.message)));
            addEventListener('unhandledrejection', e => fouten.push(String(e.reason)));
            """
        let scripts = web.configuration.userContentController
        scripts.addUserScript(WKUserScript(source: luister, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        defer { versScript() }
        try await legeApp()

        await wacht(tot: "document.getElementById('wNew') && document.getElementById('wNew').offsetHeight > 0")
        let adres = try await pagina("return location.href;") as? String
        XCTAssertEqual(adres, "schaakheld://app/")
        // dit schrijft de app in het profiel als een verhuisdoos hier aankomt, en de oude kopie herkent het
        let oorsprong = try await pagina("return [location.origin + '/', IOS_ADRES];") as? [String]
        XCTAssertEqual(oorsprong, ["schaakheld://app/", "schaakheld://app/"])
        let fouten = try await pagina("return fouten;") as? [String]
        XCTAssertEqual(fouten, [])
        let werkers = try await pagina(
            "return navigator.serviceWorker ? (await navigator.serviceWorker.getRegistrations()).length : 0;") as? Int
        XCTAssertEqual(werkers, 0)
    }

    func testGedeeldeLinkGaatNaarDeWebsite() async throws {
        try await legeApp()
        let adres = try await pagina("return deelAdres();") as? String
        XCTAssertEqual(adres, "https://schaakdraak.app/")
    }

    func testVersleutelingVanVriendenEnKoppelen() async throws {
        try await legeApp()
        let uitkomst = try await pagina("""
            const a = await kamerBegin(), b = await kamerBegin(), g = randBytes(16);
            const ia = await kamerIsk(a.kp, 'kamer1', true, a, b, g), ib = await kamerIsk(b.kp, 'kamer1', false, b, a, g);
            const tag = await kamerTagKlopt(ib, true, await kamerTag(ia, true));
            const zegel = await kamerOpen((await kamerZegels(ib, false)).in, await kamerDicht((await kamerZegels(ia, true)).uit, 'hoi'));
            const k = b64url(await kamerVriend(ia, 1, 2)), l = tag && zegel === 'hoi' ? b64url(await kamerVriend(ib, 1, 2)) : '';
            const brief = await sealJSON(k, 'paar', { zet: 'e2e4' });
            let vreemd = 'gelezen';
            try { await openJSON(k + 'x', 'paar', brief); } catch (e) { vreemd = 'geweigerd'; }
            return [String(isSecureContext), String(k === l), (await openJSON(l, 'paar', brief)).zet, vreemd, await sha256hex('abc')];
            """) as? [String]
        XCTAssertEqual(uitkomst, ["true", "true", "e2e4", "geweigerd",
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"])
    }

    func testPaginaVultHetSchermEnKentDeVeiligeRanden() async throws {
        try await legeApp()
        let scherm = web.window!.bounds.size, rand = web.window!.safeAreaInsets
        XCTAssertEqual(web.frame.size, scherm)
        XCTAssertGreaterThan(rand.top, 20, "deze test heeft een toestel met een inkeping nodig")
        /* WebKit geeft de randen kort na het eerste beeld aan de pagina door */
        _ = try await pagina("""
            const p = document.createElement('div');
            p.id = 'randen';
            p.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
            document.body.appendChild(p);
            """)
        await wacht(tot: "parseFloat(getComputedStyle(document.getElementById('randen')).paddingTop) > 0")
        let maten = try await pagina("""
            const s = getComputedStyle(document.getElementById('randen'));
            return [innerWidth, innerHeight, parseFloat(s.paddingTop), parseFloat(s.paddingBottom)];
            """) as? [Double]
        XCTAssertEqual(maten, [scherm.width, scherm.height, rand.top, rand.bottom].map { Double($0) })
        XCTAssertEqual(web.scrollView.adjustedContentInset, .zero)
    }

    func testEersteBeeldHeeftDeHeleHoogte() async throws {
        let scherm = web.window!, vorige = scherm.rootViewController, vers = PaginaController()
        vers.loadViewIfNeeded()
        let kijk = """
            (function kijk() {
              if (document.querySelector('header.top')) window.eersteHoogte = innerHeight;
              else requestAnimationFrame(kijk);
            })();
            """
        vers.web.configuration.userContentController.addUserScript(
            WKUserScript(source: kijk, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        vers.web.configuration.userContentController.addUserScript(Self.beleidScript)
        scherm.rootViewController = vers
        defer { scherm.rootViewController = vorige }
        await wacht(tot: "window.eersteHoogte")
        let hoogte = try await pagina("return eersteHoogte;") as? Double
        XCTAssertEqual(hoogte, Double(scherm.bounds.height))
        await wacht(tot: "document.readyState === 'complete'")
        let schendingen = await beleidVan(vers.web)
        XCTAssertEqual(schendingen, [], "de pagina schond haar eigen beleid")
    }

    func testDeAppHeetSchaakdraakOnderHaarIcoon() {
        XCTAssertEqual(Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String, "Schaakdraak")
    }

    func testScannerToontDeCameraInDePagina() async throws {
        let zin = Bundle.main.object(forInfoDictionaryKey: "NSCameraUsageDescription") as? String
        XCTAssertFalse((zin ?? "").isEmpty)
        try await legeApp()
        _ = try await pagina("closeModal(); openScanner('play');")
        await wacht(tot: "(v => v && v.readyState >= 2 && v.videoWidth > 0 && !v.paused)(document.getElementById('scanVid'))")
        let heelScherm = try await pagina("return document.getElementById('scanVid').webkitDisplayingFullscreen;") as? Bool
        XCTAssertEqual(heelScherm, false)
        _ = try await pagina("stopScan(); closeModal();")
    }

    func testPaginaKrijgtGeenMicrofoon() async throws {
        try await legeApp()
        for vraag in ["{ audio: true }", "{ audio: true, video: true }"] {
            let antwoord = try await pagina(
                "return navigator.mediaDevices.getUserMedia(\(vraag)).then(() => 'gekregen', e => e.name);") as? String
            XCTAssertEqual(antwoord, "NotAllowedError", vraag)
        }
    }

    func testCameraAlleenVoorDeEigenPagina() {
        let geen: [WKMediaCaptureType] = [.microphone, .cameraAndMicrophone]
        XCTAssertEqual(cameraBesluit(schema: "schaakheld", host: "app", poort: 0, soort: .camera), .grant)
        for soort in geen {
            XCTAssertEqual(cameraBesluit(schema: "schaakheld", host: "app", poort: 0, soort: soort), .deny)
        }
        let vreemd = [("https", "example.com"), ("https", "app"), ("http", "app"), ("schaakheld", "ander"),
                      ("schaakheld", ""), ("", "app"), ("schaakheld", "app.example.com"), ("SCHAAKHELD", "APP"), ("about", "app")]
        for (schema, host) in vreemd {
            XCTAssertEqual(cameraBesluit(schema: schema, host: host, poort: 0, soort: .camera), .deny, "\(schema)://\(host)")
        }
        XCTAssertEqual(cameraBesluit(schema: "schaakheld", host: "app", poort: 99, soort: .camera), .deny)
    }

    func testNavigatieBesluitKentAlleenDeEigenPagina() {
        let eigen = ["schaakheld://app/", "schaakheld://app/kopie", "about:blank"].map { URL(string: $0)! }
        for adres in eigen {
            for soort in [WKNavigationType.other, .linkActivated, .reload] {
                XCTAssertEqual(navigatieBesluit(adres: adres, soort: soort, hoofdvenster: true), .toestaan, "\(adres) \(soort.rawValue)")
            }
        }
        let https = URL(string: "https://example.com/")!
        XCTAssertEqual(navigatieBesluit(adres: https, soort: .linkActivated, hoofdvenster: true), .openInSafari(https))
        XCTAssertEqual(navigatieBesluit(adres: https, soort: .linkActivated, hoofdvenster: false), .annuleren)
        for soort in [WKNavigationType.other, .formSubmitted, .reload, .backForward] {
            XCTAssertEqual(navigatieBesluit(adres: https, soort: soort, hoofdvenster: true), .annuleren, "\(soort.rawValue)")
        }
        let overig = ["http://example.com/", "schaakheld://ander/", "file:///etc/hosts", "javascript:alert(1)",
                      "about:srcdoc", "data:text/html,x", "mailto:a@b.nl", "tel:123",
                      "schaakheld://app:99/", "schaakheld://kind@app/"].map { URL(string: $0)! }
        for adres in overig {
            XCTAssertEqual(navigatieBesluit(adres: adres, soort: .linkActivated, hoofdvenster: true), .annuleren, "\(adres)")
            XCTAssertEqual(navigatieBesluit(adres: adres, soort: .other, hoofdvenster: true), .annuleren, "\(adres)")
        }
        XCTAssertEqual(navigatieBesluit(adres: nil, soort: .linkActivated, hoofdvenster: true), .annuleren)
    }

    /* schaakheld://ander/ laadt zonder netwerk: zonder het besluit staat de pagina daarna echt elders */
    func testPaginaBlijftOpEigenAdresBijNavigatieNaarBuiten() async throws {
        try await legeApp()
        let controller = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows).compactMap { $0.rootViewController as? PaginaController }.first!
        var naarSafari: [URL] = []
        let vorige = controller.naarSafari
        controller.naarSafari = { naarSafari.append($0) }
        defer { controller.naarSafari = vorige }
        _ = try await pagina("window.nietNaarBuiten = true;")
        for code in ["location.href = 'schaakheld://ander/';", "location.href = 'schaakheld://app:99/';",
                     "window.open('schaakheld://ander/', '_blank');"] {
            _ = try await pagina(code)
            try await Task.sleep(nanoseconds: 1_000_000_000)
            await wacht(tot: "window.nietNaarBuiten === true && location.href === 'schaakheld://app/'")
        }
        _ = try await pagina("const a = document.createElement('a'); a.href = 'https://example.com/'; document.body.appendChild(a); a.click(); a.remove();")
        let eind = Date().addingTimeInterval(5)
        while naarSafari.isEmpty && Date() < eind { try await Task.sleep(nanoseconds: 50_000_000) }
        XCTAssertEqual(naarSafari, [URL(string: "https://example.com/")!])
        await wacht(tot: "window.nietNaarBuiten === true && location.href === 'schaakheld://app/'")
        XCTAssertEqual(web.url, paginaAdres)
    }

    func testPaginaKomtTerugAlsIOSHaarStopt() async throws {
        try await legeApp()
        _ = try await pagina("setPref('name', 'Mees'); bump('xp', 40);")
        let stop = NSSelectorFromString("_killWebContentProcess")
        XCTAssertTrue(web.responds(to: stop))
        for _ in 1...2 {
            _ = try await pagina("window.oud = true;")
            web.perform(stop)
            await wacht(tot: "\(staatEr) && P.name === 'Mees' && P.xp === 40")
        }
    }

    func testAllesKomtTerugAlsIOSDeOpslagWist() async throws {
        try await legeApp()
        let stand = "[DEV, P.name, String(P.xp), opslag(POTJE_KEY), localStorage.getItem('sleutel van later')]"
        let voor = try await pagina("""
            setPref('name', 'Mees');
            opslag(POTJE_KEY, '{"v":2,"games":{}}');
            localStorage.setItem('sleutel van later', 'é ♞ "');
            localStorage.setItem('weg', 'x');
            bump('xp', 40);
            return \(stand);
            """) as? [String]
        XCTAssertEqual(voor.map { Array($0.dropFirst()) }, ["Mees", "40", #"{"v":2,"games":{}}"#, "é ♞ \""])
        _ = try await pagina("localStorage.removeItem('weg');")
        for _ in 1...2 {
            try await startNadatIOSDeOpslagWiste()
            let na = try await pagina("return \(stand);") as? [String]
            XCTAssertEqual(na, voor)
            let weg = try await pagina("return localStorage.getItem('weg') === null;") as? Bool
            XCTAssertEqual(weg, true)
        }
    }

    func testWatHetKindWistKomtNietTerug() async throws {
        try await legeApp()
        _ = try await pagina("""
            setPref('name', 'Mees');
            bump('xp', 40);
            opslag(POTJE_KEY, '{"v":2,"games":{}}');
            localStorage.setItem('schaakheld-acc', '{}');
            """)
        let apparaat = try await pagina("""
            closeModal();
            confirmReset();
            document.getElementById('rstGo').click();
            return DEV;
            """) as? String
        try await startNadatIOSDeOpslagWiste()
        let stand = try await pagina("""
            return [DEV, P.name || '', String(P.xp), String(opslag(POTJE_KEY)), String(localStorage.getItem('schaakheld-acc'))];
            """) as? [String]
        XCTAssertEqual(stand, [try XCTUnwrap(apparaat), "", "0", "null", "null"])
    }

    func testZonderLeesbareKopieBegintDeAppLeegEnBewaartWeer() async throws {
        for kapot in [nil, "", "{\"schaakheld1\":"] {
            try await legeApp()
            _ = try await pagina("setPref('name', 'Mees'); bump('xp', 40);")
            await naarLeeg()
            try FileManager.default.removeItem(at: Kopie.bestand)
            if let kapot { try Data(kapot.utf8).write(to: Kopie.bestand) }
            try await startNadatIOSDeOpslagWiste()
            let leeg = try await pagina("return [P.name || '', String(P.xp)];") as? [String]
            XCTAssertEqual(leeg, ["", "0"])
            _ = try await pagina("bump('xp', 5);")
            try await startNadatIOSDeOpslagWiste()
            let xp = try await pagina("return P.xp;") as? Int
            XCTAssertEqual(xp, 5)
        }
    }

    func testNieuweTelefoonHoudtAllesEnTeltOnderEenEigenId() async throws {
        for opslagKwamMee in [false, true] {
            try await legeApp()
            let oudeId = try await pagina("""
                setPref('name', 'Mees');
                opslag(POTJE_KEY, '{"v":2,"games":{}}');
                bump('xp', 40);
                setFriend('vriendfien1', { k: 'a'.repeat(43), host: true, naam: 'Fien' });
                bewaarPaar('vriendfien1', Object.assign(paarVan('vriendfien1'), { hoogste: 3 }));
                return DEV;
                """) as? String
            let oudMerk = try await pagina("return paarVan('vriendfien1').merk;") as? String
            let oudeTelefoon = try await pagina("bump('xp', 7); const d = JSON.stringify(DOC); DOC.cnt.xp[DEV] = 40; P.xp = 40; saveP(); return d;") as? String
            try await startOpEenNieuweTelefoon(opslagKwamMee: opslagKwamMee)
            let stand = "[P.name, String(P.xp), opslag(POTJE_KEY)]"
            let na = try await pagina("return \(stand);") as? [String]
            XCTAssertEqual(na, ["Mees", "40", #"{"v":2,"games":{}}"#])
            let nieuweId = try await pagina("return DEV;") as? String
            XCTAssertNotEqual(nieuweId, oudeId)
            let vriend = try await pagina("const p = paarVan('vriendfien1'); return [P.friends.vriendfien1.naam, String(p.hoogste), p.merk];") as? [String]
            XCTAssertEqual(vriend.map { Array($0.prefix(2)) }, ["Fien", "3"])
            XCTAssertNotEqual(vriend?.last, oudMerk)

            _ = try await pagina("bump('xp', 5);")
            try await startNadatIOSDeOpslagWiste()
            let later = try await pagina("return [DEV, String(P.xp)];") as? [String]
            XCTAssertEqual(later, [try XCTUnwrap(nieuweId), "45"])

            let samen = try await pagina("applyRemoteDoc(JSON.parse(oud)); return P.xp;", ["oud": try XCTUnwrap(oudeTelefoon)]) as? Int
            XCTAssertEqual(samen, 52, "40 van voor de reservekopie, 7 op de oude telefoon en 5 op de nieuwe")
        }
    }

    func testZonderLeesbaarTekenHoudtDeTelefoonHaarId() async throws {
        for eersteStart in [true, false] {
            try await legeApp()
            let id = try await pagina("if (\(eersteStart)) localStorage.removeItem('schaakheld-toestel'); return DEV;") as? String
            let teken = try Data(contentsOf: Kopie.teken)
            try FileManager.default.removeItem(at: Kopie.teken)
            try FileManager.default.createDirectory(at: Kopie.teken, withIntermediateDirectories: false)
            versScript()
            try await startNadatIOSDeOpslagWiste()
            let zonder = try await pagina("return DEV;") as? String
            try FileManager.default.removeItem(at: Kopie.teken)
            try teken.write(to: Kopie.teken)
            versScript()
            try await startNadatIOSDeOpslagWiste()
            let weer = try await pagina("return [DEV, localStorage.getItem('schaakheld-toestel')];") as? [String]
            XCTAssertEqual([zonder, weer?.first, weer?.last], [id, id, Kopie.toestel])
        }
    }

    func testKopieGaatMeeInEenReservekopie() async throws {
        try await legeApp()
        for zin in ["eerst", "daarna"] {
            _ = try await pagina("localStorage.setItem('zin', '\(zin)');")
            await wacht(tot: "(await (await fetch('/kopie')).json()).zin === '\(zin)'")
        }
        var blijftAchter = [URL: Bool]()
        for bestand in [Kopie.bestand, Kopie.bestand.deletingLastPathComponent(), Kopie.teken] {
            blijftAchter[bestand] = try bestand.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup
        }
        XCTAssertEqual(blijftAchter, [Kopie.bestand: false, Kopie.bestand.deletingLastPathComponent(): false, Kopie.teken: true])
        XCTAssertTrue(Kopie.toestel.hasSuffix(try XCTUnwrap(UIDevice.current.identifierForVendor).uuidString))
    }
}

/* ios/test.sh draait deze in aparte rondes. Voor testNaDeUpdate installeert
   het een nieuwe build over de vorige heen, zoals een update uit de App Store;
   voor testNaEenReservekopie wist het elk bestand dat iOS uit een
   reservekopie laat. */
final class UpdateTests: PaginaTest {
    private let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as! String

    func testVoorDeUpdate() async throws {
        try await legeApp()
        _ = try await pagina("setPref('name', 'Mees'); bump('xp', 40); saveP(); localStorage.setItem('test-build', '\(build)'); localStorage.setItem('test-dev', DEV);")
    }

    func testNaDeUpdate() async throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["NA_UPDATE"] == "1", "draait alleen vanuit ios/test.sh")
        await wacht(tot: staatEr)
        let stand = try await pagina(
            "return [localStorage.getItem('test-build'), P.name, String(P.xp), document.getElementById('groet').textContent];") as? [String?]
        XCTAssertEqual(stand?.count, 4)
        XCTAssertNotNil(stand?[0])
        XCTAssertNotEqual(stand?[0], build)
        XCTAssertEqual(stand?[1], "Mees")
        XCTAssertEqual(stand?[2], "40")
        XCTAssertTrue(stand?[3]?.contains("Mees") ?? false)
        let zelfdeApparaat = try await pagina("return localStorage.getItem('test-dev') === DEV;") as? Bool
        XCTAssertEqual(zelfdeApparaat, true)
    }

    func testNaEenReservekopie() async throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["NA_RESERVEKOPIE"] == "1", "draait alleen vanuit ios/test.sh")
        await wacht(tot: staatEr)
        let stand = try await pagina("return [P.name, String(P.xp)];") as? [String]
        XCTAssertEqual(stand, ["Mees", "40"])
        let ids = try await pagina("return [localStorage.getItem('test-dev'), DEV];") as? [String]
        XCTAssertEqual(ids?.count, 2)
        XCTAssertNotEqual(ids?[0], ids?[1])
    }
}
