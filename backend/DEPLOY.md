# Deploy BuxinBlox

The website, public code and 3D models stay on GitHub Pages. Accounts, students, progress, admin data and paid project files live in Neon. Render is only for payments, webhooks and missed-payment checks.

## Neon

1. Create or open the Neon project. Use Postgres 18 or earlier.
2. Enable Managed Better Auth. Turn on email and password sign-in. Turn on password reset.
3. Add trusted domains, with `https://` and no trailing slash:
   - the GitHub Pages origin, for example `https://YOUR-NAME.github.io`
   - `http://localhost:8016` if you test on that port. `localhost` ports are already allowed. `127.0.0.1` is not the same as `localhost`.
4. Enable the Data API. Check **Use Neon Auth**. Leave **Grant public schema access** unchecked, so the migration grants stay narrow.
5. In the SQL editor, run `backend/migrations/001_init.sql`, then `backend/migrations/002_neon.sql`.
6. If the Data API was enabled after that SQL, run the GRANT section of `002_neon.sql` again, then click **Refresh schema cache**.
7. Set Data API CORS allowed origins to the GitHub Pages origin and the local test origin.
8. Copy the Auth URL and the Data API URL. Paste them into `js/account/config.js` as `NEON_AUTH_URL` and `NEON_DATA_API_URL`. These URLs are public. Never paste `DATABASE_URL`.
9. On your computer, set `DATABASE_URL` only in the terminal, then run:
   - `python backend/seed_paid.py`
   - `python backend/migrate_accounts.py` if you are moving the backed-up accounts
10. Give each moved email user the matching line from `backup/20261231-131815/move-codes.txt`. They open **Moved account**, choose a new password, and enter that code. Old password hashes are not copied into Neon Auth.
11. Make the platform owner, in the SQL editor only:

```sql
INSERT INTO users (id, role, email, auth_user_id, display_name)
SELECT 'owner', 'platform_admin', email, id, email
FROM neon_auth."user"
WHERE email = 'YOUR-OWNER-EMAIL';
```

Sign up that email on the site first. Do not set this role from the website.

Students still sign in with school code, name and student ID. Neon Auth cannot do that. The Data API calls a rate-limited database function, stores only a hash of the student session, and keeps student rows behind Row-Level Security. New student IDs are 12 random characters. Existing 8-character IDs keep working until a school admin resets them.

Safari may block the Neon Auth cookie because GitHub Pages and Neon are different sites. If a Safari user is signed out straight after sign-in, the free fix that does not sleep is a custom domain in front of the site, with Neon Auth proxied on that same domain. Do not put a signing secret in the website.

## Render

1. Root directory: `backend`.
2. Build: `pip install -r requirements.txt`
3. Start: `gunicorn app:app`
4. Set `DATABASE_URL`, `NEON_AUTH_URL`, payment keys, `FRONTEND_URL` and `FRONTEND_ORIGINS`. `NEON_AUTH_URL` is the public Auth URL, not a secret.
5. Keep `ENABLE_LIVE_PAYMENTS` off until you are ready for real charges.
6. Webhooks:
   - Modem Pay: `https://YOUR-RENDER-HOST/api/webhooks/modem`
   - PayPal: `https://YOUR-RENDER-HOST/api/webhooks/paypal`

The site pings `/health` when it opens and does not wait. Pay shows **Preparing payment** and retries while Render wakes. The pay page also asks Render to check payments that were missed.

## GitHub Pages

Publish the `buxinblox` folder, not `backend/content` and not `backup`. Paid project source is stored in Neon and is returned only when the plan is active.

## Still needed from you

- Neon Auth URL and Data API URL
- GitHub Pages address
- Render address, if it is not `https://buxinblox-api.onrender.com`
- GMD prices
- Payment and webhook secrets, only on Render
