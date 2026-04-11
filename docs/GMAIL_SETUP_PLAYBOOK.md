# Gmail Connect Playbook (Personal Now, Production Later)

## Goal
Make Gmail connect work in two modes:
1. Personal mode now (only you use it).
2. Public production mode later (friends and other users).

This document explains exactly what is required for each mode and what I need from you now.

---

## Mode A: Personal Use Now (You Only)

This is the fastest path and can be done with no hosting cost.

### What you do in Google Cloud Console
1. Create a Google Cloud project.
2. Enable Gmail API.
3. Configure OAuth Consent Screen.
   - User type: External.
   - Publishing status: Testing.
4. Add scopes:
   - https://www.googleapis.com/auth/gmail.readonly
   - https://www.googleapis.com/auth/userinfo.email
5. Create OAuth Client ID.
   - Application type: Web application.
6. Add Authorized JavaScript origins:
   - http://127.0.0.1:5173
   - http://localhost:5173
7. Add Authorized redirect URIs:
   - http://localhost:8001/api/gmail/callback
   - http://127.0.0.1:8001/api/gmail/callback
8. Add yourself as a Test User in OAuth Consent Screen.

### What must be in backend env
Set these in backend/.env:

- GOOGLE_CLIENT_ID=your_real_client_id_from_google
- GOOGLE_CLIENT_SECRET=your_real_client_secret_from_google
- GOOGLE_REDIRECT_URI=http://localhost:8001/api/gmail/callback
- FRONTEND_URL=http://127.0.0.1:5173

Notes:
- GOOGLE_CLIENT_ID must look like this pattern: something.apps.googleusercontent.com
- Do not use placeholder values.

### Local run sequence
1. Start database.
2. Start backend on port 8001.
3. Start frontend on port 5173.
4. Login.
5. Open Settings.
6. Click Connect Gmail.

### Personal mode success criteria
- You are redirected to Google consent.
- After approval, you return to /settings?gmail_connected=true.
- Gmail status shows connected.
- Sync Last 50 Emails works.

---

## Mode B: Production for Friends (Public Web App)

This mode is for non-technical users who only click Connect Gmail on your website.

### Required architecture
1. Deploy frontend to HTTPS domain (example: https://app.yourdomain.com).
2. Deploy backend to HTTPS domain (example: https://api.yourdomain.com).
3. Use production database.
4. Set production env vars on backend.

### Required Google OAuth setup
1. OAuth client must use production URLs.
2. Authorized JavaScript origins should include your frontend domain.
3. Authorized redirect URI should include your backend callback URL.
4. OAuth Consent Screen must be complete (branding, support email, privacy policy, terms).
5. Move from Testing to Production when ready.

### Important for public Gmail access
Because Gmail scopes are sensitive/restricted, Google may require verification, and in some cases security assessment, before unrestricted public use.

### Practical rollout strategy
1. Start with private beta in Testing mode.
2. Add your friends as Test Users.
3. Validate user flow end-to-end.
4. Prepare compliance items (privacy policy, terms, branding).
5. Apply for verification when you are ready for public scale.

---

## Cost Reality

### Personal mode
- Can be zero cost (local machine, localhost URLs).

### Friends beta mode
- Can be near zero with free hosting tiers (limits apply).

### Full public production mode
- OAuth itself is free, but verification/compliance requirements can create cost and delay depending on scope and Google review requirements.

---

## What I Need From You Right Now (To Make Gmail Connect Work Immediately)

1. Your real GOOGLE_CLIENT_ID.
2. Your real GOOGLE_CLIENT_SECRET.
3. Confirmation that both redirect URIs were added in Google Cloud:
   - http://localhost:8001/api/gmail/callback
   - http://127.0.0.1:8001/api/gmail/callback
4. Confirmation that your Gmail address is added as a Test User.

Once you provide items 1 and 2, I will wire them into backend/.env and verify the connect flow.

---

## Quick Checklist

- [ ] Gmail API enabled
- [ ] OAuth consent screen in Testing
- [ ] Scopes added (gmail.readonly, userinfo.email)
- [ ] OAuth Web client created
- [ ] JS origins added
- [ ] Redirect URIs added
- [ ] Test user added
- [ ] backend/.env has real Google credentials
- [ ] Backend restarted after env update
- [ ] Connect Gmail tested successfully
