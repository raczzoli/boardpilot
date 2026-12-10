# BoardPilot

Aplicație desktop locală pentru reparații electronice: boardview, schemă PDF,
căutare de piese și neturi, conexiuni și măsurători. Windows x64 este platforma
verificată. Motorul și interfața sunt portabile; macOS/Linux necesită build și QA
pe platformele respective.

## Pornire

- Installer Windows: [BoardPilot-0.1.10-x64.exe](https://github.com/raczzoli/boardpilot/releases/download/v0.1.10/BoardPilot-0.1.10-x64.exe).
- Arhivă Windows: [BoardPilot-0.1.10-x64.zip](https://github.com/raczzoli/boardpilot/releases/download/v0.1.10/BoardPilot-0.1.10-x64.zip).
- Pentru dezvoltare: Node.js 24 LTS, `npm ci`, `npm run setup:electron`, apoi `npm run desktop`.
- Pentru instalator și arhivă: `npm run package:win`.

Dezarhivează ZIP-ul integral într-un folder și pornește `BoardPilot.exe`;
fișierele extrase trebuie păstrate împreună. Aplicația nu are nevoie de
un cont sau de conexiune la internet. Instalarea dependențelor și prima împachetare
necesită internet. Build-urile locale nu sunt semnate digital.

BoardPilot este noul nume al R89 BoardView, începând cu versiunea 0.1.7.
Identitatea instalării și profilul existent sunt păstrate: setările, notițele,
cheile salvate și asocierile PDF nu necesită transfer manual. Pe Windows,
directorul de date rămâne `%APPDATA%\R89 BoardView`.

Iconița aprobată — B alb pe negru, cu un accent portocaliu — este în
`src/app/brand-mark.svg`. `npm run icons` generează
PNG-ul și ICO-ul cu rezoluții de la 16 la 256 px; împachetarea le regenerează automat.

## Utilizare

1. **Browse files**, **Open boardview or schematic** sau `Ctrl+O` permit selectarea
   unui boardview și a unui PDF împreună, cu `Ctrl`/`Shift`. Poți deschide și un singur
   fișier sau folosi drag & drop. Pentru un set ASC, selectorul desktop completează
   automat fișierele asociate din același folder, fără duplicate.
2. **Link PDF** sau drag & drop pentru a deschide schema alături de placă.
   Bara dintre placă și schemă se redimensionează cu mouse-ul sau cu săgețile.
3. Caută o piesă în panoul din stânga sau selectează un pin. Inspectorul arată
   pinii, neturile și conexiunile; schema caută automat referința sau netul.
4. Click pe o referință recunoscută în PDF pentru a selecta piesa/netul pe placă.
   Dacă există mai multe apariții, folosește lista **Schematic occurrences**.
5. **Library** → **Add folder** pentru biblioteca locală. **Part finder** →
   **Index schematics** pentru a căuta aceeași referință în toate schemele.
6. **Notes & measurements** salvează notițe, tensiune, rezistență și mod diodă
   pentru selecția curentă. **Export notes** creează o copie portabilă JSON.

Implicit este afișată doar fața selectată (**Show only this side**). Tasta `G`
comută afișarea feței opuse, iar alegerea se salvează.

**Both sides** afișează simultan cele două fețe. **Common nets** găsește neturile
comune între două sau mai multe componente. Inspectorul unui net poate urmări
conexiunile prin componente serie; traseul identificat poate fi evidențiat pe placă.
Există zoom/pan/rotire/oglindire, minimap, măsurarea distanțelor, grupuri colorate,
izolare, tabele, export CSV/JSON, capturi și rapoarte HTML imprimabile.

Aplicația pornește cu zona de boardview pe toată lățimea. Deschiderea unei plăci
nu deschide automat PDF-ul salvat anterior. Trage și schema peste fereastră sau
folosește **Link PDF** pentru split; **Board + schematic** redeschide explicit
schema asociată. Poți selecta sau trage ambele fișiere simultan, ori PDF-ul înaintea
plăcii. Asocierea unei scheme alese din selector se păstrează după repornire.

La click pe un pad sau via apar automat linii continue, fine și translucide către
punctele de pe același net, inclusiv de pe cealaltă față. Grosimea rămâne constantă
la zoom. Pentru **GND**, punctele conexe sunt doar colorate, fără linii.
**Layers & display → Connections on pad click** dezactivează liniile automate;
`Esc` anulează selecția. Liniile indică conectivitatea, nu traseul fizic de cupru.

Pinii se selectează pe întreaga suprafață a padului, cu o toleranță de 4 pixeli
în exterior, constantă la zoom. Sunt incluse colțurile padurilor rotite; la pini
apropiați, selecția urmărește padul de sub cursor sau cel mai apropiat contur.

Selecția unei piese accentuează conturul și eticheta, păstrând culorile pinilor.
Chenarele au margini compacte calculate din paduri și rotația lor; geometria
originală rămâne în model. Via-urile obișnuite apar treptat la zoom și sunt
translucide. Via-ul selectat rămâne vizibil; selecția GND nu mărește toate via-urile.

Scurtături uzuale: `Ctrl+O` deschidere, `Ctrl+F` căutare pe placă, `M` măsurare,
`Esc` închidere dialog/anulare selecție. Lista completă este în **Help & shortcuts**.

PDF-ul se derulează continuu, cu paginile una sub alta. Fiecare pagină își păstrează
orientarea din fișier, inclusiv în documente cu pagini landscape și portrait.
Numărul paginii urmărește zona vizibilă; poți sări direct la o pagină sau la o
apariție găsită. Rotația manuală se adaugă peste orientarea originală și se resetează
la deschiderea altui PDF. Paginile se randează la nevoie, cu un cache limitat.

## Date locale și confidențialitate

Schemele și boardview-urile sunt citite, fără modificarea fișierelor originale.
Setările sunt locale. Asocierea cu PDF-ul, notițele, biblioteca și indexul de text
se păstrează în SQLite în directorul Electron `userData` al aplicației. Nu există
telemetrie sau încărcare de fișiere. Procesul de afișare este izolat și accesul la
fișiere trece prin operații desktop restrânse.

Identitatea unei plăci folosește SHA-256 al conținutului; redenumirea unui fișier
individual nu pierde notițele. Importul notițelor pentru altă placă este respins.
Exportă notițele înainte de mutarea pe alt calculator. Un PDF mutat trebuie asociat
din nou. Pentru backup complet, copiază directorul `userData` cu aplicația închisă.

## Compatibilitate și starea livrării

Acesta este un produs funcțional în validare, versiunea 0.1.10. **Nu este încă o
declarație de paritate completă cu FlexBV Pro sau de certificare pentru producție.**
Rezultatele și limitele concrete sunt în [docs/VALIDATION.md](docs/VALIDATION.md).
Reperul convenit este **FlexBV Pro 5**. Matricea importatoarelor originale este [FORMAT_MATRIX.md](FORMAT_MATRIX.md);
extensiile suplimentare sunt documentate în fișierul de validare.

Fișierele ASUS FZ și XZZ PCB care folosesc cheile publicate se deschid automat.
Pentru alte chei FZ/XZZ și pentru CAE, cheia se introduce în **Settings → Decryption keys**;
o cheie introdusă manual are prioritate. PDF-urile protejate cer parola în aplicație.
O schemă din bibliotecă deblocată manual intră apoi în indexul local de text;
parola nu este salvată în baza de date.
PDF-urile scanate fără strat de text se pot vizualiza, dar navigarea automată
necesită un strat OCR. Extensia unui fișier nu garantează suportul variantei sale.

## Verificare

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run test:desktop
npm run test:corpus -- "C:\r89-repairs\schematics\laptop"
$env:R89_CORPUS = 'C:\r89-repairs\schematics\laptop'
npm run test:desktop
```

Testele fără `R89_CORPUS` folosesc numai fixture-urile publice licențiate.
Biblioteca privată, rapoartele locale și cheile sunt excluse prin `.gitignore`.

## Proveniență și licențe

Motorul pornește din BoardLoupe (MIT); importatoarele suplimentare selectate provin
din TRACE Boardviewer (MIT). Shell-ul desktop, SQLite, biblioteca, integrarea PDF
și spațiul de reparație sunt dezvoltate în acest proiect. FlexBV este reper
funcțional; nu este o dependență de cod.

Vezi [docs/UPSTREAM.md](docs/UPSTREAM.md), [LICENSE](LICENSE) și
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Nu sunt incluse scheme private,
executabile proprietare de referință sau chei de decriptare ale producătorilor.
