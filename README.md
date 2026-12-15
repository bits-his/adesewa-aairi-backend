# ACL & AAIRI Backend (MySQL 8.x + Express)

Shared Express REST API for **Adesewa Concept Ltd (ACL)** (`aclwebsite`) and **AAIRI** (`aiiri-website`), backed by **MySQL 8.x** (`mysql2/promise`).

---

## Requirements

- **Node.js** 20+ (tested on v22.17.1)
- **MySQL** 8.x (InnoDB, `utf8mb4_unicode_ci`)

---

## Local Setup (Laragon / MySQL Workbench / phpMyAdmin)

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Create the database and least-privilege user** (via MySQL Workbench, phpMyAdmin, or Laragon MySQL console):
   ```sql
   CREATE DATABASE IF NOT EXISTS acl_aairi_db
     CHARACTER SET utf8mb4
     COLLATE utf8mb4_unicode_ci;

   CREATE USER IF NOT EXISTS 'acl_aairi_app'@'localhost' IDENTIFIED BY 'change-me';
   GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, INDEX, ALTER
     ON acl_aairi_db.* TO 'acl_aairi_app'@'localhost';
   FLUSH PRIVILEGES;
   ```
   *(Alternatively, import `database/schema.sql` directly in phpMyAdmin or MySQL Workbench.)*

3. **Configure environment variables:**
   Copy `.env.example` to `.env` and fill in your credentials:
   ```env
   PORT=8080
   NODE_ENV=development
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_USER=acl_aairi_app
   DB_PASSWORD=your-password
   DB_NAME=acl_aairi_db
   DB_CONNECTION_LIMIT=10
   DB_SSL=false
   ALLOWED_ORIGINS=http://localhost:5173,http://localhost:5174,http://localhost:5175,https://www.aairi.africa,https://aairi.africa,https://admin.aairi.africa,https://aairiadmin.netlify.app
   ```

4. **Run SQL migrations:**
   ```bash
   npm run db:migrate
   npm run db:status
   ```
   *(Optional, development only)* Seed sample records:
   ```bash
   npm run db:seed
   ```

5. **Start the server:**
   ```bash
   npm run dev
   ```

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm start` | Start production server (`node server.js`) |
| `npm run dev` | Start development server with watch mode |
| `npm run db:migrate` | Apply pending SQL migrations in `database/migrations/` |
| `npm run db:status` | Show applied and pending migrations |
| `npm run db:seed` | Apply `database/seeds/dev_seed.sql` (blocked in `production`) |
| `npm run db:migrate:mongo` | Migrate existing MongoDB records to MySQL (supports `--dry-run`, `--batch-size=100`) |
| `npm run db:verify` | Verify MongoDB vs MySQL counts, references, statuses, and JSON payloads |
| `npm test` | Run unit and HTTP contract tests (`node --test`) |
| `npm run admin:bootstrap` | Create the first super administrator (skipped if any admin user exists) |

---

## API Endpoints (`/api/v1`)

- `GET /api/v1/health` — Application + MySQL readiness. HTTP 200 `{ status: "ready", database: "connected", mail: { configured, verified } }` only when `SELECT 1` succeeds (3s timeout, `Cache-Control: no-store`). SMTP status is informational and never includes credentials. HTTP 503 `DB_UNAVAILABLE` otherwise.
- `POST /api/v1/acl/contact` — ACL contact inquiry (`ACL-INQ-YYYY-XXXXX`)
- `POST /api/v1/acl/aairi-eoi` — ACL AAIRI expression of interest (`ACL-EOI-YYYY-XXXXX`)
- `POST /api/v1/contact` — AAIRI contact enquiry (`ENQ-YYYY-XXXXX`)
- `POST /api/v1/sponsorship` — AAIRI sponsorship enquiry (`SPN-YYYY-XXXXX`)
- `POST /api/v1/investors/interest` — AAIRI investor interest (`INV-YYYY-XXXXX`)
- `POST /api/v1/applications` — AAIRI agribusiness application (`AAIRI-YYYY-XXXXX`)
- `GET /api/v1/applications/:referenceNumber/status?email=...` — Application status lookup
- `POST /api/v1/admin/auth/login` — Administrator login (HttpOnly cookies)
- `GET /api/v1/admin/auth/me` — Current administrator (authenticated)
- `GET /api/v1/admin/dashboard/overview` — Permission-filtered operational totals

---

## MongoDB to MySQL Data Migration

If migrating an existing MongoDB deployment:

1. Take a full MongoDB backup first:
   ```bash
   mongodump --uri="$MONGODB_URI" --out=./mongo-backup
   ```
2. Set `MONGODB_URI` in `.env` and run a dry run:
   ```bash
   npm run db:migrate:mongo -- --dry-run
   ```
3. Pause incoming writes (maintenance window), run the migration, and verify:
   ```bash
   npm run db:migrate:mongo
   npm run db:verify
   ```
4. Keep the MongoDB database and `mongo-backup/` intact as a read-only rollback safety net.

---

## Render + Aiven MySQL

1. Create a **Web Service** from the Backend repo (Node).
2. **Build command:** `npm install`
3. **Start command:** `npm run db:migrate && npm start`
4. Open **Environment** and paste the keys from `.env.render` (local copy; not committed).
5. You can set either `DATABASE_URL` **or** the split `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` fields. Aiven needs `DB_SSL=true`.
6. Do not set `PORT` on Render — the platform provides it.
7. Add your live frontend origins to `ALLOWED_ORIGINS` (public site + admin Netlify URL).
8. After the first deploy, if the Aiven database is empty, set `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD`, then run `npm run admin:bootstrap` from a one-off shell, or SSH/start command once.
9. Staff notification email (Nodemailer, STARTTLS on port 587). Leave SMTP unset and submissions still save; logs report `not_configured`. Set these on Render when the mailbox is ready:

```
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
MAIL_FROM=ibeere@aairi.africa
MAIL_NOTIFY_TO=ibeere@aairi.africa
MAIL_NOTIFY_ENQUIRIES_AAIRI=ibeere@aairi.africa
MAIL_NOTIFY_ENQUIRIES_ACL=ibeere@aairi.africa
MAIL_NOTIFY_APPLICATIONS=ibeere@aairi.africa
MAIL_NOTIFY_PAYMENTS=ibeere@aairi.africa
AAIRI_ADMIN_URL=https://admin.aairi.africa
```

Health check: `GET /api/v1/health`

---

## Production Deployment & Backup / Rollback

- **Managed MySQL:** Provision an external MySQL 8.x instance (e.g., Aiven, DigitalOcean Managed MySQL, AWS RDS, or Railway MySQL) since Node hosts like Render do not include managed MySQL by default.
- **Security:** Use a non-root least-privilege DB user, set `DB_SSL=true`, set `NODE_ENV=production`, and restrict `ALLOWED_ORIGINS` to your production frontend domains.
- **Backups:**
  ```bash
  mysqldump -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" -p --single-transaction --routines --triggers "$DB_NAME" > backup_$(date +%F).sql
  ```
- **Rollback:**
  - If an issue occurs during cutover, point the Node service back to the previous Mongoose release while keeping the MongoDB backup intact.
  - Note that MySQL DDL migrations (`CREATE TABLE`, `ALTER TABLE`) perform implicit commits; restore from your pre-migration `mysqldump` if schema rollback is required.
