# LifeSync: master build prompt

## Role
You are a senior full-stack engineer. Turn this repository (FastAPI + PostgreSQL + React) into an app that works on an Android phone and an iPhone, with the existing Python backend hosted online.

## Target
- **Backend:** the existing FastAPI app, run from `backend/Dockerfile` with PostgreSQL.
- **Web app:** the React frontend built as an installable PWA and published on GitHub Pages at `/lifsync-ai-assistant/`.
- **Android:** an APK (Capacitor wrapper of the same frontend) built by GitHub Actions.
- **iPhone:** the PWA, added to the home screen from Safari.

## Order of work
1. **Make it start.** Fix import errors, undefined names, wrong field names and broken migrations. Start from an empty database.
2. **Fix sign-in across origins.** The frontend and backend are on different domains, so use a bearer token stored on the device and accepted by every protected route. Keep sessions long enough for a phone app.
3. **Phone app.** Manifest, icons, service worker, deep links that survive a reload on GitHub Pages, safe-area padding, camera upload for bills.
4. **Configuration.** Optional integrations (Gmail, Outlook, push, WhatsApp) must not stop the server from starting when their keys are missing. Only the database, the JWT secret and one AI key may be required.
5. **Deploy.** Pages workflow, APK workflow, a one-file backend hosting config and a short setup guide.

## Features to verify
Sign-up and sign-in · upload a photo or PDF and extract items · review, confirm and complete items · reminders and notifications · utility accounts and bill fetch · fuel log · medications · groceries · search · assistant chat · reply drafts · vault · settings · Gmail and Outlook sync.

## Rules
- Test each feature against a running server. Report a feature as working only after seeing it work.
- Say which features need the owner's own keys or accounts, and which depend on outside websites.
- Never commit secrets.
- Keep changes focused. No redesign and no new features.
- Commit to a new branch. Do not merge or publish without the owner's approval.
