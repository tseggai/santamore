/**
 * The foundation's registration forms for content/legal-pack/pack.json: the founding decision, the
 * application, the statute and the minutes of the founding session of the board, as bilingual
 * templates whose blanks are fields. Required by build-pack.js.
 *
 * Sources: docs/legal/registration-foundation/originals (the CRNVO templates, Montenegrin) and the
 * Law on Non-Governmental Organisations (39/11, 37/17), saved beside them. The Montenegrin text of
 * every form is the template's own. Where a block departs from it (a blank turned into a field with
 * its label, one of "osnivač/i" chosen, a slip in the template put right) the form's note says so,
 * and the statute is checked against the original paragraph by paragraph when the pack is built.
 * The English side is our translation, for reading; the Montenegrin text is the one that is filed.
 */
const P = (me, en, extra) => Object.assign({ type: 'p', me, en }, extra || {});
const I = (me, en) => ({ type: 'p', me, en, item: true }); // a line of a bulleted list
const H = (me, en) => ({ type: 'h', me, en });
const H2 = (me, en) => ({ type: 'h2', me, en });
const A = n => ({ type: 'h3', me: `Član ${n}`, en: `Article ${n}` });
const L = (me, en) => ({ type: 'list', me, en });
const SIG = items => ({ type: 'sigrow', items });

// ---------- fields ----------
const T = (labelMe, labelEn, me, en, opts) => Object.assign({ label: { me: labelMe, en: labelEn }, value: { me, en } }, opts || {});
const NEUTRAL = (labelMe, labelEn, value, opts) => Object.assign({ label: { me: labelMe, en: labelEn }, value: { me: value, en: value }, neutral: true }, opts || {});

const goalsME = `1. pružanje humanitarne, materijalne i druge podrške pojedincima, porodicama, djeci, malim preduzećima i organizacijama u stanju socijalne potrebe, prvenstveno u Tivtu i Boki Kotorskoj, a zatim i u ostalim opštinama Crne Gore;
2. prikupljanje dobrovoljnih priloga i donacija putem javnih sportskih, rekreativnih, humanitarnih i kulturnih događaja i putem internet platforme za prikupljanje sredstava, uz potpunu javnost prihoda i rashoda;
3. promocija sporta, rekreacije, zdravih stilova života i volonterizma;
4. podrška djeci i mladima, kulturi i zaštiti životne sredine, posebno mora i obale Boke Kotorske;
5. podsticanje solidarnosti, društvene odgovornosti i razvoja lokalne zajednice;
6. jačanje povjerenja u dobrotvorni rad kroz javno objavljivanje svakog prihoda i rashoda fondacije.`;
const goalsEN = `1. providing humanitarian, material and other support to individuals, families, children, small businesses and organisations in social need, first in Tivat and the Bay of Kotor and then in other municipalities of Montenegro;
2. raising voluntary contributions and donations through public sporting, recreational, humanitarian and cultural events and through an online fundraising platform, with full public disclosure of income and expenditure;
3. promoting sport, recreation, healthy lifestyles and volunteering;
4. supporting children and young people, culture and environmental protection, especially the sea and the coast of the Bay of Kotor;
5. encouraging solidarity, social responsibility and local community development;
6. strengthening trust in charitable work by publishing every item of the foundation's income and expenditure.`;
// The association's list without its local chapters: chapters are made of members, and a foundation has none.
const activitiesME = `1. organizovanje humanitarnih trka, plivanja, regata i drugih sportskih, rekreativnih, kulturnih i javnih manifestacija;
2. prikupljanje, evidentiranje i raspodjela donacija i drugih dobrovoljnih priloga korisnicima po javno objavljenim kriterijumima;
3. razvoj i vođenje internet platforme za prikupljanje sredstava i javnog pregleda prihoda i rashoda;
4. saradnja sa sportskim klubovima, školama, privrednim društvima, organima lokalne samouprave, drugim nevladinim organizacijama i institucijama u zemlji i inostranstvu;
5. organizovanje volonterskih, edukativnih i omladinskih programa;
6. izdavačka i informativna djelatnost u vezi sa ciljevima fondacije;
7. druge aktivnosti u skladu sa zakonom koje doprinose ostvarivanju ciljeva fondacije.`;
const activitiesEN = `1. organising charity runs, swims, regattas and other sporting, recreational, cultural and public events;
2. collecting, recording and distributing donations and other voluntary contributions to beneficiaries under published criteria;
3. developing and running an online fundraising platform and a public ledger of income and expenditure;
4. cooperating with sports clubs, schools, businesses, local government bodies, other NGOs and institutions at home and abroad;
5. organising volunteer, educational and youth programmes;
6. publishing and information activities related to the foundation's goals;
7. other lawful activities that contribute to the foundation's goals.`;
const econME = 'prodaja promotivnih proizvoda (majice, kostimi, suveniri) u vezi sa ciljevima fondacije; naplata kotizacija za učešće na događajima koje organizuje fondacija; pružanje usluga organizacije događaja trećim licima';
const econEN = "sale of promotional items (shirts, costumes, souvenirs) related to the foundation's goals; charging entry fees for participation in events the foundation organises; providing event-organisation services to third parties";

const person = (key, me, en) => ({
  [`${key}_name`]: T(`${me}, ime i prezime`, `${en}, full name`, '[Ime i prezime]', '[Full name]', { neutral: true }),
  [`${key}_jmb`]: NEUTRAL(`${me}, JMB`, `${en}, JMB (13-digit personal ID number)`, '[JMB]'),
  [`${key}_pass`]: NEUTRAL(`${me}, broj pasoša (strani državljanin)`, `${en}, passport number (foreign citizen)`, '', { optional: true, soft: true }),
  [`${key}_state`]: NEUTRAL(`${me}, država izdavaoca pasoša`, `${en}, country that issued the passport`, '', { optional: true, soft: true }),
  [`${key}_addr`]: T(`${me}, adresa`, `${en}, address`, '[adresa prebivališta]', '[home address]', { neutral: true }),
});
const boardMember = (n, me, en) => ({
  [`fd_b${n}_name`]: T(`${me}, ime i prezime`, `${en}, full name`, '[Ime i prezime]', '[Full name]', { neutral: true }),
  [`fd_b${n}_addr`]: T(`${me}, adresa`, `${en}, address`, '[adresa prebivališta]', '[home address]', { neutral: true }),
  [`fd_b${n}_id`]: NEUTRAL(`${me}, matični broj (ili broj pasoša i država)`, `${en}, personal ID number (or passport number and country)`, '[JMB]'),
});

const fields = Object.assign({
  fd_org: T('Naziv fondacije', 'Name of the foundation', '[naziv fondacije]', '[name of the foundation]'),
  fd_seat: NEUTRAL('Sjedište fondacije (opština)', 'Seat of the foundation (municipality)', 'Tivat'),
  fd_seat_in: T('Mjesto, u padežu „u …“', 'Place, as in "in …"', 'Tivtu', 'Tivat'),
  fd_street: T('Adresa fondacije (ulica i broj)', 'Address of the foundation (street and number)', '[ulica i broj]', '[street and number]', { neutral: true }),
  fd_date_act: T('Datum odluke o osnivanju', 'Date of the founding decision', '[datum odluke]', '[date of the decision]', { neutral: true }),
  fd_date: T('Datum osnivačke sjednice Upravnog odbora i statuta', 'Date of the founding session of the Board, and of the statute', '[datum sjednice]', '[date of the session]', { neutral: true }),
  fd_date_app: T('Datum prijave', 'Filing date', '[datum predaje]', '[filing date]', { neutral: true }),
  fd_place_app: T('Mjesto podnošenja prijave', 'Place of filing', '[mjesto]', '[place]', { neutral: true }),
  fd_goals: T('Ciljevi fondacije', 'Goals of the foundation', goalsME, goalsEN, { block: true }),
  fd_activities: T('Djelatnosti fondacije', 'Activities of the foundation', activitiesME, activitiesEN, { block: true }),
  fd_assets: T('Početna imovina', 'Initial assets', '[Fondacija se osniva bez početne imovine. ILI: Početnu imovinu fondacije čini …]', '[The foundation is founded without initial assets. OR: The initial assets of the foundation consist of …]', { block: true }),
  fd_rep_title: T('Funkcija ovlašćenog lica', 'Title of the authorised person', 'Izvršni direktor', 'Executive Director'),
  fd_board_size: T('Broj članova Upravnog odbora', 'Number of members of the Board', '3 (tri)', '3 (three)'),
  fd_term_board: T('Mandat članova Upravnog odbora (godina)', 'Term of the members of the Board (years)', '[broj]', '[number]'),
  fd_term_rep: T('Mandat ovlašćenog lica (godina)', 'Term of the authorised person (years)', '[broj]', '[number]'),
  fd_seal_text: T('Tekst po obodu pečata', 'Text on the rim of the seal', '[Nevladina fondacija …, sjedište]', '[Non-governmental foundation …, seat]'),
  fd_seal_symbol: T('Znak u sredini pečata', 'Symbol in the centre of the seal', '[opis znaka Santamore]', '[description of the Santamore mark]'),
  fd_econ: T('Privredne djelatnosti fondacije', 'Economic activities of the foundation', econME, econEN, { block: true }),
  fd_recorder: T('Zapisničar', 'Recorder', '[Ime i prezime]', '[Full name]', { neutral: true }),
  fd_pres: T('Predsjednik / Predsjednica', '', 'Predsjednik', '', { meOnly: true }),
  fd_v: T('upoznao / upoznala', '', 'upoznao', '', { meOnly: true }),
  fd_v2: T('sastavio / sastavila', '', 'sastavio', '', { meOnly: true }),
}, person('fd_f', 'Osnivač', 'Founder'), person('fd_rep', 'Ovlašćeno lice', 'Authorised person'),
boardMember(1, 'Predsjednik Upravnog odbora', 'President of the Board'), boardMember(2, 'Član Upravnog odbora 2', 'Board member 2'), boardMember(3, 'Član Upravnog odbora 3', 'Board member 3'));

const HINTS = {
  fd_org: ['Puni naziv, tačno kako će stajati u rješenju i na pečatu, npr. Fondacija „…“. Mora se razlikovati od naziva svake upisane NVO (čl. 13 Zakona), pa i od našeg udruženja: potvrditi u Ministarstvu prije potpisivanja.', 'The full name, exactly as it will stand on the decision and the seal, e.g. Fondacija "…". It must differ from the name of every registered NGO (Law Art. 13), our own association included: confirm with the Ministry before signing.'],
  fd_seat: ['Opština sjedišta.', 'The municipality of the seat.'],
  fd_seat_in: ['Isto mjesto u obliku koji ide iza „u“: u Tivtu, u Podgorici. Koristi se u „U …, dana …“ i u članu 4 Odluke.', 'The same place in the form Montenegrin uses after "u": u Tivtu, u Podgorici. Used in "U …, dana …" and in Article 4 of the Decision.'],
  fd_street: ['Ulica i broj. Ministarstvo traži stvarnu adresu.', 'Street and number. The Ministry needs a real address.'],
  fd_date_act: ['Dan kada osnivač potpisuje Odluku o osnivanju. Obično isti dan kao osnivačka sjednica Upravnog odbora.', 'The day the founder signs the founding decision. Usually the same day as the founding session of the Board.'],
  fd_date: ['Dan osnivačke sjednice Upravnog odbora, na kojoj se donosi statut. Isti datum u Statutu, Zapisniku i Prijavi (tačka 5).', 'The day of the founding session of the Board, at which the statute is adopted. The same date in the Statute, the Minutes and the Application (item 5).'],
  fd_date_app: ['Dan predaje dokumenata u pisarnicu Ministarstva.', "The day the documents are handed in at the Ministry's registry office."],
  fd_place_app: ['Mjesto u kojem se prijava potpisuje.', 'The place where the application is signed.'],
  fd_goals: ['Član 7 Statuta i član 5 Odluke: isti tekst, ovo je isto polje. Preuzeto iz dokumenata udruženja, sa „fondacije“ umjesto „udruženja“.', "Article 7 of the Statute and Article 5 of the Decision: the same text, this is the same blank. Taken from the association's documents, with \"foundation\" in place of \"association\"."],
  fd_activities: ['Član 7 Statuta i član 6 Odluke. Preuzeto iz dokumenata udruženja, bez lokalnih ogranaka: ogranke čine članovi, a fondacija nema članstvo.', "Article 7 of the Statute and Article 6 of the Decision. Taken from the association's documents, without the local chapters: chapters are made of members, and a foundation has none."],
  fd_assets: ['Član 9 Odluke. Fondacija može biti osnovana bez početne imovine (čl. 3 Zakona); ako je ima, Zakon traži da se navede (čl. 11). Upišite jednu od dvije rečenice.', 'Article 9 of the Decision. A foundation may be founded without initial assets (Law Art. 3); if it has any, the Law requires them to be stated (Art. 11). Write one of the two sentences.'],
  fd_rep_title: ['Naziv funkcije lica ovlašćenog za zastupanje: obrazac nudi direktor, predsjednik, upravitelj.', 'The title of the person authorised for representation: the template offers director, president, administrator.'],
  fd_rep_name: ['Ko potpisuje ugovore i papire za banku. Mora imati prebivalište ili boravište u Crnoj Gori (čl. 27 Zakona) i ne može biti član Upravnog odbora (čl. 25).', 'Who signs contracts and the bank paperwork. Must have permanent or temporary residence in Montenegro (Law Art. 27) and cannot be a member of the Board (Art. 25).'],
  fd_board_size: ['Obrazac predviđa predsjednika i dva člana. Zakon ne propisuje broj: potvrditi sa advokatom ako želite drugačije.', 'The template provides for a president and two members. The Law sets no number: confirm with the lawyer if you want a different one.'],
  fd_term_board: ['Mandat članova Upravnog odbora u godinama, npr. 4 (četiri). Odluka osnivača.', "The Board members' term in years, e.g. 4 (four). The founder's decision."],
  fd_term_rep: ['Mandat lica ovlašćenog za zastupanje u godinama. Odluka osnivača.', "The authorised person's term in years. The founder's decision."],
  fd_seal_text: ['Tekst po obodu pečata: „Nevladina fondacija“, naziv i sjedište. Pečat se izrađuje tek po rješenju o registraciji.', 'The text on the rim of the seal: "Nevladina fondacija", the name and the seat. The seal is made only after the registration decision.'],
  fd_seal_symbol: ['Opišite riječima znak u sredini pečata (znak Santamore).', 'Describe in words the mark in the centre of the seal (the Santamore mark).'],
  fd_econ: ['Član 23 Statuta nije obavezan: zadržati samo ako fondacija namjerava da obavlja privrednu djelatnost i upiše je u CRPS.', 'Article 23 of the Statute is optional: keep it only if the foundation intends to carry out an economic activity and register it with the CRPS.'],
  fd_recorder: ['Ko vodi zapisnik sa osnivačke sjednice i potpisuje ga uz predsjednika Upravnog odbora.', 'Who takes the minutes of the founding session and signs them with the President of the Board.'],
  fd_pres: ['Prema rodu: Predsjednik ili Predsjednica.', ''],
  fd_v: ['Glagolski oblik prema rodu: upoznao ili upoznala.', ''],
  fd_v2: ['Glagolski oblik prema rodu zapisničara: sastavio ili sastavila.', ''],
  fd_f_name: ['Ime i prezime osnivača kao u ličnoj karti ili pasošu. Fondaciju može osnovati jedno lice, nezavisno od prebivališta (čl. 10 Zakona).', "The founder's full name as on the identity card or passport. One person may found a foundation, whatever their residence (Law Art. 10)."],
  fd_f_jmb: ['JMB: 13 cifara sa lične karte. Strani državljanin upisuje broj pasoša i državu izdavaoca u dva polja ispod; ovo polje tada ostaje prazno i ne štampa se.', 'JMB: the 13 digits on the identity card. A foreign citizen gives the passport number and the issuing country in the two blanks below; this one then stays empty and is not printed.'],
  fd_f_pass: ['Samo za stranog državljanina: broj pasoša, tačno kao u pasošu (čl. 11 Zakona).', 'Foreign citizens only: the passport number, exactly as in the passport (Law Art. 11).'],
  fd_f_state: ['Naziv države koja je izdala pasoš, na crnogorskom.', 'The name of the country that issued the passport, in Montenegrin.'],
  fd_f_addr: ['Adresa prebivališta.', 'Home address.'],
};
HINTS.fd_rep_jmb = HINTS.fd_f_jmb; HINTS.fd_rep_pass = HINTS.fd_f_pass; HINTS.fd_rep_state = HINTS.fd_f_state; HINTS.fd_rep_addr = ['Adresa prebivališta ili boravišta u Crnoj Gori.', 'Address of permanent or temporary residence in Montenegro.'];
for (const n of [1, 2, 3]) {
  HINTS[`fd_b${n}_name`] = [n === 1 ? 'Predsjednika i članove Upravnog odbora imenuje osnivač (čl. 26 Zakona). Član Upravnog odbora ne može biti član drugog organa, pa ni lice ovlašćeno za zastupanje (čl. 25).' : 'Član Upravnog odbora, ime i prezime kao u ličnoj karti.', n === 1 ? 'The founder appoints the President and the members of the Board (Law Art. 26). A Board member cannot sit on another body, so cannot be the authorised person (Art. 25).' : 'Board member, full name as on the identity card.'];
  HINTS[`fd_b${n}_addr`] = ['Adresa prebivališta.', 'Home address.'];
  HINTS[`fd_b${n}_id`] = ['Matični broj (JMB); za stranog državljanina broj pasoša i država izdavaoca.', 'Personal ID number (JMB); for a foreign citizen, the passport number and the issuing country.'];
}
for (const [id, [me, en]] of Object.entries(HINTS)) if (fields[id]) fields[id].hint = { me, en };

const groups = {
  fd_org: { me: 'Fondacija', en: 'The foundation' },
  fd_f: { me: 'Osnivač', en: 'The founder' },
  fd_rep: { me: 'Lice ovlašćeno za zastupanje', en: 'Person authorised for representation' },
  fd_board: { me: 'Upravni odbor', en: 'The Board' },
  fd_session: { me: 'Osnivačka sjednica', en: 'The founding session' },
  fd_filing: { me: 'Prijava Ministarstvu', en: 'The application to the Ministry' },
  fd_statute: { me: 'Statut fondacije', en: 'The Statute of the foundation' },
};
const GROUP_OF = { fd_org: 'fd_org', fd_seat: 'fd_org', fd_seat_in: 'fd_org', fd_street: 'fd_org', fd_assets: 'fd_org',
  fd_rep_title: 'fd_rep', fd_board_size: 'fd_board', fd_term_board: 'fd_board', fd_term_rep: 'fd_rep',
  fd_date_act: 'fd_session', fd_date: 'fd_session', fd_recorder: 'fd_session', fd_pres: 'fd_session', fd_v: 'fd_session', fd_v2: 'fd_session',
  fd_date_app: 'fd_filing', fd_place_app: 'fd_filing',
  fd_goals: 'fd_statute', fd_activities: 'fd_statute', fd_econ: 'fd_statute', fd_seal_text: 'fd_statute', fd_seal_symbol: 'fd_statute' };
for (const part of ['name', 'jmb', 'pass', 'state', 'addr']) { GROUP_OF[`fd_f_${part}`] = 'fd_f'; GROUP_OF[`fd_rep_${part}`] = 'fd_rep'; }
for (const n of [1, 2, 3]) for (const part of ['name', 'addr', 'id']) GROUP_OF[`fd_b${n}_${part}`] = 'fd_board';
for (const [id, g] of Object.entries(GROUP_OF)) if (fields[id]) fields[id].group = g;

const MINISTRY = ['Ministarstvo regionalno-investicionog razvoja i saradnje sa nevladinim organizacijama', 'Ministry of Regional-Investment Development and Cooperation with Non-Governmental Organisations'];
const founderLines = ['ime i prezime {{fd_f_name}}<br>JMB {{fd_f_jmb}}<br>broj pasoša {{fd_f_pass}}, država izdavaoca pasoša {{fd_f_state}}<br>adresa {{fd_f_addr}}<br>potpis {{sig}}', 'full name {{fd_f_name}}<br>JMB {{fd_f_jmb}}<br>passport number {{fd_f_pass}}, issuing country {{fd_f_state}}<br>address {{fd_f_addr}}<br>signature {{sig}}'];
const boardLine = (n, roleMe, roleEn) => [`{{fd_b${n}_name}}, ${roleMe}<br>adresa {{fd_b${n}_addr}}<br>matični broj {{fd_b${n}_id}}<br>potpis {{sig}}`, `{{fd_b${n}_name}}, ${roleEn}<br>address {{fd_b${n}_addr}}<br>personal ID number {{fd_b${n}_id}}<br>signature {{sig}}`];

// ---------- 02: the founding decision ----------
const decision = { id: '02f', label: '02', section: 'foundation', title: { me: 'Odluka o osnivanju fondacije', en: 'Decision on founding the foundation' }, subtitle: { me: 'Osnivački akt po članu 11 Zakona o NVO', en: 'The founding act under Article 11 of the Law on NGOs' }, file: 'santamore-fondacija-02-odluka-o-osnivanju',
  note: { me: 'Obrazac CRNVO za jednog osnivača: „donosim“, „Osnivač je“ i „imenujem“ izabrani su iz „donosim/o“, „Osnivači su“ i „imenujem/o“. Praznine su postale polja sa nazivima; za stranog državljanina dodat je red za broj pasoša i državu izdavaoca, koje traži član 11 Zakona. Član 9 (početna imovina) nije obavezan: upišite jednu od dvije rečenice iz polja.', en: 'The CRNVO template for a single founder: "donosim", "Osnivač je" and "imenujem" were chosen from "donosim/o", "Osnivači su" and "imenujem/o". The blanks became labelled fields; a line for the passport number and the issuing country was added for a foreign citizen, as Article 11 of the Law requires. Article 9 (initial assets) is optional: write one of the two sentences from the blank.' },
  blocks: [
    P('Na osnovu člana 11 Zakona o nevladinim organizacijama (Sl. List Crne Gore br. 39/11 i 37/17), donosim', 'Pursuant to Article 11 of the Law on Non-Governmental Organisations (Official Gazette of Montenegro nos. 39/11 and 37/17), I adopt the following'),
    H('ODLUKU O OSNIVANJU FONDACIJE', 'DECISION ON FOUNDING THE FOUNDATION'),
    A(1), P('Osnivač je:', 'The founder is:'), L([founderLines[0]], [founderLines[1]]),
    A(2), P('Naziv fondacije je: {{fd_org}}', 'The name of the foundation is: {{fd_org}}'),
    A(3), P('Adresa fondacije je: {{fd_street}}, {{fd_seat}}', 'The address of the foundation is: {{fd_street}}, {{fd_seat}}'),
    A(4), P('Sjedište fondacije je u {{fd_seat_in}}.', 'The seat of the foundation is in {{fd_seat_in}}.'),
    A(5), P('Ciljevi fondacije su: {{fd_goals}}', 'The goals of the foundation are: {{fd_goals}}'),
    A(6), P('Djelatnosti fondacije su: {{fd_activities}}', 'The activities of the foundation are: {{fd_activities}}'),
    A(7), P('Lice ovlašćeno za zastupanje i predstavljanje fondacije je {{fd_rep_title}}:<br>ime i prezime {{fd_rep_name}}<br>JMB {{fd_rep_jmb}}<br>broj pasoša {{fd_rep_pass}}, država izdavaoca pasoša {{fd_rep_state}}<br>adresa {{fd_rep_addr}}<br>potpis {{sig}}', 'The person authorised to represent and act for the foundation is the {{fd_rep_title}}:<br>full name {{fd_rep_name}}<br>JMB {{fd_rep_jmb}}<br>passport number {{fd_rep_pass}}, issuing country {{fd_rep_state}}<br>address {{fd_rep_addr}}<br>signature {{sig}}'),
    A(8), P('<b>Upravni odbor</b>', '<b>The Board</b>'), P('Za članove Upravnog odbora fondacije imenujem:', 'I appoint as members of the Board of the foundation:'),
    L([boardLine(1, 'predsjednik', 'President')[0], boardLine(2, 'član', 'member')[0], boardLine(3, 'član', 'member')[0]], [boardLine(1, 'predsjednik', 'President')[1], boardLine(2, 'član', 'member')[1], boardLine(3, 'član', 'member')[1]]),
    A(9), P('{{fd_assets}}', '{{fd_assets}}'),
    SIG([{ me: 'U {{fd_seat_in}}, dana {{fd_date_act}}.', en: 'In {{fd_seat_in}}, on {{fd_date_act}}.', lbl: { me: 'mjesto i datum', en: 'place and date' } }, { me: 'Osnivač {{fd_f_name}} {{sig}} s.r.', en: 'Founder {{fd_f_name}} {{sig}}', lbl: { me: 'potpis osnivača', en: "founder's signature" } }]),
  ] };

// ---------- 03: the application ----------
const application = { id: '03f', label: '03', section: 'foundation', title: { me: 'Prijava za upis u registar fondacija', en: 'Application for entry in the register of foundations' }, subtitle: { me: 'Prilog 1, Ministarstvu regionalno-investicionog razvoja i saradnje sa NVO', en: 'Annex 1, to the Ministry of Regional-Investment Development and Cooperation with NGOs' }, file: 'santamore-fondacija-03-prijava-za-upis',
  note: { me: 'Obrazac Ministarstva (Prilog 1) je isti za udruženja i fondacije. U tački 2 zaokružite rukom „b) nevladina fondacija“; ovdje je samo podebljano. Potpisuje lice ovlašćeno za zastupanje.', en: 'The Ministry\'s form (Annex 1) is the same for associations and foundations. In item 2 circle "b) nevladina fondacija" by hand; here it is only set in bold. The person authorised for representation signs.' },
  blocks: [
    P('Prilog 1', 'Annex 1'),
    P(`Vlada Crne Gore<br>${MINISTRY[0]}`, `Government of Montenegro<br>${MINISTRY[1]}`),
    H('PRIJAVA', 'APPLICATION'),
    { type: 'h3', me: 'za upis u registar nevladinih udruženja i registar nevladinih fondacija', en: 'for entry in the register of non-governmental associations and the register of non-governmental foundations' },
    P('1. Naziv nevladine organizacije: {{fd_org}}', '1. Name of the non-governmental organisation: {{fd_org}}'),
    P('2. Nevladina organizacija (zaokružiti):<br>a) nevladino udruženje;<br><b>b) nevladina fondacija.</b>', '2. The non-governmental organisation is (circle one):<br>a) a non-governmental association;<br><b>b) a non-governmental foundation.</b>'),
    P('3. Sjedište nevladine organizacije: {{fd_seat}}', '3. Seat of the non-governmental organisation: {{fd_seat}}'),
    P('4. Datum donošenja osnivačkog akta: {{fd_date_act}}', '4. Date the founding act was adopted: {{fd_date_act}}'),
    P('5. Datum donošenja statuta: {{fd_date}}', '5. Date the statute was adopted: {{fd_date}}'),
    P('6. Lice ovlašćeno za zastupanje (ime, prezime i adresa): {{fd_rep_name}}, {{fd_rep_addr}}', '6. Person authorised for representation (first name, surname and address): {{fd_rep_name}}, {{fd_rep_addr}}'),
    P('Prilog:', 'Enclosed:'),
    I('osnivački akt, odnosno za fondacije osnivački akt ili testament.', 'the founding act or, for foundations, the founding act or the will.'),
    I('zapisnik sa osnivačke skupštine (za udruženja), odnosno zapisnik sa osnivačke sjednice upravnog odbora (za fondacije)', 'the minutes of the founding assembly (for associations) or the minutes of the founding session of the board (for foundations)'),
    I('statut', 'the statute'),
    P('Mjesto i datum podnošenja prijave: {{fd_place_app}}, {{fd_date_app}}', 'Place and date of filing: {{fd_place_app}}, {{fd_date_app}}'),
    SIG([{ me: '{{fd_rep_name}} {{sig}}', en: '{{fd_rep_name}} {{sig}}', lbl: { me: 'svojeručni potpis lica ovlašćenog za zastupanje', en: 'handwritten signature of the person authorised for representation' } }]),
  ] };

// ---------- 04: the statute ----------
const statute = { id: '04f', label: '04', section: 'foundation', title: { me: 'Statut fondacije', en: 'Statute of the foundation' }, subtitle: { me: 'Donosi Upravni odbor po članu 12 Zakona o NVO', en: 'Adopted by the Board under Article 12 of the Law on NGOs' }, file: 'santamore-fondacija-04-statut',
  note: { me: 'Obrazac CRNVO, riječ po riječ, sa poljima umjesto praznina. Izabrano iz ponuđenog: latinično pismo na pečatu (čl. 4), jedan osnivač („imenuje osnivač“, čl. 9; „osnivač“, čl. 25). Naziv funkcije ovlašćenog lica je polje (čl. 8 i naslov ispred čl. 17). Ciljevi i djelatnosti su polja umjesto tri crtice (čl. 7). Tri razloga u čl. 19 su numerisana lista, kao u obrascu. Član 23 (privredna djelatnost) nije obavezan. Obrazac u čl. 24 i 25 kaže „prisutnih članova fondacije“, iako fondacija nema članstvo: ostavljeno kako piše, pitanje je za advokata. Posebna prava osnivača (čl. 12 Zakona) obrazac ne uređuje dalje od čl. 9, 10, 12 i 24 do 26: vidjeti vodič.', en: 'The CRNVO template, word for word, with fields in place of the blanks. Chosen from what it offers: Latin script on the seal (Art. 4), a single founder ("imenuje osnivač", Art. 9; "osnivač", Art. 25). The title of the authorised person is a field (Art. 8 and the heading before Art. 17). The goals and activities are fields in place of three dashes (Art. 7). The three reasons in Art. 19 are a numbered list, as in the template. Article 23 (economic activity) is optional. In Arts. 24 and 25 the template says "members of the foundation present", although a foundation has no members: left as written, a point for the lawyer. The template does not regulate the founder\'s special rights (Law Art. 12) beyond Arts. 9, 10, 12 and 24 to 26: see the guide.' },
  blocks: [
    P('Na osnovu člana 12 Zakona o nevladinim organizacijama (Sl. List Crne Gore br. 39/11 i 37/17), Upravni odbor fondacije {{fd_org}} na sjednici od {{fd_date}} donio je', 'Pursuant to Article 12 of the Law on Non-Governmental Organisations (Official Gazette of Montenegro nos. 39/11 and 37/17), the Board of the foundation {{fd_org}}, at its session of {{fd_date}}, adopted the'),
    H('STATUT FONDACIJE', 'STATUTE OF THE FOUNDATION'),
    H2('OPŠTE ODREDBE', 'GENERAL PROVISIONS'),
    A(1), P('{{fd_org}} je nevladina fondacija.', '{{fd_org}} is a non-governmental foundation.'),
    A(2), P('Naziv fondacije je {{fd_org}}.', 'The name of the foundation is {{fd_org}}.'),
    A(3), P('Sjedište fondacije je u {{fd_seat_in}}, {{fd_street}}.', 'The seat of the foundation is in {{fd_seat_in}}, {{fd_street}}.'),
    A(4), P('Fondacija ima pečat okruglog oblika po čijem obodu je latiničnim pismom ispisan puni naziv {{fd_seal_text}}.', 'The foundation has a round seal, on the rim of which the full name {{fd_seal_text}} is written in Latin script.'),
    P('U sredini pečata se nalazi posebno dizajniran znak {{fd_seal_symbol}}.', 'In the centre of the seal there is a specially designed mark: {{fd_seal_symbol}}.'),
    A(5), P('Rad fondacije je javan.', 'The work of the foundation is public.'),
    P('Javnost rada fondacije se ostvaruje putem saopštenja za javnost, objavljivanjem godišnjeg finansijskog izvještaja i drugih podataka od značaja za rad fondacije na internet stranici nevladine organizacije, kao i na drugi pogodan način.', 'The work of the foundation is made public through press releases, by publishing the annual financial report and other information relevant to the work of the foundation on the website of the non-governmental organisation, and in other suitable ways.'),
    A(6), P('Fondacija se osniva na neodređeno vrijeme.', 'The foundation is founded for an indefinite period.'),
    H2('CILJEVI I DJELATNOSTI', 'GOALS AND ACTIVITIES'),
    A(7), P('Ciljevi fondacije su: {{fd_goals}}', 'The goals of the foundation are: {{fd_goals}}'),
    P('Djelatnosti fondacije su: {{fd_activities}}', 'The activities of the foundation are: {{fd_activities}}'),
    H2('UNUTRAŠNJA ORGANIZACIJA', 'INTERNAL ORGANISATION'),
    A(8), P('Organi fondacije su Upravni odbor i lice ovlašćeno za zastupanje ({{fd_rep_title}}).', 'The bodies of the foundation are the Board and the person authorised for representation ({{fd_rep_title}}).'),
    H2('UPRAVNI ODBOR', 'THE BOARD'),
    A(9), P('Upravni odbor je najviši organ upravljanja fondacije.', 'The Board is the highest governing body of the foundation.'),
    P('Upravni odbor ima {{fd_board_size}} člana.', 'The Board has {{fd_board_size}} members.'),
    P('Članove Upravnog odbora imenuje osnivač fondacije.', 'The members of the Board are appointed by the founder of the foundation.'),
    P('Članovi Upravnog odbora ne mogu biti članovi drugih organa fondacije.', 'Members of the Board may not be members of other bodies of the foundation.'),
    P('Upravni odbor ima predsjednika koji rukovodi radom odbora.', 'The Board has a President, who directs its work.'),
    P('Predsjednika Upravnog odbora imenuje osnivač fondacije.', 'The President of the Board is appointed by the founder of the foundation.'),
    P('Akte Upravnog odbora potpisuje predsjednik Upravnog odbora.', 'The acts of the Board are signed by the President of the Board.'),
    A(10), P('Mandat članova Upravnog odbora je {{fd_term_board}} godina, a može prestati prije utvrđenog vremena u sljedećim slučajevima:', 'The term of the members of the Board is {{fd_term_board}} years, and it may end before that time in the following cases:'),
    I('podnošenjem obrazložene ostavke člana Upravnog odbora,', 'on a reasoned resignation by the member of the Board,'),
    I('razrješenjem odlukom osnivača zbog nepridržavanja ciljeva fondacije ili zbog postupanja suprotno aktima Fondacije.', "on dismissal by decision of the founder for not adhering to the goals of the foundation or for acting contrary to the foundation's acts."),
    A(11), P('Ovlašćenja Upravnog odbora:', 'Powers of the Board:'),
    I('imenuje i razrješava dužnosti lice ovlašćeno za zastupanje;', 'appoints and dismisses the person authorised for representation;'),
    I('donosi statut;', 'adopts the statute;'),
    I('usvaja godišnji finansijski izvještaj;', 'adopts the annual financial report;'),
    I('odlučuje o raspolaganju imovinom;', 'decides on the disposal of assets;'),
    I('donosi poslovnik o svom radu;', 'adopts its rules of procedure;'),
    I('donosi odluku o promjeni ciljeva i djelatnosti;', 'adopts the decision to change the goals and activities;'),
    I('donosi druge opšte akte organizacije;', 'adopts the other general acts of the organisation;'),
    I('odlučuje i o drugim pitanjima za koja statutom nije utvrđena nadležnost drugih organa fondacije;', 'decides on other matters that the statute does not place within the competence of other bodies of the foundation;'),
    I('obavlja druge poslove u skladu sa zakonom, osnivačkim aktom i statutom.', 'performs other tasks in accordance with the law, the founding act and the statute.'),
    H2('SAZIVANJE UPRAVNOG ODBORA', 'CONVENING THE BOARD'),
    A(12), P('Upravni odbor se saziva na inicijativu osnivača, zatim na inicijativu najmanje jednog člana Upravnog odbora, predsjednika Upravnog odbora kao i lica ovlašćenog za zastupanje pisanim pozivom sa naznačenjem vremena i mjesta održavanja i predlogom njenog dnevnog reda, najmanje 7 dana prije održavanja.', 'The Board is convened on the initiative of the founder, and also on the initiative of at least one member of the Board, of the President of the Board, or of the person authorised for representation, by written invitation stating the time and place of the session and proposing its agenda, at least 7 days before it is held.'),
    P('Uz poziv za sjednicu dostavlja se i odgovarajući materijal (izvještaji, analize, bilansi, predlozi odluka i dr.)', 'The invitation to the session is accompanied by the relevant material (reports, analyses, balance sheets, draft decisions and so on).'),
    H2('NAČIN ODLUČIVANJA', 'DECISION-MAKING'),
    A(13), P('Upravni odbor odlučuje ukoliko sjednici prisustvuje većina članova Upravnog odbora.', 'The Board may decide if a majority of its members attend the session.'),
    P('Odluke Upravnog odbora donose se većinom glasova prisutnih članova.', 'Decisions of the Board are taken by a majority of the votes of the members present.'),
    H2('ZAPISNIK O RADU UPRAVNOG ODBORA', "MINUTES OF THE BOARD'S WORK"),
    A(14), P('Na svakoj sjednici Upravnog odbora vodi se zapisnik o radu Upravnog odbora.', "Minutes of the Board's work are kept at every session of the Board."),
    P('U zapisnik se unose osnovni podaci o radu Upravnog odbora, a naročito:', "The minutes record the basic facts of the Board's work, and in particular:"),
    I('mjesto i dan održavanja', 'the place and day of the session'),
    I('dnevni red', 'the agenda'),
    I('imena prisutnih članova Upravnog odbora', 'the names of the members of the Board present'),
    I('lično ime predsjedavajućeg', 'the name of the chair'),
    I('lično ime zapisničara', 'the name of the recorder'),
    I('tok rada, a posebno pitanja o kojima se raspravlja, imena lica koja su učestvovala u raspravi i sažeta sadržina njihovih izlaganja', 'the course of the work, especially the questions discussed, the names of those who took part in the discussion and a summary of what they said'),
    I('rezultat glasanja po pojedinim tačkama dnevnog reda', 'the result of the vote on each item of the agenda'),
    I('konstatacija predsjedavajućeg o donošenju odluka', "the chair's statement that the decisions were adopted"),
    I('izdvojeno mišljenje članova', 'dissenting opinions of members'),
    I('vrijeme završetka', 'the time the session ended'),
    A(15), P('Svaka odluka Upravnog odbora se unosi u zapisnik.', 'Every decision of the Board is entered in the minutes.'),
    P('Uz zapisnik se prilaže spisak učesnika i dokazi o sazivanju sjednice Upravnog odbora.', 'The list of participants and the proof that the session of the Board was convened are attached to the minutes.'),
    A(16), P('Zapisnik potpisuje predsjednik Upravnog odbora i zapisničar.', 'The minutes are signed by the President of the Board and the recorder.'),
    P('Ako se zapisnik sastoji od više stranica, predsjednik Upravnog odbora i zapisničar stavljaju na svaku stranicu zapisnika svoj skraćeni potpis (paraf).', 'If the minutes run to more than one page, the President of the Board and the recorder put their initials on every page.'),
    H2('LICE OVLAŠĆENO ZA ZASTUPANJE', 'THE PERSON AUTHORISED FOR REPRESENTATION'),
    P('({{fd_rep_title}})', '({{fd_rep_title}})'),
    A(17), P('Lice ovlašćeno za zastupanje imenuje Upravni odbor na period od {{fd_term_rep}} godina.', 'The person authorised for representation is appointed by the Board for a period of {{fd_term_rep}} years.'),
    H2('OVLAŠĆENJE LICA OVLAŠĆENOG ZA ZASTUPANJE', 'POWERS OF THE PERSON AUTHORISED FOR REPRESENTATION'),
    A(18), P('Ovlašćenja lica ovlašćenog za zastupanje su:', 'The powers of the person authorised for representation are:'),
    I('zaključivanje ugovora i preduzimanje drugih pravnih radnji u ime i za račun fondacije;', 'concluding contracts and taking other legal actions in the name and on behalf of the foundation;'),
    I('odgovornost za zakonitost rada fondacije;', "responsibility for the lawfulness of the foundation's work;"),
    I('vođenje poslova fondacije saglasno odlukama upravnog odbora;', "conducting the foundation's affairs in accordance with the decisions of the board;"),
    I('podnošenje predloga godišnjeg finansijskog izvještaja upravnom odboru;', 'submitting the draft annual financial report to the board;'),
    I('obavljanje i drugih poslova u skladu sa zakonom, statutom i aktima fondacije.', "performing other tasks in accordance with the law, the statute and the foundation's acts."),
    H2('RAZRIJEŠENJE LICA OVLAŠĆENOG ZA ZASTUPANJE', 'DISMISSAL OF THE PERSON AUTHORISED FOR REPRESENTATION'),
    A(19), P('Lice ovlašćeno za zastupanje može biti razriješeno svoje dužnosti u sledećim slučajevima:', 'The person authorised for representation may be dismissed from office in the following cases:'),
    L(['Ako postoje gubici u poslovanju fondacije;', 'Ako svojim nesavjesnim ili nestručnim radom ili prekoračenjem ovlašćenja nanese štetu fondaciji, ili ako je usled toga mogla nastati šteta;', 'Zbog nesposobnosti da organizuje i vodi povjerene mu poslove i poslove iz svog djelokruga.'], ["if there are losses in the foundation's operations;", 'if, through negligent or unprofessional work or by exceeding their powers, they cause damage to the foundation, or if damage could have arisen as a result;', 'because of inability to organise and conduct the tasks entrusted to them and the tasks within their remit.']),
    A(20), P('Odluku o razrješenju dužnosti lica ovlašćenog za zastupanje donosi Upravni odbor većinom glasova prisutnih članova.', 'The decision to dismiss the person authorised for representation is taken by the Board by a majority of the votes of the members present.'),
    A(21), P('Fondacija se može povezivati i učlanjivati u saveze ili druge odgovarajuće asocijacije u zemlji i inostranstvu.', 'The foundation may link up with and join federations or other appropriate associations at home and abroad.'),
    H2('FINANSIRANJE', 'FINANCING'),
    A(22), P('Fondacija stiče imovinu od članarine, dobrovoljnih priloga, poklona, donacija, zaostavštine, kamata na uloge, dividendi, zakupnine, prihoda od privredne djelatnosti i na drugi način koji nije u suprotnosti sa zakonom.', 'The foundation acquires assets from membership fees, voluntary contributions, gifts, donations, bequests, interest on deposits, dividends, rent, income from economic activity and in other ways not contrary to the law.'),
    H2('OBAVLJANJE PRIVREDNE DJELATNOSTI', 'CARRYING OUT ECONOMIC ACTIVITY'),
    A(23), P('Fondacija stiče imovinu i po osnovu obavljanja privrednih djelatnosti a to su: {{fd_econ}}', 'The foundation also acquires assets by carrying out economic activities, namely: {{fd_econ}}'),
    H2('POSTUPAK IZMJENA I DOPUNA STATUTA', 'PROCEDURE FOR AMENDING THE STATUTE'),
    A(24), P('Inicijativu za pokretanje postupka izmjena i dopuna Statuta može pokrenuti osnivač fondacije kao i članovi Upravnog odbora.', 'The initiative to start the procedure for amending and supplementing the Statute may be raised by the founder of the foundation and by the members of the Board.'),
    P('O izmjenama i dopunama Statuta odlučuje Upravni odbor dvotrećinskom većinom glasova prisutnih članova fondacije.', 'The Board decides on amendments and supplements to the Statute by a two-thirds majority of the votes of the members of the foundation present.'),
    H2('PRELAZNE I ZAVRŠNE ODREDBE', 'TRANSITIONAL AND FINAL PROVISIONS'),
    A(25), P('Inicijativu za pokretanje postupka o prestanku rada fondacije može pokrenuti osnivač fondacije kao i članovi Upravnog odbora.', "The initiative to start the procedure for ending the foundation's work may be raised by the founder of the foundation and by the members of the Board."),
    P('O prestanku rada fondacije odlučuje Upravni odbor dvotrećinskom većinom glasova prisutnih članova fondacije.', "The Board decides on ending the foundation's work by a two-thirds majority of the votes of the members of the foundation present."),
    A(26), P('U slučaju prestanka rada fondacije, odluku o raspolaganju imovinom donosi osnivač fondacije.', "If the foundation's work ends, the decision on the disposal of its assets is taken by the founder of the foundation."),
    A(27), P('Na sva pitanja koja nisu regulisana ovim statutom neposredno će se primenjivati odredbe Zakona o nevladinim organizacijama.', 'The provisions of the Law on Non-Governmental Organisations apply directly to all matters not regulated by this statute.'),
    A(28), P('Ovaj Statut stupa na snagu danom registracije.', 'This Statute enters into force on the day of registration.'),
    SIG([{ me: 'U {{fd_seat_in}}, dana {{fd_date}}.', en: 'In {{fd_seat_in}}, on {{fd_date}}.', lbl: { me: 'mjesto i datum', en: 'place and date' } }, { me: 'Predsjednik Upravnog odbora {{fd_b1_name}} {{sig}} s.r.', en: 'President of the Board {{fd_b1_name}} {{sig}}', lbl: { me: 'potpis predsjednika Upravnog odbora', en: 'signature of the President of the Board' } }]),
  ] };

// ---------- 05: the minutes of the founding session of the board ----------
const minutes = { id: '05f', label: '05', section: 'foundation', title: { me: 'Zapisnik sa osnivačke sjednice Upravnog odbora', en: 'Minutes of the founding session of the Board' }, subtitle: { me: 'Potpisuju predsjednik Upravnog odbora i zapisničar', en: 'Signed by the President of the Board and the recorder' }, file: 'santamore-fondacija-05-zapisnik-osnivacke-sjednice',
  note: { me: 'Obrazac CRNVO sa tri ispravke: „prisutne članove Osnivačke Skupštine udruženja“ zamijenjeno je sa „prisutne članove Upravnog odbora“ (fondacija nema skupštinu), „Donosenje“ i „dokumnetaciju“ su ispravljeni, a „U Podgorici“ je postalo polje za mjesto. Tačka 3 dnevnog reda navodi naziv funkcije iz polja umjesto ponuđenih u zagradi. Potpisi članova Upravnog odbora su dodati uz njihova imena.', en: 'The CRNVO template with three corrections: "the members of the Founding Assembly of the association present" was replaced with "the members of the Board present" (a foundation has no assembly), the misspellings "Donosenje" and "dokumnetaciju" were put right, and "In Podgorica" became a blank for the place. Item 3 of the agenda gives the title from the blank in place of the ones offered in brackets. The Board members\' signatures were added beside their names.' },
  blocks: [
    H('ZAPISNIK', 'MINUTES'),
    P('sa osnivačke sjednice Upravnog odbora fondacije {{fd_org}}<br>održane dana {{fd_date}}', 'of the founding session of the Board of the foundation {{fd_org}}<br>held on {{fd_date}}'),
    P('Dnevni red sjednice:', 'Agenda of the session:'),
    L(['Donošenje Odluke o osnivanju fondacije {{fd_org}};', 'Donošenje Statuta fondacije {{fd_org}};', 'Izbor lica ovlašćenog za zastupanje: {{fd_rep_title}};', `Popunjavanje prijave za upis u Registar nevladinih organizacija koji vodi ${MINISTRY[0]} Crne Gore.`],
      ['Adoption of the Decision on founding the foundation {{fd_org}};', 'Adoption of the Statute of the foundation {{fd_org}};', 'Election of the person authorised for representation: {{fd_rep_title}};', `Completing the application for entry in the Register of Non-Governmental Organisations kept by the ${MINISTRY[1]} of Montenegro.`]),
    P('{{fd_pres}} Upravnog odbora je {{fd_v}} prisutne članove Upravnog odbora sa idejom i razlozima osnivanja, odnosno ciljeva i djelatnosti fondacije {{fd_org}}. Zatim su prisutni razmatrali sadržaj Prijedloga Statuta, kao i sadržaj Odluke o osnivanju.', 'The President of the Board presented to the members of the Board present the idea and the reasons for founding the foundation {{fd_org}}, and its goals and activities. Those present then considered the content of the draft Statute and of the Decision on founding.'),
    P('Članovi Upravnog odbora su jednoglasno usvojili:', 'The members of the Board unanimously adopted:'),
    I('Prijedlog Statuta fondacije {{fd_org}};', 'the draft Statute of the foundation {{fd_org}};'),
    I('Odluku o osnivanju fondacije {{fd_org}};', 'the Decision on founding the foundation {{fd_org}};'),
    P('Članovi Upravnog odbora su jednoglasno izabrali za lice ovlašćeno za zastupanje organizacije: {{fd_rep_name}};', 'The members of the Board unanimously elected as the person authorised to represent the organisation: {{fd_rep_name}};'),
    P(`Lice ovlašćeno za zastupanje, {{fd_rep_name}}, zaduženo je da preduzme sve neophodne radnje potrebne za proces registracije fondacije {{fd_org}} u Ministarstvu regionalno-investicionog razvoja i saradnje sa nevladinim organizacijama Crne Gore, odnosno da ovom Ministarstvu dostavi svu potrebnu dokumentaciju i podatke potrebne za registraciju. Zatim se pristupilo popunjavanju prijave za upis u Registar nevladinih organizacija.`, `The person authorised for representation, {{fd_rep_name}}, is charged with taking all the steps needed to register the foundation {{fd_org}} with the ${MINISTRY[1]} of Montenegro, and with submitting to that Ministry all the documents and information needed for registration. The application for entry in the Register of Non-Governmental Organisations was then completed.`),
    P('Članovi Upravnog odbora:', 'Members of the Board:'),
    L(['{{fd_b1_name}} {{sig}}', '{{fd_b2_name}} {{sig}}', '{{fd_b3_name}} {{sig}}'], ['{{fd_b1_name}} {{sig}}', '{{fd_b2_name}} {{sig}}', '{{fd_b3_name}} {{sig}}']),
    P('Zapisnik {{fd_v2}}: {{fd_recorder}}', 'Minutes taken by: {{fd_recorder}}'),
    SIG([{ me: 'U {{fd_seat_in}}, dana {{fd_date}}.', en: 'In {{fd_seat_in}}, on {{fd_date}}.', lbl: { me: 'mjesto i datum', en: 'place and date' } }, { me: 'Predsjednik Upravnog odbora {{fd_b1_name}} {{sig}}', en: 'President of the Board {{fd_b1_name}} {{sig}}', lbl: { me: 'potpis predsjednika Upravnog odbora', en: 'signature of the President of the Board' } }, { me: 'Zapisničar {{fd_recorder}} {{sig}}', en: 'Recorder {{fd_recorder}} {{sig}}', lbl: { me: 'potpis zapisničara', en: "recorder's signature" } }]),
  ] };

/**
 * The statute against the template: every paragraph of the form, with its blanks opened up, must be
 * a paragraph of the original (or a known join of two), so that nothing is lost, added or reworded
 * by accident. `paragraphs` is the original as extract_docx_paragraphs.py reads it.
 */
function checkStatute(paragraphs) {
  // The template mixes Cyrillic look-alikes into Latin words; they are the same letters on paper.
  const fold = s => s.replace(/[аеорсхјАЕОРСХЈ]/g, c => 'aeopcxjAEOPCXJ'['аеорсхјАЕОРСХЈ'.indexOf(c)]);
  const norm = s => fold(s).replace(/<[^>]+>/g, ' ').replace(/[„“”"',.;:()\/_-]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const source = paragraphs.map(p => norm(p.text.replace(/^\d+\.\s*/, '')));
  // Where the form chose one of the template's alternatives, or opened a blank the template words differently.
  const KNOWN = new Map([
    ['fondacija ima pečat okruglog oblika po čijem obodu je latiničnim pismom ispisan puni naziv *', 'fondacija ima pečat okruglog oblika po čijem obodu je latiničnim ćiriličnim pismom ispisan puni naziv nevladina fondacija'],
    ['članove upravnog odbora imenuje osnivač fondacije', 'članove upravnog odbora imenuje u osnivač i fondacije'],
    ['predsjednika upravnog odbora imenuje osnivač fondacije', 'predsjednika upravnog odbora imenuje osnivač i fondacije'],
    ['inicijativu za pokretanje postupka o prestanku rada fondacije može pokrenuti osnivač fondacije kao i članovi upravnog odbora', 'inicijativu za pokretanje postupka o prestanku rada fondacije može pokrenuti osnivač i fondacije kao i članovi upravnog odbora'],
    ['ciljevi fondacije su *', 'cilj ciljevi fondacije su'],
    ['organi fondacije su upravni odbor i lice ovlašćeno za zastupanje *', 'organi fondacije su upravni odbor i lice ovlašćeno za zastupanje direktor predsjednik upravitelj'],
    ['*', 'direktor predsjednik upravitelj'],
    ['zbog nesposobnosti da organizuje i vodi povjerene mu poslove i poslove iz svog djelokruga', 'zbog nesposobnosti da organizuje i vodi povjerene mu poslove i'],
    ['* je nevladina fondacija', 'je nevladina fondacija'],
    ['sjedište fondacije je u * *', 'sjedište fondacije je u ul br'],
    ['na osnovu člana 12 zakona o nevladinim organizacijama sl list crne gore br 39 11 i 37 17 upravni odbor fondacije * na sjednici od * donio je', 'na osnovu člana 12 zakona o nevladinim organizacijama sl list crne gore br 39 11 i 37 17 upravni odbor fondacije naziv organizacije na sjednici od datum donio je'],
  ]);
  const problems = [];
  const texts = [];
  for (const b of statute.blocks) {
    if (b.type === 'sigrow' || b.type === 'h3') continue;
    if (b.type === 'list') texts.push(...b.me); else texts.push(b.me);
  }
  for (const text of texts) {
    const key = norm(text.replace(/\{\{[^}]+\}\}/g, ' * '));
    const known = KNOWN.get(key);
    if (known !== undefined) { if (!source.includes(known)) problems.push(`template no longer says: ${known}`); continue; }
    // A blank opened up: the original has the same words with nothing (its underscores are gone) where the field is.
    const bare = key.replace(/\*/g, ' ').replace(/\s+/g, ' ').trim();
    if (!source.includes(bare)) problems.push(`not in the template: ${text}`);
  }
  return problems;
}

// ---------- 04a: the statute with the founder's special rights ----------
/**
 * Our draft, not CRNVO's: the template statute with the rights the Law lets a founder keep
 * (Art. 12 para. 4: special rights of the founder; Art. 26: the founder appoints the Board, and the
 * statute may give the founder the appointment of the authorised person and the decisions on goals,
 * ending the work and the remaining assets; the Ministry's guidance adds amendments to the statute).
 * Every change is listed in the form's note, for the lawyer. The articles are renumbered.
 */
function withFounderRights() {
  const REPLACE = new Map([
    ['razrješenjem odlukom osnivača zbog nepridržavanja ciljeva fondacije ili zbog postupanja suprotno aktima Fondacije.', I('razrješenjem odlukom osnivača.', 'on dismissal by decision of the founder.')],
    ['Lice ovlašćeno za zastupanje imenuje Upravni odbor na period od {{fd_term_rep}} godina.', P('Lice ovlašćeno za zastupanje imenuje osnivač fondacije na period od {{fd_term_rep}} godina. Isto lice može biti ponovo imenovano.', 'The person authorised for representation is appointed by the founder of the foundation for a period of {{fd_term_rep}} years. The same person may be appointed again.')],
    ['Odluku o razrješenju dužnosti lica ovlašćenog za zastupanje donosi Upravni odbor većinom glasova prisutnih članova.', P('Odluku o razrješenju dužnosti lica ovlašćenog za zastupanje donosi osnivač fondacije.', 'The decision to dismiss the person authorised for representation is taken by the founder of the foundation.')],
    ['O izmjenama i dopunama Statuta odlučuje Upravni odbor dvotrećinskom većinom glasova prisutnih članova fondacije.', P('O izmjenama i dopunama Statuta odlučuje osnivač fondacije.', 'The founder of the foundation decides on amendments and supplements to the Statute.')],
    ['O prestanku rada fondacije odlučuje Upravni odbor dvotrećinskom većinom glasova prisutnih članova fondacije.', P('O prestanku rada fondacije odlučuje osnivač fondacije.', "The founder of the foundation decides on ending the foundation's work.")],
    ['U slučaju prestanka rada fondacije, odluku o raspolaganju imovinom donosi osnivač fondacije.', P('U slučaju prestanka rada fondacije, odluku o raspodjeli preostale imovine donosi osnivač fondacije, u skladu sa članom 40 Zakona o nevladinim organizacijama.', "If the foundation's work ends, the decision on distributing the remaining assets is taken by the founder of the foundation, in accordance with Article 40 of the Law on Non-Governmental Organisations.")],
  ]);
  const DROP = new Set(['imenuje i razrješava dužnosti lice ovlašćeno za zastupanje;', 'donosi odluku o promjeni ciljeva i djelatnosti;']);
  const RIGHTS = [
    H2('POSEBNA PRAVA OSNIVAČA', 'SPECIAL RIGHTS OF THE FOUNDER'),
    A(0), P('Osnivač fondacije ima sljedeća posebna prava prema fondaciji:', 'The founder of the foundation has the following special rights towards the foundation:'),
    I('imenuje i razrješava predsjednika i članove Upravnog odbora;', 'appoints and dismisses the President and the members of the Board;'),
    I('imenuje i razrješava lice ovlašćeno za zastupanje;', 'appoints and dismisses the person authorised for representation;'),
    I('odlučuje o izmjenama i dopunama Statuta;', 'decides on amendments and supplements to the Statute;'),
    I('odlučuje o promjeni ciljeva i djelatnosti fondacije;', 'decides on changing the goals and activities of the foundation;'),
    I('odlučuje o prestanku rada fondacije i o raspodjeli preostale imovine;', "decides on ending the foundation's work and on distributing the remaining assets;"),
    I('saziva sjednice Upravnog odbora i ima pravo da im prisustvuje.', 'convenes sessions of the Board and has the right to attend them.'),
    P('Osnivač svoja prava ostvaruje pisanim odlukama, koje dostavlja Upravnom odboru i licu ovlašćenom za zastupanje.', 'The founder exercises these rights by written decisions, delivered to the Board and to the person authorised for representation.'),
    P('Osnivač može biti imenovan za lice ovlašćeno za zastupanje.', 'The founder may be appointed as the person authorised for representation.'),
  ];
  const blocks = [];
  const seen = new Set();
  for (const b of statute.blocks) {
    if (b.type === 'h2' && b.me === 'SAZIVANJE UPRAVNOG ODBORA') blocks.push(...RIGHTS);
    if (b.type === 'p' && DROP.has(b.me)) { seen.add(b.me); continue; }
    const swap = b.type === 'p' ? REPLACE.get(b.me) : undefined;
    if (swap) seen.add(b.me);
    blocks.push(swap || b);
  }
  for (const key of [...REPLACE.keys(), ...DROP]) if (!seen.has(key)) throw new Error('founder-rights statute: the template no longer has: ' + key);
  let n = 0;
  return blocks.map(b => (b.type === 'h3' ? A(++n) : b));
}
// '04g' is only a key (two digits and a letter, as saved rows expect); it is listed as 04a, beside the statute it varies.
const statuteFounder = { id: '04g', label: '04a', section: 'foundation', title: { me: 'Statut fondacije sa posebnim pravima osnivača', en: "Statute of the foundation with the founder's special rights" }, subtitle: { me: 'Naš nacrt za advokata: obrazac 04 sa pravima osnivača po čl. 12 i 26 Zakona o NVO', en: "Our draft for the lawyer: form 04 with the founder's rights under Arts. 12 and 26 of the Law on NGOs" }, file: 'santamore-fondacija-04a-statut-prava-osnivaca',
  note: { me: '<b>Nacrt koji nije obrazac CRNVO: advokat ga mora pregledati prije potpisivanja.</b> Podnosi se ILI obrazac 04 ILI ovaj, ne oba. Razlike od obrasca 04: (1) nov član 12 „Posebna prava osnivača“, pa su članovi iza njega pomjereni za jedan; (2) čl. 10: osnivač razrješava člana Upravnog odbora bez navođenja razloga; (3) čl. 11: Upravni odbor više ne imenuje i ne razrješava ovlašćeno lice i ne odlučuje o promjeni ciljeva i djelatnosti; (4) čl. 18 i 21: ovlašćeno lice imenuje i razrješava osnivač; (5) čl. 25: o izmjenama Statuta odlučuje osnivač; (6) čl. 26: o prestanku rada odlučuje osnivač; (7) čl. 27: raspodjela preostale imovine po čl. 40 Zakona. Osnov: čl. 12 st. 4 i čl. 26 Zakona i uputstvo za izradu statuta fondacije. Uz ovaj statut u Zapisniku (05) treba izmijeniti dvije rečenice: vidjeti vodič, dio 5.', en: "<b>A draft that is not a CRNVO template: the lawyer must review it before it is signed.</b> File EITHER form 04 OR this one, not both. Differences from form 04: (1) a new Article 12, \"Special rights of the founder\", so the articles after it move by one; (2) Art. 10: the founder dismisses a Board member without stating a reason; (3) Art. 11: the Board no longer appoints or dismisses the authorised person, nor decides on changing the goals and activities; (4) Arts. 18 and 21: the founder appoints and dismisses the authorised person; (5) Art. 25: the founder decides on amendments to the Statute; (6) Art. 26: the founder decides on ending the work; (7) Art. 27: the remaining assets are distributed under Art. 40 of the Law. Basis: Art. 12 para. 4 and Art. 26 of the Law, and the guidance on drafting a foundation's statute. With this statute, two sentences of the Minutes (05) need changing: see the guide, part 5." },
  blocks: withFounderRights() };

module.exports = { fields, groups, forms: [decision, application, statute, statuteFounder, minutes], checkStatute };
