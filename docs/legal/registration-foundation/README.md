# Registration as a foundation

Working files for registering Santamore as a non-governmental foundation (*nevladina fondacija*)
in Montenegro: a second legal form beside the association in `../registration/`, with one founder
and no members (owner request 2026-12-24). The two registrations are separate; nothing here
changes the association's pack.

| File | What it is |
|---|---|
| `HOW-TO-REGISTER.md` | The founder's guide: what the law requires, the decisions, the facts to collect, who signs what, filing, the questions for the Ministry and the lawyer, and what happens to the association. Shown in the console as the guide of the section "Registration as a foundation" |
| `originals/02-obrazac-odluke-o-osnivanju-fondacije.docx` | Template of the founding decision (the founding act, Law Art. 11) |
| `originals/03-obrazac-prijave-za-upis-MIRN-fondacija.docx` | The Ministry's application form (Annex 1), the same for associations and foundations |
| `originals/04-obrazac-statuta-fondacije.docx` | Template of the statute |
| `originals/05-obrazac-zapisnika-osnivacke-sjednice-fondacije.docx` | Template of the minutes of the founding session of the board |
| `originals/07-uputstvo-statut-fondacije.docx` | Official guidance on what a foundation's statute must regulate |
| `zakon-o-nvo-39-11-37-17.me.txt` | The Law on Non-Governmental Organisations, consolidated text as published by paragraf.me (current on 31.3.2021 according to the source), a working copy for reference |

The templates were downloaded on 2026-12-24 from CRNVO (crnvo.me/usluge, files dated April 2025),
the same source as the association's pack. The numbers match the association's set: there is no 01
(the five-step instructions are the same for both forms) and no 06 (CRNVO publishes no separate
guidance on a foundation's founding act).

The forms themselves are built into the console's pack by `scripts/legal/foundation.js`
(required by `scripts/legal/build-pack.js`): the decision, the application, the statute and the
minutes as bilingual templates with blanks, the Montenegrin being the templates' own text and the
English our translation. The statute is compared with the original paragraph by paragraph on every
build. Form 04a, the statute with the founder's special rights, is **our draft, not a CRNVO
template**: the lawyer reviews it before it is signed.

Rules from `CLAUDE.md` apply: no fabricated names, numbers, addresses, fees or legal text. Every
fact the founder must supply is a blank in a form; every point to confirm with the Ministry or the
lawyer is marked **CHECK** in the guide and logged in `docs/PLACEHOLDERS.md`.
