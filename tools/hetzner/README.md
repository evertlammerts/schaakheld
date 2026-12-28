# SchaakHeld op een Hetzner-server

De server (koppelcodes, profiel-sync, de relay van de kamers) draait op een
Hetzner Cloud CX23 met Debian 13, alleen met IPv4. Alles wat op de machine
staat komt uit deze map: elke uitrol zet de gecommitte binary en alle
bestanden uit `bestanden/` neer en brengt elke dienst naar de staat die ze
beschrijven. Met de hand staan er alleen het token in de sleutelhanger van de
Mac en het DNS-record.

## Wat er draait

- `schaakheld` (systemd, eigen gebruiker, dezelfde afscherming als op de
  homelab) op `127.0.0.1:8484`, de metrics op `127.0.0.1:9484`.
- nginx op 80 en 443: certificaat van Let's Encrypt (certbot), HSTS, een
  limiet van gemiddeld 10 verzoeken per seconde per adres (uitschieters tot
  30, daarboven 429), en de relay met een uur de tijd per verbinding.
- `/metrics` (de server) en `/node-metrics` (node_exporter) alleen met
  `Authorization: Bearer <token>`; zonder token is het een gewone 404.
- CrowdSec (de versie van Debian) leest de logs van nginx en de ssh-journal
  en blokkeert via nftables. De ssh-regels van Debian 13 (`sshd-session`)
  worden door de parser van deze versie herkend: een mislukte inlog gaf
  geparste regels.
- Automatische beveiligingsupdates, met een herstart om 04:00 als dat moet.
- ssh alleen met sleutels. De firewall van Hetzner laat alleen 80, 443 en
  ping door; poort 22 gaat alleen open tijdens `uitrol.sh`, `ssh.sh` en
  `data-overzetten.sh`, voor het adres van deze Mac. Laat ze niet tegelijk
  lopen: ze delen die ene regel.
- Dagelijkse reservekopieen door Hetzner (backups staan aan). Het
  metrics-token staat dus ook in die kopieen.

## Eenmalig

1. Maak een Hetzner-account en een project, en daarin een API-token met
   lees- en schrijfrechten (Security, API tokens).
2. Zet het token in de sleutelhanger van de Mac. Typ het niet in een
   commando; het vraagt er zelf om:

       security add-generic-password -s hcloud-schaakheld -a schaakheld -w

3. `tools/hetzner/maak.sh` maakt de sleutel (of gebruikt dezelfde sleutel die
   al in het project staat), het vaste IPv4-adres, de firewall en de server,
   zet verwijderbeveiliging aan, en drukt het adres af. Opnieuw draaien maakt
   niets dubbel en verwijdert niets. Instellingen: `SCHAAK_SSH_SLEUTEL`
   (standaard `~/.ssh/id_ed25519.pub`), `SCHAAK_PLEK` (standaard `nbg1`),
   `SCHAAK_TYPE` (standaard `cx23`; een CAX is arm64 en werkt ook).
4. Zet bij je DNS een A-record met dat adres voor de naam van de server. Een
   AAAA-record hoort er niet bij.
5. Rol uit:

       tools/hetzner/uitrol.sh NAAM

## Uitrollen

    tools/hetzner/uitrol.sh [--vuil] [NAAM...]

Weigert met niet-gecommitte wijzigingen in `server/` of `tools/hetzner/`.
Zonder `--vuil` bouwt het uit een verse kloon van HEAD, dus alleen wat
gecommit is gaat mee en de build meldt `modified="false"`; met `--vuil` bouwt
het de werkmap. Het draait `go vet` en de Go-tests, bouwt voor de architectuur
van de machine en laat op de machine eerst `eerste-start.sh` lopen (een
wijziging daarin bereikt zo ook een draaiende machine). Daarna gaan de nginx-
bestanden erop en worden gecontroleerd; bij een fout staan de vorige terug.
De vorige binary blijft bewaard: antwoordt de nieuwe niet binnen tien seconden
op de metrics, dan staat de vorige terug. Elke dienst wordt herstart of
herladen en moet daarna actief zijn. Tot slot controleert de Mac dat de metrics
de zojuist gebouwde commit melden en dat elke bewaarde naam die naar de machine
wijst op `https://NAAM/healthz` `ok` zegt, met een gecontroleerd certificaat en
vastgepind op het adres van de machine.

Breek een uitrol niet af. Gebeurt het toch (Ctrl-C), dan loopt het werk op de
machine door en zet het bij een nieuwe binary die niet start de vorige terug,
en ruimt het zijn map zelf op; draai de uitrol dan opnieuw om zeker te zijn.

De namen blijven bewaard in `/etc/schaakheld/namen`. Een certificaat komt er
alleen als elke bewaarde naam naar de machine wijst; wijst er een niet, dan
blijft het certificaat zoals het is en noemt de uitrol die naam. Zonder naam
gebruikt nginx een zelfondertekend certificaat.

Op een machine zonder Hetzner, zoals een Lima-VM, werkt
`SCHAAK_DOEL=user@host[:poort]` en blijft de firewall ongemoeid;
`SCHAAK_SSH_OPTIES` geeft extra ssh-opties mee. Na het opnieuw opbouwen van de
machine hoort bij hetzelfde adres een nieuwe hostsleutel: haal de oude weg met
`ssh-keygen -R ADRES`.

## Rooktest

    node tools/hetzner/rook.mjs https://NAAM [--onveilig] [--met-profiel]

Controleert healthz, de CORS-origins, een koppelcode, een kamer met twee
websockets (ook na 70 seconden stilte) en dat `/metrics` zonder token 404 is.
`--onveilig` accepteert een zelfondertekend certificaat. `--met-profiel` zet
ook een profiel en leest het terug; dat neemt voorgoed een van de 64
accountplekken, dus gebruik het zuinig.

## ssh naar de machine

    tools/hetzner/ssh.sh [COMMANDO...]

Opent poort 22 voor het adres van deze Mac, draait het commando (zonder
commando een shell) en sluit de poort weer, ook bij een fout of Ctrl-C. Lukt
het sluiten niet, dan eindigt het met een foutstatus en noemt het de regel.

## De metrics lezen

Het token staat alleen op de machine, en je leest het zelf:

    tools/hetzner/ssh.sh cat /etc/schaakheld/metrics-token

Daarmee: `curl -H "Authorization: Bearer $TOKEN" https://NAAM/metrics` en
`.../node-metrics`.

## De data van de homelab overzetten

Bij de echte verhuizing stop je eerst met de hand de service op de homelab;
bij een oefening blijft hij draaien. Dan:

    tools/hetzner/data-overzetten.sh --ja

Dat haalt `/var/lib/schaakheld` van de homelab eerst binnen op de Mac, en pas
daarna gaat poort 22 open. De map is van de dienstgebruiker, dus de homelab
vraagt een keer om het sudo-wachtwoord, in de terminal waar je het script
startte; het script ziet het wachtwoord nooit. De tar komt in een eigen map op
de homelab, wordt met gewone ssh opgehaald en daar weer weggehaald. Op de machine komt de kopie naast de data klaar
terwijl de service draait; dan stopt de service, worden de mappen verwisseld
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

## Als de machine niet meer bereikbaar is

Poort 22 is alleen open tijdens de scripts hierboven. Is ssh stuk, dan is de
console van de server in de Hetzner Cloud Console de noodingang (of de
rescue-modus).

Het adres en de server staan op "niet verwijderen" (`maak.sh` zet dat elke
keer opnieuw). Wil je de server echt verwijderen, haal dan eerst zijn
bescherming weg (`hcloud server disable-protection schaak delete rebuild`); het
adres blijft dan bestaan. Een kapotte machine bouw je opnieuw op door hem te
verwijderen, `maak.sh` te draaien en uit te rollen; de data komt dan uit de
reservekopie of van de homelab.
