# Tests

`./test.sh` draait alles en faalt als een suite rood is of afbreekt.

| Suite | Bestanden | Draait op |
|---|---|---|
| engine | `test-engine.js` (perft-counts zijn heilig), `orakel-engine.js` | jsc |
| flow | `flow-test.js`, `orakel-flow.js`, `orakel-flow-5.js`, `orakel-flow-6.js`, `orakel-versies.js`, `orakel-draak.js` | jsc, DOM-shim |
| twee apparaten | `twee-apparaten.js`, `orakel-twee.js`, `orakel-twee-6.js`, `orakel-paar.js`, `orakel-kamer.js`, `orakel-verhuis.js` | jsc, DOM-shim, gedeelde nep-server |
| sleutel van een kamer | `kamersleutel.mjs` | node, met de echte Web Crypto |
| server | `server/*_test.go`, ook `orakel_test.go` en `potje_test.go` | go |
| beleid en cache | `csp.mjs`, `sw-test.mjs` | node |
| tekening van Turbo | `draak.mjs`, `tools/make-icons.py toets` | node, uv |
| kleuren | `kleuren.mjs` | node |
| layout | `layout/run.mjs` | WebKit via playwright-cli |
| nginx | `nginx/run.sh`, `nginx/oudelogs.sh`, `nginx/samenvoegen.sh`, `nginx/certificaat.sh`, `nginx/uitrol.sh` | nginx en openssl, sh |
| compatibiliteit | `tools/compat/` (eigen README) | node |
| koppelen | `koppel-cpace.mjs` | node, met de echte Web Crypto |
| ios | `ios/Tests/`, via `ios/test.sh` | Xcode, iOS-simulator |

De runners `run-engine.js`, `run-flow.js` en `run-twee.js` laden de
bronnen uit `src/` en dan de testbestanden. Een nieuw testbestand komt daar
bij; de functie van een orakelbestand van de flowsuite of de
tweeapparatensuite wordt aan het eind van `flow-test.js` of
`twee-apparaten.js` aangeroepen, en `orakel-engine.js` draait zodra het
geladen is.

## Wat staat waar

- `test-engine.js`: perft, mat en pat, de ruil-oordelen en de generatoren
  van de opdrachten.
- `orakel-engine.js`: de regels over schaken die in de engine wonen. De
  voorraden van de Trucendoos, Red je stuk en Koning ontsnapt (leesbaar,
  legale antwoorden, het type klopt, genoeg per type, een diepe steekproef
  per type), veilig of valstrik, het blunder-alarm, herhaling tellen, de
  knopenbudgetten van Super Turbo en de live generatoren, en het
  belangrijkste moment.
- `flow-test.js`: de flowtests per scherm, en de compat-tests die een
  profiel van de vorige release en van nu laden.
- `orakel-flow.js`: één apparaat. Bewaren en hervatten, de afgelopen
  potjes tegen Turbo die het apparaat bewaart en de voorraad met de
  stellingen van hun gemarkeerde zetten, terugkijken op een afgelopen
  potje en Waarom bij een stip, het speelscherm, Thuis en
  de kaart Verder, het weekdoel, Ik en de instellingen, en de schermen
  voor vrienden zonder vriend erbij.
- `orakel-flow-5.js`: de schaakinhoud zoals een kind hem ziet. De
  oefeningen en wat een foute poging zegt, Turbo's zinnen in de strook,
  het blunder-alarm, herhaling, en de eindkaart met het belangrijkste
  moment.
- `orakel-flow-6.js`: één apparaat met de staat van een paar vrienden in
  de opslag en geen vriend erbij. De kaart en "Ook nog", stille potjes,
  de grens van acht potjes, een vriend weghalen, uitdagen voor later en
  intrekken.
- `orakel-versies.js`: de tabel van `staatNa(staat, actie, rol, nu)`,
  de functie die zegt wat een handeling met de staat van een paar doet:
  voor elke fase elke handeling van beide rollen, wat mag en wat er dan
  staat. Ook het verzegelen (één lengte, heen en terug, onleesbaar is
  `null`) en de versie.
- `orakel-draak.js`: Turbo als tekening. Waar een kind hem ziet, wat een
  schermlezer zegt, de schildpad die een plaatje van een vriend blijft, en
  een naam met HTML erin die een naam blijft.
- `twee-apparaten.js`: samen spelen, koppelen en sync, met de helpers
  `samenSpelen`, `speel`, `typ` en `scanQR`.
- `orakel-twee.js`: samen spelen in een kamer, vrienden worden, uitnodigen
  en koppelen, met de helpers `wordenVrienden`, `nodigUit` en `zegt` (wat
  een kind nu leest).
- `orakel-verhuis.js`: verhuizen van de twee oudere adressen
  (evert.lammerts.online en schaakheld.app) naar schaakdraak.app.
  `orakelVerhuisFlow` (in de flowsuite) legt de route van de doos op de
  nep-server vast, toont de kaart, maakt de code en bevriest de oude
  kopie, en legt vast waar een lege kopie naar wijst;
  `orakelVerhuisTwee` (in de tweeapparatensuite) verhuist een apparaat naar
  een app op een andere origin: de doos, een doos van een vreemde, de vraag
  met de naam, de vraag in een Safari-tab, de wedloop om de doos, een doos
  die er niet meer is, het wissen van de oude kopie (ook van een kopie die na
  Terug weer speelt, met `schaakheld-verdwenen`), een bevroren kopie met
  vrienden en een kamer, de rij van een paar voor de import, een app met een
  eigen profiel (en hoe die twee toch bij elkaar komen), twee apparaten die op
  hetzelfde moment aankomen, een oude kopie die na Terug verder speelt terwijl
  een app haar doos heeft (wat allebei verdienen, telt op, en een einde telt één
  keer), een oude kopie die blijft tot de server alles heeft, en het grootste apparaat, waarvan de suite de doos meet en
  afdrukt. Ook de keten over alle drie de adressen, een code en een lege kopie
  van de vorige versie, een link die op een ouder adres opengaat, en een kamer,
  een koppeling en een doos tussen twee apparaten die de server onder een andere
  naam bereiken.
- `orakel-twee-6.js`: potjes met vrienden die dagen duren, zoals de
  kinderen het zien. Helpers: `tijd(ms)` en `tijdFijn(ms)` laten de wereld
  in stapjes van 2,5 s of 50 ms lopen, `schuifKlok(ms)` verzet de datum,
  `opent(app)` is een kind dat de app opent, `vriendenpotje(a, b)`,
  `daagUit(van, fid, naam)`, `tweedeApparaat(app)` en `oudeServer` (een
  server zonder staten met een versie).
- `orakel-paar.js`: de staat van een paar op de server. Schrijven met de
  gelezen versie en wie dan wint, een antwoord dat zoekraakt, wachten
  zonder netwerk en na een herstart, één keer tellen per kind en per
  apparaat, de veertien dagen op de klok van de server, een verloren staat
  die een apparaat terugschrijft, een nieuwere of onleesbare staat die
  blijft staan, en een willekeurige reeks handelingen op vier apparaten.
- `orakel-kamer.js`: de sleutel van een kamer. Een relay die zijn eigen
  sleutels ertussen zet, op elke route; één uitwisseling per verblijf; elk
  bericht verzegeld, en wat opnieuw of later komt, valt weg; een potje van
  500 halve zetten onder de 4 KiB van de relay; vrienden uit de sleutel; een
  maatje met een oudere app en een bewaard potje van voor de sleutel. Bij een
  speelcode: koppelen op het eerste woord, CPace over de tweede woorden,
  nieuwe woorden na een uitwisseling die mislukt, en nooit twee keer dezelfde
  vier woorden.
  Helpers: `zetRelay(haak)` zet de relay van hierboven met een haak die
  teruggeeft wat aankomt (niets: het bericht zelf, `null`: niets, een tekst
  of een lijst teksten: die ervoor in de plaats); `relayErtussen(app, raad,
  woorden, alleenWoorden)` is een relay met eigen sleutels (`raad` is wat
  hij van het geheim van een link of uitnodiging denkt, `woorden` zijn gok
  voor het wachtwoord van een speelcode); `kNaRelay` zegt wat beide
  kinderen dan moeten zien; `kLink(a, b)` brengt twee kinderen met een
  speellink in een kamer en `kVerbonden()` doet dat met twee nieuwe
  kinderen tot ze verbonden zijn; `kUitnodigingPotje()` is een potje van twee
  vrienden in de kamer van een uitnodiging, met een zet van elk;
  `kOvername()` zet twee vrienden in de kamer van een uitnodiging, met een
  tweede apparaat van de gast dat het stoeltje kan overnemen, en
  `kHoudGastheer(a)` houdt het eerste bericht en de tag van de gastheer
  tegen zolang `houd` van wat het teruggeeft waar is;
  `kWoorden(a, b)` verbindt twee kinderen met een speelcode en geeft hun
  woorden; `kTelKijk(app)` telt vanaf nu elk "kijk" dat de app van de ander
  aannam, om een bericht dat de relay opnieuw aflevert te zien wegvallen.
- `kamersleutel.mjs`: de wiskunde van de sleutel met de echte Web Crypto van
  node. Het haalt de functies uit `src/tail.html`, tussen de twee
  kommentaarregels die het blok openen en sluiten, en nooit uit een kopie.
- `server/orakel_test.go` en `server/potje_test.go`: de server, met het
  schrijven met een versie, twee schrijvers tegelijk en de schijf.
- `draak.mjs`: geen schildpad meer in wat iemand leest, behalve als plaatje
  van een kind, en elke tekening in de pagina wijst naar een symbool dat er
  is. Dat `src/draak.html` is wat `tools/make-icons.py` schrijft, toetst
  `test.sh` met `make-icons.py toets`.
- `csp.mjs`: het Content-Security-Policy in `index.html`: de hash van het ene
  script, geen ander script, geen handler, en de lijst directieven.
  `sw-test.mjs`: `sw.js` met een nep-cache: een foutantwoord komt in de cache
  nooit, een goed antwoord wel.
- `kleuren.mjs`: rekent met de kleuren uit de gebouwde `index.html`. Alles wat
  op het bord getekend wordt (de laatste zet, een gekozen stuk, een hint, de
  tekens, de pijlen) heeft op elk vak van elk bord een kleur die minstens
  dE 20,8 (CIE76) van het vak verschilt; wat op een ouder bord al lager zat,
  staat met zijn getal in `AL_LAGER` en mag niet verder zakken. Ook: tekst op een groene knop
  haalt 4,5 op 1, dat groen is een ander groen dan dat van "goed", en XP,
  sterren en de gele pijl zijn goud. Een bord of een kleur erbij: hier faalt
  het als die niet afsteekt. De test rekent alleen met kleuren: of een rand
  breed genoeg is of verborgen wordt, ziet hij niet.
- `layout/run.mjs`: alles wat op schermmaten hangt. Elke melding van de
  browser over het beleid van de pagina laat het geval falen.
- `koppel-cpace.mjs`: de wiskunde van koppelen met vier woorden (CPace op
  P-256). Het leest het stuk tussen `begin cpace` en `einde cpace` uit
  `src/tail.html`, nooit een kopie, en rekent na met de echte Web Crypto
  van node en een eigen kaart naar de kromme: de vaste waarden, beide kanten
  dezelfde sleutel en een ander woord een andere, de controle van een deel
  van de ander, en vaste vectoren voor het punt G. De DOM-shim rekent nep:
  twee kanten worden het daar alleen eens met dezelfde woorden.

## Het orakel: gedrag dat nog niet gebouwd is

Een testnaam begint met een nummer tussen haken, bijvoorbeeld
`[1.2] pauze: ...`; tests met hetzelfde nummer leggen samen één gedrag
vast. Zolang dat gedrag niet gebouwd is, staat zijn test er als "nog niet
gebouwd": het blok moet falen (een controle die mislukt of een
uitzondering), dan blijft de suite groen; slaagt het toch, dan is de suite
rood. Wie het gedrag bouwt, zet in dezelfde commit zijn tests om en
verandert niets aan het blok zelf. Moet het blok anders, dan verandert het
gedrag zelf: dat is een ontwerpkeuze, geen testreparatie.

| Suite | Nog niet gebouwd | Gebouwd |
|---|---|---|
| engine | `nogNiet('[n.m] ...', function (check) {...})` | `regel('[n.m] ...', ...)` |
| flow, twee apparaten | `nogNiet('[n.m] ...', async check => {...})` | `regel('[n.m] ...', ...)` |
| server | `nogNiet(t, "[n.m] ...", func(t tb) {...})` | het blok rechtstreeks met `t` |
| layout | het nummer staat niet in `GEBOUWD` | het nummer staat in `GEBOUWD` |

Elke suite bewijst dit mechanisme zelf (`orakelZelftest` in `harnas.js`,
het proefblok bovenin `orakel-engine.js`, `TestOrakelMechanisme`,
`zelftest()` in `layout/run.mjs`). Een engine-blok dat lang zoekt,
controleert eerst goedkoop of wat het nodig heeft er is, zodat het snel
faalt zolang het gedrag niet gebouwd is.

## Een flowtest of tweeapparatentest schrijven

`harnas.js` geeft elke test een of meer verse app-instanties, elk met een
eigen DOM, opslag en adresbalk; de nep-server, de relay en de klok zijn
gedeeld.

- `maakApparaat(naam, opties)`: een kind met een naam. Opties: `opslag`
  (vooraf gevuld: een bewaard potje, een document van nu), `beweging: true`
  (de app laat een stuk schuiven; standaard vraagt de shim minder beweging,
  zodat een zet meteen staat), `klokAf` (de klok van dit apparaat loopt
  zoveel ms voor of achter) en `locatie` (de adresbalk, standaard met de
  origin `https://test.local`; `maakLocatie(origin, pad)` maakt er een
  op een andere origin, zoals `maakLocatie('https://schaakdraak.app', '/')`).
  Twee apparaten op twee origins zijn twee adressen in één browser: elk een
  eigen opslag, en elk verzoek draagt de `Origin` van zijn adresbalk.
  `app.netwerk.haak = (url, o, fetch) => ...` stuurt de verzoeken van
  alleen dit apparaat.
- `__server.relay = (bericht, van, stuur, naar) => ...` maakt de relay kwaad
  voor één test: elk bericht tussen twee stoeltjes gaat erdoor, en alleen
  wat `stuur(bericht)` krijgt, komt bij de ander (`naar`, of `null`
  zolang er niemand is). Aan het eind van elke test staat de relay weer
  gewoon.
- `verzegelParen(opslag)` verzegelt de staten van een paar die een test in
  de opslag zet, zoals een apparaat ze bewaart: als tekst, met de versie.
- `herlaad(app)`: de app gaat dicht (timers en sockets stoppen) en start
  opnieuw op dezelfde opslag, hetzelfde netwerk en dezelfde scheve klok.
  Roept de app zelf `location.reload()` aan, dan gebeurt hetzelfde, en het
  object `app` is daarna de nieuwe start; `location.herladen` telt hoe vaak.
- `wacht(ms)`: de timers die binnen `ms` vallen lopen af, en de beloftes
  erna; standaard vijf seconden. De klok gaat niet verder dan de laatste
  timer die afliep: wie echt N seconden verder wil, zet eerst een timer op
  N seconden. `zagOoit(vraag, ms)` loopt in stapjes van 50 ms en zegt of
  de vraag onderweg ooit waar was (voor wat maar even in beeld is).
- `wacht` laat eerst de timers lopen en dan pas de beloftes, binnen één
  aanroep alle timers achter elkaar. Laat een tik een verzoek en een timer
  van seconden tegen elkaar lopen (de koppelcode wacht hoogstens vijf
  seconden op de sync), dan wint zo altijd de timer, wat in een browser
  niet kan. `await microtaken()` na de tik laat eerst de beloftes lopen,
  zonder de klok; begint een timer zo'n wedloop, dan loopt `zagOoit` in
  stapjes waartussen de beloftes hun beurt krijgen.
- `zetDatum('2026-11-16T09:00:00')` zet de datum voor de rest van de test;
  `Date` loopt daarna mee met de klok van de timers. Zonder `zetDatum` is
  `Date.now()` de echte klok van de machine, en veroudert er niets: een
  test over minuten of dagen heeft `zetDatum` nodig.
- Tikken zoals een kind: `zet(app, 'e2e4')` en `tikVeld(app, veld)` via
  de tikhandler van het bord, `tikTekst(app, 'Volgende')` op wat er op een
  knop staat, `app.tik(id)` op een element met een id, `tikEl(app, el)` op
  een element uit `querySelectorAll`, `tikInRij(app, fid, tekst)` op een
  knop in de rij van een vriend, `vulIn(app, veld, tekst)` in een
  invoerveld, `startPotje(app, niveau)`, `startOefening(app, soort)`,
  `geefOp(app)` en `biedRemise(app)`.
- Een kind tikt alleen wat het ziet. Een tik op een element dat zelf of via
  een ouder verborgen is (de klasse `hidden`, of `display: none`), dat niet
  meer in de pagina hangt, of dat achter een open venster ligt, gooit een
  fout en laat de test falen; `tikTekst` ook als geen knop in beeld die
  tekst draagt. Een knop die uit staat, doet niets. Vragen of iets te
  tikken valt: `kanTikken(app, tekst)`, `tikbaar(app, el)` (geeft de reden,
  of `''`), `knopTeksten(app)`.
- Kijken: `tekstVan(app, id)` en `app.scherm()` (de hele tekst van het
  open venster) lezen alleen wat in beeld is, zonder verborgen delen en met
  tekens zoals ze er staan; `zichtbaar(app, id)` kijkt ook naar de ouders.
  Verder `toastTekst(app)`, `opgeslagen(app, sleutel)`, `app.fen()`,
  `opThuis(app)`, `opSpeelscherm(app)`, `turboPotje(app, niveau)`,
  `samenPotje(app)`, `vriendenpotjeMet(app, fid)`, `ookNogRegels(app)` en
  `vriendRijTekst(app, fid)`.
- Netwerk per apparaat: `geenNetwerk(app)` breekt de open lijnen (code
  1006) en laat `fetch` falen, nieuwe lijnen gaan niet open;
  `weerNetwerk(app)` zet het terug. Het blijft bij een herstart. De
  nep-server ziet een gebroken lijn meteen en zegt het de ander; de echte
  server merkt het pas bij zijn ping, elke dertig seconden. Wie "de server
  merkte niets" wil naspelen, roept de sluithandler van de app zelf aan.
- In het blok: `check('wat er moet kloppen', voorwaarde)`. De oudere tests
  in `flow-test.js` en `twee-apparaten.js` gebruiken `ok(naam, voorwaarde)`.

Een opdracht klaarzetten mag via de binnenkant van de app, zoals de
bestaande tests doen; beantwoorden nooit. Een kind tikt, dus een test ook:
een fout die alleen in de tikhandler zit, bleef maanden onzichtbaar omdat
een test de functie erachter direct aanriep.

De namen die de tests nodig hebben (ids, het formaat van een opgeslagen
rondje, `nextStep`, `staatNa`) horen bij de app: wie er een verandert,
past de tests in dezelfde commit aan.

## De DOM-shim

`dom-shim.js` speelt de browser na zonder opmaak. Hij kent de vaste opmaak
van `src/head.html` (ids, klassen, tekst), zoekt met `querySelectorAll` in
de HTML die de app schrijft (enkelvoudige selectors), en onthoudt
`scrollTo` en `scrollIntoView`. Waar het op maten aankomt, is de shim
blind: dat hoort in de layoutcontroles.

De tekening van Turbo (een `svg` met de klasse `turbo`) is in `tekstVan`,
`knopTekst` en `app.scherm()` het teken 🐲, zodat een test "🐲 Turbo won" van
"🏆 Gewonnen" kan onderscheiden. `textContent` geeft hem niet, zoals in een
browser. 🐢 in een test is dus altijd het plaatje van een kind. Wat een
schermlezer hoort, staat in de attributen van de `svg`.

Zoals een browser maakt elke `innerHTML` nieuwe elementen: met de klassen,
data en inhoud uit de opmaak, zonder de luisteraars van de oude. Een
element zonder id is een object, welke ouder je ook doorzoekt. `remove()`
haalt een element echt weg. Anders dan een browser volgt de tekst van een
ouder een kind niet: zet de app `textContent` op een deel van een kaart,
dan leest een test dat deel via zijn id, niet via de kaart.

De nep-server heeft de semantiek van `server/`: koppelcodes, profielen,
kamers, paren, brievenbussen voor uitnodigingen, en de staten van een paar
met hun versie (`POST /v1/potje`: schrijven met de gelezen versie, `409`
met de staat van nu, dertig dagen, hoogstens 1024), en de verhuisdozen
(`/v1/verhuis/<id>`, `__server.dozen`: een keer schrijven, de claim met
`DELETE`, een dag, hoogstens 4 MiB). De grenzen van de
nep-server zijn de testwaarden van `newTestServer` in `server/server_test.go`
(64 kamers, 512 uitnodigingen, 1024 staten van een paar), niet de
standaarden van de server. Behalve bij de verhuisdozen: daar gelden de
standaarden, 64 tegelijk (`MAX_VERHUIS`) en tien per dag
(`__server.doosVenster`, voor het ene adres dat de nep-server kent), en de
nep-server weigert in de volgorde van de Go-server: eerst wat geen body
nodig heeft (429, 409, 503), dan 413 en 400. Na elke test is het venster leeg. `__server.klok` schuift de klok van de server
vooruit, `__herstartServer()` is een crash of
een herstart van de machine: het gooit weg wat alleen in het geheugen staat,
breekt elke open lijn en houdt de staten die op schijf staan.
`__herstartServerNetjes()` is een geplande herstart, zoals de stop en de
overdracht in `server/overdracht.go`: elke open lijn van een kamer gaat dicht
met 1012 en de reden `herstart`, en elke tabel blijft. `__potjesKwijt()`
speelt een verloren map met staten na. Hou de nep-server gelijk met de
Go-code.

Zoals de server laat de nep-server alleen de origins van zijn lijst toe
(`__server.origins`: het oudste adres, schaakheld.app, schaakdraak.app, de
iOS-app en `https://test.local`): een verzoek met een andere `Origin` krijgt 403, en
een lijn naar de relay gaat niet open. Een test die een ander adres nodig
heeft, zet het erbij; na elke test staat de lijst terug.

De nep-WebCrypto controleert ook wat AES-GCM verzegelde: een veranderde
byte, een ander stuk erachter of een verkeerde sleutel laat het openen
falen, en verzegelen kost zestien bytes, zoals echt. `navigator.clipboard`
is een nep-klembord: `tekst` is wat erop staat, en met `lezen = false`
weigert `readText` zoals een browser zonder toestemming. Na elke test is
het leeg.

De nep-server sluit een lijn zoals `server/room.go`: een onbekende kamer of
een fout stoeltje met 1008 en de reden `onbekend`, een kapotte join met
1008 `eerst joinen`, een overgenomen stoeltje met `{"t":"stoel"}` en dan
1006, een bericht van meer dan 4 KiB met 1009. Zonder netwerk gaat een lijn
nooit open en sluit hij met 1006 zonder reden; de app sluit zelf met 1005.

Een test kan de relay vijandig maken (`__server.relay`, zie boven).
`__server.relayLog`, een lijst, krijgt elk bericht dat een speler stuurde
(`{kamer, van, data}`). `__server.lever(sock, data)` stuurt een eigen
bericht naar een stoeltje. De nep-WebCrypto kent ook ECDH op P-256 (een
publieke sleutel van 65 bytes die met 4 begint, en een punt dat dat niet
is, weigert hij), HMAC (`sign` en `verify`) en HKDF; hij is symmetrisch en
rond-trippend, en een verkeerde sleutel faalt. Een gemaakte publieke sleutel
telt als geheim maal het basispunt, en ECDH geeft een x op de echte kromme:
zo geven ECDH en CPace aan beide kanten hetzelfde.

## De nginx-suite

`nginx/run.sh` start een wegwerp-nginx met de configbestanden van de kit
(`tools/hetzner/bestanden/nginx.conf` en `nginx-schaak.conf`, met alleen
paden en poorten veranderd, en een zelfondertekend certificaat) en een
nepbackend die 200 geeft en het adres opschrijft dat nginx doorgeeft. Het controleert dat het toegangslog een
profielnummer maskeert, ook in de spellingen `//v1/profile/x`,
`/v1/./profile/x` en `/v1/%70rofile/x`, zonder query en met een rest die
niet uit kleine letters bestaat (een spatie, een hoofdletter), een lege id en een
geweigerde verzoekregel, dat een vloed
verzoeken op `/v1/profile/` 429 geeft en geen regel in `error.log` zet, en
dat dezelfde vloed op `/v1/room` de limiet nog wel logt. De vloed gaat
tegelijk (`xargs -P`), zodat de 429's niet van de snelheid van de machine
afhangen. Onder de namen `schaakdraak.app` en
`schaakheld.app` (via `curl --resolve`) serveert nginx de gebouwde app uit de repo: elk bestand byte voor byte met zijn
soort, `no-cache` op `/`, `/index.html` en `/sw.js`, ook daar
`Strict-Transport-Security`, op elk antwoord `frame-ancestors 'none'`, en elk
ander pad een 404 dat de backend nooit ziet. Bouw dus eerst met `./build.sh`.
Onder `api.schaakdraak.app`, `schaak.bottledbits.com` en
`schaak2.bottledbits.com` komt elke route bij de backend, met die naam in kleine
letters en zonder poort in `Host`; daarop rust de telling per naam in de metrics. Een verhuisdoos van precies 4 MiB
komt door naar de backend en een byte meer is 413, terwijl de andere routes
al 200 KB weigeren; het toegangslog schrijft het pad van een doos als
`/v1/verhuis/-`, en geen log bevat het nummer van de doos. Tot slot draait
het `kijk_masker`, de controle van de uitrol uit
`tools/hetzner/bestanden/oude-logs.sh`: met de config van de kit zegt hij
niets, en na een reload zonder het masker van `/v1/profile/` of van
`/v1/verhuis/` noemt hij precies die route.

`nginx/oudelogs.sh` controleert `wis_oude_logs` uit
`tools/hetzner/bestanden/oude-logs.sh` op een tijdelijke map: de geroteerde
logs (ook `.gz`) zijn weg, de levende leeg met eigenaar en modus, het merk is
geschreven en een tweede keer verandert niets. Dat draait overal.

`nginx/samenvoegen.sh` controleert `samenvoegen` uit
`tools/hetzner/bestanden/samenvoegen.sh`: het override-bestand van de bouncer
houdt de `api_key` en zijn modus 0600, de regels van de kit staan er eenmaal
in, een tweede keer verandert niets een bestand met een ingesprongen regel
blijft ongemoeid, lege regels en commentaar blijven staan, en een falende
`awk` of een map zonder schrijfrecht laat het oude bestand zoals het was. Ook dat draait overal.

`nginx/certificaat.sh` controleert `certificaat_voor_namen` uit
`tools/hetzner/bestanden/certificaat.sh` met nagemaakte DNS en certbot: wanneer
er een certificaat komt, dat een naam zonder adres of zonder certificaat de
uitrol laat falen, en dat het certificaat van de namen die werken dan blijft. Ook
dat draait overal, met openssl.

`nginx/uitrol.sh` draait de echte laatste stappen van
`tools/hetzner/op-de-machine.sh` op een tijdelijke map: de pagina van de app komt
pas op schijf als elke naam een certificaat heeft, en anders blijft de vorige
staan. Daarna draait het `uitrol.sh` helemaal, met nagemaakte `ssh`, `curl`, `go`
en `git`: wat het per naam controleert en zegt. Het raakt geen machine en draait
overal.

`./test.sh` draait `nginx/run.sh` alleen met `nginx` en `openssl` op het
pad, anders geeft het een WAARSCHUWING. nginx staat niet op de laptop; op de
devbox, na een rsync van de werkmap naar een map daar (zonder `.git`):
`nix shell nixpkgs#nginx nixpkgs#openssl -c bash test/nginx/run.sh`.

## Een layoutcontrole schrijven

`layout/run.mjs` serveert de build met `tools/dev.sh` op poort 8719, of op
`LAYOUT_POORT` als twee bomen tegelijk draaien (`DEV_SH` wijst desgewenst
een ander dev.sh aan), en draait elk geval in een verse pagina van de
sessie `fd-layout-<poort>`. De gevallen draaien verdeeld over vier
browsers tegelijk, elk met een eigen server op de poort plus 100, 200 en
300 (`LAYOUT_DELEN=1` draait ze achter elkaar in één browser). Een geval
mag dus niets nodig hebben van het geval ervoor: `vers` begint met een
lege opslag en bovenaan de pagina. Met `LAYOUT_ALLEEN=<regexp>` draaien alleen
de gevallen met een controle waarvan de naam past; `LAYOUT_FOTOS=<map>`
bewaart daar een foto van elk scherm waar een geval `foto(naam)` voor
vraagt. Geeft de browser op een geval geen antwoord,
of doet een geval geen enkele controle, dan faalt de suite, ook voor
gedrag dat nog niet gebouwd is. Een geval in `GEVALLEN` heeft de namen van
zijn controles (`regels`) en de code die in de pagina draait:

- `vers(B, H, opslag)`: een verse pagina van B bij H met een kind met een
  naam, en eventueel meer in de opslag (staten van een paar worden
  verzegeld zoals een apparaat ze bewaart);
- tikken zoals een kind: `klik('#id', '.oude-selector')`,
  `klikTekst(/Volgende/)`, `zet('e2e4')`, `startPotje()`,
  `startOefening('scan')`;
- meten: `rect('#board')`, `binnen(rect, B, H)`, `gelijk(a, b)`,
  `pagina()`, `laatsteOnder()`;
- `check(naam, 'wat er moet kloppen', voorwaarde)`.

De run duurt minuten, niet seconden. Ruim sessies op en lees nooit "het
nieuwste bestand" in `.playwright/out/`: andere sessies schrijven daar
ook.
