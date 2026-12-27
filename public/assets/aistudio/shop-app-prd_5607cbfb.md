# Shop App: Product Requirements Document (PRD)

**Version:** 1.0
**Status:** Ready for development
**Companion document:** `database.md` (data structure and conflict rules)
**Replaces:** `shop-app-spec.md` and `shop-app-plan-v2.md`

---

## 1. Summary

A billing, stock, rental, and accounts app for a shop that sells construction and farm-supply goods (sand, gravel, bricks, roof sheets, seeds, fertilisers) and rents out machines (JCB, tractor, and others). The owner uses it on a phone and tablet to make bills, track stock and money owed in both directions, record purchases and expenses, rent out machines, and view reports. It works fully with or without internet, and data stays correct when several devices are used at once.

---

## 2. Problem

- Bills are handwritten, and udhar (credit) is tracked in notebooks, so the owner doesn't know what customers owe at any moment.
- Stock is not tracked. The owner finds out a product is out only when a customer asks for it.
- Purchase costs are not recorded, so the owner doesn't know the real profit on each item.
- Machine rentals are tracked by memory and phone calls. Hours and meter readings are often wrong or disputed.
- Expenses are not categorised, and reports take days to prepare at year end.
- Shop internet is sometimes weak or missing, so a cloud-only app would stop the shop.

---

## 3. Goals and Non-Goals

### 3.1 Goals
1. Billing takes under 1 minute per bill on a phone, with or without internet.
2. Stock, customer dues, and supplier dues are always visible and correct.
3. Every rupee and every stock unit is traceable to a record.
4. Rentals are timed and billed without arithmetic by the owner.
5. Monthly and yearly reports are available in one tap.
6. The owner, who is not comfortable with technology, can use the app after a 15-minute demonstration.
7. The app works in English, Marathi, and Hindi.

### 3.2 Non-Goals (version 1)
- GST and tax invoices
- Staff accounts and roles (data is ready for them)
- Automatic WhatsApp sending
- Online shop or customer-facing app
- Payroll
- Bank integration
- Multiple shops per owner
- Barcode scanning

---

## 4. Users

| User | Description | Main needs |
|---|---|---|
| **Owner** (primary) | Runs the shop, older, uses phone and tablet, not technical | Fast billing, clear big buttons, correct dues and reports, simple language |
| **Accountant** (later, read-only) | Prepares accounts | Reports and CSV exports, history |
| **Staff** (later) | Counter and rental staff | Create bills and rentals, record payments; no price or settings changes |

---

## 5. Key Concepts (Plain Words)

- **Udhar:** Money a customer owes after buying on credit.
- **Cash / UPI / Udhar:** How a bill is paid. Together they always equal the total.
- **Customer account:** Everything a customer bought, paid, and owes.
- **Supplier account:** Everything bought from a supplier and what the shop still owes them.
- **Rental:** A machine given to a customer for a time. It is billed by hours.
- **Needs Attention:** A list of things the app could not decide by itself, for the owner to check.

---

## 6. Features by Module

Priority: **P0** = required for launch, **P1** = launch if time allows, **P2** = later.

### 6.1 Sign-in and Setup (P0)
- Sign in with Google. The first account to sign in becomes the owner.
- Setup asks for shop name, address, city, phone numbers, language, and starting bill number (default 1201).
- Only Google accounts added by the owner can access shop data.
- Sign-out warns if changes are waiting to sync.
- **Acceptance:** A new owner can finish setup in under 5 minutes. An account not added by the owner sees no data.

### 6.2 Home (P0)
- Sync status: "All saved and synced" / "N changes waiting" / "Syncing".
- Large buttons: New Bill, Rent a Machine, Record Payment, Add Expense, Buy Stock.
- Today's summary: sales, cash and UPI received, udhar given, rental income, expenses.
- Needs Attention count, with a link to the list.
- Low-stock and out-of-stock alerts.
- **Acceptance:** Every number on Home can be traced to a record in one tap.

### 6.3 Stock and Prices (P0)
- Add an item: name, unit (cft, ton, truck load, kg, piece, bag, other), sell price, low-stock level, opening quantity, notes.
- Edit name, price, low level, and notes.
- Stock adjustment with a required reason (for example, "counted, found 3 extra").
- Stock is shown with its value at cost and at selling price.
- Items are deactivated, not deleted.
- **Acceptance:** Every change in quantity appears in the item's movement history with a reason.

### 6.4 Billing (P0)
- Choose customer, or Walk-in (cash only).
- Add items with quantity (decimals allowed), price (defaults to the sell price, editable), and a discount.
- Payment split: cash, UPI, and udhar. Udhar is calculated automatically. Cash and UPI cannot exceed the total. Udhar needs a named customer.
- Notes on the bill.
- Live preview in the Marathi bill layout.
- Save: stock reduces, customer account updates, bill number is assigned.
- After saving: Print or Save as PDF, Send on WhatsApp, Done.
- **Acceptance:** A bill with 3 items and a split payment saves in under 1 minute on a mid-range phone. Stock and customer balance update correctly.

### 6.5 Cancel a Bill (P0)
- Owner cancels with a reason. Stock returns; udhar is reversed.
- The bill stays in history, marked cancelled.
- Cancelled bills cannot be edited or cancelled again.
- **Acceptance:** Cancelling a bill leaves stock, customer balance, and reports exactly as if the bill had never been made, except that the bill remains visible as cancelled.

### 6.6 Customers (P0)
- Add and edit: name, phone (10 digits), address, notes.
- Customer account: balance, full ledger (newest first), record payment (amount, cash or UPI, notes), print statement, send statement on WhatsApp.
- Duplicate phone numbers are flagged for merge (Needs Attention).
- **Acceptance:** Customer balance always equals bills with udhar minus payments received.

### 6.7 Suppliers and Purchases (P0)
- Add and edit supplier: name, phone, address, notes.
- Record a purchase: supplier, item, quantity, cost per unit (total is calculated), amount paid now and how, date, notes.
- Saving a purchase adds to stock and updates the item's cost price.
- Pay a supplier: amount, mode, notes.
- Supplier account: balance owed and full ledger.
- **Acceptance:** Stock and money owed to the supplier both match the purchase and payment records.

### 6.8 Machine Rental (P0)
- Machines: name, rate per hour, notes, repair status.
- Start rental: machine (free only), customer (required), rate (defaults to the machine rate), start date and time, meter reading, notes.
- Rentals out now: each shows one large button, **END THIS RENTAL AND MAKE BILL**.
- End rental: end date and time, meter reading, hours (calculated), total (calculated), cash, UPI, udhar (calculated), notes.
- Two actions at the end: **End and make bill**, and **End, make bill, send on WhatsApp**.
- Machine in repair cannot be rented. Machine on rent cannot be sent to repair.
- **Acceptance:** Hours are calculated to two decimals. Ending a rental makes exactly one bill, even if tapped on two phones.

### 6.9 Expenses (P0)
- Add an expense: date, type, amount, notes.
- Expense types are customisable: add, rename, remove. Renaming updates all expenses. Removing a type that is in use is blocked. Expenses can be edited.
- Default types: Fuel, Labour, Transport, Electricity, Repairs, Supplies, Other.
- Receipt photo: P2.
- **Acceptance:** Renaming a type shows the new name on every past expense without any change to the expenses.

### 6.10 Payments (P0)
- Customer payments recorded from the customer account or the Record Payment button on Home.
- Supplier payments recorded from the supplier account.
- Each payment shows mode (cash or UPI) and notes.

### 6.11 History (P0)
Full definition in Section 7.

### 6.12 Reports (P0 for the first five, P1 for the rest)
Full definition in Section 8.

### 6.13 Needs Attention (P0)
- A list of items the app could not decide: double-booked machines, rentals ended on two phones, duplicate customers, stock below zero, rejected offline changes, and balance mismatches.
- Each item explains what happened in plain words and offers clear choices.
- Resolved items are kept in history.
- **Acceptance:** Nothing is silently dropped. Every conflict described in `database.md` Section 6 appears here.

### 6.14 Settings (P0)
- Language: English, Marathi, Hindi.
- Shop details (printed on bills).
- Bill numbers: view the next number; change the starting number only before the first bill.
- Export backup (JSON file).
- Data status: last sync time, unsynced changes.
- Sign out.

### 6.15 Restore from Backup (P2)
- Restore a backup file into an empty shop.

---

## 7. History

History is a permanent, read-only record of what happened. Nothing in history can be edited or deleted.

| History | Shows | Filters |
|---|---|---|
| **Bills** | Every bill (active and cancelled): number, date, customer, items, total, cash, UPI, udhar | Date range, customer, status, payment type, number |
| **Rentals** | Every rental: machine, customer, start, end, hours, meter readings, amount, payment | Machine, customer, date range |
| **Purchases** | Every purchase: supplier, item, quantity, cost, paid, date | Supplier, item, date range |
| **Payments** | Money received from customers and paid to suppliers: amount, mode, notes | Customer or supplier, mode, date range |
| **Stock movements** | Every stock change: purchase, sale, cancellation, adjustment, with reason and user | Item, type, date range |
| **Activity log** | Every create, edit, cancel, and payment: who (Google email), when (device time and server time), what changed (before and after) | User, action, date range |
| **Needs Attention** | All flagged items, open and resolved | Status, kind |

**Acceptance:** Any figure in any report can be traced in History to the records that make it up.

---

## 8. Reports

All reports work offline. Each report can be filtered by date range (Today, This week, This month, This year, Custom), printed, and exported as CSV. Printed reports show the shop name, the date range, and the time they were printed.

| # | Report | Priority | What it shows |
|---|---|---|---|
| R1 | Daily day book (Roznam) | P0 | Each day's bills, payments in, purchases, rentals, and expenses, with a running cash and UPI total |
| R2 | Sales | P0 | Sales by date, by item, and by customer, with quantity and amount |
| R3 | Collections | P0 | Cash, UPI, and udhar collected; payments received from customers |
| R4 | Customer dues | P0 | Each customer's outstanding balance, sorted by amount, with the oldest unpaid bill date |
| R5 | Supplier dues | P0 | Each supplier we owe, with amount and last payment date |
| R6 | Stock | P0 | Current stock, value at cost and selling price, low and out-of-stock items |
| R7 | Stock movement | P1 | Opening stock, movements, and closing stock per item for a period |
| R8 | Purchases | P1 | Purchases by supplier and by item, with total cost |
| R9 | Rental income | P1 | Income by machine, hours rented, utilisation (rented hours as a share of available hours), outstanding rental udhar |
| R10 | Expenses | P1 | Expenses by type and by month, compared with the previous period |
| R11 | Profit | P1 | Sales minus the cost of items sold, minus expenses, by month |
| R12 | Maintenance | P2 | Machine repairs sent and returned, with dates and notes |
| R13 | Bill number gaps | P2 | Unused bill numbers, for the accountant |

**Report rules**
- Totals match the lists for the same filters, because both use the same records.
- Cancelled bills are excluded from totals and listed separately.
- If local changes are waiting to sync, the report shows "Figures may still change until all changes are synced."

**Acceptance:** Each P0 report produces the same totals as a manual calculation from the underlying records for a test month.

---

## 9. Offline and Multi-Device Behaviour

This is the top requirement. Details are in `database.md`; the summary here is what the owner experiences.

### 9.1 The rules the owner sees
1. **Everything works offline.** Billing, stock, customers, purchases, payments, rentals, expenses, reports, and history.
2. **Nothing waits for the internet.** Each action saves on the phone immediately.
3. **Sync happens automatically** when a connection is back. The status bar shows what is waiting.
4. **Two phones can be used at the same time.** Sales, payments, and purchases from both phones are all kept and totalled correctly.
5. **If two phones disagree in a way the app cannot settle, the owner decides.** The conflict appears in Needs Attention with clear choices.
6. **Nothing is lost.** A change that the server refuses goes to Needs Attention with its details.

### 9.2 Specific cases (required behaviour)

| Situation | What happens |
|---|---|
| Same item sold on two offline phones | Both sales saved; stock is correct; if it goes below zero, the owner is told to check |
| Udhar added on two offline phones for the same customer | Both added; balance is the total of both |
| Same rental ended on two phones | One bill is made. The second phone's attempt goes to Needs Attention with its end time |
| Same machine rented to two customers offline | Both rentals saved; the later one is marked as a conflict for the owner to resolve |
| Same bill cancelled on two phones | Cancelled once; both attempts logged |
| Bill numbers on several offline phones | Each phone uses its own reserved range; no number is used twice |
| Retry after a dropped connection | No duplicates; each record has a fixed ID |
| Expense type renamed on one phone while an expense is added on another | The expense shows the new name |
| Same customer added on two phones | Flagged as a possible duplicate; owner can merge |
| Phone lost with unsynced changes | Those changes are lost; the status bar warns the owner to sync regularly |
| Phone clock wrong | Records are ordered by server time; the device time is shown as "done at" |

### 9.3 Limits we state to the owner
- If a phone is lost before syncing, its unsynced changes are lost.
- Bill-number gaps can appear if a phone is lost with unused numbers in its range. They are reported.
- Balance problems found by the nightly check are reported the next day, not instantly.

---

## 10. Languages

- Supported: **English, Marathi, Hindi**.
- Every label, button, message, report heading, and printed bill follows the chosen language.
- The owner can change the language at any time. Data is not translated.
- Item names, customer names, and notes are stored as typed in any script.
- Numbers are shown with Western digits in all languages.
- Fonts that support Devanagari are used for Marathi and Hindi.

---

## 11. Printed Bill

The bill follows the Marathi layout the client supplied (`bill-template-marathi.html`):
- Shop name in a red bar, tagline, city, "॥ श्री ॥", and phone numbers ("मो.नं.")
- Bill number (नं.) and date (दि.)
- Customer line ("श्रीमान:")
- Table with अ.क्र., विवरण, नग, दर, एकूण; blank rows if fewer than six items
- Total (एकूण रक्कम), discount (सवलत), cash (रोख), UPI (यूपीआय), udhar (उधार)
- Note (टीप)
- Footer: "धन्यवाद.....!" and "करिता: <shop name> <city>"

Labels in English and Hindi follow the same layout (see v1 spec, Section 7).

Print works on A4 and on 80mm thermal printers.

---

## 12. Usability Requirements (For the Older Owner)

- Body text at least 18px. Buttons at least 56px tall. Primary action at the bottom of each screen.
- Plain words. "Udhar" is explained once on first use. Avoid words like "ledger", "sync", or "increment" in the interface.
- Destructive actions (cancel bill, deactivate item, remove expense type) ask for confirmation in plain words stating the effect.
- Errors say what happened and what to do next. No error codes shown.
- Works with large system text sizes.
- A short built-in guide on first use for each main screen (three steps or fewer).

---

## 13. Security and Privacy

- **Sign-in:** Google only. No passwords stored by the app.
- **Access:** Only accounts in the shop's member list can read or write data.
- **Permissions:** Enforced by database rules, not only by the interface.
- **Immutable records:** Activity log, stock movements, ledger entries, and payments can be added but never edited or deleted. Bills can be cancelled but not deleted.
- **Validation:** Totals, payment splits, and amounts are checked by the database rules.
- **Abuse protection:** App Check is enforced, so only the app can use the database.
- **Personal data:** Customer and supplier phone numbers and addresses are stored only for business use. The owner is responsible for consent and for compliance with India's Digital Personal Data Protection Act; a lawyer should confirm the requirements before launch.
- **Backups:** Stored privately; only the backup process can read them.
- **Shared devices:** Sign-out removes local data after confirming nothing is waiting to sync.

---

## 14. Performance

- Lists load from the local cache in under 1 second on a mid-range Android phone.
- Lists are paginated at 50 records.
- A bill saves in under 1 second on the device.
- Reports for one year of data (roughly 5,000 bills) produce results in under 5 seconds on a mid-range phone.
- The app starts in under 3 seconds once installed, with no network.

---

## 15. Platform and Delivery

- **Client:** Web app (React, Vite, TypeScript, Tailwind), installable to the home screen on Android and iOS as a PWA.
- **Offline:** Service worker caches the app; Firestore caches data.
- **Backend:** Firebase Authentication (Google), Cloud Firestore, App Check, and Cloud Functions for nightly checks and backups.
- **Hosting:** Vercel, deployed from GitHub.
- **Browsers:** Current Chrome and Safari on Android and iOS, and desktop Chrome and Edge.

---

## 16. Build Phases and Milestones

| Phase | Weeks | Contents | Exit criteria |
|---|---|---|---|
| 1. Foundation | 1 | Project setup, languages, PWA shell, Google sign-in, Firestore offline cache, Setup, Settings, Vercel deploy | Owner can sign in offline after first online sign-in and see the setup screen |
| 2. Sales | 2–3 | Items, stock movements, customers, billing, cancel, bill print, WhatsApp, bills history | Bill saves offline and syncs without duplicates |
| 3. Purchases, rentals, expenses | 4–5 | Suppliers, purchases, payments, machines, rentals, expense types | Two-phone rental and purchase tests pass |
| 4. Reports, history, background | 6–7 | All P0 and P1 reports, history screens, activity log, Needs Attention, Cloud Functions for checks and backups | Report totals match records; nightly check works |
| 5. Hardening | 8 | Rules tests, offline test suite, two-phone tests, App Check, performance tuning, owner training | All acceptance tests pass; owner completes a day of work with no help |

---

## 17. Acceptance Test Summary

Full test list is in `database.md` (Section 12) and below.

**Sign-in and setup:** Google sign-in on phone and tablet; an unlisted account sees no data.

**Offline:** Cold offline start; a full offline day of mixed activity; two phones selling the same last item; reconnect with no duplicates; flaky network without loss.

**Money and stock:** Cash, UPI, and udhar splits; customer and supplier balances; cancellation reverses everything; stock movements reconcile to stock.

**Rentals:** Start and end with one bill; double booking flagged; repair status respected.

**Reports and history:** P0 totals match records; cancelled bills excluded; history filters work; activity log records every action.

**Security:** Activity log cannot be edited or deleted; bills cannot be deleted; invalid totals rejected by the rules.

**Languages and usability:** All screens and bills in English, Marathi, and Hindi; a first-time owner can make a bill within 10 minutes of a demo.

---

## 18. Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Google sign-in fails in iPhone home-screen app | Owner cannot sign in | Use redirect sign-in; test on real iPhone early (Phase 1) |
| Offline data cleared by browser on iPhone | Loss of unsynced data | Encourage home-screen install; show sync status; nightly backup |
| Owner finds the app too complex | Not adopted | Large buttons, plain words, live demo at each phase, guided first use |
| Offline conflicts confuse the owner | Mistrust | Needs Attention with plain choices; never silent changes |
| Reports slow with many years of data | Poor experience | Pagination, cached totals, date filters |
| Vercel Hobby plan used for a commercial app | Terms breach | Use Vercel Pro |
| Personal data rules not followed | Legal risk | Lawyer review before launch; consent note on customer form |
| Firebase cost rises with usage | Unexpected bill | Monitor usage; set budget alerts; keep reads paginated |
| Bill numbers jump when phones are lost | Accounting question | Report gaps; explain to accountant |

---

## 19. Open Questions

These don't block Phase 1, but the answers are needed before Phase 2.

1. Should the bill print on thermal (80mm) printers, A4, or both? Which printer model does the shop have?
2. Does the owner want an automatic WhatsApp message for udhar reminders (needs the paid WhatsApp Business API)?
3. Which items and units does the shop sell at launch? (Needed to set up the item list.)
4. Should customer statements show only unpaid bills or the full history?
5. Are there any fixed daily or monthly reports the accountant needs in a specific format?

---

## 20. Glossary

- **Batch:** A set of database changes that save together or not at all.
- **Cache (local):** Data kept on the phone, so the app works offline.
- **PWA:** A web app that can be installed on the home screen and open offline.
- **Ledger:** The list of entries that shows how a customer's or supplier's balance was built up.
- **Movement:** A single change to stock, with a reason.
- **App Check:** A check that only the official app can use the database.
