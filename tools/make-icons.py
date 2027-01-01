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

De tekening staat in een vlak van 1024 bij 1024, met de oorsprong linksboven.
"""
import math
import os
import struct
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


# Vormen: een vorm is een lijst punten, een vlak een lijst vormen.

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
    punten = []
    i = 0
    while i < len(delen):
        soort = delen[i]
        i += 1
        while i < len(delen) and delen[i] not in 'MLC':
            aantal = 3 if soort == 'C' else 1
            getallen = [float(v) for v in delen[i:i + 2 * aantal]]
            nieuw = list(zip(getallen[0::2], getallen[1::2]))
            punten += bezier(punten[-1], *nieuw) if soort == 'C' else nieuw
            i += 2 * aantal
    return punten


def ellips(cx, cy, rx, ry, graden=0, stappen=120):
    cos, sin = math.cos(math.radians(graden)), math.sin(math.radians(graden))
    punten = []
    for i in range(stappen):
        hoek = 2 * math.pi * i / stappen
        x, y = rx * math.cos(hoek), ry * math.sin(hoek)
        punten.append((cx + x * cos - y * sin, cy + x * sin + y * cos))
    return punten


def rechthoek(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def afgerond(hoeken, stralen):
    """Een veelhoek met ronde hoeken; straal 0 laat een hoek scherp."""
    punten = []
    for i, (x, y) in enumerate(hoeken):
        if not stralen[i]:
            punten.append((x, y))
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
    return punten


def afgerond_vierkant(straal):
    punten = []
    ver = VLAK - straal
    for cx, cy, begin in ((ver, ver, 0), (straal, ver, 90), (straal, straal, 180), (ver, straal, 270)):
        for i in range(25):
            hoek = math.radians(begin + 90 * i / 24)
            punten.append((cx + straal * math.cos(hoek), cy + straal * math.sin(hoek)))
    return punten


def gespiegeld(vorm):
    return [(VLAK - x, y) for x, y in vorm]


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
    return vlak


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
        tussen de twee hoogtes: (kleur, boven, onder). `binnen` is een vorm
        waar het vlak niet buiten komt."""
        krimp = self.krimp if krimpt else 1.0
        rijen = self.dekking(vlak, krimp)
        if binnen:
            masker = self.dekking([binnen], krimp)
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


# De tekening, van achter naar voren.

def teken_oog(doek, cx, cy, rx, ry, kijkt):
    wit = ellips(cx, cy, rx, ry)
    px, py = cx + kijkt[0], cy + kijkt[1]
    doek.vul([ellips(cx, cy, rx + 14, ry + 14)], RAND)
    doek.vul([wit], WIT)
    doek.vul([ellips(px, py, rx * 0.64, ry * 0.64 + 4)], INKT, binnen=wit)
    doek.vul([ellips(px - rx * 0.2, py - ry * 0.27, rx * 0.26, rx * 0.26)], WIT, binnen=wit)
    doek.vul([ellips(px + rx * 0.22, py + ry * 0.3, rx * 0.12, rx * 0.12)], WIT, binnen=wit)


def teken_kop(doek):
    vleugels = beide(pad('M 420 640 C 340 590 290 640 236 712 C 226 632 190 596 106 612 '
                         'C 128 530 106 480 48 448 C 104 388 112 310 88 206 C 210 226 330 340 400 490'))
    horens = beide(pad('M 330 420 C 226 372 172 268 196 140 C 236 226 310 276 420 310'))
    kop = pad('M 512 270 C 664 270 780 350 788 470 C 792 560 752 600 742 680 '
              'C 730 800 660 870 512 870 C 364 870 294 800 282 680 '
              'C 272 600 232 560 236 470 C 244 350 360 270 512 270')
    doek.omtrek(vleugels)
    for vleugel in vleugels:
        doek.vul([vleugel], ORANJE)
    for bot in ('M 400 560 C 300 480 200 448 48 448', 'M 400 610 C 300 580 200 590 110 610'):
        for lijn in beide(pad(bot)):
            doek.vul(streek(lijn, 16), RAND)
    doek.omtrek(horens)
    for horen in horens:
        doek.vul([horen], IVOOR)
    doek.omtrek([kop])
    doek.vul([kop], LICHTGROEN, tot=(GROEN, 260, 640))
    doek.vul([ellips(512, 716, 206, 140)], SNUIT, binnen=kop, dekt=0.75)
    for neusgat in beide(ellips(436, 646, 20, 27, 20)):
        doek.vul([neusgat], RAND)
    for tand in beide(afgerond([(424, 754), (446, 800), (474, 766)], [0, 9, 0])):
        doek.vul([tand], WIT)
    doek.vul(streek(pad('M 388 716 C 432 780 592 780 636 716'), 22), RAND)
    teken_oog(doek, 386, 486, 88, 102, (12, 24))
    teken_oog(doek, 638, 486, 88, 102, (-12, 24))


def teken_kroon(doek):
    onderrand = pad('M 636 292 C 590 330 434 330 388 292')
    kroon = afgerond([(364, 150), (442, 214), (512, 104), (582, 214), (660, 150)] + onderrand,
                     [18, 10, 18, 10, 18] + [0] * len(onderrand))
    bollen = [ellips(x, y, 26, 26) for x, y in ((364, 142), (512, 92), (660, 142))]
    doek.omtrek([kroon] + bollen)
    doek.vul([kroon] + bollen, GOUD)
    doek.vul(streek(pad('M 370 270 C 430 312 594 312 654 270'), 40), DONKERGOUD, binnen=kroon)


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


def main():
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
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
