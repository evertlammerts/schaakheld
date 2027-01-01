# SchaakHeld op een Hetzner-server

De server (koppelcodes, profiel-sync, de relay van de kamers) draait op een
Hetzner Cloud CX23 met Debian 13, alleen met IPv4. Alles wat op de machine
staat komt uit deze map: elke uitrol zet de gecommitte binary en alle
bestanden uit `bestanden/` neer en brengt elke dienst naar de staat die ze
beschrijven. Met de hand staat er alleen het DNS-record. Het API-token van
Hetzner staat in Bitwarden en is alleen nodig voor `maak.sh`; een uitrol, `ssh.sh`
en het overzetten van de data hebben alleen de ssh-sleutel nodig.

## Hostsleutel

Geen script van de kit vertrouwt een ssh-sleutel die het niet heeft gecontroleerd. `verbinding.sh`
verbindt met `StrictHostKeyChecking=yes` en alleen met `tools/hetzner/hostsleutel`
(een regel `ADRES ssh-ed25519 AAAA...`, gecommit naast `adres`); ontbreekt het
bestand of de regel voor het adres, dan stopt het. Met `SCHAAK_DOEL` geldt de
`known_hosts` van de gebruiker, ook streng.

`maak.sh` schrijft het bestand alleen voor een server die het zelf maakt. Het
zet een eenmalig geheim in de gebruikersdata (via een pipe naar `hcloud`, niet
in een bestand); `eerste-start.sh` zet daarmee een HMAC over de ed25519-
hostsleutel in `/root/schaak-hostsleutel.hmac`, en `maak.sh` leest die over de
ssh-verbinding en vergelijkt hem met zijn eigen HMAC over de sleutel die ssh
zag, beide 64 kleine hex tekens. Wie tussen de Mac en de machine zit kan niet
inloggen om de echte HMAC te lezen en kent het geheim niet; een bewijs dat drie
keer niet klopt stopt `maak.sh` zonder iets te schrijven, en de server blijft
dan onbeschermd, zodat je hem kunt verwijderen (`hcloud server delete schaak`)
en `maak.sh` opnieuw draait. Het geheim staat een moment op de opdrachtregel
van `openssl`, op de Mac en op de machine, en blijft in de kopie van cloud-init
en in de metadata van Hetzner staan. Dat mag: het is alleen tijdens het eerste
contact iets waard, voor wie op geen van beide machines zit. De eerste
verbinding zet elke doorgifte uit (agent, X11, poorten, `PermitLocalCommand`),
net als `ssh_`. De HMAC-functies staan in `hostsleutel-hmac.sh` en worden door
beide kanten gebruikt; `test-hostsleutel.sh` test ze en `verbinding.sh`.

Een server die al bestond kan zo'n bewijs niet meer geven. Dan moet
`hostsleutel` er al zijn, uit een sleutel die op een andere manier is
gecontroleerd, bijvoorbeeld de regel in je `known_hosts` van het eerste contact,
en de vingerafdruk uit de webconsole van Hetzner:
`ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` op de machine.

## Wat er draait

- `schaakheld` (systemd, eigen gebruiker, dezelfde afscherming als op de
  homelab) op `127.0.0.1:8484`, de metrics op `127.0.0.1:9484`. Die twee
  poorten houdt systemd open in `schaakheld.socket` en
  `schaakheld-metrics.socket`, ook terwijl de server herstart.
- nginx op 80 en 443: certificaat van Let's Encrypt (certbot), HSTS, een
  limiet van gemiddeld 10 verzoeken per seconde per adres (uitschieters tot
  30, daarboven 429), hoogstens 128 verbindingen of verzoeken tegelijk per
  adres (ook 429), `X-Real-IP` met dat adres naar de server (die telt er
  nieuwe kamers, halve speelcodes, uitnodigingen, potjes met een vriend,
  koppelcodes, profielen, verhuisdozen en open relayverbindingen per adres mee, alleen in
  het geheugen; een IPv6-adres telt als zijn /64), en de relay met een uur de
  tijd per verbinding. Een verzoek mag hoogstens 128k meesturen, behalve
  onder `/v1/verhuis/`: een verhuisdoos draagt alles van een apparaat en mag
  4 MiB zijn, de grens van de server. Elke proxy voor de server moet `X-Real-IP` zetten, anders
  delen al zijn clients een grens. De kit
  zet ook `/etc/nginx/nginx.conf`, dat van Debian met 8192 verbindingen per
  worker: een kamerverbinding kost nginx er twee. Omdat de kit configbestanden
  van nginx, crowdsec en node-exporter vervangt, zet `eerste-start.sh`
  `--force-confold` voor dpkg: anders slaat unattended-upgrades hun updates
  over.
- `/metrics` (de server) en `/node-metrics` (node_exporter) alleen met
  `Authorization: Bearer <token>`; zonder token is het een gewone 404.
- De server antwoordt onder `api.schaakdraak.app`, de naam die de app gebruikt.
  Zijn oudere namen, `schaak.bottledbits.com` en `schaak2.bottledbits.com`,
  blijven werken: pagina's in een cache en oudere iOS-apps gebruiken ze, en het is
  een en dezelfde server, met dezelfde kamers en profielen.
  `schaakheld_host_requests_total` telt per naam de verzoeken aan de API (zie "De
  metrics lezen"), zodat te zien is wanneer een oudere naam stil is.
- Onder `schaakdraak.app`, het eigen adres waar apparaten naartoe verhuizen, en
  onder `schaakheld.app`, het adres van daarvoor, de app zelf: `/` (de `index.html`), `sw.js`, `manifest.webmanifest` en de
  iconen, zoals `build.sh` ze in de uitgerolde commit zette, en
  `/privacy.html`. De pagina en `sw.js` hebben `Cache-Control: no-cache`, zodat
  een uitrol de volgende keer dat de app opent aankomt. Elk antwoord heeft
  `Content-Security-Policy: frame-ancestors 'none'`, zodat geen andere site de
  app in een frame toont; het beleid in de pagina zelf is een meta-tag, en die
  kan dat niet. Elk ander pad is een
  404, dus de API is onder die namen niet te bereiken. Een wijziging aan de app
  komt hier alleen met `uitrol.sh`; op het oudste adres,
  `https://evert.lammerts.online/schaakheld/`, komt ze met de push naar `main`
  (GitHub Pages). Rol dus eerst uit, draai dan
  `node tools/hetzner/rook.mjs https://api.schaakdraak.app`, en push pas als die
  slaagt: de app op een ouder adres stuurt kinderen naar `schaakdraak.app` en
  praat met `api.schaakdraak.app`, en die moeten dan antwoorden. Zijn er eenmaal
  apparaten naar `schaakdraak.app` verhuisd, herstel een fout dan altijd met een
  nieuwe commit: de server van een commit van voor die naam weigert dat adres.
  Alle namen staan in een certificaat. Het A-record
  van elk staat bij Cloudflare op "DNS only": met de proxy aan zag ook
  Cloudflare elke bezoeker, en dat zegt de privacypagina niet.
- nginx bewaart een verzoek hooguit vijftien dagen, zoals de privacypagina
  belooft: de kit zet `/etc/logrotate.d/nginx` zelf (dagelijks, 14 oude
  bestanden) en zegt het als het bestand anders was, en een uitrol faalt als
  `logrotate.timer` niet loopt, `logrotate -d` een fout meldt of logrotate de
  logs van nginx anders roteert. Het is dat van Debian op een regel na:
  `ifempty` in plaats van `notifempty`. Een log dat leeg blijft, roteert zo
  toch elke dag, anders veroudert het bestand ervoor niet; `error.log` bevat
  ook adressen en verzoeken.
- Geen log bevat een profielnummer of het nummer van een verhuisdoos naast
  een adres. Het toegangslog van nginx schrijft elk pad onder `/v1/verhuis/` als
  `/v1/verhuis/-`, en `error.log` schrijft daar alleen `crit`. Het toegangslog van nginx
  schrijft elk pad onder `/v1/profile/` (het genormaliseerde pad, dus ook
  `//v1/profile/x` en `/v1/%70rofile/x`) als `/v1/profile/-`, gevolgd door de
  rest van het pad alleen als die een segment van kleine letters is (zoals
  `/toegang`), zonder query, en een verzoekregel die nginx weigert als `-`.
  Het `log_format` heeft de vorm van combined, want de parser van CrowdSec
  eist die vorm. Onder `/v1/profile/` schrijft `error.log` alleen `crit`:
  nginx zet de verzoekregel naast het adres in de meldingen van de limiet en
  van de upstream, en die vorm is niet te veranderen. De server logt het pad
  van een profielbestand nooit (`zonderPad`). Een uitrol faalt als een
  verzoek om een willekeurig nummer onder `/v1/profile/` of `/v1/verhuis/`
  ongemaskeerd in de laatste vijftig regels van `access.log` staat
  (`kijk_masker` in `bestanden/oude-logs.sh`). De logs van voor het masker worden niet doorzocht
  maar eenmaal per machine weggegooid: na de reload, als geen worker van voor
  de reload meer draait (`worker_shutdown_timeout 10s` houdt dat kort; elke
  reload, ook die van certbot, sluit zo na tien seconden de verbindingen van
  de relay, en de app verbindt opnieuw, zoals na een herstart van de server), wist
  `wis_oude_logs` (`oude-logs.sh`) de geroteerde logs, maakt het de levende
  op hun plek leeg en schrijft het merk `/var/lib/schaak/oude-logs-gewist`;
  met het merk doet de uitrol dit niet nog eens. `test/nginx/run.sh` bewijst
  beide logs en dat de limiet elders blijft loggen, tegen een nginx op eigen
  poorten (devbox: `nix shell nixpkgs#nginx nixpkgs#openssl -c bash
  test/nginx/run.sh`); `test/nginx/oudelogs.sh` bewijst de opruiming.
- journald bewaart hooguit vijftien dagen: `MaxRetentionSec=15day` ruimt
  alleen gesloten bestanden op, dus `MaxFileSec=1day` sluit er elke dag een
  (`/etc/systemd/journald.conf.d/schaak.conf`, met een `journalctl
  --vacuum-time=15d` bij elke uitrol). De uitrol faalt als
  `systemd-analyze cat-config` een van beide waarden niet toont.
- CrowdSec (de versie van Debian) leest de logs van nginx en de ssh-journal
  en blokkeert via nftables. De ssh-regels van Debian 13 (`sshd-session`)
  worden door de parser van deze versie herkend: een mislukte inlog gaf
  geparste regels. De kit zet `/etc/crowdsec/config.yaml.local` (alerts
  hooguit 7 dagen in de database, naast `use_wal: true` van Debian, en
  `log_media: stdout`) en `crowdsec-firewall-bouncer.yaml.local`
  (`mode: nftables` en `log_mode: stdout`; dat bestand bevat ook de sleutel die
  het pakket erin schreef, dus de uitrol voegt zijn regels erin samen en
  vervangt het niet): CrowdSec en zijn bouncer loggen
  naar de journal, waar journald de bewaartijd begrenst, en hun oude
  logbestanden in `/var/log` worden na de omschakeling verwijderd omdat niets
  ze meer roteert. Voor de herstart test de uitrol beide configs
  (`crowdsec -t`, en `-t` van de bouncer); keurt een van de twee af, dan
  staan de vorige bestanden terug en faalt de uitrol. Faalt daarna een
  herstart of staat `cscli config show --key Config.Common.LogMedia` niet op
  `stdout`, dan staan ze ook terug en draaien beide diensten er weer mee; de
  oude logbestanden gaan pas weg als beide met de nieuwe bestanden draaien. De
  uitrol faalt ook als een oud logbestand terugkwam. Het journald-bestand hoort
  niet bij die set: wat CrowdSec doet, de journal blijft begrensd. `cscli` kan de leeftijd van de
  alerts niet tonen, dus die waarde rust op de config-test, die een
  onbekende sleutel afkeurt. Een scenario waarvan een databestand in
  `/var/lib/crowdsec/data/` ontbreekt (zoals
  `http-path-traversal-probing` met `http_path_traversal.txt`) logt
  duizenden fouten per uur en doet niets: de uitrol doet `cscli hub update`,
  installeert zo'n scenario opnieuw, faalt als het bestand dan nog ontbreekt
  en faalt als de journal van CrowdSec na de herstart `not found in expr
  library` bevat.
- Automatische beveiligingsupdates, met een herstart om 04:00 als dat moet.
- ssh alleen met sleutels, ook voor root (geen wachtwoord, geen
  toetsenbord-interactief). De firewall van Hetzner laat 22, 80, 443 en ping
  door, alleen over IPv4; wie op ssh blijft proberen, blokkeert CrowdSec.
- Dagelijkse reservekopieen door Hetzner (backups staan aan). Het
  metrics-token staat dus ook in die kopieen.

## Eenmalig

1. Maak een Hetzner-account en een project, en daarin een API-token met
   lees- en schrijfrechten (Security, API tokens).
2. Bewaar het token in Bitwarden. Nergens anders: `maak.sh` vraagt erom (of
   leest `HCLOUD_TOKEN`) en geeft het alleen via de omgeving aan hcloud.
3. `tools/hetzner/maak.sh` maakt de sleutel (of gebruikt dezelfde sleutel die
   al in het project staat), het vaste IPv4-adres, de firewall en de server,
   zet verwijderbeveiliging aan, en schrijft het adres naar
   `tools/hetzner/adres`; commit dat bestand, de uitrol weigert zolang het
   dat niet is. Opnieuw draaien maakt niets dubbel en verwijdert geen
   resource; de regels van de firewall zet het elke keer zoals ze in
   `maak.sh` staan, dus een regel die je in de console toevoegt, is na de
   volgende run weg. Instellingen: `SCHAAK_SSH_SLEUTEL`
   (standaard `~/.ssh/id_ed25519.pub`), `SCHAAK_PLEK` (standaard `nbg1`),
   `SCHAAK_TYPE` (standaard `cx23`; een CAX is arm64 en werkt ook).
4. Zet bij je DNS een A-record met dat adres voor de naam van de server. Een
   AAAA-record hoort er niet bij.
5. Rol uit:

       tools/hetzner/uitrol.sh NAAM

## Uitrollen

    tools/hetzner/uitrol.sh [--vuil] [NAAM...]

Weigert met niet-gecommitte wijzigingen in `server/`, `tools/hetzner/` of de
bestanden van de app (`index.html`, `sw.js`, `manifest.webmanifest`, de
iconen en `privacy.html`). Bouw de app dus eerst met `./build.sh` en commit
wat het schreef.
Zonder `--vuil` bouwt het uit een verse kloon van HEAD, dus alleen wat
gecommit is gaat mee en de build meldt `modified="false"`; met `--vuil` bouwt
het de werkmap. Het draait `go vet` en de Go-tests, bouwt voor de architectuur
van de machine en laat op de machine eerst `eerste-start.sh` lopen (een
wijziging daarin bereikt zo ook een draaiende machine). Daarna gaan de nginx-
bestanden erop en worden gecontroleerd; bij een fout staan de vorige terug.
De vorige binary blijft bewaard: antwoordt de nieuwe niet binnen tien seconden
op de metrics, dan staan de vorige binary, units en nginx-bestanden terug. Een
uitrol herstart de server en laat de sockets open (zie "Wat een herstart
houdt"). Alleen de eerste uitrol met de sockets stopt eerst de server die zelf
op 8484 luistert en start dan de sockets; die ene keer zijn de vier tabellen in
het geheugen weg. Start de nieuwe server dan niet, dan gaan de sockets weer uit en luistert
de vorige weer zelf. Elke dienst wordt herstart of herladen en moet daarna
actief zijn. Tot slot controleert de Mac dat de metrics
de zojuist gebouwde commit melden en dat elke bewaarde naam die naar de machine
wijst op `https://NAAM/healthz` `ok` zegt, met een gecontroleerd certificaat en
vastgepind op het adres van de machine. Voor `schaakdraak.app` en
`schaakheld.app` controleert hij in plaats daarvan dat `/`, `/privacy.html` en `/sw.js` byte voor byte de
`index.html`, de `privacy.html` en de `sw.js` van de commit zijn, als html of
JavaScript in utf-8, en dat `/healthz`, `/v1/room` en `/metrics` er 404 zijn.

Breek een uitrol niet af. Gebeurt het toch (Ctrl-C), dan loopt het werk op de
machine door en zet het bij een nieuwe binary die niet start de vorige terug,
en ruimt het zijn map zelf op; draai de uitrol dan opnieuw om zeker te zijn.

De namen blijven bewaard in `/etc/schaakheld/namen`. Namen die je meegeeft,
vervangen die lijst: noem ze dus allemaal, want een naam die je vergeet, gaat bij
de volgende aanvraag uit het certificaat.

    tools/hetzner/uitrol.sh schaak.bottledbits.com schaak2.bottledbits.com schaakheld.app schaakdraak.app api.schaakdraak.app

Een nieuw certificaat komt er alleen als elke bewaarde naam naar de machine
wijst, met al zijn adressen (een AAAA-record wijst altijd elders heen). Wijst er
een niet, dan blijft het certificaat zoals het is, en de namen die erin staan
blijven werken. Heeft een naam daardoor geen certificaat, of geeft de DNS-opvraag
niets, dan staat de rest van de uitrol er al, maar de pagina van de app niet: die komt als
allerlaatste op schijf, na het certificaat, want ze praat met een naam die dan moet
werken. Tot dan blijft de vorige pagina live, en die werkt ook met de nieuwe server;
op een verse machine is er nog geen pagina en geeft `/` een 404. Ook na een andere
fout of met een verlopen certificaat blijft de pagina zoals ze was. `uitrol.sh`
controleert de namen die wel werken, zegt van elke naam van de app welke pagina er
staat, noemt de namen die hij niet controleerde, en faalt. Zet het record goed en rol
opnieuw uit, en push `main` pas daarna.
Een naam die al in het certificaat staat en even elders heen wijst, wordt alleen
genoemd. Dit deel staat in `bestanden/certificaat.sh`;
`test/nginx/certificaat.sh` test het met nagemaakte DNS, en `test/nginx/uitrol.sh`
de volgorde en wat `uitrol.sh` zegt. Zonder naam gebruikt nginx een zelfondertekend
certificaat en komt de pagina meteen op schijf.

Op een machine zonder Hetzner, zoals een Lima-VM, werkt
`SCHAAK_DOEL=user@host[:poort]` in plaats van `adres`;
`SCHAAK_SSH_OPTIES` geeft extra ssh-opties mee. Na het opnieuw opbouwen van de
machine hoort bij hetzelfde adres een nieuwe hostsleutel: haal de oude weg met
`ssh-keygen -R ADRES`.

## Wat een herstart houdt

Een geplande herstart (`systemctl restart schaakheld`, en dus elke uitrol)
verandert geen antwoord van de server. De profielen en de potjes staan op
schijf. De vier tabellen die alleen in het geheugen staan (koppelcodes,
kamers, koppelingen met een woordcode en uitnodigingen) schrijft de stoppende
server naar `/run/schaakheld/overdracht.json`, en de volgende start leest dat
bestand en haalt het weg. `/run` is geheugen, dus het bestand komt nooit op de
schijf of in de reservekopieen. De sockets blijven open: een verzoek tijdens
de herstart wacht tot de nieuwe server het beantwoordt. Een stop wacht
hoogstens tien seconden (`-stop-wacht`) op lopende verzoeken en sluit dan de
kamerverbindingen.

Wat een herstart niet houdt: een open kamerverbinding gaat dicht met 1012,
de app verbindt na een seconde opnieuw en zit dan weer in dezelfde kamer. Na
een crash, een `systemctl stop` of een herstart van de machine (ook die van
04:00 na een update) zijn de vier tabellen weg, zoals vroeger bij elke
herstart.

Moet de server echt uit blijven, stop dan de sockets: zolang die open zijn,
start elk verzoek de service weer, en met de sockets stopt ook de service.

    tools/hetzner/ssh.sh systemctl stop schaakheld.socket schaakheld-metrics.socket

`systemctl start schaakheld` zet alles weer aan.

## Grenzen

Elke tabel van de server heeft een grens, een instelling van de server. De
unit zet er geen, dus deze standaarden gelden:

- `-max-accounts 2048`: profielen op schijf;
- `-max-rooms 1024`: kamers tegelijk;
- `-max-ws 2048`: kamerverbindingen tegelijk;
- `-max-pending 1024`: koppelingen met een woordcode tegelijk;
- `-max-buses 4096`: uitnodigingen tegelijk;
- `-max-potjes 4096`: staten van een paar;
- `-max-verhuis 64`: verhuisdozen tegelijk, op schijf, elk hoogstens een dag;
- `-max-links 8192`: openstaande koppelcodes.

Een adres mag op een dag tien verhuisdozen zetten; die grens staat in de
code, net als de andere grenzen per adres.

Een andere waarde zet je in `ExecStart` van `bestanden/schaakheld.service`, en
dan rol je uit. De metrics melden de grenzen die gelden als
`schaakheld_capacity`. Een grens geldt voor wat erbij komt: wat een herstart
doorgaf boven een lagere grens, blijft tot het verloopt. Elke
kamerverbinding kost nginx twee verbindingen, dus een hogere `-max-ws` vraagt
misschien ook om meer `worker_connections` in `bestanden/nginx.conf`.

## Rooktest

    node tools/hetzner/rook.mjs https://api.schaakdraak.app [--onveilig] [--met-profiel]

Controleert healthz, de CORS-origins (ook `https://schaakdraak.app` en
`https://schaakheld.app`), dat `/` onder die twee namen de app is en
`/privacy.html` de privacypagina, met `no-cache` op de pagina en `sw.js`, een verhuisdoos van 1,5 MiB (zetten,
teruglezen, twee claims tegelijk waarvan er een wint, en daarna weg), een
koppelcode, een kamer met twee websockets (ook na 70 seconden stilte) en dat
`/metrics` zonder token 404 is. De controle van die twee namen gaat
naar de machine van de naam die je meegeeft, op poort 443 met de naam van de app in SNI en `Host`, zoals
`uitrol.sh` met `curl --resolve`: waar de naam in de DNS naar wijst, doet er
niet toe. De verhuisdoos telt een dag mee bij de tien per dag van het adres
waarvandaan de rooktest draait, dus een rooktest van thuis laat thuis die dag
negen verhuiscodes over.
`--onveilig` accepteert een zelfondertekend certificaat. `--met-profiel` zet
ook een profiel en leest het terug; dat neemt voorgoed een van de 2048
accountplekken, dus gebruik het zuinig.

### Een herstart controleren

    node tools/hetzner/rook.mjs https://api.schaakdraak.app --herstart [SECONDEN]

Maakt een kamer met beide stoeltjes verbonden en stuurt dan elke 200 ms
`GET /healthz`, tot elk stoeltje met 1012 dichtging en weer in dezelfde kamer
zit, of tot de seconden op zijn (standaard 60). Bij de eerste 1012 luistert de
oude server al niet meer; dan stuurt het meteen een verzoek en daarna elke
20 ms een, hoogstens twintig (meer laat de limiet van nginx niet door), tot
beide stoeltjes terug zijn. Of er een aankomt terwijl geen server luistert,
kan het niet zien: is de herstart korter dan de reistijd naar de machine, dan
valt er geen in. Dan stuurt het een bericht van het ene stoeltje naar het
andere. Het herstart zelf niets:
herstart de server in een tweede terminal terwijl het loopt:

    tools/hetzner/ssh.sh systemctl restart schaakheld

Het drukt af hoeveel gezondheidsverzoeken er waren, hoeveel er geen 200
kregen en wat ze wel kregen en hoe lang de langste duurde, hetzelfde apart
voor de verzoeken vanaf de eerste 1012, of elk stoeltje 1012 kreeg en weer in de
kamer kwam, en of het bericht aankwam. Het eindigt met 0 als elk verzoek 200
kreeg, er minstens een na de eerste 1012 kwam, beide stoeltjes terug zijn en
het bericht aankwam. Dat de poort zelf open blijft, zie je op de machine: in

    tools/hetzner/ssh.sh ss -ltnp

staat bij 8484 en 9484 systemd naast de server.
Net als bij de gewone rooktest blijft de kamer in het geheugen van de server
tot ze verloopt; op schijf komt niets.

## ssh naar de machine

    tools/hetzner/ssh.sh [COMMANDO...]

Draait het commando op de machine, zonder commando een shell.

## De metrics lezen

Het token staat alleen op de machine, en je leest het zelf:

    tools/hetzner/ssh.sh cat /etc/schaakheld/metrics-token

Daarmee: `curl -H "Authorization: Bearer $TOKEN" https://api.schaakdraak.app/metrics`
en `.../node-metrics`.

`schaakheld_host_requests_total{host="..."}` telt de verzoeken aan de API per
naam van de server: `api.schaakdraak.app`, `schaak.bottledbits.com`,
`schaak2.bottledbits.com` of `anders`. Een oudere naam die weken op dezelfde
stand blijft, gebruikt niemand meer. Haal hem dan in deze volgorde weg: rol eerst uit
met de lijst zonder die naam, en haal pas als dat gelukt is het DNS-record weg. Andersom
staat de naam nog in het certificaat en mislukt de verlenging voor alle namen. `/healthz`, de metrics en paden die de server
niet kent tellen niet mee: de monitoring en zoekende bots vragen die, en een app
niet. De teller begint bij een herstart weer op 0.

## De data van de homelab overzetten

Bij de echte verhuizing stop je eerst met de hand de service op de homelab;
bij een oefening blijft hij draaien. Dan:

    tools/hetzner/data-overzetten.sh --ja

Dat haalt `/var/lib/schaakheld` van de homelab eerst binnen op de Mac, en pas
daarna raakt het de machine. De map is van de dienstgebruiker, dus de homelab
vraagt een keer om het sudo-wachtwoord, in de terminal waar je het script
startte; het script ziet het wachtwoord nooit. De tar komt in een eigen map op
de homelab, wordt met gewone ssh opgehaald en daar weer weggehaald. Op de machine komt de kopie naast de data klaar
terwijl de service draait; dan stoppen de service en zijn sockets (anders
start een verzoek hem midden in het verwisselen), worden de mappen verwisseld
en start de service weer, die actief moet zijn met het aantal accounts in de
metrics. Mislukt er na de stop iets, dan komt de oude data terug, start de
service en eindigt het script met een foutstatus. Blijft er na een mislukte poging `/var/lib/schaakheld.mislukt` (en soms
`.oud`) staan, dan weigert een volgende poging tot je ze hebt bekeken en
verwijderd. Valt de verbinding weg in de seconden tussen de stop en de start,
dan kan de service uit blijven met de oude data in `.oud`: zet die met
`tools/hetzner/ssh.sh` terug op `/var/lib/schaakheld` en start de service. Na
succes is de oude map weg, en met haar alles wat alleen op de
machine stond (de profielen van een rooktest, oefenpotjes). `SCHAAK_BRON` en `SCHAAK_BRON_MAP` wijzen een andere
bron aan.

## Terug naar een commit van voor de sockets

De server van een commit van voor de sockets luistert zelf op 8484 en 9484,
en zijn `op-de-machine.sh` kent de sockets niet: zolang ze open zijn, start
hij niet. Zet ze daarom eerst uit en haal ze weg (dat stopt ook de service),
en rol dan uit met die commit uitgecheckt. De laatste stop is nodig: een
verbinding die nog wacht, kan de service tussen de stops door starten, en die
zet een socket weer aan die dan zonder unit actief blijft.

    tools/hetzner/ssh.sh 'systemctl disable --now schaakheld.socket schaakheld-metrics.socket && rm /etc/systemd/system/schaakheld.socket /etc/systemd/system/schaakheld-metrics.socket && systemctl daemon-reload && systemctl stop schaakheld.socket schaakheld-metrics.socket'
    tools/hetzner/uitrol.sh

Tussen die twee stappen is de server uit, en de vier tabellen in het geheugen
zijn weg. `/etc/nginx/nginx.conf` blijft zoals deze kit hem zette.

## Als de machine niet meer bereikbaar is

Blokkeert CrowdSec je eigen adres (te veel mislukte inlogs), dan haal je dat
in de console van de server weg met `cscli decisions delete --ip ADRES`. Is
ssh stuk, dan is de console van de server in de Hetzner Cloud Console de noodingang (of de
rescue-modus).

Het adres en de server staan op "niet verwijderen" (`maak.sh` zet dat elke
keer opnieuw). Wil je de server echt verwijderen, haal dan eerst zijn
bescherming weg (`hcloud server disable-protection schaak delete rebuild`); het
adres blijft dan bestaan. Een kapotte machine bouw je opnieuw op door hem te
verwijderen, `maak.sh` te draaien en uit te rollen; de data komt dan uit de
reservekopie of van de homelab.
