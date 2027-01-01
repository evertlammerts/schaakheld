/* Turbo de draak is een eigen tekening: waar een kind hem ziet, wat een schermlezer zegt, en dat de plaatjes van de
   kinderen zelf blijven zoals ze zijn. Draait in de flowsuite, met de helpers van test/orakel-flow.js.
   De shim laat een tekening van Turbo in tekstVan en scherm() zien als 🐲. */
async function orakelDraak() {
  const SCHILDPAD = '🐢';
  const tekeningen = function (a, el) { return (el || a.doc).querySelectorAll('.turbo'); };
  const stil = function (k) { return k._attrs['aria-hidden'] === 'true' && !('aria-label' in k._attrs); };
  const heetTurbo = function (k) { return k._attrs.role === 'img' && k._attrs['aria-label'] === 'Turbo' && !('aria-hidden' in k._attrs); };
  const groot = function (k) { return /href="#draak"/.test(k._html); };
  const alleHtml = function (a) { return Object.keys(a.els).map(function (k) { return a.els[k]._html; }).join('\n'); };

  await regel('[9.1] Thuis: Turbo staat als tekening in de kop, bij de groet en op Tegen Turbo', async function (check) {
    const a = nieuwKind();
    thuisVenstersWeg(a);
    await wacht();
    const knop = a.el('spelTurbo');
    check('op de knop (' + tekstVan(a, 'spelTurbo') + ')', tekstVan(a, 'spelTurbo') === '🐲 Tegen Turbo');
    check('bij de tekst "Tegen Turbo" zwijgt de tekening', tekeningen(a, knop).length === 1 && tekeningen(a, knop).every(stil));
    check('in de kop naast de naam zwijgt hij', tekeningen(a, a.doc.querySelector('.logo-draak')).every(stil));
    check('bij de groet heet hij Turbo', heetTurbo(tekeningen(a, a.doc.querySelector('.groet-draak'))[0]));
    check('geen schildpad op het scherm', alleHtml(a).indexOf(SCHILDPAD) < 0);
  });

  await regel('[9.2] het eerste venster heeft de grote tekening, en zegt hem niet twee keer voor', async function (check) {
    const a = maakApparaat('');
    a.ev('closeModal(); askWelcome()');
    await wacht();
    const t = tekeningen(a, a.el('modalBox'));
    check('het venster (' + a.scherm() + ')', /^🐲 Hoi! Ik ben Turbo!/.test(a.scherm()));
    check('een grote tekening, stil', t.length === 1 && groot(t[0]) && stil(t[0]));
  });

  await regel('[9.3] een potje: Turbo zit in de strook en op de wachtbalk, en zijn zinnen hebben geen dier', async function (check) {
    const a = nieuwKind();
    thuisVenstersWeg(a);
    await startPotje(a, 2);
    check('testopzet: het potje loopt', opSpeelscherm(a));
    check('in de strook heet hij Turbo', heetTurbo(tekeningen(a, a.el('mascotFace'))[0]));
    check('op de wachtbalk zwijgt hij', stil(tekeningen(a, a.el('patDraak'))[0]));
    tikTekst(a, 'Denkwolk');
    await wacht();
    const knop = a.doc.querySelectorAll('button').filter(function (b) { return /Wat zou Turbo doen/.test(knopTekst(a, b)); })[0];
    check('op de knop in de Denkwolk (' + (knop && knopTekst(a, knop)) + ')', !!knop && knopTekst(a, knop) === '🐲 Wat zou Turbo doen?' &&
      tekeningen(a, a.el('actionRow')).every(stil));
    tikTekst(a, 'Wat zou Turbo doen?');
    check('zijn zin (' + tekstVan(a, 'bubble') + ')', tekstVan(a, 'bubble') === 'Dit zou ík hier doen! Kijk maar.');
  });

  await regel('[9.3] de eindkaart: bij "Turbo wint dit potje" zwijgt de tekening, bij een kop zonder zijn naam heet hij Turbo', async function (check) {
    for (const [uitslag, kop, hoort] of [['b', /^Turbo wint dit potje/, stil], ['w', /^Gewonnen!/, heetTurbo]]) {
      const a = nieuwKind();
      thuisVenstersWeg(a);
      await startPotje(a, 2);
      a.ev('endGame({ over: true, result: "' + uitslag + '", reason: "mat" })');
      await wacht();
      const t = tekeningen(a, a.el('eindkaart')).filter(groot);
      check('de kaart (' + tekstVan(a, 'eindkaart').slice(0, 60) + ')', kop.test(tekstVan(a, 'eindkaart').replace('🐲 ', '')));
      check('een grote tekening die klopt met de kop', t.length === 1 && hoort(t[0]));
    }
  });

  await regel('[9.4] het weekdoel noemt Turbo met zijn tekening, Slaapkop en Super Turbo met hun emoji', async function (check) {
    const a = nieuwKind();
    thuisVenstersWeg(a);
    const zin = function (lvl) { a.ev('setPref("weekGoal", { kind: "potjes", n: 3, lvl: ' + lvl + ' }); renderHome()'); return tekstVan(a, 'weekStrip'); };
    check('Turbo (' + zin(2) + ')', /3 potjes tegen 🐲 Turbo of sterker/.test(zin(2)));
    check('Slaapkop Turbo (' + zin(1) + ')', /3 potjes tegen 😴 Slaapkop Turbo of sterker/.test(zin(1)));
    check('Super Turbo (' + zin(3) + ')', /3 potjes tegen 🚀 Super Turbo(?! of)/.test(zin(3)));
  });

  await regel('[9.5] de trofee Turbo-temmer heeft de tekening, groot als hij opengaat', async function (check) {
    const a = nieuwKind();
    thuisVenstersWeg(a);
    a.ev('addBadge("turbo2"); P.shownBadges.push("turbo2"); saveP()');
    a.tik('tabIk');
    await wacht();
    const tegel = a.doc.querySelectorAll('[data-badge="turbo2"]')[0];
    check('de tegel (' + knopTekst(a, tegel) + ')', knopTekst(a, tegel) === '🐲 Turbo-temmer');
    tikEl(a, tegel);
    await wacht();
    const t = tekeningen(a, a.el('modalBox'));
    check('het venster (' + a.scherm() + ')', /🐲 Turbo-temmer/.test(a.scherm()) && t.length === 1 && groot(t[0]));
    check('bewaard onder dezelfde id', opgeslagen(a, 'schaakheld1').set.badges.turbo2 === true);
  });

  await regel('[9.6] de schildpad blijft een plaatje van een vriend', async function (check) {
    const a = nieuwKind();
    thuisVenstersWeg(a);
    let k = null;
    for (let i = 0; i < 400 && !k; i++) if (a.get('friendTrio("sleutel' + i + '")').split(' ')[0] === SCHILDPAD) k = 'sleutel' + i;
    check('testopzet: een vriend met de schildpad (' + k + ')', !!k);
    a.ev('setFriend("vriendschild1", { k: "' + k + '", naam: "Fien", host: true, since: 1794500000000 })');
    a.tik('tabVrienden');
    await wacht();
    check('in de rij van Fien staat de schildpad (' + vriendRijTekst(a, 'vriendschild1') + ')', vriendRijTekst(a, 'vriendschild1').indexOf(SCHILDPAD) >= 0);
  });

  await regel('[9.7] bij een naam met HTML erin blijft het een naam, ook naast de tekening', async function (check) {
    const a = nieuwKind();
    thuisVenstersWeg(a);
    a.ev('setFriend("vriendhtml12", { k: "sleutelhtml", naam: "<b id=vals>X</b>", host: true, since: 1794500000000 }); toonBezet("vriendhtml12", { nee: true })');
    await wacht();
    check('het venster leest de naam voor zoals hij is (' + a.scherm() + ')', a.scherm().indexOf('<b id=vals>X</b> weet nog niet') >= 0);
    check('geen element uit de naam', a.el('modalBox')._html.indexOf('<b id=vals>') < 0);
    check('Turbo is er de versiering en zwijgt: het venster gaat over de vriend', stil(tekeningen(a, a.el('modalBox'))[0]));
    a.ev('setActions([{ plaat: turboPlaat(), label: "<i id=vals2>X</i>", fn: function () {} }])');
    check('een knop met een plaat ontsnapt zijn tekst', a.el('actionRow').children[0].innerHTML.indexOf('<i id=vals2>') < 0);
  });
}
