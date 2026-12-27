# Shop App: Database Design

Database: **Cloud Firestore** (with offline persistence on every device).
Companion document: `shop-app-prd.md`.

This document defines:
1. The data structure (collections and fields)
2. The rules that keep data correct when devices are offline or several devices edit at the same time
3. How conflicts are detected, resolved, and shown to the owner

---

## 1. Core Principles

1. **Client-generated IDs.** Every record gets a UUID on the device that creates it. The ID is the document ID. Re-sending the same write never creates a duplicate.
2. **Append-only where money or stock is involved.** Ledger entries, stock movements, payments, and activity logs are added, never edited or deleted. A correction is a new entry.
3. **Changes, not totals.** Stock and balances change by **increments** (`+5`, `-2`), never by "read, calculate, write back". Two devices can both add to the same number and both changes survive.
4. **Balances are derived from the ledger.** The stored `balance` field is a cached copy, updated in the same batch as the ledger entry. A nightly check recalculates it from the ledger and logs any difference.
5. **One-way states.** A bill goes `active` → `cancelled` and never back. A rental goes `open` → `closed` and never back.
6. **Nothing is silently lost.** If the server rejects a change that was made offline, the change moves to the owner's **Needs Attention** list with the reason. It is never dropped without a trace.
7. **Business rules that cannot be safely merged are flagged for a human, not guessed.**

---

## 2. Identifiers and Common Fields

| Item | Rule |
|---|---|
| Document IDs | UUID v4 created on the device (for example `7f3c…`) |
| Bill ID | UUID. Bill **number** (`no`) is separate: see Section 4.1 |
| Rental bill ID | Deterministic: `rent_{rentalId}` (see Section 4.4) |
| Shop ID | Random UUID created at shop setup |
| `createdAt` | Server timestamp (`serverTimestamp()`) |
| `createdBy` | Google account email of the creator |
| `deviceId` | Random ID stored on the device, included on every write |
| `clientTime` | Device time when the action happened (used for display of "when it was done offline") |
| `updatedAt`, `updatedBy` | Set on any later edit |
| `active` | `true`/`false`. Used instead of deleting records |

**Money:** stored as numbers with 2 decimals. The app rounds before saving.
**Dates:** `date` fields are the business date chosen by the user (`YYYY-MM-DD`). `createdAt` is the true record time.
**Languages:** names and notes are stored exactly as typed. Labels are never stored.

---

## 3. Collections

All business data lives under one shop, so one owner's data is isolated from others.

```
users/{uid}
  email, name, shopIds: [shopId], createdAt

shops/{shopId}
  name, address, city, phone1, phone2, language
  ownerUid, createdAt, schemaVersion: 1

  members/{uid}
    email, role: "owner" | "staff", addedAt, addedBy, active

  meta/billCounter
    next: number                       next free bill number (not used directly; see Section 4.1)

  meta/billBlocks/{deviceId}
    from, to, reservedAt, usedUpTo     bill-number range given to a device

  items/{itemId}
    name, unit, sellPrice, costPrice, qty, lowLevel, notes, active, updatedAt, updatedBy

  stockMovements/{movementId}
    itemId, change, type: "purchase" | "sale" | "cancel" | "adjust" | "opening",
    refId, reason, date, deviceId, createdBy, createdAt

  customers/{customerId}
    name, phone, address, notes, active, balance (cached), mergedInto?, updatedAt, updatedBy
    ledger/{entryId}
      kind: "bill" | "payment" | "adjust", amount, billId?, mode?, notes, date, createdBy, createdAt

  suppliers/{supplierId}
    name, phone, address, notes, active, balance (cached), updatedAt, updatedBy
    ledger/{entryId}
      kind: "purchase" | "payment", amount, purchaseId?, mode?, notes, date, createdBy, createdAt

  purchases/{purchaseId}
    supplierId, supplierName, itemId, itemName, unit, qty, costPerUnit, total,
    paidNow, paidMode, notes, date, status: "active" | "cancelled", createdBy, createdAt

  bills/{billId}
    no, type: "sale" | "rent", customerId, customerName, customerPhone,
    date, lines: [ { itemId?, name, unit, qty, rate, cost, amount } ],
    subtotal, discount, total, cash, upi, udhar,
    notes, status: "active" | "cancelled", cancelReason, cancelledBy, cancelledAt,
    rentalId?, createdBy, createdAt, deviceId

  machines/{machineId}
    name, ratePerHour, notes, active, maintenance: "ok" | "in_repair", updatedAt, updatedBy

  rentals/{rentalId}
    machineId, machineName, customerId, customerName, customerPhone,
    rate, startAt, meterStart, notes,
    status: "open" | "closed" | "conflict",
    endAt?, meterEnd?, hours?, total?, billId?,
    createdBy, createdAt, deviceId

  expenses/{expenseId}
    date, typeId, amount, notes, active, updatedAt, updatedBy, createdBy, createdAt

  expenseTypes/{typeId}
    name, active, updatedAt, updatedBy

  attention/{itemId}                   items that need owner review (Section 6)
    kind, message, recordPath, payload, status: "open" | "resolved", createdAt, resolvedAt?, resolvedBy?

  activityLog/{logId}                  create only, never updated or deleted
    action, recordPath, summary, before?, after?, userEmail, deviceId, clientTime, createdAt
```

**Why `typeId` for expenses:** an expense refers to its type by ID, not by name. Renaming a type changes one document, and every expense shows the new name with no mass update. This removes a common source of conflicts.

---

## 4. How Each Business Rule Stays Correct

### 4.1 Bill numbers across devices

- A device **reserves a block** of 50 numbers with a Firestore **transaction** on `meta/billCounter`. The transaction reads `next`, sets `next = next + 50`, and writes the block `[from, to]` to `meta/billBlocks/{deviceId}`.
- Because the transaction runs online and is atomic, two devices can never receive overlapping blocks.
- Offline, the device uses numbers from its own block only. Two devices cannot produce the same number.
- Numbers not used from a block (lost device, cancelled bills) stay as **gaps**. Reports list gaps as "unused" so the accountant can see them.
- If a device runs out of numbers while offline, it saves the bill with a temporary number `T-{deviceId}-{n}`, and the owner is asked to reconnect. The temporary bill is listed in Needs Attention until it is given a permanent number.

### 4.2 Stock when two devices sell offline

- Each sale writes `stockMovements` entries with `change: -qty` and updates `items/{id}.qty` with `increment(-qty)` in the same batch.
- Both sales are recorded. The quantity converges to the correct value.
- If the result is below zero, the item is flagged `stockAlert: true`. The owner sees "Sold more than stock on hand, please check" on the dashboard. The sale is **not** blocked after the fact, because the customer already has the goods.
- While **online**, the app checks stock before saving a bill and blocks a sale that would go below zero, with a clear message.

### 4.3 Customer balances

- Each bill with udhar writes a `ledger` entry (`kind: "bill"`) and increments `customers/{id}.balance` by the udhar amount, in one batch.
- Each payment writes a `ledger` entry (`kind: "payment"`) and decrements `balance`.
- Adding two entries from two devices produces the correct total, because both increments apply.
- The **ledger is the source of truth**. The nightly reconciliation (Section 7) recalculates each balance from its ledger and writes a `attention` item if it differs.

### 4.4 Ending a rental (the most important overlap case)

Both "End rental" taps (for example, the same rental ended on two phones while offline) must not create two bills.

- The rental bill's ID is **deterministic**: `rent_{rentalId}`.
- The rental-close batch does three things:
  1. Updates the rental to `status: "closed"` with `endAt`, `meterEnd`, `hours`, `total`, `billId`.
  2. Creates the bill `rent_{rentalId}`.
  3. Increments the customer's balance by the udhar amount, adds a ledger entry, and sets the machine free.
- The security rule allows creating a bill only if it does not already exist (`create` only, no overwrite).
- **Second phone:** its batch is rejected because the bill already exists and the rental is already closed. The app moves the action to **Needs Attention**: "Rental for {machine} with {customer} was already ended on another phone. Your end time was {time}. Review." The owner can keep the first bill, or cancel it and use the second.

### 4.5 Machine double booking

- A machine's availability is **derived** from open rentals, not from a stored flag alone. The machine's `maintenance` field (`ok` or `in_repair`) is the only stored status.
- Two devices can start two open rentals for the same machine while offline.
- On sync, a Cloud Function or the client check finds **two open rentals for the same machine**. The later one (by `createdAt`) gets `status: "conflict"` and an `attention` item: "{machine} was rented to two customers. Choose which rental stays." Both customers are shown.
- The owner picks one. The other is cancelled with a reason and no bill is made, or the owner sets a different machine on it.

### 4.6 Cancelling a bill

- Cancel is a one-way change. The rule allows an update only when the current `status` is `active` and the new value is `cancelled`, with `cancelReason` filled in.
- Two devices cancelling the same bill both succeed (the second is a harmless no-op on the server, and the activity log records both attempts).
- Cancelling reverses the stock (`stockMovements` type `cancel`, `increment(+qty)`) and reverses the udhar ledger entry (a new `adjust` entry, never a deletion).
- A cancelled bill cannot be edited, and cannot be cancelled again.

### 4.7 Editing an existing record on two devices

- **Simple fields** (item name, price, phone, notes, machine rate): last write wins. The write stores `updatedAt`, and the activity log keeps `before` and `after`, so nothing is lost. If the two devices changed the same field within 10 minutes, the second one is also added to Needs Attention so the owner can check the final value.
- **Quantities and balances:** never edited directly. Always changed with increments (Sections 4.2 and 4.3).
- **Bills:** only cancelled, never edited. To correct a bill, cancel it and create a new one.

### 4.8 Duplicate customers

- Two phones can add the same customer while offline. On sync, if two active customers have the same 10-digit phone, both are flagged in Needs Attention with the message: "Possible duplicate: {name}. Merge?"
- **Merge** is an owner action. It moves all ledger entries from the duplicate to the main customer (as new `ledger` entries with a note, and the duplicate's ledger is kept), sets the duplicate's `mergedInto` field, and sets it `active: false`. Bills keep their original customer name.

### 4.9 Expense type rename

- Expenses use `typeId`. Renaming only updates `expenseTypes/{id}.name`. No conflicts are possible on expenses.
- Removing a type sets `active: false`. Expenses of an inactive type still show the type name.

### 4.10 Purchases and supplier payments

- Every purchase and payment is a new record with its own UUID, so retries never duplicate them.
- Purchases increment stock (with a `purchase` movement) and increment the supplier's `balance` in the same batch.
- The purchase's `costPrice` update on the item is last-write-wins. The most recent purchase by `date` (then `createdAt`) wins, which the app recalculates on sync.

### 4.11 Retries and duplicate sends

- The Firestore SDK retries queued writes. Because every record has a fixed ID, a retry overwrites the same document with the same data (idempotent).
- Ledger, movement, and payment entries are created with `set` using their own UUID, never with auto-generated IDs. A retried write cannot double-count.
- The app never calls `add()` on a collection that holds money or stock.

---

## 5. Transactions and Batches

| Situation | Method | Why |
|---|---|---|
| Bill number block | **Transaction** (online only) | Must be atomic across devices. The app waits for the network before reserving. |
| Save a bill | **Batch** | Bill, stock movements, stock increments, customer ledger, and balance change together or not at all |
| Cancel a bill | **Batch** | Same as above, plus status change |
| Record purchase / payment | **Batch** | Multi-document, must stay consistent |
| Start / end rental | **Batch** | Machine state, rental, bill, ledger together |
| Edit a simple field | **Single write** | No cross-document consistency needed |
| Reconciliation | Cloud Function (Admin SDK) | Reads everything, writes corrections and attention items |

**Offline rule:** Transactions are **not** used offline. Batches are used, because they queue on the device and sync later. The only online-only action is the bill-number block, and the app prompts the owner to connect when a block is needed.

**Rejected batches:** If the server rejects a batch made offline, the local change is removed on that device and the original action is saved to `attention` with its payload, so the owner can retry it after correcting it.

---

## 6. Needs Attention

Every situation that needs a human decision creates an `attention` item. It appears on the Home screen with a count.

| Kind | Created when | Owner's choices |
|---|---|---|
| `stock_negative` | Stock goes below zero after an offline sale | Acknowledge; adjust stock with a reason |
| `rental_double_booked` | Two open rentals on one machine | Keep one; cancel the other |
| `rental_already_closed` | A second device tries to end a rental already ended | Keep first bill; or cancel and redo |
| `bill_rejected` | Server rejected an offline bill (for example, a rule failed) | Edit and resave as a new bill; or discard with reason |
| `temp_bill_number` | Bill saved with a temporary number | Automatic on reconnect; owner confirms |
| `duplicate_customer` | Same phone on two active customers | Merge or keep both |
| `balance_mismatch` | Reconciliation found a balance different from its ledger | Accept corrected value (logged) |
| `concurrent_edit` | Same simple field edited on two devices within 10 minutes | Keep one value |

Resolved items stay in `attention` with `status: "resolved"` for history.

---

## 7. Reconciliation (Integrity Check)

A Cloud Function runs nightly and on demand. It:

1. Recalculates every customer and supplier `balance` from its ledger. If a difference is found, it writes `attention` (`balance_mismatch`) and logs the old and new values. It does **not** silently change the balance.
2. Recalculates each item's quantity from `opening` + all `stockMovements`. Differences go to `attention`.
3. Finds rentals with status `open` for machines that also have another `open` rental, and marks them `conflict`.
4. Finds bill numbers in the reserved blocks that are unused and records them as gaps in `meta/billBlocks`.
5. Checks that every bill total equals its lines minus discount and that cash + UPI + udhar equals total.

The owner sees the result on the Home screen: "All checks passed" or "3 things need attention".

---

## 8. Reads, Listeners, and Reports

- Screens use **real-time listeners** (`onSnapshot`) on the collections they show. Data is kept in the local cache.
- **Lists are paginated** (50 per page) with the newest first. Ledgers and history use cursors (`startAfter`).
- **Reports** are computed on the device from the cached data for the selected date range. They always show a note when local changes are still waiting to sync.
- The sync status uses the pending-write metadata (`hasPendingWrites`) to count unsynced changes.
- Customer and supplier balances shown on screen come from the cached `balance` field. The reports recalculate totals from the ledger, so the two can be compared.

---

## 9. Indexes

Create these composite indexes (Firebase will also suggest them during development):

| Collection | Fields | Used by |
|---|---|---|
| `bills` | `status` ASC, `date` DESC | Bills history |
| `bills` | `type` ASC, `date` DESC | Rental income |
| `bills` | `customerId` ASC, `date` DESC | Customer account |
| `stockMovements` | `itemId` ASC, `date` DESC | Stock movement history |
| `ledger` (collection group) | `customerId` ASC, `date` DESC | Customer statements |
| `purchases` | `supplierId` ASC, `date` DESC | Supplier history |
| `purchases` | `itemId` ASC, `date` DESC | Purchase by item |
| `expenses` | `typeId` ASC, `date` DESC | Expense report by type |
| `expenses` | `date` DESC | Expense list |
| `rentals` | `machineId` ASC, `status` ASC | Double-booking check |
| `activityLog` | `userEmail` ASC, `createdAt` DESC | Activity log filter |
| `attention` | `status` ASC, `createdAt` DESC | Needs Attention list |

---

## 10. Security Rules Summary

Full rules are written during development. Core requirements:

- **Access:** Read and write only when the signed-in user is in `shops/{shopId}/members`.
- **Create only:** `activityLog`, `stockMovements`, ledger entries, payments, bills, purchases. Update and delete are denied for these.
- **Bills:** Create allowed. Update allowed only from `active` to `cancelled`, with `cancelReason`. Delete denied. Rental bills must use the ID `rent_{rentalId}` and can only be created once.
- **Rentals:** `open` → `closed` or `open` → `conflict` only. Closing must write `billId` equal to `rent_{id}`.
- **Items and customers:** `active` can be set to false but the record cannot be deleted.
- **Field checks:** Amounts are numbers and not negative. Bill total equals the sum of line amounts minus discount. Cash + UPI ≤ total. Udhar = total − cash − UPI. Status values are from the allowed list. Required fields present. `cancelReason` required on cancel.
- **Increments:** Stock and balance updates must be increments that match the movement or ledger amount in the same batch (rules check the difference).
- **App Check** is enforced on all Firestore access.

---

## 11. Backup and Recovery

- **Backup file:** Settings exports all collections to JSON. The file includes a schema version and export time.
- **Restore (Deferred):** When built, restore writes records using their original IDs, so a restore is idempotent.
- **Lost device:** Changes not yet synced on the lost device are lost. The app shows the pending count on the Home screen, so the owner knows to sync before handing in a phone.
- **Accidental deletion:** No deletes exist in the app. Recovery is a Cloud Functions export (nightly backup) for 30 days.

---

## 12. Testing the Overlap Rules

Each rule in Section 4 must have an automated test. Minimum set:

1. Two devices sell the same item offline; quantity is correct after both sync.
2. Two devices add udhar to the same customer offline; balance equals the sum of both.
3. Same rental ended on two devices; one bill exists; the second device shows Needs Attention.
4. Two rentals started on the same machine offline; one is marked conflict.
5. Same bill cancelled twice; stock is reversed once; activity log has both attempts.
6. Bill number blocks never overlap across three devices reserving at the same time.
7. Retried batch (network drops after send) creates no duplicate ledger entries.
8. Expense type renamed on one device while an expense is added on another; the expense shows the new name.
9. Duplicate customer phone flagged; merge keeps all ledger entries.
10. Reconciliation finds a deliberately wrong balance and creates an attention item.

---

## 13. Honest Limits

- No system can merge offline edits with perfect business meaning. This design guarantees that **money and stock are never lost or double-counted**, and that **anything needing a judgement goes to the owner**.
- Devices must have correct clocks. The app uses server time for ordering and shows the device time as "done at".
- Gaps in bill numbers can happen when a device is lost with unused numbers. They are reported, not hidden.
- The reconciliation runs nightly, so a balance mismatch may be found up to a day after it happens.
