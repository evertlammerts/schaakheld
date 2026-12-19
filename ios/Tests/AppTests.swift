import WebKit
import XCTest
@testable import SchaakHeld

@MainActor
class PaginaTest: XCTestCase {
    var web: WKWebView {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        return scenes.flatMap(\.windows).compactMap { $0.rootViewController as? PaginaController }.first!.web
    }

    func pagina(_ code: String) async throws -> Any? {
        try await web.callAsyncJavaScript(code, arguments: [:], in: nil, contentWorld: .page)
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
        await wacht(tot: staatEr)
        _ = try await pagina("localStorage.clear(); window.oud = true;")
        web.reload()
        await wacht(tot: staatEr)
    }
}

final class AppTests: PaginaTest {
    func testStartZonderFoutenOpHetWelkomscherm() async throws {
        let luister = """
            window.fouten = [];
            addEventListener('error', e => fouten.push(String(e.message)));
            addEventListener('unhandledrejection', e => fouten.push(String(e.reason)));
            """
        web.configuration.userContentController.addUserScript(
            WKUserScript(source: luister, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        defer { web.configuration.userContentController.removeAllUserScripts() }
        try await legeApp()

        await wacht(tot: "document.getElementById('wNew') && document.getElementById('wNew').offsetHeight > 0")
        let adres = try await pagina("return location.href;") as? String
        XCTAssertEqual(adres, "schaakheld://app/")
        let fouten = try await pagina("return fouten;") as? [String]
        XCTAssertEqual(fouten, [])
        let werkers = try await pagina(
            "return navigator.serviceWorker ? (await navigator.serviceWorker.getRegistrations()).length : 0;") as? Int
        XCTAssertEqual(werkers, 0)
    }

    func testVersleutelingVanVriendenEnKoppelen() async throws {
        try await legeApp()
        let uitkomst = try await pagina("""
            const a = await ecdhStart(), b = await ecdhStart();
            const k = await ecdhFinish(a.kp, b.pub), l = await ecdhFinish(b.kp, a.pub);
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
        scherm.rootViewController = vers
        defer { scherm.rootViewController = vorige }
        await wacht(tot: "window.eersteHoogte")
        let hoogte = try await pagina("return eersteHoogte;") as? Double
        XCTAssertEqual(hoogte, Double(scherm.bounds.height))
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
}

/* ios/test.sh draait deze twee in aparte rondes en installeert ertussen een
   nieuwe build over de vorige heen, zoals een update uit de App Store. */
final class UpdateTests: PaginaTest {
    private let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as! String

    func testVoorDeUpdate() async throws {
        try await legeApp()
        _ = try await pagina("setPref('name', 'Mees'); bump('xp', 40); saveP(); localStorage.setItem('test-build', '\(build)');")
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
    }
}
