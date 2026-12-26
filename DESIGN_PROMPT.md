# Master prompt: make LifeSync feel like a real phone app

You are redesigning LifeSync, a bills / reminders / documents / fuel / medicines app used by one family in Pakistan on Android phones. It must feel like WhatsApp or Google's own apps, not a website in a box.

Sources: Material Design 3 and Android layout and navigation guidance
(developer.android.com/design/ui/mobile/guides/layout-and-content/layout-and-nav-patterns), and Capacitor native-feel practice.

## Structure
- Bottom bar with four destinations (Home, Bills, Tasks, More) and one centre Add button. Labels always shown.
- One title per screen in a top bar. No subtitle that explains the screen. Pushed screens have a back arrow.
- Every create or edit action happens in a bottom sheet, never a form permanently on the page.
- Lists, not cards: icon, title, one line of detail, value on the right, thin divider. Tap a row for its actions.
- One primary button per sheet, full width, within thumb reach.

## Look
- One accent (teal). Red only for overdue, amber only for due soon.
- System font. Sizes: 22 title, 16 row title, 14 detail, 12 nav label.
- Touch targets at least 48px. Dark mode follows the phone.
- One bold element only: the amount to pay on Home.

## Behaviour
- Android back closes the sheet first, then goes back, then leaves the app.
- Light haptic tap on actions. Pressed state on rows. No hover effects, no text selection on controls.
- Content stays clear of the status bar, gesture bar and keyboard.
- Empty screens say what to do and offer the button that does it.
- Dates read as people say them: Today, Tomorrow, In 4 days, 3 days late.

## Words
Plain, short, sentence case. No jargon ("vault token", "extraction", "action items").

## Keep
All existing data and features. Screens only call the functions in `lib/services.ts` and `api/`.
