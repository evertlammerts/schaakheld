# SchaakHeld: werkafspraken

## Wat dit is

Nederlandstalige schaaktrainer voor Oscar (9), single-file webapp. Zie
README.md voor de spelvormen en de opbouw.

## Bouwen

- `./build.sh` bouwt uit `src/` twee bestanden:
  - `index.html`: standalone met doctype, viewport en PWA-tags (GitHub
    Pages). `head.html`, dan `engine.js`, `koning.js`, `trucs.js`,
    `words.js`, `qr.js`, `jsqr.js` en `tail.html` staan er inline in.
  - `sw.js`: service worker uit `src/sw.js`. De cacheversie is een hash
    van `index.html`, dus een vergeten versie-bump bestaat niet. Wel na
    elke src-wijziging opnieuw bouwen en de gegenereerde bestanden mee
    committen, anders serveert Pages een oude cacheversie.
- Bewerk nooit `index.html` of `sw.js` direct. Altijd `src/` aanpassen en
  opnieuw bouwen.
- Gegenereerd, niet met de hand bewerken:
  - `src/words.js` en `src/words-nl.txt` (de woorden voor koppel- en
    speelcodes) uit `uv run tools/make-wordlist.py`.
  - `src/koning.js` (de puzzels van Koning ontsnapt) uit
    `tools/make-koning.js`, en `src/trucs.js` (de trucs van de Trucendoos
    en de opdrachten van Red je stuk) uit `tools/make-trucs.js`. Een
    opdracht goed controleren kost seconden per stelling, op een trage
    telefoon tientallen; daarom gebeurt het vooraf met node (op de
    devbox), met een diepere hercontrole. Werkers zoeken parallel, elk naar
    een eigen bestand, en `merge` schrijft de voorraad. `make-koning.js
    toets` doet de diepste controle in delen. De zoektochten van de engine
    tellen knopen, geen tijd: `make-trucs.js` vindt met hetzelfde zaad
    dezelfde stellingen. Live gemaakt worden alleen Speurogen en De Beste
    Zet (kiezen uit drie, veilig of valstrik); de Trucendoos, Red je stuk
    en Koning ontsnapt vallen alleen op de live generatoren terug als hun
    voorraad leeg of onleesbaar is.
  - App-iconen uit `tools/make-icons.py` (pure stdlib, reproduceerbaar); de
    PNG's staan in de repo-root en worden meegecommit.
- De waarden van Turbo's stappen ertussen (`TURBO_STAPPEN` in
  `src/engine.js`) zijn gemeten met
  `node tools/turbo-ladder.js <paren> <potjes> <zaad>`, met als paren
  `buren`, `twee` of een lijst als `5-6,12-13`, en daarna eventueel het
  aantal processen en `stap=waarden`. De tool laat stappen tegen elkaar
  spelen, elke speler met een eigen engine, elke opening vier halve zetten
  zomaar en met beide kleuren, en drukt per paar winst, remise en verlies
  van de sterkere stap af en zijn score. Hetzelfde zaad geeft dezelfde
  tabel; `stap=waarden` meet een kandidaat zonder `src/engine.js` te
  veranderen. Na zo'n opening staat geen stelling meer in het openingsboek:
  wat het boek een stap oplevert, zit niet in de getallen. Wie een stap ertussen verandert, meet opnieuw: elke stap
  scoort over 240 potjes tussen 60 en 75 procent tegen de stap eronder. De
  engine-suite legt de vorm van de groepen vast (`[7.6.2]`) en vraagt ook
  iets van de getallen: stap 15 zoekt minder posities dan de eerste ronde in
  de stellingen van `[7.6.6]` (2125), en een grens tussen 12.000 en
  ongeveer 20.000 posities faalt de opzet van `[7.6.9]`. Alle buren met 240
  potjes en alle paren van twee uit elkaar met 120 kosten op acht processen
  een uur of langer; de paren met stap 19, 20 en 21 zijn verreweg het
  duurst.
- `src/qr.js` is de eigen QR-encoder (geverifieerd via round-trip-decoderen
  met OpenCV). `src/jsqr.js` is jsQR, de QR-lezer, meegeleverd en
  geminificeerd; bij een update het hele bestand vervangen.
- De server (koppelcodes, profiel-sync, de relay van de kamers, de
  brievenbussen voor uitnodigingen en de staat van een paar vrienden) staat
  in `server/`, Go. Naast de standaardbibliotheek gebruikt hij één pakket,
  `github.com/coder/websocket` voor de relay, meegeleverd in
  `server/vendor/`. Tests draaien via `./test.sh` als er een go-toolchain
  is, anders op de devbox: `nix shell nixpkgs#go -c go test ./server/...`.
- De server draait op de homelab (Nix, `services/schaakheld.nix` in de
  homelab-repo) of op de Hetzner-server die `tools/hetzner/` volledig
  beschrijft: `tools/hetzner/uitrol.sh [NAAM...]` bouwt de gecommitte server,
  zet hem met alle config op de machine en controleert de commit via de
  metrics; de README daar zegt hoe de machine ontstaat (`maak.sh`) en hoe je
  de metrics leest. Op die machine wordt niets met de hand gezet. Een uitrol
  herstart de server met een overdracht: de koppelcodes, kamers, koppelingen
  en uitnodigingen gaan via `/run/schaakheld/overdracht.json` naar de
  volgende start, en systemd houdt 8484 en 9484 open, zodat een verzoek
  tijdens de herstart wacht in plaats van te falen. Een crash,
  `systemctl stop` of een herstart van de machine verliest die vier tabellen.
  `node tools/hetzner/rook.mjs https://NAAM --herstart` controleert een
  herstart van buiten. Voor de homelab geldt de homelab-repo.
- `tools/dev.sh start [MAP] [POORT]` serveert een build op
  `http://127.0.0.1:POORT` met een eigen Go-server op POORT+1000, en zet in
  elke pagina die lokale server als `schaakheld-server`. De server staat
  precies die ene origin toe, dus altijd `127.0.0.1`, nooit `localhost`.
  Eerst `tools/dev.sh status` voor `stop` of `reset`: poorten worden
  gedeeld.
- `tools/compat/` is de compatibiliteitspoort (eigen README); alleen daar
  staan npm-pakketten. De app zelf heeft geen dependencies.

## Profiel

- Het profiel is een state-based CRDT (`DOC`, de waarheid in localStorage
  onder `schaakheld1`) met een platte weergave (`P`) waar de UI uit leest.
  Tellers schrijf je met `bump(pad, n)`, weektellers met
  `bumpWeek(sleutel, n)` (pad `wk.<isoweek>.<sleutel>`),
  naam/thema/instellingen/weekdoel met `setPref`, trofeeën met `addBadge`,
  opdrachtresultaten met `logResult(spel, moeilijkheid, ms, sterren)` (de
  vorm-log, 28 dagen) en vrienden met `setFriend(id, f)` (LWW per vriend).
  De vorm-log en de weektellers kennen ook de soort `eigen`, de oefening
  Herkansing; geen weekdoel vraagt erom (`DOEL_SPELLEN`), en ze heeft geen
  eigen teller of trofee.
  Een winst op een andere stap dan 1, 11 of 21 telt ook in
  `c.stap.<stap>`; de winsten op stap 1, 11 en 21 volgen uit `wins`,
  `c.winsL2` en `c.winsL3` (`winsOp`). Nooit rechtstreeks `P.xp += n` schrijven: dat raakt alleen
  de weergave en is weg na herladen.
- Per apparaat, in `DOC.loc`, nooit samengevoegd: streak, lastLevel,
  lastKind, lastSeen, weekSeen, shownBadges (de trofeeën die dit apparaat
  al liet zien) en de dag (`P.day`): de winsten van vandaag per stap,
  onder de sleutels van het bewaarde potje (de derde winst van de dag op
  een stap of sterker geeft 15 XP), en `vriend`,
  de dagteller voor de XP van een potje met een ander kind. Die telt per
  kind, onder de id van de vriend of onder de naam zolang ze nog geen
  vrienden zijn; worden ze vrienden, dan gaat de telling van vandaag mee
  naar de id van de vriend. De UI schrijft die velden direct in `P` en
  `saveP()` neemt ze mee. Ook per apparaat: `geteld`, per vriend de id's
  van de laatste acht potjes op de staat die dit apparaat telde. Een einde
  telt op het ene apparaat waarvan het merk in de staat staat, en de id
  komt in dezelfde opslag als de tellers, zodat een herstart nooit twee
  keer telt.
- Koppelen: een apparaat dat een profiel overneemt, schrijft een 0 onder
  zijn eigen id in de XP-teller (`meldApparaat`). De som verandert niet, en
  zo ziet het andere apparaat bij de volgende sync dat het gekoppeld is.
  Samenvoegen houdt zo'n 0 vast.
- Buiten het profiel, per apparaat en nooit gesynct: het bewaarde potje
  tegen Turbo per stap (`schaakheld-potje`: de sleutels "1", "2" en "3"
  zijn stap 1, 11 en 21, de stappen ertussen "stap2" tot en met "stap20";
  de sleutel beslist de stap, en een potje dat sinds de stappen bewaard
  is, draagt ook `stap` en per zet van Turbo hoe hij hem koos, `hoe`; een
  potje dat sinds de kosten bewaard is, draagt ook `maat: 1` en `kosten`:
  per zet van het kind, onder het nummer van die halve zet, wat `moveCost`
  gaf (`z`, `b`, `s`, `e`, `lz`, `lb`, `einde`, `d`, `punten`). De beurt
  van Turbo begint met de kosten van de laatste zet van het kind en bewaart
  het potje meteen, nog voor de voorspelvraag; Zet terug haalt ze weg. De
  kosten worden pas nagekeken als het potje opengaat: een post die dan niet
  te lezen is, valt weg, nooit het potje, en een bewaard potje dat niet
  opengaat, blijft staan zoals het bewaard is; een potje zonder `maat` is
  van voor de kosten, en zijn oude zetten blijven zonder), de laatste
  afgelopen potjes tegen Turbo (`schaakheld-klaar`: `{v: 1, potjes}`, in de
  volgorde waarin ze op dit apparaat eindigden, het laatste eerst, wat de
  klok ook zegt; per potje de `started` van het potje als identiteit,
  `stap`, `moves`, `uitslag` (`gewonnen`, `remise` of `verloren`, zoals het
  kind het ziet), `reden`, `eind` en `hoe`, en met `maat` de `kosten` zoals
  het potje ze bij het einde had. Elk einde waarvoor `eindeTelt` ja zegt,
  zet het potje na het tellen vooraan, ook als het de eerste keer al
  telde; een eerder einde van hetzelfde potje gaat dan weg. Hoogstens tien,
  de eerste tien van die volgorde; de eindtijd beslist alleen de dertig
  dagen (een eindtijd na nu blijft staan) en moet een datum kunnen zijn,
  van 0 tot en met 8,64e15. Lukt schrijven niet, dan gaat het achterste
  eraf tot het past. `leesKlaar()` geeft ze in de volgorde van de opslag:
  een potje dat niet te lezen is, valt weg, nooit de lijst, en een andere
  versie telt als leeg. De
  kosten kijkt pas het openen van een potje na, met `leesKosten`), de
  stellingen van de gemarkeerde zetten uit potjes tegen Turbo, om later
  opnieuw te proberen (`schaakheld-herkansing`: `{v: 1, stellingen}`, wat
  het laatst erbij kwam eerst; per stelling `fen` (bord, wie aan zet is,
  rokade en en-passantveld, zoals `positionKey` ze geeft, en zo ook de
  identiteit), `zet`, `best`, `punten` (het verschil van de meting, of
  `null`), `fase` (1 tot en met 3) en `dag` (`JJJJ-MM-DD`, wanneer ze aan
  de beurt is). Hetzelfde einde dat het potje bewaart, zet de stellingen
  van zijn gemarkeerde zetten vooraan, de duurste eerst: de eerste drie van
  `rankLessons` over de kosten van het potje, op fase 1 en vandaag aan de beurt, ook een stelling die er al stond. Er
  loopt daarbij geen zoektocht. Twee soorten stellingen zijn geen opdracht en
  gaan er niet in: een waarvan de kosten aan de eerdere zetten van het potje
  hingen, want die bewaart de voorraad niet (de lijn na de gespeelde of na de
  beste zet eindigt door herhaling of door de vijftigste zet,
  `kostUitPotje`), en een waarvan de beste zet een andere promotie dan een
  dame is, want het bord maakt altijd een dame (`andereDanDame`); die laatste
  laat ook lezen weg.
  Hoogstens dertig; wat te veel is of niet past bij het schrijven, gaat
  eraf: eerst de hoogste fase, en daarvan wat het langst geleden erbij
  kwam. `leesHerkansing()` geeft ze zoals ze bewaard zijn, één per `fen`:
  een stelling die niet te lezen is, valt weg, nooit de voorraad, en een
  andere versie telt als leeg; `schrijfHerkansing(lijst)` schrijft ze
  terug; alleen de oefening Herkansing verandert een stelling, bij het einde van een
  opdracht en met de dag waarop het kind antwoordde: de eerste keer goed
  zonder hint, op of na haar dag, gaat ze een fase omhoog en is ze morgen aan de beurt, daarna over
  drie dagen, en na de derde keer gaat ze eruit; opgelost voor haar dag
  blijft ze zoals ze is; anders begint ze weer op fase 1, morgen), de
  rondjes in uitvoering (`schaakheld-rondjes`; een rondje van Herkansing
  bewaart ook zijn vijf stellingen zoals de voorraad ze had toen het ze nam
  (`stellingen`), en midden in een opdracht de foute zet, Turbo's antwoord daarop uit de
  meting en de hint (`poging`), zodat een herlading geen nieuwe eerste poging
  geeft; een tweede foute zet telt meteen, voor Turbo antwoordt, zodat ook
  dan een herlading of Pauze geen nieuwe poging geeft; een stelling die intussen uit de voorraad
  ging of anders werd, komt niet uit het rondje maar maakt plaats voor de
  volgende uit de voorraad), de potjes in een kamer met een ander kind
  (`schaakheld-samen`; wat zo'n potje over een herlading houdt, staat in
  één lijst, `SAMEN_VELDEN`, die bewaren en hervatten allebei aflopen), per
  vriend de staat van hun potje zoals dit apparaat hem kent met de rij
  handelingen die nog weg moeten (`schaakheld-paar`), de plek in de
  voorraad trucs (`schaakheld-trucplek`), de stap waarop het laatst een
  potje tegen Turbo begon, met het voorstel van het laatste begin dat er een
  liet zien, in "Tegen wie speel je?" of op een kaart op Thuis die het
  noemde (`schaakheld-stap`: `{stap, voorstel}`, met `voorstel: null`
  zolang nog geen begin een voorstel liet zien; een begin zonder voorstel,
  zoals Revanche, Verder of een kaart die om een merk vraagt, verandert
  alleen de stap; de schuif opent op die stap zolang het voorstel hetzelfde
  is, en anders op het voorstel; wat niet te lezen is, telt niet), de
  geziene uitnodigingen
  (`schaakheld-inv`), het koppelaccount (`schaakheld-acc`), de id van het
  apparaat (`schaakheld-dev`) en een ander serveradres
  (`schaakheld-server`).
- De les op de eindkaart van een potje tegen Turbo komt alleen uit de kosten
  die het potje bewaarde; bij het einde wordt niets opnieuw gemeten. De les is
  de duurste zet van het kind van minstens 2,00 (`rankLessons`), benoemd door
  `lessonKind`. Zonder les is er "Dit was een topzet" voor de beste zet van het
  kind (`topMove`), alleen als die hoogstens 0,50 kostte of mat zette; zonder
  beide, en alleen als elke zet van het kind kosten heeft, zegt de kaart dat er
  geen grote fout was. Een post telt alleen bij de zet die er staat.
- Wat een kind nog moet zien (een zin in de strook, een venster, wat een
  potje verdiende) staat bij het bewaarde potje of bij het paar, nooit
  alleen in een variabele in het geheugen: een herlading of een app die
  dichtgaat mag het niet laten verdwijnen. Elk veld van het geheugen van
  een potje met een ander kind (`MP`) wordt bewaard (`SAMEN_VELDEN`), komt
  uit het paar, of staat met een reden in de lijst `IN_GEHEUGEN`. De regels
  "een potje in de kamer door al zijn gebeurtenissen" en "een potje op de
  staat door al zijn gebeurtenissen" in `test/orakel-twee-6.js` lezen elke
  sleutel van `MP` en falen op een veld zonder plek.
- Na het einde van een potje tegen Turbo staat het potje niet meer bewaard.
  Zolang de eindkaart er ligt, staat Zet terug naast Bekijk het bord, op de
  plek van Zet terug tijdens het potje: Bekijk het bord vult de eerste twee
  kolommen van de hulpjes, Zet terug de derde, zodat een tweede snelle tik
  weer Zet terug raakt en nooit de Speurbril (niet als de kaart opzij ligt,
  niet in de stappen van de les, nooit na een potje met een ander kind).
  Zet terug na het einde doet pas iets als zijn rij een halve seconde onder
  het bord staat (`TERUG_RUST_MS`), zodat een tweede snelle tik die voor
  Uitslag bedoeld was, of voor een andere rij die in de rij met de kaart
  verandert, de kaart nooit kost. Het neemt terug tot het kind weer aan zet
  is: twee halve zetten als Turbo de laatste deed, anders een. Het potje
  loopt dan verder en staat weer bewaard, met zijn merk als het einde
  telde; een einde dat niets telde, liet geen merk, en het volgende einde
  telt dan wel. Na Zet terug, tijdens en na het potje, zegt de strook de
  regel over een stelling die er al eens stond als de stelling die nu op
  het bord staat er al eens stond, anders de zin van Zet terug (na het
  einde met de woorden over de XP als het potje telde); over een oudere
  tweede keer zegt Zet terug niets. Een herlading terwijl de kaart er ligt,
  sluit de kaart en neemt Zet terug mee; dat is gewild. Zet terug tijdens
  en na het potje delen `neemTerug`, dat ook de zin kiest, en alleen
  `eindActies` bouwt de rij onder het bord na het einde, behalve bij het
  terugkijken: dat heeft een eigen rij, zonder Zet terug.
- Na een potje tegen Turbo is Bekijk het bord terugkijken
  (`terugkijken(potje, laatste)`): het bord zoals het eindigde, met ◀ en ▶
  een halve zet terug of verder, ⏭ Stip naar de volgende stip en Uitslag.
  Het kind stapt op een eigen bord, dus het potje van de sessie verandert
  er nooit door; Uitslag zet het bord, de strook, de balk en de rij terug
  zoals ze met de kaart waren, en Zet terug geeft daarna precies wat het
  zonder terugkijken geeft. In de balk staat dan een grafiek van het
  verschil in punten na elke halve zet (alleen om naar te kijken, afgekapt
  op tien), met een stip bij de eerste drie lessen van `rankLessons`. De
  strook verandert pas bij de eerste stap; de zin van de zet in beeld maakt
  alleen `kijkStrook`. Een potje zonder kosten heeft geen stippen.
  `terugkijken` leest geen sessie, zodat het ook een bewaard afgelopen
  potje uit `leesKlaar()` kan tonen, met een eigen laatste knop. Dat doet
  de kaart "📜 Je laatste potjes" onderaan Ik (`kijkKlaar`): een tik op een
  rij opent het terugkijken zonder sessie, met de stap in de balk, de
  kosten via `leesKosten` alleen bij `maat === MAAT`, de strook met de zin
  van de laatste zet, en Klaar, dat terug op Ik brengt met de kaart in
  beeld. De terugknop gaat een niveau terug: in de stappen van Waarom doet
  hij wat ◀ Terug doet, in de zinnen van Je plan wat Oké doet, daarbuiten
  wat Klaar doet. Na een potje dat net eindigde blijft hij Pauze. Kijken
  schrijft niets in de opslag en laat geen potje lopen. `leesKlaar()` speelt elk potje na: de
  kaart leest de lijst alleen als Ik in beeld komt (`showHomeTab('ik')`),
  nooit in `renderHome`. Bij een stip biedt de strook 👀 Waarom?
  (`waarom`): de stappen van de les van die zet, uit zijn bewaarde kosten,
  op het bord van het terugkijken, dus ook zonder sessie en zonder dat het
  potje verandert; ◀ Terug brengt het terugkijken terug bij dezelfde zet,
  met dezelfde strook. De knop staat er zodra de strook de zet noemt: na
  een potje vanaf de eerste stap, en in een bewaard potje dat op een stip
  eindigt meteen. De strook heeft één knop, `kijkVraag({label, fn})` met
  `#kijkKnop`, en in `kijkStrook` kiest één aanroep welke: Waarom bij een
  stip, Je plan bij een zet van Turbo met een `hoe`, anders geen. Elke les
  loopt door `toonLes(S, zetten, les, tekst, uit)`: de les van de eindkaart
  en Waarom verschillen alleen in het bord `S` en de laatste knop `uit`, en
  `lesUit` sluit de les voordat `uit` loopt, zodat een zet die nog schuift
  niet meer landt. Na een
  potje met een ander kind en na een openingsles is Bekijk het bord zoals
  voorheen.
- Bij een zet van Turbo waarvan het potje weet hoe hij hem koos (`hoe`), zet
  `kijkStrook` naast de zin "💭 Je plan?" (`kijkVraag`, de knop `#kijkKnop`
  in de strook; eerst de knop, dan de zin, zodat `say` de letter kiest bij de
  breedte die de zin dan heeft). Uit het boek en zomaar zijn vaste zinnen.
  Vooruitgekeken rekent pas na de tik, achter de spinner:
  `turboPlan(S, m, stap)` in de engine, met S de stelling voor de zet, kijkt
  zoals de stap van het potje in S kiest (een halve zet, twee, of zoeken met
  de grens van de stap, tegen een kale koning zoals `turboZet`, in de
  stelling voor de zet), vanaf de stelling na de zet, met een eigen tabel en
  zonder klok. Het geeft hoe de zet zelf het potje beëindigt (`einde`), de
  lijn die hij verwacht, wat Turbo aan het eind ervan meer heeft dan voor
  zijn zet (in punten van de tabel, met de slagen uitgespeeld; in een potje
  dat daar uit is, het bord zoals het staat), en na hoeveel halve zetten hij
  mat zet (`mat`) of zelf mat staat (`turboMat`). Beëindigt een vooruitgekeken
  zet zelf het potje, dan is het antwoord één zin, zonder de laatste zin. Het
  getal is dat van het eind van de hele lijn, ook als het bord alleen de twee
  genoemde zetten laat zien; daarom zegt de zin "Zo ver als ik kijk". De
  zinnen staan zin voor zin in de strook met hun pijl, de lijn even op het
  bord van het terugkijken, en Oké zet het terugkijken terug op dezelfde zet;
  niets ervan verandert het potje of de tabel van een potje dat loopt. Een
  andere knop in de strook zet `kijkStrook` met `kijkVraag({label, fn})` voor
  de zin; `kijkVraag(null)` haalt hem weg.
- Bestaande punten mogen bij een update nooit verloren gaan: nieuwe
  tellerpaden en velden komen erbij, oude blijven staan, en elke verandering
  aan wat bewaard wordt krijgt een migratie en een compat-test (zie Testen).

## Vrienden

- Het geheim K komt uit ECDH over de relay (de server ziet het niet). Op de
  server bestaat geen persoon of lijst.
- Vrienden worden is een uitwisseling van toestand, geen vraag en antwoord.
  Elk apparaat houdt per verblijf in de kamer (een sessie) bij hoe vaak dit
  kind wil, op welk willen van de ander het "Nu niet" zei en welk willen het
  zag, en stuurt dat met elke groet; elke verandering (een tik, wat het zag,
  het einde van een potje, een vriend bewaard of teruggenomen, een andere
  vriendenlijst) groet opnieuw. Een apparaat bewaart de vriend pas als
  beide willen en de ander zijn willen zag; het geheim komt uit de sleutels
  van de twee sessies, de rollen uit hun volgorde. Een vriend die maar aan
  één kant aankwam, gaat terug zodra een groet zonder bewijs uit een nieuwe
  sessie komt.
- Het `hallo` draagt per vriend HKDF(K, 'hallo-<kamer>'): wie een eigen
  waarde terugziet weet dat hij de ander al kent, en dan biedt de app
  "vrienden worden" niet nog eens aan (dat maakte een tweede geheim met
  dezelfde persoon). Per kamer anders en aangevuld met willekeur tot een
  vaste lengte, dus de relay heeft er niets aan (ook het aantal niet).
- Op de server staat alles onder een adres dat sha256 is van een bewijs
  uit K; wie schrijft, toont het bewijs en de server controleert de hash.
  Zonder K is een adres niet te vinden en een briefje niet te lezen.
  - Uitnodigingen: bewijs HKDF(K, 'bus-<rol>'), verzegeld met de sleutel
    'uitnodiging', tien minuten, alleen in het geheugen van de server.
  - Een potje tussen vrienden dat dagen loopt: één staat per paar, bewijs
    HKDF(K, 'potje') zonder rol, verzegeld met de sleutel 'paar' en
    aangevuld tot een vaste lengte. De versie is de SHA-256 van de tekst.
    Een apparaat verandert de staat alleen met een schrijfactie die de
    versie noemt die het las; klopt die niet meer, dan verandert er niets,
    krijgt het de staat van nu terug, en beslist het opnieuw. Geen apparaat
    voegt twee lezingen samen. `staatNa(staat, actie, rol, nu)` is de tabel
    van wat een handeling met de staat doet. De staat leeft dertig dagen na
    het laatste schrijven en staat op schijf; een apparaat schrijft hem na
    zeven dagen opnieuw zolang hij nog telt.
- Elke handeling op de staat (een zet, ja of nee op een uitdaging, opgeven,
  remise) wacht eerst in de rij van het apparaat, ook over een herstart, en
  gaat zodra er netwerk is. Zitten beide kinderen in het potje, dan zegt de
  kamer alleen "kijk nu", zodat de ander meteen leest.
- Een potje dat live in de kamer begint, zet de gastheer pas op de staat
  als de gast antwoordt dat hij volgt; zolang dat antwoord niet kwam, stuurt
  de gastheer het aanbod opnieuw, en gaat hij naar huis, sluit de app of is
  de kamer weg, dan vervalt het begin. Volgt de gast niet (geen vriend aan
  zijn kant), dan blijft het een potje van de kamer. Een server zonder
  staten met een versie (de check geeft geen `nu`) maakt van elk
  vriendenpotje weer een potje van de kamer.
- Ontwerp en achtergrond: memo
  `~/projects/memos/schaakheld/2026-08-14-multiplayer-en-sync-ontwerp.md`.

## Testen

- `./test.sh` bouwt eerst de app uit `src/` (de suites lezen `index.html`
  en `sw.js`), draait dan alles en faalt als een suite rood is of afbreekt (een
  fout in een async-blok komt als `ASYNC EXCEPTION` in de uitvoer): de
  engine-tests, de flowtests en de tests met twee apparaten onder jsc, de
  PWA-checks, de woordlijst, de compatibiliteitspoort (node), de
  layoutcontroles (`playwright-cli`, verdeeld over vier browsers op de
  poort en de poort plus 100, 200 en 300; met `LAYOUT_POORT` als twee bomen
  tegelijk draaien) en de Go-tests (met een go-toolchain, anders op de
  devbox). Alle suites moeten groen zijn voor een wijziging telt als af.
  Welk bestand wat test en hoe je een test schrijft: `test/README.md`.
- Gedrag dat nog niet gebouwd is, staat in de suite als `nogNiet(...)`:
  zijn blok moet falen. Gebouwd gedrag is `regel(...)`. Een verwachte
  uitkomst veranderen is een ontwerpwijziging, geen testreparatie.
- Engine-wijzigingen: perft-counts in `test/test-engine.js` zijn heilig.
  Nooit een verwachte count aanpassen om een test groen te krijgen. De
  regels over schaken die in de engine wonen (de voorraden, het
  blunder-alarm, herhaling, de knopenbudgetten, wat een zet kostte, de
  rangorde en de soorten van de les, en de topzet) staan in
  `test/orakel-engine.js`. `think` met `opts.tabel` (een eigen tabel) of
  `opts.lijn` (ook de lijn van de diepste afgemaakte ronde) zoekt precies
  zoals zonder: `[7.13.6]` houdt zet, score, diepte en posities gelijk.
- Alles wat pas misgaat als beide kanten echt draaien (samen spelen,
  vrienden, uitnodigen, potjes over dagen, koppelen en sync) hoort in de
  tests met twee apparaten: twee (of meer) volledige app-instanties met
  elk een eigen DOM, opslag en globals, op een gedeelde nep-server, relay
  en klok. Een kant met een rauwe socket naspelen mist precies de fouten
  die uit de volgorde komen.
- UI-wijzigingen: voeg een flowtest toe die het nieuwe gedrag naspeelt op
  de DOM-shim, met tikken zoals een kind: een tik op iets dat niet in beeld
  is, faalt. De shim (`test/dom-shim.js`) heeft een nep-server met de
  semantiek van `server/` (koppelcodes, profielen, kamers, paren,
  brievenbussen, de staat van een paar met versies), een nep-relay en
  nep-WebCrypto (AES-GCM, HKDF, ECDH, SHA-256: symmetrisch, rond-trippend,
  verkeerde sleutel faalt). Hou die gelijk met de Go-code.
- Wat op maten hangt (het bord in beeld, niets scrolt, een zin past), hoort
  in `test/layout/run.mjs`: elke maat in een echte browser-engine. De
  DOM-shim is daar blind voor.
- De compatibiliteitspoort (`tools/compat/`) controleert de build tegen de
  oudste browsers die de app moet draaien. Nieuwe syntax of een nieuwe
  web-API alleen als de poort hem toelaat, of met een test die de terugval
  bewijst.
- Verdiende voortgang: de compat-tests laden een document van de vorige
  release en van nu, en controleren dat XP, sterren, trofeeën, tellers,
  bordkleuren en de weekgeschiedenis blijven. Breid ze uit bij elke
  verandering aan wat bewaard wordt.
- Generatoren die live zoeken mogen een paar seconden duren maar niet
  meer; de spinner dekt dat. Meet het in de engine-suite.

## Stijl

- Alle tekst die Oscar ziet is Nederlands, korte zinnen, vrolijk, nooit
  straffend. Fouten krijgen altijd uitleg (wie valt aan, wie verdedigt,
  waarom een ruil wel of niet gunstig is), en wat de app zegt is waar op
  het bord dat er staat.
- Puntentaal consistent houden: pion 1, paard 3, loper 3, toren 5, dame 9.
  Punten zijn de waarde van stukken; wat een kind verdient heet XP. Een
  afgelopen potje tegen Turbo heet in een lijst "🏆 Gewonnen", "🤝 Remise"
  of "🐢 Turbo won", nooit "verloren"; het aantal zetten is het nummer van
  de laatste zet.
- Schaaktermen kloppen: opgeven (niet stoppen), remise aanbieden, rokade.
- Motivatie is het weekdoel plus het level; geen dagenreeks die kapot kan,
  geen klok op het potje (langzaam denken is snel winnen), en geen XP kwijt
  voor fouten.
- Een potje eindigt alleen door het uit te spelen, op te geven of remise.
- Geen externe dependencies, geen CDN's, geen webfonts. De app moet offline
  werken en in een enkel bestand passen; alles blijft inline.
