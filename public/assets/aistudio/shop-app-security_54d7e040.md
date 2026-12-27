# Shop App: Security Design

Companion to `shop-app-prd.md` and `database.md`. This document lists the realistic ways someone could get into or misuse the app, and the controls that stop them. Read it before the build starts, and use Section 10 as the launch checklist.

---

## 1. Key Fact: The Frontend Is Public

Anyone who opens the website can read the JavaScript, including the Firebase web config. This is normal for Firebase and is not a secret. **Security comes from three things:**

1. **Firestore Security Rules** on the server. These are the real locks. Every read and write is checked there, whatever the app code does.
2. **Google sign-in** to prove who the user is.
3. **Server-side-only secrets** (admin keys) that never reach the browser.

If the rules are wrong, the app is open, no matter how good the screens look. Most real Firebase breaches come from rules, not from hacking the code.

---

## 2. Threat Model

| Who | What they might try | Likelihood | Impact if successful |
|---|---|---|---|
| Random internet user | Find the site and read or write the database | High | Customer data and money records exposed |
| Someone with a Google account | Sign in and try to join or read another shop | High | Read customers' phone numbers and balances |
| Bots | Flood the database to run up costs | Medium | Unexpected Firebase bill |
| Thief with the owner's phone | Open the app on an unlocked phone | Medium | Full access to shop data |
| Attacker who gets the owner's Google account | Sign in as the owner | Medium | Full control of the shop |
| Dishonest staff (later) | Change prices, delete records, reduce udhar | Medium | Money and stock loss |
| Attacker via malicious text in a field | Inject code via customer names or notes | Low | Script runs in the app |
| Compromised npm package | Malicious code in the build | Low but serious | Steals data from every user |
| Someone who copies a bill's WhatsApp text to the wrong person | Mistyped number sends a bill to a stranger | Medium | Privacy leak to a third party |

---

## 3. Loopholes and Fixes

Each item is a real mistake that is common in Firebase apps built quickly. Each has a fix that must be in the build.

### 3.1 Leaving Firestore in "test mode"
- **Loophole:** Firebase offers a test mode with `allow read, write: if true`, and it expires after 30 days. Many projects are left open after going live, or reset to a permissive rule when a feature breaks.
- **Fix:** Deploy the production rules from day one. Never use `if true`. Keep rules in the repo and deploy with `firebase deploy --only firestore:rules`. Test rules in the emulator before each deploy.

### 3.2 Anyone who signs in gets the owner role
- **Loophole:** A common shortcut is "if no shop exists, create one for the user who signs in." Then any stranger who signs in first can claim a shop, or the app may let a user add themselves to someone else's member list.
- **Fix:**
  - The shop is created **only once**, by the first owner in the setup flow, and its ID is a random UUID.
  - Members are added **only by the owner**. Rules must check `request.auth.uid` against the shop's `ownerUid` before accepting any new member.
  - The member list is the only source of access. `users/{uid}.shopIds` is a convenience list and must **never** grant access by itself.

### 3.3 Trusting the client for totals, stock, and balances
- **Loophole:** The browser calculates totals, udhar, and stock. Someone with the web config can call the database directly and write a bill with a total of ₹1 or a negative quantity, or set a customer balance to zero.
- **Fix:** Rules check every money and stock field:
  - Amounts are numbers, never negative.
  - `total` equals the sum of line amounts minus discount (within ₹0.01).
  - `cash + upi + udhar = total`.
  - Bill lines are valid, quantities positive.
  - Balances and quantities can only change by increments that match a ledger or stock movement in the same batch.
  - Records that hold money cannot be updated or deleted except the defined cancel step.

### 3.4 Editing or deleting history
- **Loophole:** If the activity log, ledger, or bills can be updated or deleted, anyone with access can hide a payment or a cancelled bill.
- **Fix:** Activity log, stock movements, ledger entries, payments, and purchases are **create only**. Bills can change from `active` to `cancelled` only. Delete is blocked on all of them.

### 3.5 Cancelling someone else's bill, or cancelling silently
- **Loophole:** Any member could cancel any bill, or cancel without a reason.
- **Fix:** Cancel requires `cancelReason`, `cancelledBy` equal to the signed-in user, and `cancelledAt` as a server timestamp. The activity log records the cancel with the user's email.

### 3.6 Owner's Google account is compromised
- **Loophole:** The shop is only as safe as the owner's Google account. If someone gets into it, they get everything.
- **Fix:**
  - Owner turns on 2-Step Verification on the Google account (required in the owner guide).
  - Add a **second trusted owner** (for example, a family member or the accountant) so there's a recovery account.
  - Owner can remove a member immediately from Settings. Removed members lose access on their next sync.
  - Monitor the activity log for logins from unusual times or devices (Phase 4 check).

### 3.7 Lost or shared phone with the app open
- **Loophole:** Local data is stored unencrypted on the phone. An unlocked phone gives full access.
- **Fix:**
  - Owner guide: use a screen lock and enable "lock app" if the phone supports it.
  - Sign-out clears local data after checking nothing is waiting to sync.
  - Session timeout: after 7 days offline, or after 30 days without a sign-in, the app asks for Google sign-in again before showing data.
  - Remote sign-out: when online, the app checks membership on each sync. A removed member's local data is wiped on the next sync.
  - Note: data inside the browser cache can't be fully encrypted by the app alone. This is a stated limit, and the screen lock is the main protection.

### 3.8 Bots and cost attacks ("denial of wallet")
- **Loophole:** A bot signs in or calls the database thousands of times, raising the Firebase bill. Rules that deny access still count as reads in some cases.
- **Fix:**
  - **App Check** with reCAPTCHA v3, enforced on Firestore, Auth, and Functions.
  - Rules that deny requests from users not in the member list, so the bot gets nothing to read.
  - Firebase **budget alerts** at 50%, 80%, and 100% of the expected monthly cost.
  - Cloud Functions with rate limits, and a maximum instance count set.
  - Pagination on every list, so a single screen can't pull the whole database.

### 3.9 Injection through names, notes, and fields
- **Loophole:** A customer named `<img src=x onerror=...>` or a note with script tags runs in the app or in printed pages.
- **Fix:**
  - Use React's normal rendering (it escapes text). Never use `dangerouslySetInnerHTML` or `innerHTML` with user text.
  - Printed bills and reports are built with escaped text.
  - Rules limit text fields to a maximum length (for example, 200 characters for names, 1000 for notes) and reject control characters.
  - The WhatsApp message is URL-encoded, so text can't break out of the link.

### 3.10 Wrong number receives a bill
- **Loophole:** The owner types a customer's number wrong, or selects the wrong customer. A bill with prices, names, and balances goes to a stranger.
- **Fix:**
  - Before sending on WhatsApp, the app shows the number and customer name: "Send this bill to Ramesh, 98xxxxxx21?" with Confirm.
  - Phone numbers are validated (10 digits, starts with 6–9 for Indian mobiles).
  - Customer name is shown on the bill, so a wrong customer is visible.

### 3.11 Supply-chain attacks (npm packages and AI-generated code)
- **Loophole:** A malicious or abandoned npm package, or unreviewed code from an AI tool, can contain a backdoor or steal keys.
- **Fix:**
  - Commit the lock file (`package-lock.json`). Install with `npm ci` in builds.
  - Keep dependencies few. Prefer well-known packages.
  - Run `npm audit` before each release, and turn on Dependabot alerts in GitHub.
  - Review all code generated by AI Studio that touches auth, rules, money, or sending data out. Look for `eval`, hard-coded keys, and calls to unknown domains.
  - Use a code scanner (GitHub CodeQL or similar) on the repo.

### 3.12 Secrets in the repo or the browser
- **Loophole:** An admin key, service account file, or Vercel token committed to GitHub or put in the frontend code gives full control of the database.
- **Fix:**
  - Service account keys and admin credentials exist **only** in Cloud Functions or the owner's password manager. Never in the repo or the browser.
  - Add `.env` and key files to `.gitignore`. Enable GitHub secret scanning.
  - Rotate keys if any may have leaked.
  - Firebase web config may be in the frontend, but keep it in environment variables, as planned.

### 3.13 Vercel and deployment exposure
- **Loophole:** Preview deployments may be public. Old deployments may still have old bugs. Anyone with a Vercel login can change environment variables.
- **Fix:**
  - Only the production domain is added to Firebase's authorised domains. Preview domains are not allowed to sign in, or are restricted.
  - Turn on Vercel's deployment protection for preview deployments.
  - Give Vercel access only to the owner's team and the developer. Use two-factor login on Vercel and GitHub.
  - Set security headers (Section 4).

### 3.14 Clickjacking and web attacks
- **Loophole:** The app can be embedded in another site to trick the owner into clicking.
- **Fix:** Security headers (Section 4), including `frame-ancestors 'none'`.

### 3.15 Backups exposed
- **Loophole:** Backup files in a public storage bucket, or a backup file emailed or saved to a shared folder, expose all customer data.
- **Fix:**
  - Storage rules: only the backup function can write and read.
  - The JSON backup downloaded from Settings is marked as sensitive in the owner guide. Store it in a private place, never in a public chat group.
  - Consider encrypting the downloaded backup with a passphrase (Phase 4 option).

### 3.16 Personal data exposure to others
- **Loophole:** Customer phone numbers, addresses, and balances are personal data. Exposure can cause harm and legal liability.
- **Fix:**
  - Collect only the fields the business needs. Make address optional.
  - Reports and CSV exports can be filtered and do not include phone numbers unless the owner chooses.
  - Customer data is shown only to members.
  - Legal duties under India's Digital Personal Data Protection Act (consent, notice, deletion on request) are reviewed by a lawyer before launch.

### 3.17 Insider misuse (staff, later)
- **Loophole:** Staff can change prices, delete records, or reduce udhar.
- **Fix:**
  - Roles in the member list: `owner`, `staff`, `accountant` (read-only).
  - Staff can create bills, rentals, and payments. Staff cannot change prices, members, settings, or cancel bills over a limit (owner approval needed).
  - Every action is in the activity log with the staff member's email.
  - Owner can review unusual activity (large cancels, many discounts, late-night edits) in a weekly summary.

### 3.18 Insecure offline storage of secrets
- **Loophole:** Auth tokens are stored in the browser. Malicious scripts on the same site could read them.
- **Fix:** Firebase keeps tokens in managed storage. The security headers (Section 4) block injected scripts, and Section 3.9 prevents injection. No passwords are ever stored by the app.

---

## 4. Hosting Security Headers (Vercel)

Add a `vercel.json` with these headers. Adjust the Firebase domains if Firebase changes them.

```json
{
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "Strict-Transport-Security", "value": "max-age=63072000; includeSubDomains; preload" },
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "X-Frame-Options", "value": "DENY" },
        { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
        { "key": "Permissions-Policy", "value": "camera=(), microphone=(), geolocation=()" },
        { "key": "Content-Security-Policy", "value": "default-src 'self'; script-src 'self' https://www.gstatic.com https://www.google.com https://www.recaptcha.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://firestore.googleapis.com wss://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; img-src 'self' data:; frame-src https://*.firebaseapp.com https://accounts.google.com https://www.google.com; frame-ancestors 'none'; object-src 'none'; base-uri 'self'" }
      ]
    }
  ]
}
```

Test the CSP in the browser console after deployment. If Firebase or Google sign-in is blocked, add only the domain the console names, and nothing broader.

---

## 5. Firestore Rules: Core Skeleton

This is a starting point for AI Studio and for the developer. It must be tested in the Firebase emulator, and completed for every collection in `database.md`.

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    function signedIn() {
      return request.auth != null && request.auth.token.email_verified == true;
    }

    function member(shopId) {
      let m = get(/databases/$(database)/documents/shops/$(shopId)/members/$(request.auth.uid));
      return signedIn() && m != null && m.data.active == true;
    }

    function owner(shopId) {
      return signedIn() &&
        get(/databases/$(database)/documents/shops/$(shopId)).data.ownerUid == request.auth.uid;
    }

    function textOk(s, max) {
      return s is string && s.size() <= max;
    }

    function money(x) {
      return x is number && x >= 0;
    }

    function billOk(d) {
      return money(d.total) && money(d.cash) && money(d.upi) && money(d.udhar) &&
        (d.cash + d.upi + d.udhar - d.total) < 0.01 &&
        (d.cash + d.upi + d.udhar - d.total) > -0.01 &&
        d.lines.size() > 0 && d.lines.size() <= 100 &&
        textOk(d.customerName, 200) && textOk(d.notes, 1000);
    }

    // Users: only their own profile
    match /users/{uid} {
      allow read, write: if signedIn() && request.auth.uid == uid;
    }

    match /shops/{shopId} {
      // Create a shop only as its own owner
      allow create: if signedIn() && request.resource.data.ownerUid == request.auth.uid;
      allow read: if member(shopId);
      allow update: if owner(shopId) &&
        request.resource.data.ownerUid == resource.data.ownerUid;
      allow delete: if false;

      match /members/{uid} {
        allow read: if member(shopId);
        // The owner adds members; the creator may add only the first owner record for a new shop
        allow create, update: if owner(shopId) ||
          (request.auth.uid == uid && request.resource.data.role == 'owner' &&
           get(/databases/$(database)/documents/shops/$(shopId)).data.ownerUid == uid);
        allow delete: if false;
      }

      match /bills/{billId} {
        allow read: if member(shopId);
        allow create: if member(shopId) && billOk(request.resource.data) &&
          request.resource.data.status == 'active';
        // Only the cancel step is allowed
        allow update: if member(shopId) &&
          resource.data.status == 'active' &&
          request.resource.data.status == 'cancelled' &&
          request.resource.data.cancelReason is string &&
          request.resource.data.cancelReason.size() > 0 &&
          request.resource.data.cancelledBy == request.auth.token.email;
        allow delete: if false;
      }

      match /activityLog/{logId} {
        allow read: if member(shopId);
        allow create: if member(shopId);
        allow update, delete: if false;
      }

      match /stockMovements/{id} {
        allow read: if member(shopId);
        allow create: if member(shopId);
        allow update, delete: if false;
      }

      // Items, customers, suppliers, machines, expenses: may be deactivated, never deleted
      match /items/{id} {
        allow read: if member(shopId);
        allow create, update: if member(shopId) && textOk(request.resource.data.name, 200);
        allow delete: if false;
      }

      // Ledger entries and payments: create only
      match /customers/{cid}/ledger/{eid} {
        allow read: if member(shopId);
        allow create: if member(shopId) && money(request.resource.data.amount);
        allow update, delete: if false;
      }

      // Add similar blocks for suppliers, purchases, machines, rentals, expenses,
      // expenseTypes and attention, following the same pattern: read by members,
      // create or update within the allowed fields, never delete.
    }

    // Anything not matched above is denied by default.
  }
}
```

**Rules to add in full during development:**
- Rental close: the bill ID must equal `rent_{rentalId}`, and that bill must not already exist.
- Stock and balance increments must match the movement or ledger entry in the same batch. Check with `getAfter()` inside the batch.
- Field-level limits on every collection (lengths, allowed values, number ranges).
- Test every rule with the emulator, including attempts that must fail.

---

## 6. Google Sign-In Hardening

- Require `email_verified == true` (already in the skeleton).
- Only members can access data. Adding a Google account to the shop is the owner's job.
- In Firebase Authentication settings: disable unused providers; turn on only Google.
- Authorised domains: the production domain only, plus `localhost` during development.
- Sign-in from the home-screen app on iOS uses redirect, not popups.

---

## 7. Logging and Monitoring

- **Activity log:** Every write creates an entry (Section 3.4).
- **Firebase Authentication:** Review sign-in activity monthly.
- **Google Cloud alerts:** Set alerts for unusual read counts and for billing spikes.
- **Error monitoring:** Use an error tracker (for example, Sentry) with personal data removed before sending. No customer names or phone numbers in error reports.
- **Weekly owner summary (Phase 4):** Cancels, large discounts, edits made late at night, and new members added.

---

## 8. Data Handling Rules

- **Minimise:** Store only what's needed for billing, accounts, and reports.
- **Protect in transit:** HTTPS only (enforced by HSTS and by Vercel).
- **Protect at rest:** Firebase encrypts data at rest. Local device data is not encrypted by the app (see Section 3.7).
- **Retention:** Keep business records for as long as the accounting rules require (confirm with the accountant). Delete personal contact data on the customer's request only after checking legal obligations.
- **No third-party analytics** that receive customer data. If analytics are used, send only anonymous usage events.
- **No customer data in logs, URLs, or WhatsApp links** beyond what the message itself needs.

---

## 9. Incident Response Plan

If a leak or breach is suspected:

1. **Contain:** Remove the affected member from the shop. Rotate the Firebase service keys and any Vercel or GitHub tokens. Disable the affected Google account.
2. **Check:** Review the activity log, Firebase Authentication sign-ins, and Firestore usage for the period.
3. **Fix:** Correct the rule or code that allowed it. Deploy with tests.
4. **Inform:** Tell the owner in plain words what happened, what data may be involved, and what they should do. Inform customers and regulators if the law requires it (confirm with a lawyer).
5. **Record:** Keep a written incident report with dates, steps, and lessons.

Prepare a one-page contact list (developer, lawyer, accountant, Google account recovery steps) and keep a printed copy with the owner.

---

## 10. Pre-Launch Security Checklist

**Accounts and keys**
- [ ] Owner's Google account has 2-Step Verification on.
- [ ] A second trusted owner account is listed for recovery.
- [ ] GitHub, Vercel, and Firebase accounts use two-factor login.
- [ ] No keys, tokens, or service account files in the repo (`git log` and secret scanner checked).
- [ ] Admin keys exist only in Cloud Functions or the password manager.

**Firebase**
- [ ] Production rules deployed; no `if true` anywhere.
- [ ] Every collection in `database.md` has rules, tested in the emulator.
- [ ] Attempts to edit or delete activity logs, ledger entries, stock movements, and bills all fail.
- [ ] Attempts to add oneself to another shop's members fail.
- [ ] Money and stock validation tested (negative amounts, wrong totals, wrong split).
- [ ] App Check enforced on Firestore and Functions.
- [ ] Authorised domains list contains only the production domain (plus localhost for development).
- [ ] Budget alerts set at 50%, 80%, and 100%.
- [ ] Storage rules block public access to backups.

**Vercel and code**
- [ ] `vercel.json` security headers in place; CSP tested in the browser console.
- [ ] Preview deployments protected.
- [ ] `npm audit` run; no high or critical issues open.
- [ ] Lock file committed; Dependabot and secret scanning on.
- [ ] No `dangerouslySetInnerHTML`, `eval`, or `innerHTML` with user text.
- [ ] AI-generated code reviewed for auth, rules, money, and outbound calls.

**Application behaviour**
- [ ] WhatsApp send asks for confirmation with the customer's name and number.
- [ ] Phone numbers validated.
- [ ] Sign-out clears local data after the pending-changes check.
- [ ] Removed members lose access on their next sync.
- [ ] Field length limits enforced.

**Legal and operations**
- [ ] Lawyer has reviewed customer data handling and consent wording.
- [ ] Owner guide includes: screen lock, Google 2-Step Verification, backup file storage, and what to do if the phone is lost.
- [ ] Incident response contacts printed and given to the owner.
- [ ] A test restore of a backup file has been done (once restore is built).

---

## 11. Honest Limits

- No app is perfectly secure. Firebase, Google, and Vercel handle most of the infrastructure risk, but the owner's habits (phone lock, Google password, sharing backups) matter just as much.
- Data cached on a stolen, unlocked phone can be read. Encryption on the device is a limit of the browser platform. The screen lock and the session timeout are the main protection.
- Reviewing AI-generated code and rules is essential. Automated tools catch many issues, but not business-logic mistakes such as a rule that allows a wrong bill total.
- Security needs upkeep. Review the rules, dependencies, and access list every three months.
