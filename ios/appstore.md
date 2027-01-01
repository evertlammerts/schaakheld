# Schaakdraak in de App Store

Wat in App Store Connect staat, zodat een volgende versie het hier terugvindt.
Tussen haakjes de grens die Apple stelt.

## Gegevens van de app

- Naam (30): Schaakdraak
- Ondertitel (30): Schaken leren met Turbo
- Hoofdcategorie: Onderwijs. Tweede categorie: Games, Bordspellen.
- Prijs: gratis. Landen: Nederland en België (de app is alleen Nederlands).
- Leeftijd: alle vragen "nee" of "geen", behalve de naam die een kind kiest:
  die ziet alleen een ander kind dat de code van dit kind scande of zijn
  woorden typte. Er is geen chat, geen webbrowser, geen reclame en er zijn
  geen aankopen.
- Kindercategorie: nee.
- Privacybeleid: https://schaakdraak.app/privacy.html
- Ondersteuning: https://schaakdraak.app/privacy.html, de pagina met het
  contactadres; op https://schaakdraak.app/ staat nu de app zelf (App Store
  Connect verandert dit adres alleen met een nieuwe versie).
- Versleuteling: de app gebruikt alleen wat iOS zelf meebrengt
  (`ITSAppUsesNonExemptEncryption` is NO in `ios/Info.plist`).

## Privacyvragen

Opgegeven wordt "User ID" (Gebruikers-ID), voor de werking van de app (App
Functionality), niet gekoppeld aan de identiteit van de gebruiker en niet voor
tracking: het willekeurige nummer waaronder een gekoppeld profiel versleuteld
op de server staat. Zo staat het vanaf 1.0 (3); 1.0 (2), die nooit in de winkel
kwam, zei nog "Data Not Collected". De IP-adressen in het log van nginx worden
niet opgegeven: ze staan er hooguit vijftien dagen, alleen tegen misbruik, en aan geen
profiel gekoppeld.

Verder vraagt de app niets over het kind behalve een naam, en die blijft op het
apparaat of gaat versleuteld naar de server, met een sleutel die alleen de
gekoppelde apparaten hebben. In een kamer gaan de zetten en de naam versleuteld
naar het andere kind, met een sleutel die alleen de twee apparaten hebben; de
server geeft ze door en bewaart ze niet. De server bewaart de sleutel van het
profiel nooit en krijgt hem niet te zien; alleen een profiel uit een oudere
versie van de website stuurt hem nog mee om over te stappen, bij hoogstens
drie keer synchroniseren of lezen per apparaat. Zoals elke webserver houdt
nginx hooguit vijftien dagen IP-adressen bij, alleen tegen misbruik en aan geen
profiel gekoppeld; wie misbruik blijft proberen, gaat ook naar CrowdSec. Wat de
server bewaart en hoe lang, staat in het privacybeleid.

## Promotietekst (170)

Speel tegen Turbo de draak, los puzzels op en leer van elke zet. Gratis
en veilig: geen reclame, geen aankopen, geen account en geen gegevens over je
kind.

## Trefwoorden (100)

schaken,schaak,kinderen,leren,schaakles,puzzels,schaakpuzzel,bordspel,denksport,schaakbord,training

## Beschrijving (4000)

Schaakdraak leert kinderen schaken, met Turbo de draak als maatje. Langzaam
denken is snel winnen: er loopt geen klok, en een fout kost nooit XP.

TEGEN TURBO
• Speel tegen Turbo op 21 sterktes, van je eerste zetjes tot een echte uitdaging.
• Ging er een zet flink mis? Na het potje legt Turbo uit wat er gebeurde: wie valt aan, wie verdedigt, en wat er beter kon.
• Kijk je potje zet voor zet terug, en vraag Turbo wat hij van plan was.
• Je lastige zetten komen later terug als opdracht, in Herkansing.

OEFENEN
• Speurogen: zie jij alles wat er aangevallen wordt?
• De Beste Zet: kies uit drie zetten, of ontmasker de valstrik.
• Turbo's Trucendoos: vork, penning, spies, aftrekaanval en mat in één of twee.
• Koning ontsnapt: Turbo dreigt mat of pakt je stuk. Vind de reddende zet!
• Openingsschool: zo begint een partij goed.

GROEIEN
• Verdien XP en klim van Pion naar Grootmeester.
• Kies een weekdoel, verzamel sterren en trofeeën, en speel op nieuwe bordkleuren.

SAMEN SPELEN
• Speel tegen een vriend: scan elkaars code, of typ een paar woorden als je niet naast elkaar zit.
• Vrienden worden kan alleen samen, na een potje. Niemand kan je zomaar toevoegen.
• Een potje met een vriend mag dagen duren: je zet wanneer het jou uitkomt.
• Speel je op meer apparaten? Koppel ze, dan gaat je voortgang mee.

VEILIG EN RUSTIG
• Geen reclame, geen aankopen en geen account.
• Geen chat: kinderen zien van elkaar alleen de naam die ze zelf kiezen.
• Werkt ook zonder internet. Alleen samen spelen en koppelen gaan via de server.

## Schermafbeeldingen

Zes per toestel, in deze volgorde: Thuis, een potje tegen Turbo, de uitleg na
De Beste Zet, de Trucendoos, Vrienden en Ik. iPhone 6,3 inch met Dynamic Island,
middelgroot scherm (1206 x 2622), en iPad 13 inch (2064 x 2752). App Store
Connect weigert een afbeelding met doorzichtige pixels.

## Voor de beoordelaar (Engels)

Schaakdraak is a chess trainer for Dutch-speaking children. The whole game
ships inside the app and works offline: playing against the computer opponent
Turbo, the exercises, lessons and progress need no network and no account.
The app adds native parts to the game: a camera scanner for the QR codes that
connect two players, and its own copy of the child's progress that iOS backups
include and that the app restores if iOS clears the web storage.

Playing together and linking a second device use our server. To try playing
together without a second iPhone: open https://schaakdraak.app/
in a browser on a computer, choose "Met een vriend" and then "Laat mijn code
zien". In the app, choose "Met een vriend", then "Ik scan de code", and scan
the code on the screen. "Ik typ woorden" works the same way without a camera.

There is no login, no chat, no advertising and no purchases. Children see of
each other only the name they choose, and only after scanning or typing each
other's code. Linking devices creates no account: the progress is stored
encrypted under a random number, with a key only the linked devices have.
"Alles wissen" in the settings removes the name, progress, games and link from
the device, and with a connection it can also delete the linked profile from
the server; otherwise the server removes it a year after it was last used.
