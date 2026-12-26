# Master prompt: LifeSync, a private, premium, fast phone app

You are rebuilding LifeSync (bills, reminders, documents, fuel, medicines) for one family in Pakistan on Android phones. It holds private documents. It must feel calm, expensive and instant.

## What the research says
- Premium apps are mostly neutral, with colour kept for meaning. Things 3 is about 95% black, white and grey
  (blakecrosley.com/blog/design-study-things).
- One accent for actions; blue reads as trust in money apps (whixframe.com/blog/best-colors-for-apps, gummble.com/blog/best-finance-app-designs).
- Colour roles, not raw colours: surfaces, one primary, containers, error (developer.android.com/design/ui/mobile/guides/styles/color).
- Feeling expensive comes from typography, space and economical motion, not decoration (1000logos.net, "What makes an app feel expensive").
- Sensitive apps: biometric check, a sensible timeout, lockout after wrong tries, and a reset that needs proof
  (developer.android.com/security/fraud-prevention/authentication, OWASP Mobile Application Security).
- Secrets protected by the fingerprint belong in the Android Keystore (@capgo/capacitor-native-biometric).

## Security
- One LifeSync PIN (4 to 6 digits) plus fingerprint. Offered on first run.
- App lock: on every start and after 30 seconds away. Lock screen covers everything; keypad and fingerprint.
- Vault: asks for fingerprint or PIN every time it is opened. Locks when you leave it.
- Vault files are encrypted (AES-GCM, key from the PIN). Adding to the vault never calls the AI.
- Change PIN (re-encrypts the vault). Forgot PIN: with fingerprint, set a new one; without it, erase,
  and say clearly what will be lost. No silent back door.
- Five wrong PINs: wait one minute. The wait survives restarting the app.
- Turning the lock off needs the PIN or fingerprint.

## Documents
- Keep the original photo or PDF, not only the text. Show it in the app. Include it in backups.

## Look
- Neutral canvas, white cards, near-black text. Green only means paid, red late, amber soon.
- One accent the user can choose: Blue (default), Violet, Coral, Graphite.
- Manrope, bundled so it works offline. Sizes 30 hero, 22 title, 16 row, 13 detail. Tabular numbers.
- Row icons are quiet grey; colour appears only when something needs attention.
- Home: greeting, the amount to pay as large type on a plain card, four quick actions in circles
  (Scan, Bill, Fuel, Medicine), then what is coming up.
- Navigation: Home, Bills, Add, Tasks, More. Sheets for create and edit. 48px targets. Dark follows phone.

## Speed
- Data is on the phone, so no server cache (Redis has nothing to do here). Instead: keep the database in
  memory, show the last result instantly while refreshing, store files apart from records so saving stays small,
  and animate only transform and opacity, 200ms or less.

## Keep
Every existing feature and all existing data. Plain words. No jargon.
