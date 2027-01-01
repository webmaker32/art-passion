# Operations

## Back up
Install PostgreSQL client tools (pg_dump/psql) compatible with the Neon server version and put their `bin` directory on PATH. On Windows, restart PowerShell after updating PATH.

The backup command does not read `.env.local`. Supply the direct, non-pooled Neon connection URL through the shell environment without echoing it or entering it in command history:

```powershell
$connection = Read-Host "Direct Neon connection URL" -AsSecureString
$env:DIRECT_URL = [System.Net.NetworkCredential]::new("", $connection).Password
pnpm db:backup
$env:DIRECT_URL = $null
$connection = $null
```

`DIRECT_URL` takes precedence over `DATABASE_URL`. Both are existing database connection settings; no new credential is required. The timestamped plain SQL dump is saved under `backups/`. Missing pg_dump, invalid configuration, dump failure, or timeout causes refusal with no connection details. Files ending `.partial.sql` are incomplete and must not be restored. No backup runs automatically.

Dumps contain customer data. Restrict folder permissions (including Windows ACLs), encrypt off-device copies, and never commit, upload publicly, or paste dump contents into support messages. Git ignores `backups/` and all `*.sql` files.

## Restore into a fresh Neon branch
1. In Neon Console, create an isolated recovery branch. For a full SQL restore, use an empty database on that branch so existing data is not overwritten. Never point the restore at the live database.
2. Retrieve that database's direct connection URL. Confirm the branch and database names in the console before proceeding.
3. Set `PGDATABASE` using the same secure prompt pattern as above, replacing `$env:DIRECT_URL` with `$env:PGDATABASE`.
4. Run `psql --no-password --set=ON_ERROR_STOP=on --single-transaction --file="backups/SELECTED-COMPLETE-DUMP.sql"`. The connection is inherited through `PGDATABASE`, never a command-line argument. Clear `$env:PGDATABASE = $null` afterward.
5. Verify table counts and sample orders privately on the recovery branch. Test with the application only after configuring it explicitly for that branch. Do not switch production automatically.

For point-in-time recovery, open **Neon Console → project → Branches → select branch → Restore**. Available history depends on the project's restore window/plan; confirm retention in the console. Prefer restoring to a recovery branch and verifying before any production change.

## Automatic clean-up
Once a day, between 3 and 4 am Pakistan time, Vercel calls `/api/cron/cleanup` (`vercel.json`). It finds these records, as the privacy policy promises:
- delivered, cancelled and refunded orders 6 months after the order date, with their items, history and email records;
- accepted and completed custom requests 6 months after they were sent, unless the "needed by" date is still ahead, and all other requests after 12 months; photos go too.

An order, or an accepted or completed request, is kept for at least 30 days after its last change in admin, so send any refund within that time. Orders that are not finished are never deleted, so mark old orders as delivered or cancelled. An accepted request is deleted even if the work is not finished, unless its "needed by" date is still ahead. At most 50 orders and 20 requests go per run. The rules are in `lib/data-retention.ts`; change them together with the policy text.

It has two settings in Vercel (Production only). Redeploy after changing either:
- `CRON_SECRET` lets it run in **show-only** mode: it lists the order and request numbers the next run would delete (at most 50 orders and 20 requests; later runs can delete others), and deletes nothing.
- `CLEANUP_DELETE` set to exactly `on` makes it delete them **permanently**. Remove it to go back to show-only.

Vercel's log only says that it ran. To see the list, run this in PowerShell and paste the secret when asked. Once `CLEANUP_DELETE` is `on`, the same command deletes:

```powershell
Invoke-RestMethod https://art-passion.vercel.app/api/cron/cleanup -Headers @{ Authorization = "Bearer " + [Net.NetworkCredential]::new("", (Read-Host "CRON_SECRET" -AsSecureString)).Password } | ConvertTo-Json
```

Before switching deleting on, save any sales records you need for accounts and tax: deleted orders also leave the admin totals. Emails in Gmail and Neon backup branches are not touched; delete old ones by hand.

## Weekly owner checklist
- Run a backup and confirm a new complete `.sql` file exists.
- Copy that backup to encrypted off-device storage and check the previous copy still opens.
- Review the admin orders page for orders that have been pending payment for too long.
- Confirm the storefront, admin sign-in and image upload work.
- Run `pnpm uploads:reconcile` (a dry run) to list custom request photos in Cloudinary that no request points at. If the list looks right, run `pnpm uploads:reconcile --apply` to delete them. It only reads `art-passion/custom-requests` and only touches photos older than 24 hours. Never use `--apply` with a test database if the live shop uses the same Cloudinary account: live photos would look unused and be deleted.
- New custom request photos are private: only the signed-in admin can open them. Photos sent before that change can still be opened by anyone who has their address. `pnpm uploads:lock-old` counts them and changes nothing; `pnpm uploads:lock-old --apply` makes them private. Deploy the new code first, run it with the live database, and only with the owner's OK. If it stops part way, run it again. Afterwards check that the photos still open in admin.
- Check the hosting dashboard for failed deployments, server errors and the health route.
- Rotate any credential that might have been exposed, then redeploy.

## Deploy
Deploys go through Vercel from the `master` branch. Migrations are a separate, manual step: Vercel builds never change the database.

1. **Check locally**, one at a time: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`.
2. **Back up** the live database (see above).
3. **Apply new migrations before the new code goes live.** Check each new migration first: one that only adds (a new table, a nullable column, an index) is safe while the current version is still running. The custom requests migration (`20261201000000_add_custom_requests`) only adds one table, one enum and its indexes. The gift wrap migration (`20261202000000_add_gift_wrap`) only adds two columns with defaults. The custom request photos migration (`20261203000000_add_custom_request_images`) only adds one table and its indexes.
   - `20261204000000_add_custom_request_gift_wrap`: only adds two columns to custom requests, `giftWrap` (default false) and an optional `giftNote`.
   - `20261208000000_add_customer_accounts`: only adds the `Customer` and `CustomerPasswordReset` tables, their indexes and keys, and an optional `Order.customerId`. Deleting a customer unlinks their orders, never deletes them.
   - `20261209000000_add_customer_google_login`: only adds the optional `googleSub` (unique) and `emailVerifiedAt` columns to `Customer`, and makes `passwordHash` optional (`DROP NOT NULL` loosens a rule; no data changes).
   - `20261222165842_add_product_customisation`: only adds the `CustomisedCartItem` table, `Product.customisable` (default false) and `Product.customisation`, and an optional `OrderItem.customisation`. Apply it before the new code goes live: the cart, checkout and product pages read these.
   - `20261223120000_add_custom_request_details`: only adds optional columns to `CustomRequest` and the `CustomRequestOption` table with its starter lists. Apply it before the new code goes live: sending and opening custom requests read these.

   - `20261225133210_add_email_log`: only adds the `EmailLog` table and its `EmailStatus` enum. Apply it before the new code goes live: without the table no email is sent, but orders and requests still work.
   - `20261230120000_add_delivery_method_and_courier`: only adds `Order.deliveryMethod` (existing orders become standard), an optional `Order.courier`, and their two enums. Apply it before the new code goes live: checkout and every order page read these.
   - `20270101090000_add_craft_ideas`: only adds the `CraftIdea` and `CraftIdeaProduct` tables and the `CraftIdeaStatus` enum. Apply it before the new code goes live: the admin Craft ideas pages, `/craft-ideas` and the sitemap read these. Deleting a product or an idea removes only the link between them.

   With the live database's direct (non-pooled) URL in `$env:DIRECT_URL` (same secure prompt as above):
   ```powershell
   pnpm prisma migrate status
   pnpm db:deploy
   pnpm prisma migrate status
   $env:DIRECT_URL = $null
   ```
   `migrate status` must say the database schema is up to date. Read any new `prisma/migrations/*/migration.sql` first: if it drops, renames or tightens anything (`DROP`, `RENAME`, `SET NOT NULL`, `DELETE`), plan that release separately.
4. **Deploy** by pushing to the `master` branch (or promoting a checked preview in Vercel).
5. **Check the live site**: `/api/health` returns `{"ok":true}`; the home page, a product page, `/custom-order` and admin sign-in load; place no test orders on the live shop.

`pnpm build` runs `prisma generate` first, because the generated client (`generated/`) is not in git and an install that reuses cached `node_modules` skips `postinstall`. Keep it in the build script.

Vercel builds read the database (catalogue pages are prerendered), so the database must be reachable during the build. A Vercel **production** build stops on purpose if `NEXT_PUBLIC_SITE_URL` is missing, not `https://`, or a local address.

### Vercel environment variables
Required: `DATABASE_URL`, `DIRECT_URL`, `CART_COOKIE_SECRET`, `ORDER_ACCESS_SECRET`, `ADMIN_SESSION_SECRET`, `CUSTOMER_SESSION_SECRET` (each at least 32 characters), `WHATSAPP_NUMBER`, `NEXT_PUBLIC_SITE_URL`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`.

Optional: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` turn on "Continue with Google" for customers; without both the button is hidden. Register `<NEXT_PUBLIC_SITE_URL>/login/google/callback` as the redirect URI in Google Cloud.

Optional: `CRON_SECRET` (at least 32 random characters, Production only) lets the daily clean-up run in show-only mode. `CLEANUP_DELETE` set to exactly `on` makes it delete permanently. See "Automatic clean-up".

Optional: `ADMIN_EMAIL` is the owner's email. A customer logged in with it (verified Google or password account) sees a "Go to admin" link; the link grants no access, /admin still needs the admin login. `ADMIN_PASSWORD` is only for local browser checks; do not set it in Vercel.

Optional: `GOOGLE_SITE_VERIFICATION` is the Google Search Console code ("HTML tag" method). The bare code or Google's whole `<meta ...>` tag both work; anything else is ignored. It is read at build time, so redeploy after setting it.

Optional: `CUSTOMER_SESSION_DAYS` (1 to 400) sets how long a customer login lasts. Not set means 400 days, the longest browsers keep a cookie. A value outside 1 to 400 stops the app at startup. Logging out always ends the login on every device.

Needed before launch (the shop runs without them, but with a gap):
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`: without them, rate limits only count per server instance.
- `GMAIL_USER`, `GMAIL_APP_PASSWORD`: the shop's Gmail address and an app password made for it (Google Account, 2-Step Verification must be on). Without both, no emails are sent. A free Gmail account can send about 500 emails a day. Customer confirmation emails stop at 200 a day (and 5 an hour to one address; exact only with Upstash, otherwise each server counts on its own), so owner emails and reset links still go out; orders and requests are saved either way. `ORDER_NOTIFY_EMAIL` is optional: one plain address for new order and custom request emails; not set means `GMAIL_USER`. Check the setup with `pnpm email:test-owner`, which sends one real test email.
- `EASYPAISA_ACCOUNT_NAME`, `EASYPAISA_NUMBER`: without them, customers are told to message for payment details.
- `CONTACT_EMAIL`, `SHOP_CITY`, `INSTAGRAM_URL`, `FACEBOOK_URL`: shown on the storefront.

Optional: `SHIPPING_FLAT_RATE`, `FREE_SHIPPING_THRESHOLD`, `GIFT_WRAP_FEE` (whole rupees; gift wrapping defaults to 100), `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN` (source map upload at build time). `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` are only for local seeding; do not set them in Vercel.

### Visitor statistics
Vercel Web Analytics and Speed Insights run on shop pages only (never /admin) and set no cookies. Page addresses are cleaned in the browser before they are sent (`lib/analytics-url.ts`): no `?...` part and no order numbers. Both must be turned on in the Vercel project (Analytics tab and Speed Insights tab); until then their scripts return 404 and nothing is collected.

## Roll back
1. In Vercel, open **Deployments**, pick the last good deployment and choose **Promote to Production** (instant rollback). This changes code only.
2. **Leave the database as it is.** The custom requests migration only adds a table, so older code keeps working with it in place. Do not delete new tables to "undo" a migration: that would lose data (for example, custom requests).
3. If data itself is damaged, restore into a recovery branch first (see above) and compare before changing anything live.
4. Rolling back to a version from before the 30-day order link limit also removes that limit until a newer version is deployed again.
