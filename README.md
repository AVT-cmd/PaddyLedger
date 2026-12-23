# PaddyLedger

A mobile-friendly paddy buying workspace with company accounts, employee attribution, purchase calculations, payment tracking, analytics and subscription administration.

## Run locally

Install Node.js 24 or later. Open a terminal in `paddy-trader-app` and run:

~~~powershell
npm run dev
~~~

Open http://localhost:3000 (Trader Portal) and create a company account, or http://localhost:3000/admin (Admin Portal) to manage companies and subscriptions. Employees are created and managed from Team members. The default database is `data/app.sqlite`.

For the platform admin, set ADMIN_EMAIL and ADMIN_PASSWORD in the server environment before first startup. The account is created only if the email does not already exist. Use a unique password of at least eight characters and remove the password from the environment after initial provisioning. The admin can sign in through the same login page. Plan prices start at zero until the admin configures them.

## Cloud deployment

The app includes a Dockerfile. Build and run it on a cloud host with a **persistent writable volume** mounted at /app/data. Use a single application instance with this SQLite setup. Configure HTTPS at the hosting provider or reverse proxy and set SECURE_COOKIES=1 when HTTPS is enabled. Keep the database and backups off public file paths. Set secrets through the host's secret manager.

Example container commands

~~~text
docker build -t paddyledger .
docker run -p 3000:3000 -v paddyledger-data:/app/data paddyledger
~~~

These commands run a local container. A cloud host must still be provisioned and connected to a domain for remote access. Configure ADMIN_EMAIL and ADMIN_PASSWORD securely on the host if platform administration is needed.

## Storage and backups

Completed purchases, payments, edits and account changes are saved to the server database immediately. A consistent SQLite backup is created on the first server start of each UTC day and checked hourly. The default backup directory is data/backups. Set BACKUP_DIR to change it, or DISABLE_BACKUP=1 to disable scheduled backups.

Keep an additional encrypted copy in an independent cloud storage location. The included daily backup shares the server's storage unless BACKUP_DIR points to a separate mounted volume. Configure retention and test restoration on the host. To restore, stop the app and use a backup as the database file in a fresh data directory.

## Business rules

- A quintal is 100 kg. Purchase weight is bags × weight per bag + extra kg.
- Default weight per bag is 65 kg and is editable.
- Gross value is quintals × price per quintal.
- Optional market fees are deducted from gross value. Default Daduvai is ₹5 per entered bag, labour is ₹8 per entered bag and cash cutting is 1% of gross value.
- Extra kilograms count toward gross value and cash cutting. They do not count toward the per-bag charges.
- Net payable is gross value less market fees. Multiple payments reduce the outstanding balance.
- Editing a purchase preserves its payment records and records old and new field values with the employee and timestamp. If a correction results in an overpayment, the record is flagged.
- Dashboard periods use the browser's local time. Weekly periods start on Monday. Analytics group payments by the purchase date of the associated purchase.

## Subscriptions

New companies receive a 14-day trial. Owners can request a monthly or yearly plan. Platform admins set plan prices, record subscription payments received and manage expiry and account access. This is a manual subscription workflow. No payment processor is connected, and the app does not transfer money.

## Verification

~~~powershell
node --test test.js
~~~

The test exercises registration, employee login, purchase calculations, idempotency, partial payments, edits, audit records, password recovery and company isolation.

## Before using with real traders

Provision HTTPS, persistent storage, independent backups and monitoring. Review security and privacy requirements, test restoration and configure an actual payment provider if automatic subscription billing is needed. Password reset currently works directly by email for local use; add email verification/SMTP before opening public access. Run a security review and load test before opening public access. SQLite is intended here for a single server instance.
