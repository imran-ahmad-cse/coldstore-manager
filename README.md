# Smart ColdStore Management ERP

Staff-only ERP for a potato cold storage in India: farmers, seasons, arrivals & weighment, chamber/stack stock, withdrawals with gate pass,
farmer ledgers & payments, expenses, temperature & maintenance, reports, receipts (A5 / thermal / PDF / QR), backups, English + हिंदी,
mobile-first. **Farmers never log in** - only authorised staff do.

Stack: Node.js, Express, MongoDB/Mongoose, EJS, Bootstrap 5, vanilla JS, Chart.js, PDFKit, qrcode, Multer, express-validator, Jest + Supertest.

---
## 1. Install on macOS (VS Code)

```bash
# one-time tools (Homebrew: https://brew.sh)
brew install node                                   # Node 18+ (20/22 LTS recommended)
brew tap mongodb/brew && brew install mongodb-community
brew services start mongodb-community               # local MongoDB on 127.0.0.1:27017
# (alternative: free MongoDB Atlas cluster - paste its connection string into .env)

cd smart-coldstore-erp
npm install
cp .env.example .env
```
Edit `.env`:
```
MONGODB_URI=mongodb://127.0.0.1:27017/smart_coldstore
SESSION_SECRET=<paste the output of:  node -e "console.log(require('crypto').randomBytes(48).toString('hex'))">
```
Then:
```bash
npm run seed       # creates settings, FIRST OWNER (you type the username + password), example season, sample chambers/stacks
npm run dev        # http://localhost:3000
```
Optional: `npm run seed:demo` (adds clearly marked **[DEMO DATA]** farmers & transactions), `npm run fonts` (Hindi PDF font, see 5), `npm test`, `npm start`.

### First owner account (no default password exists)
`npm run seed` asks for full name, username and a password (hidden, min 8 chars with letters + numbers). Nothing is hard-coded.
Non-interactive alternative: set `SEED_OWNER_USERNAME` and `SEED_OWNER_PASSWORD` in the environment for that one command, then remove them.
Locked out? `npm run reset-password -- <username>`.

### MongoDB and transactions
Stock and payment operations use MongoDB transactions **when the server supports them** (Atlas, or a local replica set). On a plain local
`mongod` the app detects this automatically and runs without transactions (a per-farmer lock document still serialises concurrent stock changes only inside transactions,
so for multi-user production use Atlas or a single-node replica set: `mongod --replSet rs0` then `rs.initiate()` and use `?replicaSet=rs0` in the URI).

---
## 2. What is included
* **Staff & roles**: Owner, Manager, Accountant, Operator, Gate Operator; per-user permission overrides; bcrypt; sessions with idle timeout; login rate-limit; login history; owner password reset (temporary password, forced change); audit log.
* **Farmers**: unique IDs, duplicate warning, photo (camera), search/filter, profile with stock/arrivals/deposits/withdrawals/payments by season, statement, CSV/PDF export.
* **Seasons**: dates, storage/handling/loading and custom per-bag charges, activate/close, season-wise farmer report. Transactions never mix seasons.
* **Arrivals**: auto receipt no., gross/tare/net, edit with before/after audit, receipts.
* **Chamber layout (like a seat-layout screen)**: every chamber is a card of stack tiles in rows (A1, A2 ... B1 ...). Tiles are colour-coded (green empty, blue in use, orange nearly full, red full, grey blocked) and show **the farmer whose potatoes are in that stack**. Switch **2D / 3D** (3D = CSS isometric columns whose height shows how full each stack is, with rotate/tilt sliders). Tap a stack to see every farmer and bag count, deposit more, edit or block it. Search a farmer's name/ID/village to highlight where their potatoes are. "Add stacks" creates a whole grid at once.
* **Rent & extra charges set by admin**: per-season rent per bori, handling, loading, plus any number of named extra charges (per bag or fixed, automatic or optional). At deposit time the Owner/Manager (permission *Change rent / add custom charges*) can override the rent for that farmer and add one-off charges; everyone sees a live charge preview. All lines go to the farmer ledger.
* **Dark / light theme**: sun/moon button in the top bar (also on the login page); remembered per user.
* **Deposits & stock**: chambers, stacks, capacities, append-only stock ledger, capacity enforcement, void with reversal, charges auto-posted from season rates.
* **Withdrawals**: shows available stock per stack, blocks over-withdrawal, configurable dues rule (approval / warn / off) with Owner/Manager override + reason, gate pass + gate release screen, void before release.
* **Accounts**: append-only charge ledger, payments (Cash/UPI/Bank/…, configurable), refunds, adjustments/waivers, voids, running-balance ledger, duplicate-submit protection.
* **Expenses**, **Temperature** (abnormal highlighting + chart) and **Maintenance**.
* **18 reports** with filters (date, farmer, season, chamber, type), HTML / CSV / PDF / print.
* **Documents** (7): farmer registration, arrival, deposit, withdrawal, gate pass, payment, ledger statement - A5 or 80 mm thermal, English or Hindi, QR to `/verify/<token>` (shows only document facts + masked name).
* **Backup/restore** (owner): one-file gzip backup of all collections **and uploaded files**, verified after writing, pruning, download, restore with typed confirmation and automatic safety backup.
* **Security**: helmet + CSP, CSRF tokens, NoSQL-injection sanitising, validation, output escaping, upload type + magic-byte checks, private uploads (login required), secure cookies (`COOKIE_SECURE=true` behind HTTPS).

## 3. Project structure
```
config/ controllers/ middleware/ models/ routes/ services/ utils/ validators/ locales/{en,hi}.json
views/{layouts→partials, auth, dashboard, farmers, seasons, arrivals, deposits, withdrawals, stock, accounts, payments, expenses, reports, staff, settings, temperature, backup, audit, verify, errors}
public/{css,js,images,fonts,uploads}  scripts/ (seed, fonts, reset-password, checks)  tests/  docs/  backups/
```
Business rules live in `services/operations.js` (single place that changes stock/money), `stock.js`, `accounting.js`.

## 4. Business rules worth knowing
* Available bags = deposited − withdrawn, computed from the append-only `StockTransaction` ledger; never negative (checked inside the transaction).
* Charges are **only** created from the season's configured rates at deposit time. `npm run seed` sets rates to **0** - set real rates in *Seasons* first. Changing rates never alters old charges.
* Balance = charges (incl. adjustments/reversals) − payments + refunds. Nothing financial is deleted: records are voided with a reason and audited.
* Dates are IST. Money is rounded to 2 decimals.

## 5. Hindi PDF receipts
The screens are fully Hindi/English. PDF Hindi needs a Devanagari font file: run `npm run fonts` (downloads Noto Sans Devanagari, OFL) or save
`NotoSansDevanagari-Regular.ttf` (+ optional `-Bold.ttf`) in `public/fonts/`. Without it, PDFs are produced in English automatically (Settings shows a notice).

## 6. Testing
* `npm run check` - dependency-free: syntax of every JS/EJS file + English/Hindi key parity (**this was run before delivery**).
* `npm test` - Jest: unit tests (dates, CSV, i18n, permissions, form helper, PDF engine) and an end-to-end workflow suite on an in-memory MongoDB **replica set** (downloads a MongoDB binary on first run): login/roles/CSRF, farmer duplicates, arrival, duplicate submit, deposit+charges, capacity, withdrawal rules and dues override, void, payments, ledger, PDFs, QR verification, reports/CSV, Hindi switch, staff rules.
* Responsive: follow `docs/RESPONSIVE_CHECKLIST.md` at 320/375/390/430/768/1024/1366/1920 px.

## 7. Known limitations (honest list)
* This package was written and statically checked in an environment **without network access or MongoDB**, so `npm install`, `npm test` and a live run of the app have **not** been executed by the author. Expect to fix small issues on first run; run `npm test` first - it exercises every module.
* Manual responsive testing at the listed widths still has to be done by you (checklist provided).
* Hindi PDF needs the font download above; complex-script shaping depends on PDFKit/fontkit.
* Thermal receipts are PDFs sized for 80 mm paper; direct ESC/POS printing is not included.
* Bootstrap, icons, Chart.js and Google Fonts load from CDNs (internet needed in the browser). Vendor them into `public/` for fully offline use and adjust the CSP in `app.js`.
* No GST invoicing, SMS/WhatsApp, or hardware temperature sensors (manual entry only).
* Restore replaces all data (not a merge) and is not itself transactional - hence the automatic safety backup.
