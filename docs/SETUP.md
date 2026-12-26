# Put LifeSync online

## 1. Database
Create a PostgreSQL database (Neon has a free plan) and copy its connection string.
If it ends in `?sslmode=require&channel_binding=require`, replace that whole ending with `?ssl=require`.

## 2. AI key
Create a Gemini API key at https://aistudio.google.com/apikey.

## 3. Backend
On Render: New > Blueprint > choose this repository. Enter `DATABASE_URL`, `GEMINI_API_KEY`
and `ADMIN_EMAIL` (your login email). Copy the service URL when it is live.

## 4. App
In this repository on GitHub:
1. Settings > Secrets and variables > Actions > Variables: add `API_URL` = the service URL.
2. Settings > Pages > Source: GitHub Actions.
3. Merge to `main`, or run the "Deploy app" workflow.

Download page: https://hanzala-12.github.io/lifsync-ai-assistant/download.html

## Good to know
- A free server sleeps when idle. The first request takes about a minute, and scheduled
  reminders and bill checks do not run while it sleeps.
- Everyone who signs up uses your server and your AI key.
- Optional: Gmail (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`),
  Outlook (`MICROSOFT_*`), web push (`VAPID_*`).

## AI limits

Anyone who signs up uses your AI key, so each user gets 20 AI requests a day and the whole server 200 (UTC days). Change `AI_DAILY_LIMIT_PER_USER` and `AI_DAILY_LIMIT_TOTAL` on Render; 0 removes a limit. The `ADMIN_EMAIL` account is not limited.

## Keeping the server awake

`.github/workflows/keepalive.yml` pings the backend every 10 minutes once `API_URL` is set and the workflow is on `main`. GitHub can run it late, and it switches scheduled workflows off after 60 days without repository activity. A paid Render plan avoids both problems. Android reminders already scheduled on the phone do not depend on the server.
