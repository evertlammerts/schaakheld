import UIKit
import WebKit

/* iOS mag de opslag van WebKit leegmaken, als de telefoon vol raakt of de app
   lang niet open was, en neemt haar niet mee in een reservekopie van de
   telefoon. Daarom houdt de app zelf een kopie bij van alles wat de pagina
   bewaart, en krijgt een pagina met een lege opslag die terug. */
final class Kopie: NSObject, WKScriptMessageHandler {
    static let adres = "/kopie"

    private static let map: URL = {
        let map = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: map, withIntermediateDirectories: true)
        return map
    }()
    static let bestand = map.appendingPathComponent("opslag.json")
    static let teken = map.appendingPathComponent("toestel")

    /* Twee telefoons die onder dezelfde id tellen, raken bij sync XP kwijt, en
       met hetzelfde merk voor een vriend telt een potje op allebei.
       Apple belooft niet dat een gemerkt bestand achterblijft als de ene
       telefoon rechtstreeks naar de andere kopieert; daarom telt ook de id mee
       die iOS zelf per telefoon geeft. Leeg: niet te zeggen, en dan houdt de
       pagina haar id. */
    static var toestel: String {
        if !FileManager.default.fileExists(atPath: teken.path) {
            try? Data(UUID().uuidString.utf8).write(to: teken)
        }
        var bestand = teken, waarden = URLResourceValues()
        waarden.isExcludedFromBackup = true
        try? bestand.setResourceValues(waarden)
        guard let eigen = try? String(contentsOf: teken, encoding: .utf8),
              let vanIOS = UIDevice.current.identifierForVendor else { return "" }
        return eigen + "/" + vanIOS.uuidString
    }

    static var script: WKUserScript {
        WKUserScript(source: """
            (() => {
              const bewaar = () => webkit.messageHandlers.kopie.postMessage(JSON.stringify(localStorage));
              if (localStorage.length) bewaar();
              else try {
                const vraag = new XMLHttpRequest();
                vraag.open('GET', '\(adres)', false);
                vraag.send();
                const kopie = JSON.parse(vraag.responseText);
                for (const sleutel in kopie) localStorage.setItem(sleutel, kopie[sleutel]);
              } catch (e) {}
              let gepland = false;
              for (const naam of ['setItem', 'removeItem', 'clear']) {
                const echt = Storage.prototype[naam];
                Storage.prototype[naam] = function (...waarden) {
                  echt.apply(this, waarden);
                  if (gepland) return;
                  gepland = true;
                  Promise.resolve().then(() => { gepland = false; bewaar(); });
                };
              }
              const toestel = '\(toestel)', vorig = localStorage.getItem('schaakheld-toestel');
              if (toestel && vorig && vorig !== toestel) {
                localStorage.removeItem('schaakheld-dev');
                try {
                  const paren = JSON.parse(localStorage.getItem('schaakheld-paar') || '{}');
                  for (const vriend in paren) delete paren[vriend].merk;
                  localStorage.setItem('schaakheld-paar', JSON.stringify(paren));
                } catch (e) {}
              }
              if (toestel && vorig !== toestel) localStorage.setItem('schaakheld-toestel', toestel);
            })();
            """, injectionTime: .atDocumentStart, forMainFrameOnly: true)
    }

    func userContentController(_ controller: WKUserContentController, didReceive bericht: WKScriptMessage) {
        guard let opslag = bericht.body as? String else { return }
        try? Data(opslag.utf8).write(to: Self.bestand, options: .atomic)
    }
}
