# LifeSync on your phone (no server)

On this branch everything is stored on the phone itself. There is no account, database server or hosting to set up.

## Install
- **Android:** install the APK built by GitHub Actions (artifact `lifesync-debug-apk` on the latest CI run of this branch).
- **iPhone:** needs the web build to be published (GitHub Pages, from `main`), then Safari → Share → Add to Home Screen.

## First run
Open **Settings**, paste your own Gemini API key (free from https://aistudio.google.com/apikey) and press **Save and test**.
The key stays on that phone. Never put a key in this repository.

## Good to know
- Uninstalling or clearing app data deletes everything. Use **Settings → Save backup**.
- Text, photos and PDFs you ask the AI to read are sent to Google. Everything else stays on the phone.
- Live bills and fuel prices are read from provider websites by the Android app only; browsers block it.
  These have been tested against sample pages, not the real websites.
- Gmail and Outlook import are not part of the phone version.

The app logic lives in `frontend/local/`. `backend/` is the older server version and is not used by this build.
