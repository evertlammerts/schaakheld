#!/usr/bin/env python3
"""Genereert de app-iconen: Turbo de draak kijkt met een koningskroon op over
de rand van een schaakbord. Pure stdlib, geen afhankelijkheden, zodat iedereen
ze kan regenereren. Uitvoer in de repo-root:

  icon-192.png, icon-512.png   afgeronde hoeken (gewone browser-iconen)
  icon-180.png                 vierkant, voor apple-touch-icon (iOS rondt zelf af)
  icon-512-mask.png            vierkant met extra marge, purpose "maskable"

En voor de iOS-app, in ios/App/Assets.xcassets:

  icon-1024.png                vierkant en zonder alfakanaal, want de App
                               Store weigert een icoon dat er een heeft

Uit dezelfde vormen komt src/draak.html, de draak als SVG voor in de pagina:
het symbool draak is de draak van het icoon zonder bord en poten, het symbool
draak-klein een kop met minder en dikkere vormen voor kleine plaatsen.

  make-icons.py          schrijft alles
  make-icons.py toets    schrijft niets, en faalt als src/draak.html anders is

De tekening staat in een vlak van 1024 bij 1024, met de oorsprong linksboven.
"""
import math
import os
import struct
import sys
import zlib

GROEN = (70, 180, 102)
LICHTGROEN = (108, 203, 134)
SNUIT = (127, 213, 151)
RAND = (27, 90, 51)
INKT = (23, 69, 111)
WIT = (255, 255, 255)
IVOOR = (255, 248, 232)
ORANJE = (240, 137, 74)
GOUD = (255, 197, 61)
DONKERGOUD = (229, 158, 31)
CREME = (247, 230, 196)
LICHTHOUT = (230, 191, 142)
HOUT = (201, 147, 95)
NOOT = (143, 94, 54)

VLAK = 1024
MIDDEN = VLAK / 2
LIJNEN_PER_PIXEL = 12
RANDDIKTE = 22


# Vormen: een vorm is een lijst punten, een vlak een lijst vormen. Een vorm
# onthoudt ook zijn pad, als stappen (letter, getallen), voor de SVG.

class Vorm(list):
    def __init__(self, punten, stappen):
        super().__init__(punten)
        self.stappen = stappen


class Streek(list):
    """Het vlak van een lijn, met de lijn zelf erbij."""

    def __init__(self, vlak, lijn, dikte):
        super().__init__(vlak)
        self.lijn = lijn
        self.dikte = dikte


def bezier(p0, p1, p2, p3, stappen=40):
    punten = []
    for i in range(1, stappen + 1):
        t = i / stappen
        u = 1 - t
        a, b, c, d = u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t
        punten.append((a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
                       a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]))
    return punten


def pad(tekst):
    """Een pad zoals in SVG, met alleen M, L en C en gewone coordinaten."""
    delen = tekst.split()
    punten, stappen = [], []
    i = 0
    while i < len(delen):
        soort = delen[i]
        i += 1
        while i < len(delen) and delen[i] not in 'MLC':
            aantal = 3 if soort == 'C' else 1
            getallen = [float(v) for v in delen[i:i + 2 * aantal]]
            nieuw = list(zip(getallen[0::2], getallen[1::2]))
            punten += bezier(punten[-1], *nieuw) if soort == 'C' else nieuw
            stappen.append((soort, getallen))
            i += 2 * aantal
    return Vorm(punten, stappen)


def ellips(cx, cy, rx, ry, graden=0, stappen=120):
    cos, sin = math.cos(math.radians(graden)), math.sin(math.radians(graden))
    punten = []
    for i in range(stappen):
        hoek = 2 * math.pi * i / stappen
        x, y = rx * math.cos(hoek), ry * math.sin(hoek)
        punten.append((cx + x * cos - y * sin, cy + x * sin + y * cos))
    begin, eind = [cx + rx * cos, cy + rx * sin], [cx - rx * cos, cy - rx * sin]
    return Vorm(punten, [('M', begin), ('A', [rx, ry, graden, 0, 1] + eind), ('A', [rx, ry, graden, 0, 1] + begin)])


def rechthoek(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def afgerond(hoeken, stralen, slot=()):
    """Een veelhoek met ronde hoeken; straal 0 laat een hoek scherp. `slot` is
    een pad dat de veelhoek van de laatste hoek naar de eerste sluit."""
    punten, stappen = [], []
    eerste = len(hoeken)
    hoeken = hoeken + list(slot)
    for i, (x, y) in enumerate(hoeken):
        if i >= eerste or not stralen[i]:
            punten.append((x, y))
            if i < eerste:
                stappen.append(('L', [x, y]))
            continue
        einden = []
        for bx, by in (hoeken[i - 1], hoeken[(i + 1) % len(hoeken)]):
            lengte = math.hypot(bx - x, by - y)
            deel = min(stralen[i], lengte / 2.01) / lengte
            einden.append((x + (bx - x) * deel, y + (by - y) * deel))
        begin, eind = einden
        naar = [(p + (x - p) * 0.6, q + (y - q) * 0.6) for p, q in einden]
        punten.append(begin)
        punten += bezier(begin, naar[0], naar[1], eind, 10)
        stappen += [('L', list(begin)), ('C', [*naar[0], *naar[1], *eind])]
    if slot:
        stappen += [('L', slot.stappen[0][1])] + slot.stappen[1:]
    stappen[0] = ('M', stappen[0][1])
    return Vorm(punten, stappen)


def afgerond_vierkant(straal):
    punten = []
    ver = VLAK - straal
    for cx, cy, begin in ((ver, ver, 0), (straal, ver, 90), (straal, straal, 180), (ver, straal, 270)):
        for i in range(25):
            hoek = math.radians(begin + 90 * i / 24)
            punten.append((cx + straal * math.cos(hoek), cy + straal * math.sin(hoek)))
    return punten


def gespiegeld(vorm):
    stappen = []
    for soort, getallen in vorm.stappen:
        if soort == 'A':
            rx, ry, graden, groot, kant, x, y = getallen
            stappen.append((soort, [rx, ry, -graden, groot, 1 - kant, VLAK - x, y]))
        else:
            stappen.append((soort, [v if i % 2 else VLAK - v for i, v in enumerate(getallen)]))
    return Vorm([(VLAK - x, y) for x, y in vorm], stappen)


def beide(vorm):
    return [vorm, gespiegeld(vorm)]


def streek(punten, dikte, gesloten=False):
    """Een lijn met ronde einden, als vlak."""
    r = dikte / 2
    vlak = [ellips(x, y, r, r, stappen=32) for x, y in punten]
    for (ax, ay), (bx, by) in zip(punten, punten[1:] + (punten[:1] if gesloten else [])):
        lengte = math.hypot(bx - ax, by - ay)
        if lengte < 1e-9:
            continue
        nx, ny = (by - ay) / lengte * r, (ax - bx) / lengte * r
        vlak.append([(ax + nx, ay + ny), (bx + nx, by + ny), (bx - nx, by - ny), (ax - nx, ay - ny)])
    return Streek(vlak, punten, dikte)


class Doek:
    """Krimp onder 1 tekent alles kleiner rond het midden."""

    def __init__(self, maat, krimp=1.0):
        self.maat = maat
        self.schaal = maat / VLAK
        self.krimp = krimp
        self.rijen = [bytearray(3 * maat) for _ in range(maat)]

    def _naar_pixels(self, vorm, krimp):
        return [((MIDDEN + (x - MIDDEN) * krimp) * self.schaal,
                 (MIDDEN + (y - MIDDEN) * krimp) * self.schaal) for x, y in vorm]

    def dekking(self, vlak, krimp):
        """Per rij de stukken (van, tot, dekking) die het vlak raakt. Vormen
        die elkaar overlappen, tellen een keer."""
        randen = {}
        for vorm in vlak:
            p = self._naar_pixels(vorm, krimp)
            volgende = p[1:] + p[:1]
            # Alle vormen dezelfde kant op, anders heffen ze elkaar op waar ze overlappen.
            if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, volgende)) < 0:
                p.reverse()
                volgende = p[1:] + p[:1]
            for a, b in zip(p, volgende):
                if a[1] == b[1]:
                    continue
                richting = 1
                if a[1] > b[1]:
                    a, b, richting = b, a, -1
                rand = (a[1], b[1], a[0], (b[0] - a[0]) / (b[1] - a[1]), richting)
                for y in range(max(0, int(a[1])), min(self.maat - 1, int(b[1])) + 1):
                    randen.setdefault(y, []).append(rand)
        return {y: self._rij(y, lijst) for y, lijst in randen.items()}

    def _rij(self, y, randen):
        deels, vol = {}, {}
        for lijn in range(LIJNEN_PER_PIXEL):
            sy = y + (lijn + 0.5) / LIJNEN_PER_PIXEL
            kruisingen = sorted((x + (sy - y0) * helling, richting)
                                for y0, y1, x, helling, richting in randen if y0 <= sy < y1)
            diepte = 0
            begin = 0.0
            for x, richting in kruisingen:
                if diepte == 0:
                    begin = x
                diepte += richting
                if diepte:
                    continue
                a, b = max(0.0, begin), min(float(self.maat), x)
                if b <= a:
                    continue
                i, j = int(a), int(b)
                if i == j:
                    deels[i] = deels.get(i, 0) + b - a
                    continue
                deels[i] = deels.get(i, 0) + i + 1 - a
                if b > j:
                    deels[j] = deels.get(j, 0) + b - j
                vol[i + 1] = vol.get(i + 1, 0) + 1
                vol[j] = vol.get(j, 0) - 1
        stukken = []
        grenzen = sorted(set(deels) | {i + 1 for i in deels} | set(vol))
        lijnen = 0
        for a, b in zip(grenzen, grenzen[1:] + [self.maat]):
            lijnen += vol.get(a, 0)
            dekking = min(1.0, (lijnen + deels.get(a, 0)) / LIJNEN_PER_PIXEL)
            if dekking > 1e-6 and a < self.maat:
                stukken.append((a, b, dekking))
        return stukken

    def vul(self, vlak, kleur, tot=None, binnen=None, dekt=1.0, krimpt=True):
        """Met `tot` loopt de kleur van boven naar onder over in die kleur,
        tussen de twee hoogtes: (kleur, boven, onder). `binnen` is een vlak
        waar dit vlak niet buiten komt."""
        krimp = self.krimp if krimpt else 1.0
        rijen = self.dekking(vlak, krimp)
        if binnen:
            masker = self.dekking(binnen, krimp)
            rijen = {y: [(max(a, c), min(b, d), p * q)
                         for a, b, p in stukken for c, d, q in masker.get(y, ())
                         if max(a, c) < min(b, d)]
                     for y, stukken in rijen.items()}
        for y, stukken in rijen.items():
            k = kleur
            if tot:
                eind, boven, onder = tot
                hoogte = MIDDEN + ((y + 0.5) / self.schaal - MIDDEN) / krimp
                t = max(0.0, min(1.0, (hoogte - boven) / (onder - boven)))
                k = tuple(round(p + (q - p) * t) for p, q in zip(kleur, eind))
            rij = self.rijen[y]
            for a, b, dekking in stukken:
                dekking *= dekt
                if dekking > 0.999:
                    rij[3 * a:3 * b] = bytes(k) * (b - a)
                    continue
                for i in range(3 * a, 3 * b, 3):
                    for j in range(3):
                        rij[i + j] = round(rij[i + j] + (k[j] - rij[i + j]) * dekking)

    def omtrek(self, vormen, dikte=RANDDIKTE):
        for vorm in vormen:
            self.vul(streek(vorm, 2 * dikte, gesloten=True), RAND)

    def png(self, hoekstraal, alfa):
        n = self.maat
        masker = self.dekking([afgerond_vierkant(hoekstraal)], 1.0) if hoekstraal else None
        ruw = bytearray()
        for y, rij in enumerate(self.rijen):
            ruw.append(0)
            if not alfa:
                ruw += rij
                continue
            dicht = bytearray(b'\xff' * n)
            if masker is not None:
                dicht = bytearray(n)
                for a, b, dekking in masker.get(y, ()):
                    dicht[a:b] = bytes([round(255 * dekking)]) * (b - a)
            pixels = bytearray(4 * n)
            pixels[0::4], pixels[1::4], pixels[2::4] = rij[0::3], rij[1::3], rij[2::3]
            pixels[3::4] = dicht
            ruw += pixels
        return png_bytes(n, n, bytes(ruw), alfa)


def png_bytes(breed, hoog, ruw, alfa):
    def chunk(tag, data):
        body = tag + data
        return struct.pack('>I', len(data)) + body + struct.pack('>I', zlib.crc32(body) & 0xFFFFFFFF)
    ihdr = struct.pack('>IIBBBBB', breed, hoog, 8, 6 if alfa else 2, 0, 0, 0)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) +
            chunk(b'IDAT', zlib.compress(ruw, 9)) + chunk(b'IEND', b''))


def hex_kleur(kleur):
    return '#%02x%02x%02x' % kleur


def getal(v):
    return '%d' % round(v)


def pad_tekst(vorm, dicht=True):
    tekst, vorige = '', None
    for soort, getallen in vorm.stappen:
        cijfers = ' '.join(getal(v) for v in getallen)
        tekst += (' ' if soort == vorige else soort) + cijfers
        vorige = soort
    return tekst + ('Z' if dicht else '')


def binnen_vorm(punt, vorm):
    x, y = punt
    binnen = False
    for (ax, ay), (bx, by) in zip(vorm, vorm[1:] + vorm[:1]):
        if (ay > y) != (by > y) and x < ax + (y - ay) / (by - ay) * (bx - ax):
            binnen = not binnen
    return binnen


class Svg:
    """Neemt dezelfde tekenopdrachten aan als Doek, en schrijft een symbool."""

    def __init__(self, naam, vak):
        self.naam = naam
        self.vak = vak
        self.defs = []
        self.delen = []

    def _verloop(self, kleur, tot):
        eind, boven, onder = tot
        naam = '%s-v%d' % (self.naam, len(self.defs))
        self.defs.append('<linearGradient id="%s" gradientUnits="userSpaceOnUse" x1="0" y1="%d" x2="0" y2="%d">'
                         '<stop stop-color="%s"/><stop offset="1" stop-color="%s"/></linearGradient>'
                         % (naam, boven, onder, hex_kleur(kleur), hex_kleur(eind)))
        return 'url(#%s) %s' % (naam, hex_kleur(eind))

    def _knip(self, vlak):
        naam = '%s-k%d' % (self.naam, len(self.defs))
        self.defs.append('<clipPath id="%s"><path d="%s"/></clipPath>' % (naam, ''.join(pad_tekst(v) for v in vlak)))
        return ' clip-path="url(#%s)"' % naam

    def vul(self, vlak, kleur, tot=None, binnen=None, dekt=1.0):
        extra = ''
        if binnen and not all(any(binnen_vorm(p, grens) for grens in binnen) for vorm in vlak for p in vorm):
            extra += self._knip(binnen)
        if dekt < 1:
            extra += ' opacity="%s"' % dekt
        if isinstance(vlak, Streek):
            extra += ' fill="none" stroke="%s" stroke-width="%s"' % (hex_kleur(kleur), getal(vlak.dikte))
            self.delen.append((pad_tekst(vlak.lijn, dicht=False), extra))
            return
        d = ''.join(pad_tekst(vorm) for vorm in vlak)
        extra += ' fill="%s"' % (self._verloop(kleur, tot) if tot else hex_kleur(kleur))
        if self.delen and self.delen[-1][0] == d and 'paint-order' in self.delen[-1][1]:
            extra = self.delen.pop()[1].replace(' fill="%s"' % hex_kleur(RAND), '') + extra
        elif self.delen and self.delen[-1][1] == extra:
            d = self.delen.pop()[0] + d
        self.delen.append((d, extra))

    def omtrek(self, vormen, dikte=RANDDIKTE):
        self.delen.append((''.join(pad_tekst(v) for v in vormen),
                           ' paint-order="stroke" stroke="%s" stroke-width="%s" fill="%s"'
                           % (hex_kleur(RAND), getal(2 * dikte), hex_kleur(RAND))))

    def tekst(self):
        return ('<symbol id="%s" viewBox="%s" stroke-linecap="round" stroke-linejoin="round">' % (self.naam, ' '.join(map(str, self.vak))) +
                ('<defs>' + ''.join(self.defs) + '</defs>' if self.defs else '') +
                ''.join('<path d="%s"%s/>' % deel for deel in self.delen) + '</symbol>\n')


# De tekening, van achter naar voren.

def teken_ogen(doek, links, cy, rx, ry, kijkt, rand, pupil, glans):
    """Twee ogen, gespiegeld, die naar binnen en omlaag kijken. De pupil is
    (rx, ry), elke glans (dx, dy, straal) vanaf het midden van de pupil."""
    ogen = beide(ellips(links, cy, rx, ry))
    dx, py = kijkt[0], cy + kijkt[1]
    doek.vul(beide(ellips(links, cy, rx + rand, ry + rand)), RAND)
    doek.vul(ogen, WIT)
    doek.vul(beide(ellips(links + dx, py, *pupil)), INKT, binnen=ogen)
    doek.vul([ellips(px + gx, py + gy, straal, straal)
              for px in (links + dx, VLAK - links - dx) for gx, gy, straal in glans], WIT, binnen=ogen)


def teken_kop(doek):
    vleugels = beide(pad('M 420 640 C 340 590 290 640 236 712 C 226 632 190 596 106 612 '
                         'C 128 530 106 480 48 448 C 104 388 112 310 88 206 C 210 226 330 340 400 490'))
    horens = beide(pad('M 330 420 C 226 372 172 268 196 140 C 236 226 310 276 420 310'))
    kop = pad('M 512 270 C 664 270 780 350 788 470 C 792 560 752 600 742 680 '
              'C 730 800 660 870 512 870 C 364 870 294 800 282 680 '
              'C 272 600 232 560 236 470 C 244 350 360 270 512 270')
    doek.omtrek(vleugels)
    doek.vul(vleugels, ORANJE)
    for bot in ('M 400 560 C 300 480 200 448 48 448', 'M 400 610 C 300 580 200 590 110 610'):
        for lijn in beide(pad(bot)):
            doek.vul(streek(lijn, 16), RAND)
    doek.omtrek(horens)
    doek.vul(horens, IVOOR)
    doek.omtrek([kop])
    doek.vul([kop], LICHTGROEN, tot=(GROEN, 260, 640))
    doek.vul([ellips(512, 716, 206, 140)], SNUIT, binnen=[kop], dekt=0.75)
    for neusgat in beide(ellips(436, 646, 20, 27, 20)):
        doek.vul([neusgat], RAND)
    for tand in beide(afgerond([(424, 754), (446, 800), (474, 766)], [0, 9, 0])):
        doek.vul([tand], WIT)
    doek.vul(streek(pad('M 388 716 C 432 780 592 780 636 716'), 22), RAND)
    teken_ogen(doek, 386, 486, 88, 102, (12, 24), 14, (88 * 0.64, 102 * 0.64 + 4),
               [(-88 * 0.2, -102 * 0.27, 88 * 0.26), (88 * 0.22, 102 * 0.3, 88 * 0.12)])


def teken_kroon(doek):
    onderrand = pad('M 636 292 C 590 330 434 330 388 292')
    kroon = afgerond([(364, 150), (442, 214), (512, 104), (582, 214), (660, 150)],
                     [18, 10, 18, 10, 18], onderrand)
    bollen = [ellips(x, y, 26, 26) for x, y in ((364, 142), (512, 92), (660, 142))]
    doek.omtrek([kroon] + bollen)
    doek.vul([kroon] + bollen, GOUD)
    doek.vul(streek(pad('M 370 270 C 430 312 594 312 654 270'), 40), DONKERGOUD, binnen=[kroon])


def teken_bord(doek):
    # Ruim buiten het vlak, zodat het bord ook kleiner getekend tot de rand loopt.
    links, rechts, onder = -576, 1600, 1600
    doek.vul([rechthoek(links, 830, rechts, onder)], RAND)
    doek.vul([rechthoek(links, 852, rechts, onder)], CREME)
    for rij, y in enumerate(range(852, onder, 128)):
        for kolom, x in enumerate(range(links, rechts, 128)):
            if (rij + kolom) % 2 == 0:
                doek.vul([rechthoek(x, y, x + 128, y + 128)], NOOT)


def teken_poten(doek):
    for midden in (284, 740):
        for naast in (-1, 1, 0):
            teen = ellips(midden + naast * 64, 838 + abs(naast) * 6, 36, 48)
            doek.omtrek([teen], 16)
            doek.vul([teen], GROEN)
        for naast in (-1, 0, 1):
            doek.vul([ellips(midden + naast * 64, 868 + abs(naast) * 6, 13, 16)], IVOOR)


def render(maat, hoekstraal=0, krimp=0.95, alfa=True):
    doek = Doek(maat, krimp)
    doek.vul([rechthoek(0, 0, VLAK, VLAK)], LICHTHOUT, tot=(HOUT, 0, 800), krimpt=False)
    teken_kop(doek)
    teken_kroon(doek)
    teken_bord(doek)
    teken_poten(doek)
    return doek.png(hoekstraal, alfa)


def teken_klein(doek):
    vleugels = beide(pad('M 400 660 C 290 660 210 700 160 800 C 140 690 90 650 10 640 '
                         'C 70 540 70 470 30 360 C 190 370 320 440 400 540'))
    horens = beide(pad('M 290 440 C 180 390 120 280 140 130 C 210 220 290 270 400 310'))
    kop = pad('M 512 290 C 720 290 860 380 860 540 C 860 640 830 690 810 770 '
              'C 785 880 670 940 512 940 C 354 940 239 880 214 770 '
              'C 194 690 164 640 164 540 C 164 380 304 290 512 290')
    kroon = afgerond([(330, 296), (300, 50), (420, 140), (512, 10), (604, 140), (724, 50)],
                     [0, 24, 14, 24, 14, 24], pad('M 694 296 C 650 330 374 330 330 296'))
    for vormen, kleur in ((vleugels, ORANJE), (horens, IVOOR)):
        doek.omtrek(vormen, 34)
        doek.vul(vormen, kleur)
    doek.omtrek([kop], 34)
    doek.vul([kop], LICHTGROEN, tot=(GROEN, 300, 760))
    doek.vul([ellips(512, 808, 230, 104)], SNUIT)
    doek.vul(beide(ellips(452, 766, 22, 24)), RAND)
    teken_ogen(doek, 350, 560, 122, 134, (16, 14), 26, (84, 97), [(-25, -35, 32)])
    doek.omtrek([kroon], 34)
    doek.vul([kroon], GOUD)
    doek.vul(streek(pad('M 392 838 C 450 890 574 890 632 838'), 36), RAND)


def svg():
    groot = Svg('draak', (20, 32, 984, 868))
    teken_kop(groot)
    teken_kroon(groot)
    klein = Svg('draak-klein', (-26, -24, 1076, 1000))
    teken_klein(klein)
    # Niet verborgen met display:none: dan verdwijnen in een browser ook de verlopen van elke draak in de pagina.
    return ('<svg width="0" height="0" style="position:absolute" aria-hidden="true">\n' +
            groot.tekst() + klein.tekst() + '</svg>\n')


def main():
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
    draak = os.path.join(root, 'src', 'draak.html')
    if sys.argv[1:] == ['toets']:
        with open(draak, encoding='utf-8') as fh:
            if fh.read() != svg():
                sys.exit('src/draak.html is niet wat tools/make-icons.py schrijft: draai dat opnieuw')
        print('draak ok')
        return
    with open(draak, 'w', encoding='utf-8') as fh:
        fh.write(svg())
    print('geschreven: src/draak.html', len(svg()), 'bytes')
    out = {
        'icon-192.png': render(192, 180),
        'icon-512.png': render(512, 180),
        'icon-180.png': render(180),
        'icon-512-mask.png': render(512, krimp=0.74),
        'ios/App/Assets.xcassets/AppIcon.appiconset/icon-1024.png': render(1024, alfa=False),
    }
    for name, data in out.items():
        path = os.path.join(root, name)
        with open(path, 'wb') as fh:
            fh.write(data)
        print('geschreven:', name, len(data), 'bytes')


if __name__ == '__main__':
    main()
