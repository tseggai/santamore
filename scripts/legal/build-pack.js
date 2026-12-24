#!/usr/bin/env node
/**
 * Builds content/legal-pack/pack.json for the console page /admin/registracija: the five filing
 * documents as bilingual templates whose blanks are editable fields (pre-filled from
 * completion-guide.md, unknown facts as bracketed placeholders), and the drafts as HTML.
 *   node scripts/legal/build-pack.js
 * Sources: docs/legal/registration/originals (Montenegrin), docs/legal/registration/*.en.md (English),
 * docs/legal/registration/statute-additions.md and docs/legal/governance/<id>.{me,en}.md (drafts).
 */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..'), R = path.join(ROOT, 'docs/legal/registration'), G = path.join(ROOT, 'docs/legal/governance');
const read = p => fs.readFileSync(p, 'utf8');
const orig = n => JSON.parse(execFileSync('python3', [path.join(__dirname, 'extract_docx_paragraphs.py'), path.join(R, 'originals', fs.readdirSync(path.join(R, 'originals')).find(f => f.startsWith(n + '-')))], { encoding: 'utf8' }));

// ---------- markdown helpers (scripts/legal/md.js) ----------
const { esc, parseBlocks, strip, inline, blockHtml } = require('./md');
const { buildDocs } = require('./legal-docs');
function lang(text) { const en = (text.match(/\b(the|and|of|to|with|for|is|are|or|by|not|that|this|from)\b/gi) || []).length; const me = (text.match(/[čćšžđČĆŠŽĐ]|\b(je|se|su|na|za|od|ili|koji|koje|koja|kada|ako|može|udruženja|udruženje|sa|do|po|u|i)\b/g) || []).length; return me > en ? 'me' : 'en'; }
function draftParts(md) {
  const out = []; let sawH2 = false;
  for (const b of parseBlocks(md)) {
    if (b.type === 'h1') continue;
    if (b.type === 'h2') { sawH2 = true; out.push(`<h2>${inline(b.text)}</h2>`); continue; }
    if (b.type === 'h3') { out.push(`<h3>${inline(b.text)}</h3>`); continue; }
    if (b.type === 'table') { out.push(blockHtml(b)); continue; }
    const text = b.items ? b.items.join(' ') : b.text;
    out.push(blockHtml(b, (!sawH2 || lang(text) === 'en') ? 'en' : ''));
  }
  return out;
}
function draftHtml(md) { return draftParts(md).join('\n'); }
// English source per anchored segment, as plain paragraph strings (translator's notes dropped)
function enSegments(md, isAnchor) {
  const segs = [[]];
  for (const b of parseBlocks(md)) { if (b.type === 'h1') continue; if (isAnchor(b) && segs[segs.length - 1].length) segs.push([]); segs[segs.length - 1].push(b); }
  return segs.map(s => s.filter(b => !/^h/.test(b.type)).flatMap(b => b.items ? b.items.map(strip) : [strip(b.text)]).filter(t => !/^\[Translator/.test(t) && !/^English translation of/.test(t)));
}

// ---------- fields: defaults in both languages ----------
// neutral: the same value in both languages (names, addresses, numbers, dates): typed once, copied to the other
// language, never translated. The placeholder alone differs per language. meOnly: exists in the Montenegrin text only.
const goalsME = `1. pružanje humanitarne, materijalne i druge podrške pojedincima, porodicama, djeci, malim preduzećima i organizacijama u stanju socijalne potrebe, prvenstveno u Tivtu i Boki Kotorskoj, a zatim i u ostalim opštinama Crne Gore;
2. prikupljanje dobrovoljnih priloga i donacija putem javnih sportskih, rekreativnih, humanitarnih i kulturnih događaja i putem internet platforme za prikupljanje sredstava, uz potpunu javnost prihoda i rashoda;
3. promocija sporta, rekreacije, zdravih stilova života i volonterizma;
4. podrška djeci i mladima, kulturi i zaštiti životne sredine, posebno mora i obale Boke Kotorske;
5. podsticanje solidarnosti, društvene odgovornosti i razvoja lokalne zajednice;
6. jačanje povjerenja u dobrotvorni rad kroz javno objavljivanje svakog prihoda i rashoda udruženja.`;
const goalsEN = `1. providing humanitarian, material and other support to individuals, families, children, small businesses and organisations in social need, first in Tivat and the Bay of Kotor and then in other municipalities of Montenegro;
2. raising voluntary contributions and donations through public sporting, recreational, humanitarian and cultural events and through an online fundraising platform, with full public disclosure of income and expenditure;
3. promoting sport, recreation, healthy lifestyles and volunteering;
4. supporting children and young people, culture and environmental protection, especially the sea and the coast of the Bay of Kotor;
5. encouraging solidarity, social responsibility and local community development;
6. strengthening trust in charitable work by publishing every item of the association's income and expenditure.`;
const activitiesME = `1. organizovanje humanitarnih trka, plivanja, regata i drugih sportskih, rekreativnih, kulturnih i javnih manifestacija;
2. prikupljanje, evidentiranje i raspodjela donacija i drugih dobrovoljnih priloga korisnicima po javno objavljenim kriterijumima;
3. razvoj i vođenje internet platforme za prikupljanje sredstava i javnog pregleda prihoda i rashoda;
4. saradnja sa sportskim klubovima, školama, privrednim društvima, organima lokalne samouprave, drugim nevladinim organizacijama i institucijama u zemlji i inostranstvu;
5. organizovanje volonterskih, edukativnih i omladinskih programa;
6. osnivanje i koordinacija lokalnih ogranaka udruženja u drugim opštinama;
7. izdavačka i informativna djelatnost u vezi sa ciljevima udruženja;
8. druge aktivnosti u skladu sa zakonom koje doprinose ostvarivanju ciljeva udruženja.`;
const activitiesEN = `1. organising charity runs, swims, regattas and other sporting, recreational, cultural and public events;
2. collecting, recording and distributing donations and other voluntary contributions to beneficiaries under published criteria;
3. developing and running an online fundraising platform and a public ledger of income and expenditure;
4. cooperating with sports clubs, schools, businesses, local government bodies, other NGOs and institutions at home and abroad;
5. organising volunteer, educational and youth programmes;
6. founding and coordinating local chapters of the association in other municipalities;
7. publishing and information activities related to the association's goals;
8. other lawful activities that contribute to the association's goals.`;
const econME = 'prodaja promotivnih proizvoda (majice, kostimi, suveniri) u vezi sa ciljevima udruženja; naplata kotizacija za učešće na događajima koje organizuje udruženje; pružanje usluga organizacije događaja trećim licima';
const econEN = "sale of promotional items (shirts, costumes, souvenirs) related to the association's goals; charging entry fees for participation in events the association organises; providing event-organisation services to third parties";
const N = (me, en, opts) => Object.assign({ label: { me, en }, value: { me: en === undefined ? me : me, en: en === undefined ? me : me }, neutral: true }, opts || {});
const LINK = (labelMe, labelEn) => ({ label: { me: labelMe, en: labelEn }, value: { me: '', en: '' }, neutral: true, isLink: true });
const NEUTRAL = (labelMe, labelEn, value, opts) => Object.assign({ label: { me: labelMe, en: labelEn }, value: { me: value, en: value }, neutral: true }, opts || {});
const T = (labelMe, labelEn, me, en, opts) => Object.assign({ label: { me: labelMe, en: labelEn }, value: { me, en } }, opts || {});
const F = {
  org: T('Naziv udruženja', 'Name of the association', 'Nevladino udruženje „Santamore“', 'Non-governmental association "Santamore"'),
  short: T('Skraćeni naziv', 'Short name', 'NVU „Santamore“', 'NGA "Santamore"'),
  seat: NEUTRAL('Sjedište', 'Seat', 'Tivat'),
  addr: T('Adresa', 'Address', '[ulica i broj], Tivat', '[street and number], Tivat', { neutral: true }),
  date: T('Datum osnivačke skupštine', 'Date of the founding assembly', '[datum sjednice]', '[date of the meeting]', { neutral: true }),
  f1_name: T('Osnivač 1, ime i prezime', 'Founder 1, full name', '[Ime i prezime]', '[Full name]', { neutral: true }), f1_jmb: NEUTRAL('Osnivač 1, JMB', 'Founder 1, JMB (13-digit personal ID number)', '[JMB]'), f1_pass: NEUTRAL('Osnivač 1, broj pasoša (strani državljanin)', 'Founder 1, passport number (foreign citizen)', '', { optional: true, soft: true }), f1_state: NEUTRAL('Osnivač 1, država izdavaoca pasoša', 'Founder 1, country that issued the passport', '', { optional: true, soft: true }), f1_addr: T('Osnivač 1, adresa', 'Founder 1, address', '[adresa prebivališta]', '[home address]', { neutral: true }),
  f2_name: T('Osnivač 2, ime i prezime', 'Founder 2, full name', '', '', { optional: true, neutral: true }), f2_jmb: NEUTRAL('Osnivač 2, JMB', 'Founder 2, JMB (13-digit personal ID number)', '', { optional: true }), f2_pass: NEUTRAL('Osnivač 2, broj pasoša (strani državljanin)', 'Founder 2, passport number (foreign citizen)', '', { optional: true, soft: true }), f2_state: NEUTRAL('Osnivač 2, država izdavaoca pasoša', 'Founder 2, country that issued the passport', '', { optional: true, soft: true }), f2_addr: T('Osnivač 2, adresa', 'Founder 2, address', '', '', { optional: true, neutral: true }),
  f3_name: T('Osnivač 3, ime i prezime', 'Founder 3, full name', '', '', { optional: true, neutral: true }), f3_jmb: NEUTRAL('Osnivač 3, JMB', 'Founder 3, JMB (13-digit personal ID number)', '', { optional: true }), f3_pass: NEUTRAL('Osnivač 3, broj pasoša (strani državljanin)', 'Founder 3, passport number (foreign citizen)', '', { optional: true, soft: true }), f3_state: NEUTRAL('Osnivač 3, država izdavaoca pasoša', 'Founder 3, country that issued the passport', '', { optional: true, soft: true }), f3_addr: T('Osnivač 3, adresa', 'Founder 3, address', '', '', { optional: true, neutral: true }),
  // Founders 2 to 5 are optional blanks: a founder's row appears once a name is typed. The Law asks for three founders; the print check says so.
  f4_name: T('Osnivač 4, ime i prezime', 'Founder 4, full name', '', '', { optional: true, neutral: true }), f4_jmb: NEUTRAL('Osnivač 4, JMB', 'Founder 4, JMB (13-digit personal ID number)', '', { optional: true }), f4_pass: NEUTRAL('Osnivač 4, broj pasoša (strani državljanin)', 'Founder 4, passport number (foreign citizen)', '', { optional: true, soft: true }), f4_state: NEUTRAL('Osnivač 4, država izdavaoca pasoša', 'Founder 4, country that issued the passport', '', { optional: true, soft: true }), f4_addr: T('Osnivač 4, adresa', 'Founder 4, address', '', '', { optional: true, neutral: true }),
  f5_name: T('Osnivač 5, ime i prezime', 'Founder 5, full name', '', '', { optional: true, neutral: true }), f5_jmb: NEUTRAL('Osnivač 5, JMB', 'Founder 5, JMB (13-digit personal ID number)', '', { optional: true }), f5_pass: NEUTRAL('Osnivač 5, broj pasoša (strani državljanin)', 'Founder 5, passport number (foreign citizen)', '', { optional: true, soft: true }), f5_state: NEUTRAL('Osnivač 5, država izdavaoca pasoša', 'Founder 5, country that issued the passport', '', { optional: true, soft: true }), f5_addr: T('Osnivač 5, adresa', 'Founder 5, address', '', '', { optional: true, neutral: true }),
  goals: T('Ciljevi', 'Goals', goalsME, goalsEN, { block: true }), activities: T('Djelatnosti', 'Activities', activitiesME, activitiesEN, { block: true }),
  rep_title: T('Funkcija ovlašćenog lica', 'Title of the authorised person', 'Izvršni direktor', 'Executive Director'),
  rep_name: T('Ovlašćeno lice, ime i prezime', 'Authorised person, full name', '[Ime i prezime]', '[Full name]', { neutral: true, link: 'rep_of', part: 'name' }), rep_jmb: NEUTRAL('Ovlašćeno lice, JMB', 'Authorised person, JMB (13-digit personal ID number)', '[JMB]', { link: 'rep_of', part: 'jmb' }), rep_pass: NEUTRAL('Ovlašćeno lice, broj pasoša (strani državljanin)', 'Authorised person, passport number (foreign citizen)', '', { optional: true, soft: true, link: 'rep_of', part: 'pass' }), rep_state: NEUTRAL('Ovlašćeno lice, država izdavaoca pasoša', 'Authorised person, country that issued the passport', '', { optional: true, soft: true, link: 'rep_of', part: 'state' }), rep_addr: T('Ovlašćeno lice, adresa', 'Authorised person, address', '[adresa prebivališta]', '[home address]', { neutral: true, link: 'rep_of', part: 'addr' }),
  chair: T('Predsjedavajući Osnivačke skupštine', 'Chair of the Founding Assembly', '[Ime i prezime]', '[Full name]', { neutral: true, link: 'chair_of', part: 'name' }), deputy: T('Zamjenik predsjednika Skupštine', 'Deputy President of the Assembly', '[Ime i prezime]', '[Full name]', { neutral: true, link: 'deputy_of', part: 'name' }), recorder: T('Zapisničar', 'Recorder', '[Ime i prezime]', '[Full name]', { neutral: true, link: 'recorder_of', part: 'name' }),
  // Which founder a person blank follows ("f1" to "f5", or empty for someone typed by hand). Never rendered.
  rep_of: LINK('Ovlašćeno lice je osnivač', 'Authorised person is founder'), chair_of: LINK('Predsjedavajući je osnivač', 'Chair is founder'), deputy_of: LINK('Zamjenik je osnivač', 'Deputy is founder'), recorder_of: LINK('Zapisničar je osnivač', 'Recorder is founder'),
  phone: T('Telefon predsjedavajućeg', 'Chair\'s phone', '[telefon]', '[phone]', { neutral: true }), email: T('E-pošta predsjedavajućeg', 'Chair\'s email', '[e-pošta]', '[email]', { neutral: true }),
  date_app: T('Datum prijave', 'Filing date', '[datum predaje]', '[filing date]', { neutral: true }),
  start: NEUTRAL('Vrijeme početka', 'Start time', '[18:00]'), end: NEUTRAL('Vrijeme završetka', 'End time', '[19:30]'), venue: T('Adresa mjesta održavanja', 'Venue address', '[adresa mjesta održavanja], Tivat', '[venue address], Tivat', { neutral: true }),
  salut: T('g./gđa', 'Mr/Ms', 'g.', 'Mr'), v1: T('izložio/la', '', 'izložio', '', { meOnly: true }), v2: T('upoznao/la', '', 'upoznao', '', { meOnly: true }),
  term: T('Mandat', 'Term', '6 (šest)', '6 (six)'), vote: T('Rezultat glasanja', 'Vote', 'jednoglasno', 'unanimously'),
  seal_text: T('Tekst po obodu pečata', 'Text on the rim of the seal', 'Nevladino udruženje „Santamore“, Tivat', 'Non-governmental association "Santamore", Tivat'), seal_symbol: T('Znak u sredini pečata', 'Symbol in the centre of the seal', '[opis znaka Santamore]', '[description of the Santamore mark]'),
  term_pres: T('Mandat predsjednika Skupštine', 'Term of the President of the Assembly', '6 (šest)', '6 (six)'), term_assembly: T('Mandat Skupštine', 'Term of the Assembly', '4 (četiri)', '4 (four)'), term_rep: T('Mandat ovlašćenog lica', 'Term of the authorised person', '6 (šest)', '6 (six)'),
  econ: T('Privredne djelatnosti', 'Economic activities', econME, econEN, { block: true }),
};
void N;

// Hints shown next to each blank in the console's Complete panel.
const HINTS = {
  org: ['Puni naziv sa pravnim oblikom, tačno kako će stajati u rješenju o registraciji i na pečatu.', 'Full name with the legal form, exactly as it will appear on the registration decision and the seal.'],
  short: ['Kraći oblik naziva za svakodnevnu upotrebu; ne smije dovoditi u zabludu.', 'A shorter form of the name for everyday use; it must not mislead.'],
  seat: ['Opština sjedišta. Tivat, prema odluci osnivača.', 'The municipality of the seat. Tivat, by the founders\' decision.'],
  addr: ['Ulica i broj u Tivtu. Ministarstvo traži stvarnu adresu; stan osnivača je prihvatljiv.', 'Street and number in Tivat. The Ministry needs a real address; a founder\'s home is acceptable.'],
  date: ['Datum sjednice Osnivačke skupštine, npr. 15. 10. 2026. Isti datum u sva četiri dokumenta.', 'The date of the founding assembly, e.g. 15. 10. 2026. The same date in all four documents.'],
  goals: ['Član 6 Statuta. Isti tekst mora stajati i u Odluci o osnivanju; ovo je isto polje.', 'Article 6 of the Statute. The same text must appear in the Decision on founding; this is the same blank.'],
  activities: ['Član 7 Statuta. Isti tekst mora stajati i u Odluci o osnivanju; ovo je isto polje.', 'Article 7 of the Statute. The same text must appear in the Decision on founding; this is the same blank.'],
  rep_title: ['Naziv funkcije lica ovlašćenog za zastupanje; obrazac nudi Izvršni direktor, Predsjednik ili Generalni sekretar.', 'The title of the person authorised for representation; the template offers Executive Director, President or General Secretary.'],
  rep_name: ['Ko potpisuje ugovore i papire za banku i Monri. Ako je jedan od osnivača, izaberite ga iz menija.', 'Who signs contracts and the bank and Monri paperwork. If they are a founder, pick them from the menu.'],
  chair: ['Predsjedava Osnivačkom skupštinom i potpisuje zapisnik i prijavu. Obično jedan od osnivača.', 'Chairs the founding assembly and signs the minutes and the application. Usually a founder.'],
  deputy: ['Bira se na Osnivačkoj skupštini; mijenja predsjednika Skupštine kad je odsutan.', 'Elected at the founding assembly; stands in for the President of the Assembly when absent.'],
  recorder: ['Vodi zapisnik i potpisuje ga uz predsjedavajućeg.', 'Takes the minutes and signs them with the chair.'],
  phone: ['Broj na kojem Ministarstvo može dobiti predsjedavajućeg, npr. +382 67 000 000.', 'A number where the Ministry can reach the chair, e.g. +382 67 000 000.'],
  email: ['E-pošta za dopise Ministarstva.', 'The email the Ministry writes to.'],
  date_app: ['Dan predaje dokumenata u pisarnicu Ministarstva.', 'The day the documents are handed in at the Ministry\'s registry office.'],
  start: ['Vrijeme početka sjednice, npr. 18:00.', 'When the session started, e.g. 18:00.'],
  end: ['Vrijeme zaključenja sjednice, npr. 19:30.', 'When the session closed, e.g. 19:30.'],
  venue: ['Gdje je sjednica održana: adresa prostorija u Tivtu.', 'Where the session was held: the address of the premises in Tivat.'],
  salut: ['Oslovljavanje predsjedavajućeg: g. ili gđa.', 'How the chair is addressed: Mr or Ms.'],
  v1: ['Glagolski oblik prema rodu predsjedavajućeg: izložio (m) ili izložila (ž).', ''],
  v2: ['Glagolski oblik prema rodu predsjedavajućeg: upoznao (m) ili upoznala (ž).', ''],
  term: ['Mandat izabranih lica u godinama; obrazac podrazumijeva 4.', 'The elected persons\' term in years; the template assumes 4.'],
  vote: ['Kako su odluke donijete: jednoglasno, ili većinom glasova.', 'How the decisions were taken: unanimously, or by majority.'],
  seal_text: ['Tekst po obodu pečata: naziv i sjedište.', 'The text on the rim of the seal: name and seat.'],
  seal_symbol: ['Opišite riječima znak u sredini pečata (znak Santamore). Pečat se izrađuje tek po rješenju o registraciji.', 'Describe in words the mark in the centre of the seal (the Santamore mark). The seal is made only after the registration decision.'],
  term_pres: ['Mandat predsjednika Skupštine u godinama.', 'The term of the President of the Assembly in years.'],
  term_assembly: ['Mandat Skupštine u godinama.', 'The term of the Assembly in years.'],
  term_rep: ['Mandat lica ovlašćenog za zastupanje u godinama.', 'The term of the person authorised for representation in years.'],
  econ: ['Član 35: privredne djelatnosti udruženja. Zadržati samo ako se planira upis u CRPS (korak 3).', 'Article 35: the association\'s economic activities. Keep only if registration with the CRPS (step 3) is planned.'],
};
for (const n of [1, 2, 3, 4, 5]) {
  HINTS[`f${n}_name`] = n === 1 ? ['Ime i prezime kao na ličnoj karti. Zakon traži najmanje tri osnivača; ostale dodajte dugmetom.', 'Full name as on the identity card. The Law asks for at least three founders; add the others with the button.'] : ['Ime i prezime kao na ličnoj karti.', 'Full name as on the identity card.'];
  // A foreign citizen gives the passport number and the state that issued it (Law on NGOs Art. 11; the Ministry's request of 05.11.2026 on our own application).
  HINTS[`f${n}_jmb`] = ['JMB: jedinstveni matični broj, 13 cifara sa lične karte. Strani državljanin upisuje broj pasoša i državu izdavaoca u dva polja ispod; ako nema JMB, ovo polje ostaje prazno i ne štampa se.', 'JMB: the 13-digit personal identification number on the identity card. A foreign citizen gives the passport number and the issuing country in the two blanks below; without a JMB, leave this one empty and it is not printed.'];
  HINTS[`f${n}_pass`] = ['Samo za stranog državljanina: broj pasoša, tačno kao u pasošu. Ministarstvo ga traži u Odluci, uz kopiju pasoša (čl. 11 Zakona o NVO). Za crnogorskog državljanina ostaje prazno i red se ne štampa.', 'Foreign citizens only: the passport number, exactly as in the passport. The Ministry asks for it in the Decision, with a copy of the passport (Law on NGOs, Art. 11). For a Montenegrin citizen leave it empty; the line is not printed.'];
  HINTS[`f${n}_state`] = ['Naziv države koja je izdala pasoš, na crnogorskom, kako će stajati u predatom dokumentu. Obavezno čim je upisan broj pasoša.', 'The name of the country that issued the passport, in Montenegrin, as it will stand in the filed document. Needed once a passport number is entered.'];
  HINTS[`f${n}_addr`] = ['Adresa prebivališta kao na ličnoj karti.', 'Home address as on the identity card.'];
}
HINTS.rep_jmb = HINTS.f1_jmb; HINTS.rep_addr = HINTS.f1_addr;
// The authorised person's passport blanks follow the founder picked in the menu, like the name, JMB and address: Article 11 asks for the same details of a foreign citizen in Article 7.
HINTS.rep_pass = ['Samo ako je ovlašćeno lice strani državljanin: broj pasoša. Ako je ovlašćeno lice osnivač izabran u meniju, podatak se preuzima od njega.', 'Only if the authorised person is a foreign citizen: the passport number. If the authorised person is a founder picked in the menu, it is taken from that founder.'];
HINTS.rep_state = ['Naziv države koja je izdala pasoš ovlašćenog lica, na crnogorskom. Obavezno čim je upisan broj pasoša.', 'The name of the country that issued the authorised person\'s passport, in Montenegrin. Needed once a passport number is entered.'];
for (const [id, [me, en]] of Object.entries(HINTS)) if (F[id]) F[id].hint = { me, en };

// Sections of the Complete panel: a heading and a rule between groups of blanks.
const GROUPS = {
  org: { me: 'Udruženje', en: 'The association' },
  f1: { me: 'Osnivač 1', en: 'Founder 1' }, f2: { me: 'Osnivač 2', en: 'Founder 2' }, f3: { me: 'Osnivač 3', en: 'Founder 3' }, f4: { me: 'Osnivač 4', en: 'Founder 4' }, f5: { me: 'Osnivač 5', en: 'Founder 5' },
  rep: { me: 'Lice ovlašćeno za zastupanje', en: 'Person authorised for representation' },
  assembly: { me: 'Osnivačka skupština', en: 'The founding assembly' },
  filing: { me: 'Prijava Ministarstvu', en: 'The application to the Ministry' },
  statute: { me: 'Statut', en: 'The Statute' },
};
const GROUP_OF = { org: 'org', short: 'org', seat: 'org', addr: 'org', rep_title: 'rep', rep_name: 'rep', rep_jmb: 'rep', rep_pass: 'rep', rep_state: 'rep', rep_addr: 'rep',
  date: 'assembly', chair: 'assembly', deputy: 'assembly', recorder: 'assembly', salut: 'assembly', v1: 'assembly', v2: 'assembly', start: 'assembly', end: 'assembly', venue: 'assembly', vote: 'assembly', term: 'assembly',
  phone: 'filing', email: 'filing', date_app: 'filing',
  goals: 'statute', activities: 'statute', econ: 'statute', seal_text: 'statute', seal_symbol: 'statute', term_pres: 'statute', term_assembly: 'statute', term_rep: 'statute' };
for (const n of [1, 2, 3, 4, 5]) for (const part of ['name', 'jmb', 'pass', 'state', 'addr']) GROUP_OF[`f${n}_${part}`] = `f${n}`;
for (const [id, g] of Object.entries(GROUP_OF)) if (F[id]) F[id].group = g;

// ---------- form 02 ----------
const en02 = enSegments(read(path.join(R, '02-founding-decision.en.md')), b => b.type === 'h3' && /^Article/.test(b.text));
const P = (me, en, extra) => Object.assign({ type: 'p', me, en }, extra || {});
const H3 = (n) => ({ type: 'h3', me: `Član ${n}`, en: `Article ${n}` });
const SIG = (items) => ({ type: 'sigrow', items });
const form02 = { id: '02', title: { me: 'Odluka o osnivanju', en: 'Decision on founding' }, subtitle: { me: 'Osnivački akt po članu 11 Zakona o NVO', en: 'Founding act under Article 11 of the Law on NGOs' }, file: 'santamore-02-odluka-o-osnivanju',
  note: { me: 'Popunjeno prema uputstvu za popunjavanje. <b>Podaci u uglastim zagradama nisu poznati</b> i unose ih osnivači. Potpisi ostaju prazni za štampu. Ciljevi i djelatnosti moraju biti identični čl. 6 i 7 Statuta; ovdje su ista polja.', en: 'Pre-filled from the completion guide. <b>Values in square brackets are not known yet</b> and are entered by the founders. Signatures stay blank for printing. Goals and activities must match Articles 6 and 7 of the Statute; the same fields are used.' },
  blocks: [
    P('Na osnovu člana 11 Zakona o nevladinim organizacijama (Sl. list Crne Gore br. 39/11 i 37/17), Osnivačka Skupština {{org}} donosi', 'Pursuant to Article 11 of the Law on Non-Governmental Organisations (Official Gazette of Montenegro nos. 39/11 and 37/17), the Founding Assembly of {{org}} adopts the following'),
    { type: 'h', me: 'ODLUKU O OSNIVANJU', en: 'DECISION ON FOUNDING' },
    H3(1), P('Osnivači su:', 'The founders are:'),
    { type: 'list', me: ['ime i prezime {{f1_name}}<br>JMB {{f1_jmb}}<br>broj pasoša {{f1_pass}}, država izdavaoca pasoša {{f1_state}}<br>adresa {{f1_addr}}<br>potpis {{sig}}', 'ime i prezime {{f2_name}}<br>JMB {{f2_jmb}}<br>broj pasoša {{f2_pass}}, država izdavaoca pasoša {{f2_state}}<br>adresa {{f2_addr}}<br>potpis {{sig}}', 'ime i prezime {{f3_name}}<br>JMB {{f3_jmb}}<br>broj pasoša {{f3_pass}}, država izdavaoca pasoša {{f3_state}}<br>adresa {{f3_addr}}<br>potpis {{sig}}', 'ime i prezime {{f4_name}}<br>JMB {{f4_jmb}}<br>broj pasoša {{f4_pass}}, država izdavaoca pasoša {{f4_state}}<br>adresa {{f4_addr}}<br>potpis {{sig}}', 'ime i prezime {{f5_name}}<br>JMB {{f5_jmb}}<br>broj pasoša {{f5_pass}}, država izdavaoca pasoša {{f5_state}}<br>adresa {{f5_addr}}<br>potpis {{sig}}'], en: ['full name {{f1_name}}<br>JMB {{f1_jmb}}<br>passport number {{f1_pass}}, issuing country {{f1_state}}<br>address {{f1_addr}}<br>signature {{sig}}', 'full name {{f2_name}}<br>JMB {{f2_jmb}}<br>passport number {{f2_pass}}, issuing country {{f2_state}}<br>address {{f2_addr}}<br>signature {{sig}}', 'full name {{f3_name}}<br>JMB {{f3_jmb}}<br>passport number {{f3_pass}}, issuing country {{f3_state}}<br>address {{f3_addr}}<br>signature {{sig}}', 'full name {{f4_name}}<br>JMB {{f4_jmb}}<br>passport number {{f4_pass}}, issuing country {{f4_state}}<br>address {{f4_addr}}<br>signature {{sig}}', 'full name {{f5_name}}<br>JMB {{f5_jmb}}<br>passport number {{f5_pass}}, issuing country {{f5_state}}<br>address {{f5_addr}}<br>signature {{sig}}'] },
    H3(2), P('Naziv udruženja je: {{org}}', 'The name of the association is: {{org}}'),
    H3(3), P('Adresa udruženja je: {{addr}}', 'The address of the association is: {{addr}}'),
    H3(4), P('Sjedište udruženja je u {{seat}}.', 'The seat of the association is in {{seat}}.'),
    H3(5), P('Ciljevi udruženja su: {{goals}}', 'The goals of the association are: {{goals}}'),
    H3(6), P('Djelatnosti udruženja su: {{activities}}', 'The activities of the association are: {{activities}}'),
    H3(7), P('Lice ovlašćeno za zastupanje i predstavljanje udruženja je {{rep_title}}:<br>ime i prezime {{rep_name}}<br>JMB {{rep_jmb}}<br>broj pasoša {{rep_pass}}, država izdavaoca pasoša {{rep_state}}<br>adresa {{rep_addr}}<br>potpis {{sig}}', 'The person authorised to represent the association and act on its behalf is the {{rep_title}}:<br>full name {{rep_name}}<br>JMB {{rep_jmb}}<br>passport number {{rep_pass}}, issuing country {{rep_state}}<br>address {{rep_addr}}<br>signature {{sig}}'),
    SIG([{ me: 'U Tivtu, dana {{date}}.', en: 'In Tivat, on {{date}}.', lbl: { me: 'mjesto i datum', en: 'place and date' } }, { me: 'Predsjedavajući Osnivačke Skupštine {{chair}} {{sig}} s.r.', en: 'Chair of the Founding Assembly {{chair}} {{sig}}', lbl: { me: 'potpis', en: 'signature' } }]),
  ] };
void en02;

// ---------- form 03 ----------
const form03 = { id: '03', title: { me: 'Prijava za upis u Registar NVO', en: 'Application for entry in the NGO Register' }, subtitle: { me: 'Ministarstvu regionalno-investicionog razvoja i saradnje sa NVO', en: 'To the Ministry of Regional-Investment Development and Cooperation with NGOs' }, file: 'santamore-03-prijava-za-upis',
  note: { me: 'Dodat je četvrti prilog (fotokopije ličnih karata osnivača), koji instrukcije traže. Pečata još nema; nema mjesta za njega.', en: 'A fourth enclosure (photocopies of the founders\' identity cards) was added, as the instructions require. There is no seal yet, so no space for one.' },
  blocks: [
    P('Vlada Crne Gore<br>Ministarstvo regionalno-investicionog razvoja i saradnje sa nevladinim organizacijama', 'Government of Montenegro<br>Ministry of Regional-Investment Development and Cooperation with Non-Governmental Organisations'),
    P('<b>Predmet:</b> Prijava za upis u Registar nevladinih organizacija', '<b>Subject:</b> Application for entry in the Register of Non-Governmental Organisations'),
    P('<b>Podnosilac:</b><br>{{org}} u osnivanju<br>{{addr}}<br>zastupano po predsjedavajućem Osnivačke skupštine: {{chair}}<br>tel. {{phone}}<br>e-pošta: {{email}}', '<b>Applicant:</b><br>{{org}} in formation<br>{{addr}}<br>represented by the Chair of the Founding Assembly: {{chair}}<br>tel. {{phone}}<br>email: {{email}}'),
    { type: 'h2', me: 'Obrazloženje', en: 'Explanation' },
    P('Dana {{date}} godine sastala se Osnivačka Skupština {{org}} i donijela sljedeće odluke:', 'On {{date}}, the Founding Assembly of {{org}} met and adopted the following decisions:'),
    { type: 'list', me: ['da osnuje udruženje naziva: {{org}}', 'da usvoji Statut', 'da podnese prijavu za upis u Registar nevladinih organizacija.'], en: ['to found an association named: {{org}}', 'to adopt the Statute', 'to submit an application for entry in the Register of Non-Governmental Organisations.'] },
    P('U skladu sa gore navedenim odlukama molimo vas da izvršite upis nevladine organizacije „{{org}}“ u Registar nevladinih organizacija koji se vodi pri vašem Ministarstvu.', 'In accordance with the decisions listed above, we ask you to enter the non-governmental organisation "{{org}}" in the Register of Non-Governmental Organisations kept at your Ministry.'),
    P('U prilogu dostavljamo:', 'Enclosed we submit:'),
    { type: 'list', me: ['Odluku o osnivanju', 'Zapisnik sa osnivačke skupštine', 'Statut', 'Fotokopije ličnih karata osnivača'], en: ['the Decision on founding', 'the Minutes of the founding assembly', 'the Statute', 'photocopies of the founders\' identity cards'] },
    SIG([{ me: 'U Tivtu, dana {{date_app}}.', en: 'In Tivat, on {{date_app}}.', lbl: { me: 'mjesto i datum predaje', en: 'place and filing date' } }, { me: 'Predsjedavajući Osnivačke Skupštine {{chair}} {{sig}} s.r.', en: 'Chair of the Founding Assembly {{chair}} {{sig}}', lbl: { me: 'potpis', en: 'signature' } }]),
  ] };

// ---------- form 05 ----------
const form05 = { id: '05', title: { me: 'Zapisnik sa osnivačke skupštine', en: 'Minutes of the founding assembly' }, subtitle: { me: 'Potpisuju zapisničar i predsjedavajući (čl. 25 Statuta)', en: 'Signed by the recorder and the chair (Statute Art. 25)' }, file: 'santamore-05-zapisnik-osnivacke-skupstine',
  note: { me: 'Obrazac je govorio „u Podgorici“ i „u 15 časova“; zamijenjeno sa Tivtom i poljima za vrijeme. Dodati su prisutni, zapisničar, rezultat glasanja i potpis predsjedavajućeg, koje traže čl. 23 i 25 Statuta.', en: 'The template said "in Podgorica" and "at 15 o\'clock"; replaced with Tivat and time fields. Attendees, the recorder, the vote result and the chair\'s signature were added, as Statute Articles 23 and 25 require.' },
  blocks: [
    { type: 'h', me: 'ZAPISNIK SA OSNIVAČKE SKUPŠTINE NEVLADINOG UDRUŽENJA „SANTAMORE“', en: 'MINUTES OF THE FOUNDING ASSEMBLY OF THE NON-GOVERNMENTAL ASSOCIATION "SANTAMORE"' },
    P('Osnivački odbor NEVLADINOG UDRUŽENJA „Santamore“ u sastavu:', 'The founding committee of the NON-GOVERNMENTAL ASSOCIATION "Santamore", composed of:'),
    { type: 'list', me: ['{{f1_name}}', '{{f2_name}}', '{{f3_name}}', '{{f4_name}}', '{{f5_name}}'], en: ['{{f1_name}}', '{{f2_name}}', '{{f3_name}}', '{{f4_name}}', '{{f5_name}}'] },
    P('sazvao je Osnivačku skupštinu NEVLADINOG UDRUŽENJA „Santamore“ na dan {{date}} godine u Tivtu, sa početkom u {{start}} časova. Skupština je održana u Tivtu, u prostorijama na adresi {{venue}}. Skupštini su prisustvovali svi osnivači navedeni u Odluci o osnivanju i u gornjem spisku. Zapisničar: {{recorder}}.', 'convened the Founding Assembly of the NON-GOVERNMENTAL ASSOCIATION "Santamore" on {{date}} in Tivat, starting at {{start}}. The Assembly was held in Tivat, on the premises at {{venue}}. All the founders listed in the Decision on founding and in the list above attended. Recorder: {{recorder}}.'),
    P('Skupština je usvojila sledeći dnevni red:', 'The Assembly adopted the following agenda:'),
    { type: 'list', me: ['Zadaci i ciljevi NEVLADINOG UDRUŽENJA „Santamore“', 'Nacrti Odluke o osnivanju i Statuta NEVLADINOG UDRUŽENJA „Santamore“', 'Diskusija o Statutu', 'Usvajanje odluka'], en: ['Tasks and goals of the NON-GOVERNMENTAL ASSOCIATION "Santamore"', 'Drafts of the Decision on founding and of the Statute of the NON-GOVERNMENTAL ASSOCIATION "Santamore"', 'Discussion of the Statute', 'Adoption of decisions'] },
    P('Predsjednik osnivačke skupštine {{salut}} {{chair}} {{v1}} je ciljeve i zadatke udruženja, potom {{v2}} prisutne sa osnovnim elementima budućeg Statuta udruženja, koji je u kraćoj raspravi djelimično izmijenjen i dopunjen.', 'The chair of the founding assembly, {{salut}} {{chair}}, presented the goals and tasks of the association, then acquainted those present with the basic elements of the future Statute of the association, which was partially amended and supplemented in a short discussion.'),
    P('Zatim su osnivači donijeli Odluku o osnivanju NEVLADINOG UDRUŽENJA „Santamore“ i usvojili Statut. Sve odluke donijete su {{vote}}.', 'The founders then adopted the Decision on founding the NON-GOVERNMENTAL ASSOCIATION "Santamore" and adopted the Statute. All decisions were adopted {{vote}}.'),
    P('Skupština je potom izabrala predsjednika skupštine, zamjenika predsjednika skupštine i lice ovlašćeno za zastupanje, i to:', 'The Assembly then elected the president of the assembly, the deputy president of the assembly and the person authorised for representation, namely:'),
    { type: 'list', me: ['Predsjednik Skupštine: {{chair}}, na mandat od {{term}} godine', 'Zamjenik predsjednika Skupštine: {{deputy}}, na mandat od {{term}} godine', 'Lice ovlašćeno za zastupanje, {{rep_title}}: {{rep_name}}, na mandat od {{term}} godine'], en: ['President of the Assembly: {{chair}}, for a term of {{term}} years', 'Deputy President of the Assembly: {{deputy}}, for a term of {{term}} years', 'Person authorised for representation, {{rep_title}}: {{rep_name}}, for a term of {{term}} years'] },
    P('Za sjedište udruženja određene su prostorije u: {{addr}}.', 'The premises at {{addr}} were designated as the seat of the association.'),
    P('Skupština je zaključena u {{end}} časova.', 'The Assembly was closed at {{end}}.'),
    P('U Tivtu, {{date}} godine.', 'In Tivat, {{date}}.'),
    SIG([{ me: 'Zapisničar {{recorder}} {{sig}}', en: 'Recorder {{recorder}} {{sig}}', lbl: { me: 'potpis zapisničara', en: 'recorder\'s signature' } }, { me: 'Predsjedavajući Osnivačke Skupštine {{chair}} {{sig}}', en: 'Chair of the Founding Assembly {{chair}} {{sig}}', lbl: { me: 'potpis predsjedavajućeg', en: 'chair\'s signature' } }]),
  ] };

// ---------- form 04: Statut ----------
function buildStatute() {
  const source = orig('04'); // each paragraph with whether the template sets it as a list item
  const me = source.map(p => p.text);
  const en = enSegments(read(path.join(R, '04-statute.en.md')), b => b.type === 'h3' && /^Article/.test(b.text)); // en[0] preamble, en[n] article n
  const isCaps = t => /^[A-ZČĆŠŽĐ ,()\/-]{6,}$/.test(t);
  const CAPS_EN = { 'OPŠTE ODREDBE': 'GENERAL PROVISIONS', 'CILJEVI I DJELATNOSTI': 'GOALS AND ACTIVITIES', 'UNUTRAŠNJA ORGANIZACIJA': 'INTERNAL ORGANISATION', 'SKUPŠTINA': 'THE ASSEMBLY', 'SAZIVANJE SKUPŠTINE': 'CONVENING THE ASSEMBLY', 'KVORUM ZA RAD I ODLUČIVANJE': 'QUORUM FOR WORK AND DECISION-MAKING', 'NAČIN ODLUČIVANJA': 'MANNER OF DECISION-MAKING', 'ISKLJUČENJE PRAVA GLASA': 'EXCLUSION OF THE RIGHT TO VOTE', 'ZAPISNIK O RADU SKUPŠTINE': 'MINUTES OF THE WORK OF THE ASSEMBLY', 'LICE OVLAŠĆENO ZA ZASTUPANJE': 'THE PERSON AUTHORISED FOR REPRESENTATION', 'OVLAŠĆENJA LICA OVLAŠĆENOG ZA ZASTUPANJE': 'POWERS OF THE PERSON AUTHORISED FOR REPRESENTATION', 'ODGOVORNOST LICA OVLAŠĆENOG ZA ZASTUPANJE': 'RESPONSIBILITY OF THE PERSON AUTHORISED FOR REPRESENTATION', 'RAZRIJEŠENJE LICA OVLAŠĆENOG ZA ZASTUPANJE': 'DISMISSAL OF THE PERSON AUTHORISED FOR REPRESENTATION', 'SLUŽBENICI (OSOBLJE)': 'OFFICERS (STAFF)', 'POVEZIVANJE': 'AFFILIATION', 'FINANSIRANJE': 'FINANCING', 'OBAVLJANJE PRIVREDNE DJELATNOSTI': 'CARRYING OUT ECONOMIC ACTIVITY', 'ČLANSTVO U ORGANIZACIJI': 'MEMBERSHIP IN THE ORGANISATION', 'PRESTANAK ČLANSTVA': 'TERMINATION OF MEMBERSHIP', 'PRAVA I OBAVEZE ČLANOVA': 'RIGHTS AND OBLIGATIONS OF MEMBERS', 'PRELAZNE I ZAVRŠNE ODREDBE': 'TRANSITIONAL AND FINAL PROVISIONS' };
  // English article text with the same placeholders as the Montenegrin one
  const enArticle = n => {
    const paras = (en[n] || []).filter(q => !/^\(choose one:/.test(q));
    const sub = (i, re, to) => { if (paras[i] !== undefined) paras[i] = paras[i].replace(re, to); };
    if (n === 1) sub(0, /^_+ \(name of organisation\)/, '{{org}}');
    if (n === 2) { sub(0, /_+\.?/, '{{org}}.'); paras.push('The short name of the association is: {{short}}.'); }
    if (n === 3) sub(0, /_+\.?/, '{{seat}}.');
    if (n === 5) sub(0, /an _+ indefinite/, 'an indefinite');
    if (n === 6) return ['The goals of the association are: {{goals}}'];
    if (n === 7) return ['The activities of the association are: {{activities}}'];
    if (n === 8) { sub(0, /Non-governmental association _+\.?/, '{{seal_text}}.'); sub(1, /symbol _+\.?/, 'symbol {{seal_symbol}}.'); }
    if (n === 13) { const i = paras.findIndex(p => /term of _+ years/.test(p)); sub(i, /term of _+ years/, 'term of {{term_pres}} years'); }
    if (n === 18) sub(0, /is _+ years/, 'is {{term_assembly}} years');
    if (n === 22) { const i = paras.findIndex(p => /paragraph 4 of this Article/.test(p)); sub(i, 'paragraph 4 of this Article', 'paragraph 1 of this Article'); }
    if (n === 27) { sub(0, /term of _+ years/, 'term of {{term_rep}} years'); }
    if (n === 35) { sub(0, /economic activities: _+\.?/, 'economic activities: {{econ}}.'); paras.push('The provisions of the Law on Non-Governmental Organisations apply directly to the use of income earned from economic activity.'); }
    if (n === 36) { const i = paras.findIndex(p => /register of members/.test(p)); if (i >= 0) paras[i] = 'The register of members is kept by the Executive Director.'; }
    if (n === 37) paras.push('The decision on expulsion is taken by the Assembly by a majority of the members present. An expelled member may lodge an objection with the Assembly within 15 days; the Assembly\'s decision on the objection is final.');
    if (n === 40) sub(0, 'public institution that', 'public institution with its seat in Montenegro that');
    return paras;
  };
  const blocks = []; let art = 0, skipUnderscore = false, firstOfArticle = false;
  // item: a line of a bulleted list in the Ministry's template (a line ending in a colon introduces a list, whatever the template marks it as)
  const push = (meT, enT, item) => blocks.push(Object.assign({ type: 'p', me: meT, en: enT === undefined ? '' : enT }, item ? { item: true } : {}));
  let enQueue = [];
  const flushEn = () => { while (enQueue.length) { const t = enQueue.shift(); blocks.push({ type: 'p', me: '', en: t }); } };
  for (let i = 0; i < me.length; i++) {
    let t = me[i];
    const m = t.match(/^Član (\d+)$/);
    if (m) { flushEn(); art = +m[1]; blocks.push(H3(art)); enQueue = enArticle(art); skipUnderscore = (art === 6 || art === 7); firstOfArticle = true; if (art === 6) { push('Ciljevi udruženja su: {{goals}}', enQueue.shift()); } if (art === 7) { push('Djelatnosti udruženja su: {{activities}}', enQueue.shift()); } continue; }
    if (skipUnderscore && (/^_+$/.test(t) || /^(Ciljevi|Djelatnosti) udruženja su:?$/.test(t))) continue;
    if (t === 'STATUT') { flushEn(); blocks.push({ type: 'h', me: 'STATUT', en: 'STATUTE' }); continue; }
    if (isCaps(t)) { flushEn(); blocks.push({ type: 'h2', me: t, en: CAPS_EN[t] || t }); continue; }
    if (t.startsWith('(izabrati jedno') || t === '(naziv organizacije)') continue;
    if (t.startsWith('Dana, ')) { enQueue = enQueue.filter(q => !/^On \(date\)|^Chair of the Founding Assembly/.test(q)); flushEn(); blocks.push(SIG([{ me: 'Dana {{date}}, u Tivtu.', en: 'On {{date}}, in Tivat.', lbl: { me: 'datum i mjesto', en: 'date and place' } }, { me: 'Predsjedavajući Osnivačke Skupštine {{chair}} {{sig}} s.r.', en: 'Chair of the Founding Assembly {{chair}} {{sig}}', lbl: { me: 'potpis', en: 'signature' } }])); blocks.push(SIG([1, 2, 3, 4, 5].map(n => ({ me: `Osnivač {{f${n}_name}} {{sig}}`, en: `Founder {{f${n}_name}} {{sig}}`, lbl: { me: 'potpis osnivača', en: 'founder\'s signature' } })))); break; }
    if (/^u _+ \. Predsjedavajući/.test(t)) continue;
    if (art === 0) { t = t.replace(/nevladine organizacije_*\s*na sjednici od _*\s*je usvojila\s*\(naziv organizacije\)/, 'nevladine organizacije {{org}} na sjednici od {{date}} je usvojila'); push(t, 'Pursuant to Article 12 of the Law on Non-Governmental Organisations (Official Gazette of Montenegro nos. 39/11 and 37/17), the Founding Assembly of the non-governmental organisation {{org}}, at its session of {{date}}, adopted the'); continue; }
    if (art === 1) t = t.replace(/^_+ je nevladino udruženje\.(?:\s*\(naziv organizacije\))?/, '{{org}} je nevladino udruženje.');
    if (art === 2) { t = t.replace(/_+/, '{{org}}.'); push(t, enQueue.shift()); push('Skraćeni naziv udruženja je: {{short}}.', enQueue.shift()); continue; }
    if (art === 3) t = t.replace(/_+/, '{{seat}}');
    if (art === 5) t = t.replace(/na _+ neodređeno/, 'na neodređeno');
    if (art === 8) t = t.replace(/Nevladino udruženje _+/, '{{seal_text}}').replace(/znak _+/, 'znak {{seal_symbol}}');
    if (art === 13) t = t.replace(/mandat od _+ godine/, 'mandat od {{term_pres}} godine');
    if (art === 18) t = t.replace(/je _+ godina/, 'je {{term_assembly}} godine');
    if (art === 22) t = t.replace('iz stava 4 ovog člana', 'iz stava 1 ovog člana');
    if (art === 27) {
      t = t.replace(/mandat od _+ godine/, 'mandat od {{term_rep}} godine');
      // Re-election and continuity, in the words the Statute additions use for the Board (Art. 33).
      if (/se bira odlukom Skupštine/.test(t)) {
        push(t, enQueue.shift());
        push('Isto lice može biti ponovo birano bez ograničenja broja mandata.', 'The same person may be re-elected without limit on the number of terms.');
        push('Lice ovlašćeno za zastupanje kome je istekao mandat ostaje na dužnosti do izbora novog lica ovlašćenog za zastupanje, a najduže šest mjeseci.', 'A person authorised for representation whose term has ended stays in office until a successor is elected, for at most six months.');
        continue;
      }
    }
    if (art === 35) { t = t.replace(/djelatnosti _+\s*\./, 'djelatnosti: {{econ}}.'); push(t, enQueue.shift()); push('Na korišćenje prihoda ostvarenog privrednom djelatnošću neposredno se primjenjuju odredbe Zakona o nevladinim organizacijama.', enQueue.shift()); continue; }
    if (art === 36 && /^O evidenciji članova/.test(t)) t = 'Registar članova vodi Izvršni direktor.';
    if (art === 37 && /^Članu se mora omogućiti/.test(t)) { push(t, enQueue.shift()); push('Odluku o isključenju donosi Skupština većinom glasova prisutnih članova. Isključeni član može podnijeti prigovor Skupštini u roku od 15 dana; odluka Skupštine po prigovoru je konačna.', enQueue.shift()); continue; }
    if (art === 40) t = t.replace('javnoj ustanovi koja', 'javnoj ustanovi sa sjedištem u Crnoj Gori koja');
    push(t, enQueue.shift(), source[i].list && !/:\s*$/.test(t));
    void firstOfArticle;
  }
  return { id: '04', title: { me: 'Statut', en: 'Statute' }, subtitle: { me: 'Usvaja Osnivačka skupština po članu 12 Zakona o NVO', en: 'Adopted by the Founding Assembly under Article 12 of the Law on NGOs' }, file: 'santamore-04-statut',
    note: { me: 'Obrazac CRNVO sa primijenjenim izmjenama iz uputstva: skraćeni naziv (čl. 2), uklonjena praznina (čl. 5), ispravljeno upućivanje (čl. 22), naziv funkcije Izvršni direktor (čl. 27 do 31), ponovni izbor i ostanak na dužnosti do izbora nasljednika (čl. 27), drugi stav u čl. 35, ko vodi registar članova (čl. 36), pravo na prigovor (čl. 37), „sa sjedištem u Crnoj Gori“ (čl. 40). <b>Opcija 1</b> (Upravni odbor, Komisija za dodjelu sredstava, ogranci, punomoćja) je u nacrtu „Dopune statuta“ i, već unesena, u obrascu 04a.', en: 'The CRNVO template with the guide\'s edits applied: short name (Art. 2), the removed blank (Art. 5), the corrected cross-reference (Art. 22), the title Executive Director (Arts. 27 to 31), re-election and staying on until a successor is elected (Art. 27), a second paragraph in Art. 35, who keeps the register of members (Art. 36), the right to object (Art. 37), "with its seat in Montenegro" (Art. 40). <b>Option 1</b> (Board, Grants Committee, chapters, proxies) is in the draft "Statute additions" and, already merged, in form 04a.' },
    blocks };
}

// ---------- form 04a: the statute with the additions merged in ----------
// Option 1 of the guide: the statute template with statute-additions.md applied. The
// consequential edits change existing articles by their wording (not by index), the
// proxy chapter goes after Article 17 as 17a to 17f, the three new chapters go after
// Article 31 as 32 to 44, and the template's old 32 to 42 become 45 to 55. The additions'
// two references to the old dissolution and assets articles (39, 40) follow the renumbering.
// English side of a new article: the draft's summary paragraph, on the article's first
// paragraph; the other paragraphs exist in Montenegrin only (meOnly).
function additionsChapters() {
  const md = read(path.join(R, 'statute-additions.md'));
  const chapters = []; let chapter = null, article = null;
  for (const b of parseBlocks(md)) {
    if (b.type === 'h2') {
      const m = b.text.match(/^\d+\. New chapter: (.+?) \/ (.+)$/);
      chapter = m ? { me: m[1].trim(), en: m[2].trim(), articles: [] } : null;
      if (chapter) chapters.push(chapter);
      article = null;
      continue;
    }
    if (!chapter) continue;
    if (b.type === 'h3') {
      const m = b.text.match(/^Član (\d+[a-z]?)/);
      article = m ? { n: m[1], blocks: [] } : null;
      if (article) chapter.articles.push(article);
      continue;
    }
    if (!article) continue;
    if (b.type === 'p') {
      const text = strip(b.text);
      if (/^\*\*/.test(b.text)) continue; // notes to the founders, not statute text
      if (/^\*Article /.test(b.text)) { article.summary = text.replace(/^Article \d+[a-z]?\. /, ''); continue; }
      article.blocks.push({ type: 'p', me: text, en: '' });
    } else if (b.type === 'ol') {
      article.blocks.push({ type: 'list', me: b.items.map(strip), en: [] });
    }
  }
  return chapters;
}
function articleBlocks(article) {
  const [num, letter] = [article.n.replace(/[a-z]$/, ''), article.n.match(/[a-z]$/)?.[0] ?? ''];
  const out = [{ type: 'h3', me: `Član ${num}${letter}`, en: `Article ${num}${letter}` }];
  let first = true;
  for (const b of article.blocks) {
    if (b.type === 'p' && first) { out.push({ type: 'p', me: b.me, en: article.summary || '' }); first = false; continue; }
    out.push(Object.assign({}, b, { meOnly: true }));
  }
  return out;
}
function buildStatuteWithAdditions() {
  const base = buildStatute();
  const blocks = JSON.parse(JSON.stringify(base.blocks));
  const headIndex = n => blocks.findIndex(b => b.type === 'h3' && b.me === `Član ${n}`);
  const chapterIndex = title => blocks.findIndex(b => b.type === 'h2' && b.me === title);
  const inArticle = (n, test) => { const start = headIndex(n); for (let i = start + 1; i < blocks.length && blocks[i].type === 'p'; i++) if (test(blocks[i].me)) return i; throw new Error(`04a: Article ${n}: paragraph not found`); };
  const articleEnd = n => { const start = headIndex(n); let i = start + 1; while (i < blocks.length && blocks[i].type === 'p') i++; return i; };
  // Everything the additions bring in is marked `added`: the console shows it in pink, like a completed blank, so it can be found and changed.
  const P = (me, en) => ({ type: 'p', me, en, added: true });
  const ensure = (cond, what) => { if (!cond) throw new Error(`04a: ${what}`); };

  // 1. Consequential edits (section 1 of the additions), by wording.
  blocks[inArticle(9, t => /^Organi udruženja su/.test(t))] = P('Organi udruženja su Skupština, Upravni odbor, Komisija za dodjelu sredstava i lice ovlašćeno za zastupanje (Izvršni direktor).', 'The bodies of the association are the Assembly, the Board, the Grants Committee and the person authorised for representation (Executive Director).');
  const other = inArticle(12, t => /^bir[aа] i r[aа]zrješ[aа]v[aа] druge organe/.test(t));
  blocks.splice(other, 1, P('bira i razrješava članove Upravnog odbora i Komisije za dodjelu sredstava;', 'elects and dismisses the members of the Board and of the Grants Committee;'));
  blocks.splice(inArticle(12, t => /^usvaja plan rada/.test(t)) + 1, 0, P('usvaja godišnji budžet udruženja;', 'adopts the annual budget of the association;'));
  blocks[inArticle(14, t => /opunomoćeni predstavnici preko 50 posto/.test(t))] = P('Članovi koje predstavljaju opunomoćeni predstavnici u skladu sa članovima 17a do 17f ovog statuta računaju se kao prisutni.', 'Members represented by proxies under Articles 17a to 17f count as present.');
  blocks.splice(articleEnd(22), 0, P('Odredbe ovog člana shodno se primjenjuju na članove svih organa udruženja.', 'The provisions of this Article apply accordingly to the members of all bodies of the association.'));
  blocks.splice(inArticle(28, t => /^vodi poslove udruženja/.test(t)) + 1, 0,
    P('sprovodi odluke Upravnog odbora i Komisije za dodjelu sredstava;', 'implements the decisions of the Board and of the Grants Committee;'),
    P('rukovodi radom ogranaka;', 'directs the work of the chapters;'));
  blocks.splice(articleEnd(28), 0, P('Izvršni direktor ne odlučuje o tome kojim korisnicima se dodjeljuju sredstva.', 'The Executive Director does not decide which beneficiaries receive funds.'));
  const acc = inArticle(29, t => /odgovara za svoj rad Skupštini/.test(t));
  ensure(/Skupštini i periodično joj podnosi/.test(blocks[acc].me) && /to the Assembly and periodically submits reports on their work to it/.test(blocks[acc].en), 'Article 29 wording');
  blocks[acc] = P(blocks[acc].me.replace('Skupštini i periodično joj podnosi', 'Skupštini i Upravnom odboru i periodično im podnosi'), blocks[acc].en.replace('to the Assembly and periodically submits reports on their work to it', 'to the Assembly and to the Board and periodically submits reports on their work to them'));
  const staff = inArticle(32, t => /koji donosi Skupština udruženja/.test(t));
  blocks[staff] = P(blocks[staff].me.replace('koji donosi Skupština udruženja', 'koji donosi Upravni odbor'), blocks[staff].en.replace('adopted by the Assembly of the association', 'adopted by the Board'));
  ensure(/Upravni odbor/.test(blocks[staff].me) && /by the Board/.test(blocks[staff].en), 'Article 32 wording');
  blocks.splice(articleEnd(34), 0, P('Dobrovoljni prilozi i donacije prikupljeni za korisnike u cjelini se dodjeljuju korisnicima. Troškovi rada udruženja pokrivaju se iz sponzorstava, kotizacija, članarina, grantova, prihoda od privredne djelatnosti i drugih prihoda, osim ako je donator izričito odredio drugačije.', 'Voluntary contributions and donations collected for beneficiaries are allocated to beneficiaries in full. The costs of the association\'s work are covered from sponsorship, entry fees, membership fees, grants, income from economic activity and other income, unless the donor has expressly specified otherwise.'));

  // 1b. The amendments adopted 2026-10-21 (section 6 of the additions), by wording, still in the template's numbering.
  blocks.splice(articleEnd(17), 0, P('Ako je broj glasova jednak, o pitanju se ponovo glasa na istoj sjednici poslije dodatne rasprave. Ako je broj glasova ponovo jednak, odlučuje glas Predsjednika Skupštine.', 'If the votes are equal, the matter is put to a second vote at the same session after further discussion. If the votes are again equal, the vote of the President of the Assembly decides.'));
  blocks.splice(inArticle(27, t => /^Isto lice može biti ponovo birano/.test(t)) + 1, 0, P('Prvog Izvršnog direktora bira osnivačka skupština.', 'The first Executive Director is elected by the founding assembly.'));
  blocks.splice(articleEnd(28), 0, P('Izvršni direktor odlučuje o svakom pitanju koje Zakon, ovaj statut ili odluka Skupštine ne stavlja u nadležnost drugog organa, u okviru usvojenog budžeta i ograničenja potrošnje koja utvrdi Upravni odbor. Ako Upravni odbor ne odluči o pitanju koje mu je Izvršni direktor podnio, zbog nedostatka kvoruma na dvije uzastopne sjednice ili jednakog broja glasova, Izvršni direktor može postupiti u okviru usvojenog budžeta i o tome izvještava na narednoj sjednici Upravnog odbora.', 'The Executive Director decides on every matter that the Law, this Statute or a decision of the Assembly does not reserve to another body, within the adopted budget and the spending limits the Board sets. Where the Board does not decide on a matter the Executive Director submitted to it, because it lacked a quorum at two consecutive sessions or because the vote was tied, the Executive Director may act within the adopted budget and reports on it at the Board\'s next session.'));
  blocks[inArticle(31, t => /^O razriješenju Izvršnog direktora odlučuje/.test(t))] = P('Skupština odlučuje o razrješenju Izvršnog direktora prije isteka mandata samo iz razloga iz člana 30 ovog statuta, na predlog Upravnog odbora ili najmanje jedne trećine članova, dvotrećinskom većinom svih članova udruženja, pošto je Izvršnom direktoru data mogućnost da se izjasni. Izvršni direktor na toj sjednici može biti predstavljen preko punomoćnika, ali ne može biti punomoćnik.', 'The Assembly decides on the dismissal of the Executive Director before the end of the term only for a reason in Article 30 of this Statute, on the proposal of the Board or of at least one third of the members, by a two-thirds majority of all members of the association, after the Executive Director has been given the opportunity to respond. The Executive Director may be represented by proxy at that session but not act as a proxy.');
  blocks.splice(articleEnd(34), 0, P('Skupština odlučuje, na predlog Upravnog odbora, da li se za kalendarsku godinu naplaćuje članarina i u kom iznosu; može odlučiti da se članarina ne naplaćuje.', 'The Assembly decides, on the Board\'s proposal, whether a membership fee is charged for a calendar year and in what amount; it may decide that no fee is charged.'));
  blocks.splice(articleEnd(36), 0, P('Članstvo osnivača udruženja prestaje samo pisanom izjavom osnivača o istupanju, ili odlukom Skupštine donesenom dvotrećinskom većinom svih članova iz razloga iz stava 2 ovog člana.', 'The membership of a founder of the association ends only by the founder\'s written statement of withdrawal, or by a decision of the Assembly taken by a two-thirds majority of all members for a reason in paragraph 2 of this Article.'));
  blocks.splice(inArticle(38, t => /^bira i bude biran u organe/.test(t)) + 1, 0, P('predlaže ciljeve za koje udruženje prikuplja sredstva i glasa o užem izboru ciljeva;', 'proposes causes for which the association raises funds, and votes on the shortlist of causes;'));
  blocks[inArticle(38, t => /^plaća članarinu/.test(t))] = P('plaća članarinu, ako ju je Skupština utvrdila za tu kalendarsku godinu;', 'pays the membership fee, if the Assembly has set one for that calendar year;');

  // 2. The template's Articles 32 to 42 become 45 to 55 (nothing in the template refers to them by number).
  for (const b of blocks) {
    const m = b.type === 'h3' && b.me.match(/^Član (\d+)$/);
    if (m && +m[1] >= 32) { b.me = `Član ${+m[1] + 13}`; b.en = `Article ${+m[1] + 13}`; }
  }

  // 3. The new chapters.
  const chapters = additionsChapters();
  ensure(chapters.length === 4, `four chapters in the additions, found ${chapters.length}`);
  const [board, grants, local, proxies] = chapters;
  ensure(/^UPRAVNI ODBOR/.test(board.me) && /^KOMISIJA/.test(grants.me) && /^OGRANCI/.test(local.me) && /^NAČIN PREDSTAVLJANJA/.test(proxies.me), 'chapter order');
  const chapterBlocks = ch => [{ type: 'h2', me: ch.me, en: ch.en }, ...ch.articles.flatMap(articleBlocks)].map(b => Object.assign({}, b, { added: true }));
  const proxyBlocks = chapterBlocks(proxies).map(b => {
    // The proxy chapter names the dissolution and assets articles by their old numbers.
    const fix = t => t.replace('članova 16, 17 i 39 ovog statuta', 'članova 16, 17 i 52 ovog statuta').replace('prestanku rada udruženja iz člana 39 ovog statuta', 'prestanku rada udruženja iz člana 52 ovog statuta').replace('raspodjeli imovine iz člana 40 ovog statuta', 'raspodjeli imovine iz člana 53 ovog statuta')
      .replace('Articles 16, 17 and 39', 'Articles 16, 17 and 52').replace('dissolve the association (Article 39)', 'dissolve the association (Article 52)').replace('distribute its assets (Article 40)', 'distribute its assets (Article 53)');
    return b.type === 'list' ? Object.assign({}, b, { me: b.me.map(fix), en: b.en.map(fix) }) : Object.assign({}, b, { me: fix(b.me), en: fix(b.en) });
  });
  ensure(proxyBlocks.some(b => b.type === 'p' && /člana 52 ovog statuta/.test(b.me)), 'proxy cross-references renumbered');
  blocks.splice(headIndex(18), 0, ...proxyBlocks);
  blocks.splice(chapterIndex('SLUŽBENICI (OSOBLJE)'), 0, ...chapterBlocks(board), ...chapterBlocks(grants), ...chapterBlocks(local));

  // A line the additions put into one of the template's bulleted lists is a line of that list.
  for (let i = 1; i < blocks.length; i++) { const b = blocks[i]; if (b.type === 'p' && !b.item && blocks[i - 1].type === 'p' && blocks[i - 1].item && /^[a-zčćšžđ]/.test(b.me)) b.item = true; }
  ensure(blocks.filter(b => b.item).length >= 40, `bulleted lines carried over from the template: ${blocks.filter(b => b.item).length}`);

  // Every article once, in order.
  const heads = blocks.filter(b => b.type === 'h3').map(b => b.me.replace('Član ', ''));
  const expected = [];
  for (let n = 1; n <= 55; n++) { expected.push(String(n)); if (n === 17) for (const l of 'abcdef') expected.push(`17${l}`); }
  ensure(heads.join(',') === expected.join(','), `article sequence: ${heads.join(',')}`);

  return { id: '04a', label: '04', title: { me: 'Statut', en: 'Statute' }, subtitle: base.subtitle, file: 'santamore-04-statut',
    note: { me: 'Obrazac 04 sa unesenim nacrtom „Dopune statuta“: Upravni odbor, Komisija za dodjelu sredstava i ogranci (čl. 32 do 44), punomoćja (čl. 17a do 17f), izmjene postojećih članova (čl. 9, 12, 14, 22, 28, 29, 45 i 47), a dosadašnji čl. 32 do 42 postali su čl. 45 do 55. Unijete su i izmjene usvojene 21. 10. 2026. (odjeljak 6 Dopuna): odlučujući glas kod jednakog broja glasova (čl. 17 i 35), prvi direktor iz osnivačke skupštine i njegova opšta nadležnost (čl. 27 i 28), razrješenje direktora dvotrećinskom većinom svih članova (čl. 31), članarina kao godišnja odluka Skupštine (čl. 47 i 51), zaštita članstva osnivača (čl. 49) i pravo članova da predlažu ciljeve (čl. 51). Engleska strana novih članova je sažetak iz nacrta; crnogorski tekst je mjerodavan. Sve što je došlo iz dopuna prikazano je ružičasto na ekranu, kao popunjene praznine (na papiru je crno) i mijenja se klikom u tekst, kao i praznine; advokat pregleda crnogorsku stranu prije potpisivanja. Uglaste zagrade u čl. 17f su napomena za advokata.', en: 'Form 04 with the draft "Statute additions" merged in: the Board, the Grants Committee and chapters (Arts. 32 to 44), proxies (Arts. 17a to 17f), the edits to existing articles (Arts. 9, 12, 14, 22, 28, 29, 45 and 47), and the former Arts. 32 to 42 renumbered 45 to 55. The amendments adopted on 21 October 2026 (section 6 of the additions) are in too: casting votes on a tie (Arts. 17 and 35), the first Director from the founding assembly and the Director\'s default authority (Arts. 27 and 28), dismissal of the Director by two-thirds of all members (Art. 31), the fee as a yearly Assembly decision (Arts. 47 and 51), a founder\'s membership protected (Art. 49) and the members\' right to propose causes (Art. 51). The English side of a new article is the draft\'s summary; the Montenegrin text is the operative one. Everything the additions brought in shows in pink on screen, like a completed blank (black on paper) and is changed by clicking into it, like a blank; the lawyer reviews the Montenegrin side before signing. The square brackets in Art. 17f are a note for the lawyer.' },
    blocks };
}

// ---------- form 01: checklist ----------
function buildInstructions() {
  const paras = orig('01'); const en = enSegments(read(path.join(R, '01-instructions-for-founding-an-ngo.en.md')), b => b.type === 'h2' && /^\d\./.test(b.text));
  const titles = { 1: ['Registracija u Ministarstvu', 'Registration with the Ministry'], 2: ['Razvrstavanje djelatnosti (MONSTAT)', 'Classification of activity (MONSTAT)'], 3: ['Privredna djelatnost (CRPS), samo ako je potrebno', 'Economic activity (CRPS), only if needed'], 4: ['Otvaranje računa u banci', 'Opening a bank account'], 5: ['PIB u Poreskoj upravi', 'Tax number (PIB) at the Tax Administration'] };
  const blocks = []; let step = 0, n = 0, meItems = [];
  const flush = () => {
    if (!step) return;
    const enItems = en[step] || [];
    const aligned = enItems.length === meItems.length;
    meItems.forEach((t, i) => { n++; blocks.push({ type: 'check', id: `s${step}_${n}`, me: t, en: aligned ? enItems[i] : '' }); });
    if (!aligned) blocks.push({ type: 'p', me: '', en: enItems.join(' ') });
    meItems = [];
  };
  for (const p of paras) {
    if (/^\d$/.test(p.text)) { flush(); step = +p.text; blocks.push({ type: 'h3', me: `Korak ${step}: ${titles[step][0]}`, en: `Step ${step}: ${titles[step][1]}` }); continue; }
    if (step === 0) continue;
    // A line that only repeats the step's title (step 4 opens with "Otvaranje računa u banci") is a heading, not an item.
    if (!p.list && p.text.trim() === titles[step][0]) continue;
    meItems.push(p.text);
  }
  flush();
  return { id: '01', title: { me: 'Instrukcije za osnivanje: lista koraka', en: 'Instructions for founding: step checklist' }, subtitle: { me: 'Štikliranje se čuva za cijeli tim', en: 'Ticks are saved for the whole team' }, file: 'santamore-01-instrukcije-koraci',
    note: { me: 'Redosljed u praksi: 1 → 2 → (3 samo uz privrednu djelatnost) → 5 → 4, jer banka traži PIB.', en: 'Working order: 1 → 2 → (3 only with an economic activity) → 5 → 4, because the bank asks for the PIB.' }, blocks };
}

// ---------- drafts ----------
// The statute additions stay one bilingual file (a registration document); the governance
// documents come from their per-language files, Montenegrin and English interleaved.
const governance = buildDocs();
if (governance.missing.length) console.warn('drafts without language files (skipped):', governance.missing.join(', '));
// Every draft carries its category (the group it is listed under) and its audience (who may
// read it; the console serves each staff member only the drafts their role may read). The
// statute additions and the adopted amendments are not drafts any more: form 04 carries them.
const drafts = [
  ...governance.order.filter(id => governance.docs[id]).map(id => { const d = governance.docs[id]; return { id, category: d.category, audience: d.audience, title: { me: d.title.me, en: d.title.en }, file: 'santamore-nacrt-' + id, html: d.bilingualHtml }; }),
];
// One statute: the Ministry's template with the additions and the adopted amendments merged in (the bare template is its base only).
// The foundation's own set (scripts/legal/foundation.js): the same Ministry, another legal form. Its statute is held to the template word for word.
const RF = path.join(ROOT, 'docs/legal/registration-foundation');
const foundation = require('./foundation');
const origFoundation = n => JSON.parse(execFileSync('python3', [path.join(__dirname, 'extract_docx_paragraphs.py'), path.join(RF, 'originals', fs.readdirSync(path.join(RF, 'originals')).find(f => f.startsWith(n + '-')))], { encoding: 'utf8' }));
{ const problems = foundation.checkStatute(origFoundation('04')); if (problems.length) throw new Error('foundation statute departs from the template:\n  ' + problems.join('\n  ')); }
for (const id of Object.keys(foundation.fields)) { if (F[id]) throw new Error('field defined twice: ' + id); F[id] = foundation.fields[id]; }
Object.assign(GROUPS, foundation.groups);
const forms = [buildInstructions(), form02, form03, buildStatuteWithAdditions(), form05, ...foundation.forms];
const guide = { title: { me: 'Kako dovršiti paket', en: 'How to complete the pack' }, file: 'santamore-kako-dovrsiti', html: draftHtml(read(path.join(R, 'HOW-TO-COMPLETE.md'))) };
const foundationGuide = { title: { me: 'Kako registrovati fondaciju', en: 'How to register the foundation' }, file: 'santamore-fondacija-kako-registrovati', html: draftHtml(read(path.join(RF, 'HOW-TO-REGISTER.md'))) };
const today = new Date().toISOString().slice(0, 10);
const pack = { fields: F, groups: GROUPS, forms, drafts, guide, foundationGuide, builtAt: today, foundationBuiltAt: today };
// builtAt tells someone with saved edits that the template's wording has changed since. A build that changes
// no wording (only how a block is set on the page, such as the list marks) keeps the date it had. The
// foundation's forms carry their own date, so that work on one registration raises no notice on the other's.
const plain = value => JSON.stringify(value, (key, v) => (key === 'item' ? undefined : v));
const isFoundation = id => /^fd_/.test(id);
const pick = (map, keep) => Object.fromEntries(Object.entries(map || {}).filter(([id]) => keep(id)));
const wording = p => plain({ fields: pick(p.fields, id => !isFoundation(id)), groups: pick(p.groups, id => !isFoundation(id)), forms: (p.forms || []).filter(f => !f.section), drafts: p.drafts, guide: p.guide });
const foundationWording = p => plain({ fields: pick(p.fields, isFoundation), groups: pick(p.groups, isFoundation), forms: (p.forms || []).filter(f => f.section === 'foundation'), guide: p.foundationGuide });
const out = path.join(ROOT, 'content/legal-pack/pack.json');
if (fs.existsSync(out)) {
  const before = JSON.parse(fs.readFileSync(out, 'utf8'));
  if (wording(before) === wording(pack)) pack.builtAt = before.builtAt;
  if (before.foundationBuiltAt && foundationWording(before) === foundationWording(pack)) pack.foundationBuiltAt = before.foundationBuiltAt;
}
fs.writeFileSync(out, JSON.stringify(pack, null, 0) + '\n');
console.log('wrote', out, Math.round(fs.statSync(out).size / 1024) + ' KB;', forms.length, 'forms,', drafts.length, 'drafts');
