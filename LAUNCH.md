# Launch Checklist — empiremanagementservices.com.au

Hosting: Vercel · Database: Neon (PostgreSQL, Sydney) · Email: Resend

Code status: `npm run lint`, `npx tsc --noEmit` and `npm run build` pass. Database migrations are applied.
Already prepared in the repo: Sydney region + `www` → apex redirect (`vercel.json`), sitemap/robots/SEO and the
link-preview image all read the website address from one place (`lib/site.ts`).

**The website** lives at `empiremanagementservices.com.au` only (the address customers already know, and the one on your LinkedIn page and
in Google). `empirecleaning.com.au` is **not** used for the website and is not added to Vercel. It is used for email
(`admin@`, and the domain set up in Resend). Both domains are managed in the same Microsoft 365 DNS.

The website address lives in one setting: `NEXT_PUBLIC_SITE_URL`. If it ever changes, change that variable
(and `NEXTAUTH_URL`, and the redirect hosts in `vercel.json`).

## 1. Admin password

Done: checked on 9 Nov 2026, the admin account no longer uses the default seed password, and on 9 Nov 2026 its
sign-in email was changed from the public contact address to a private one. That email is kept in your local `.env`
file as `ADMIN_LOGIN_EMAIL` (never in the code or on the website). To change the password later (PowerShell, from the
project folder):

```powershell
$env:NEW_ADMIN_PASSWORD = "choose-a-long-unique-password"; npm run admin:set-password
```

### Rotate the database password (do this before launch, ~3 minutes)

The Neon connection string, including its password, was pasted into the development chat, so anyone who can read
that chat history has database access. It was never committed to the repository (checked on 9 Nov 2026: `.env` is
git-ignored and no commit contains a real connection string). Replace the password so the old one stops working:

1. console.neon.tech → your project → **Branches** → your branch → **Roles** → the role in your connection string →
   **Reset password**. Copy the new connection string straight from Neon.
2. Paste it into your local `.env` as `DATABASE_URL` (replace the old line).
3. Put the same value in Vercel → **Settings → Environment Variables → `DATABASE_URL`** (Production), then
   **Redeploy**. (The project already exists at empire-management-services-website.vercel.app. If you ever
   recreate it, use the new value in the Vercel section below.)
4. Check: `npx prisma migrate status` (from the project folder) says the schema is up to date, and the live site's
   contact page still loads. Do **not** paste the new connection string into any chat.

## 2. Vercel project (~5 minutes)

1. vercel.com → **Add New → Project** → import `u3181999/Empire-Management-Services-Website`. Framework: Next.js (auto).
2. **Environment Variables → Production:**

| Variable | Value |
|---|---|
| `DATABASE_URL` | Neon connection string (from your local `.env`) |
| `NEXTAUTH_SECRET` | A **new** random string: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `NEXTAUTH_URL` | `https://empiremanagementservices.com.au` |
| `NEXT_PUBLIC_SITE_URL` | `https://empiremanagementservices.com.au` |
| `ADMIN_EMAIL` | `admin@empirecleaning.com.au` |
| `RESEND_API_KEY` | From resend.com → API Keys |
| `CRON_SECRET` | A new random string (same command as `NEXTAUTH_SECRET`). Vercel sends it to the daily clean-up job; without it the job refuses to run (safe, but old enquiries are then never deleted) |

   A production deployment now stops with a clear message if `NEXTAUTH_URL`, `AUTH_URL` or `NEXT_PUBLIC_SITE_URL` still
   contains `localhost`, so admin sign-in can never go live pointing at a developer's computer.
3. **Analytics:** Vercel → your project → **Analytics** tab → **Enable**. The code is already in place
   (cookieless; a visitor who presses "Decline" in the cookie banner is not counted). Until it is enabled the
   script URL returns 404, which is harmless.
4. Deploy.

## 3. Domain

1. Vercel → **Settings → Domains → Add Existing**. Add `empiremanagementservices.com.au` and `www.empiremanagementservices.com.au`, connected to **Production**.
   **Untick "Redirect apex domains to www"**: this site does the opposite (www forwards to the main address, set in
   `vercel.json`), and leaving it ticked would make the two redirect to each other forever.
2. In the Microsoft 365 admin centre (Settings → Domains → `empiremanagementservices.com.au` → DNS records), make the two changes Vercel
   shows (values read on 15 Nov 2026; confirm against Vercel's Domains page before sending): **change** the `A` record
   for the bare domain from the old web host (`103.152.248.115`) to `216.198.79.1`, and **change** the existing `www` `CNAME`
   (currently pointing to `empiremanagementservices.com.au`) to `4f47fd9e8d42a136.vercel-dns-017.com`. Change **only** those: the `MX`, `TXT`, Resend and
   `autodiscover`-type records must stay exactly as they are, or staff email stops.
3. `www` redirects to `empiremanagementservices.com.au` automatically; HTTPS is issued by Vercel. Keep the old web hosting active until the
   new site has been checked, so there is something to switch back to.

## 4. Email (Resend) — contact form and bookings depend on this

Your email is on **Microsoft 365** (checked 9 Nov 2026: the MX record points to Outlook, and the root SPF record is
`v=spf1 include:spf.protection.outlook.com -all`). Resend sends through its own `send` subdomain, so **do not change
or delete the existing MX, SPF (the root `TXT` starting `v=spf1`) or `mscid` records, and never add a second SPF record
on the root domain**: that would break your normal staff email. Do these in order:

1. **Mailbox.** In the Microsoft 365 admin centre, confirm `admin@empirecleaning.com.au` is a real mailbox, shared
   mailbox, group or alias that accepts mail from outside the company. Booking, contact and job-application
   notifications arrive there (`ADMIN_EMAIL`). `noreply@` needs no mailbox: replies are redirected to `admin@`.
2. **Resend domain.** resend.com → sign in → **Domains → Add Domain** → `empirecleaning.com.au` (closest region offered).
   Resend then shows about three DNS records (usually an `MX` and a `TXT` on `send`, and a `TXT` on `resend._domainkey`).
3. **DNS.** Your DNS is hosted by **Microsoft 365** (checked 9 Nov 2026: the nameservers are
   `*.bdm.microsoftonline.com`), so add the records there: Microsoft 365 admin centre → **Settings → Domains →**
   `empirecleaning.com.au` **→ DNS records → Add record** (type `MX` or `TXT` as Resend says; for the host name enter
   only the part before `.empirecleaning.com.au`, e.g. `send` or `resend._domainkey`). Copy and paste the values from
   Resend; do not retype. Back in Resend click **Verify**. It can take a few minutes, sometimes a few hours.
   (Vercel's automatic DNS set-up for Resend only works when Vercel hosts your DNS. Moving your DNS to Vercel is not
   recommended: every mail record would have to be recreated by hand, and one mistake stops staff email.)
4. **DMARC and DKIM: nothing to add.** Your administrator confirmed on 16 Nov 2026 that Microsoft DKIM is enabled and that
   DMARC already exists (`v=DMARC1; p=none; rua=mailto:dmarc@empirecleaning.com.au`). **Do not add another `_dmarc` record:**
   a domain may only have one, and a second breaks it. Resend signs with its own separate `resend._domainkey` key, so it does not
   touch Microsoft's DKIM. Mail sent through Resend still passes DMARC because that signature is for `empirecleaning.com.au`.
   Only three records are needed for Resend: `resend._domainkey` (TXT) and `rsend` and `send` (CNAME).
5. **API key.** Resend → **API Keys → Create API Key** → permission **Sending access**, domain
   `empirecleaning.com.au`. Copy it once. It is a password: paste it only into Vercel, never into a chat or email. If
   it is ever exposed, delete it in Resend and create a new one.
6. **Vercel.** Project → **Settings → Environment Variables → Production**: add `RESEND_API_KEY` (the key; tick
   **Sensitive**) and `ADMIN_EMAIL` = `admin@empirecleaning.com.au`. Then **Deployments → ⋯ → Redeploy**, because
   new variables only apply to new deployments.
7. **Test** (section 5 below).

Mail is sent from `noreply@empirecleaning.com.au`. A customer's reply to the booking acknowledgement goes to
`admin@empirecleaning.com.au`, and **Reply** on a booking or contact notification goes to the customer.

If the first test message lands in **Junk**: it is sent from your own domain into your own Microsoft 365 mailbox, so
Microsoft can be cautious until the DKIM record above verifies. Mark it "Not junk", and if it keeps happening add an
allow entry for `noreply@empirecleaning.com.au` (Microsoft 365 → Defender → Policies → Tenant Allow/Block List).

## 5. After deploy — smoke test

- [ ] Home, About, Services, Contact, Blog, Terms, Privacy load over https; `www` redirects to apex
- [ ] Contact form → email arrives at `admin@empirecleaning.com.au`, **and** the message appears in
      `/admin/enquiries` marked "Emailed". If it shows "Email failed — follow up", the message is safe but
      the email setup (step 4) is wrong; fix that before launch
- [ ] Employment application → same two checks (including the right-to-work / clearance answers)
- [ ] Booking (use your own personal email as the customer) → the acknowledgement arrives there, the notification
      arrives at `admin@`, pressing **Reply** on it addresses the customer, and replying to the acknowledgement
      reaches `admin@`
- [ ] Vercel → Project → **Cron Jobs** lists `/api/cron/cleanup` (daily); trigger it once with **Run** and
      confirm it returns `{"ok":true,...}`
- [ ] Vercel → **Analytics** shows your own visit after a minute (not if you pressed Decline)
- [ ] `/admin/login` works with the new password; the dashboard shows your bookings; after signing in the address bar
      shows `https://empiremanagementservices.com.au/admin` (not `localhost`)
- [ ] `/sitemap.xml`, `/robots.txt` load; paste the site into a chat app to see the link preview
- [ ] View-source on a page: the `<link rel="canonical">` shows `https://empiremanagementservices.com.au/...` (this relies on
      `NEXT_PUBLIC_SITE_URL` being set correctly in Vercel)
- [ ] Run Google's [Rich Results Test](https://search.google.com/test/rich-results) on the home page, a service page and a
      blog post: each should detect its items (business, service, article, breadcrumbs) with no errors
- [ ] Sign in once and click through every admin page (Dashboard, Bookings, Enquiries, Blog, Testimonials, and edit one
      of each). Every admin page now double-checks your session, so this proves a signed-in admin is not locked out
- [ ] Submit the sitemap in Google Search Console

## Known limitations

- Social links (footer icons and search-engine data) come from `COMPANY.social` in `lib/constants.ts`, and an icon
  shows only when its address is filled in. Checked 9 Nov 2026: the Facebook address we had says "content isn't
  available", so it is blank until you add the real page address. The LinkedIn page we link to lists the website
  `empiremanagementservices.com.au`, not this site, so confirm it is your company's page (or replace the address).
- The accessibility statement (`/accessibility`) says what has and has not been tested. If you commission an
  independent audit, or fix one of the "known limitations", update it.

- Form spam protection (`lib/form-guard.ts`): honeypot + minimum fill time + a database-backed rate limit
  (5 per hour per connection; 3 for job applications; booking also caps 3 per email address per day). If a
  determined bot gets through, add Cloudflare Turnstile (free; needs a Cloudflare account and two keys).
- Admin login protection (`lib/login-guard.ts`): 5 failed attempts per connection and email, or 20 per connection,
  blocks sign-in from that connection for 15 minutes. The block is per connection, so it cannot be used to lock you
  out from somewhere else. If you lock yourself out, wait 15 minutes. A distributed attack is limited only by bcrypt and
  your password, so use a long unique password and consider adding two-factor sign-in.
- The privacy policy promises enquiries are deleted after 12 months and applications after 6. The stored copies
  are deleted automatically by the daily job, but copies that were **emailed** to the office stay in the
  mailbox until someone deletes them, so set a reminder to clear them on the same schedule.
- Emails that fail to send are logged (Vercel → Logs, search `notification email failed`) and flagged in
  `/admin/enquiries`; bookings log `email failed` too.

## Security settings and admin sign-in

**Settings in Vercel** (Settings → Environment Variables, Production, then redeploy):

| Name | Needed? | What it does |
|---|---|---|
| `CRON_SECRET` | **Required** | A long random value. Without it the daily clean-up refuses to run and nothing is deleted on schedule. |
| `MFA_ENCRYPTION_KEY` | Recommended | A long random value used only to encrypt two-factor secrets. Set it before anyone sets up two-factor sign-in. If unset, `NEXTAUTH_SECRET` is used. To change it later, move the old value to `MFA_ENCRYPTION_KEY_PREVIOUS`. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` | Optional | Both from a Cloudflare Turnstile widget. Switches the form CAPTCHA on. Add Turnstile to the Privacy Policy first. |

**Admin sign-in** needs a password and a code from an authenticator app. The first sign-in after this change goes
straight to the setup page. Keep the recovery codes somewhere safe. Sessions last at most 12 hours, and changing the
password signs everyone out. Lost phone and no recovery codes: run `npm run admin:reset-mfa` on a computer that has
the database settings.
