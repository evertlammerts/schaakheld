import WebKit

/* iOS mag de opslag van WebKit leegmaken, als de telefoon vol raakt of de app
   lang niet open was. Daarom houdt de app zelf een kopie bij van alles wat de
   pagina bewaart, en krijgt een pagina met een lege opslag die terug. */
final class Kopie: NSObject, WKScriptMessageHandler {
    static let adres = "/kopie"

    static let bestand: URL = {
        var map = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Kopie", isDirectory: true)
        try? FileManager.default.createDirectory(at: map, withIntermediateDirectories: true)
        /* Uit een reservekopie op een tweede telefoon gezet, zouden twee
           apparaten onder dezelfde id tellen en raakt er bij sync XP kwijt. */
        var waarden = URLResourceValues()
        waarden.isExcludedFromBackup = true
        try? map.setResourceValues(waarden)
        return map.appendingPathComponent("opslag.json")
    }()

    static let script = WKUserScript(source: """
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
        })();
        """, injectionTime: .atDocumentStart, forMainFrameOnly: true)

    func userContentController(_ controller: WKUserContentController, didReceive bericht: WKScriptMessage) {
        guard let opslag = bericht.body as? String else { return }
        try? Data(opslag.utf8).write(to: Self.bestand, options: .atomic)
    }
}
