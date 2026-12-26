# Master prompt v3: bills that work, and an app that looks made by people

## Who and what
A Pakistani family's household app: electricity and gas bills, due dates, fuel,
medicines and private papers. One hand, a cheap-to-midrange Android phone, often
outdoors. Every screen answers: what do I pay, how much, by when.

## Bills (the broken part)
- PITC (all electricity companies) asks for a picture code. Show that picture in
  the app, let the person type it, send it with their reference number. Never
  read or guess the code by software.
- Read the current bill layout: month, amount, due date, both late amounts,
  units, 12-month history. If the layout changes, fall back to the person's AI
  key, and only accept figures that appear on the page.
- Companies the app cannot fetch say so, and offer the official website or a photo.

## Look
- One type family with good numerals (Schibsted Grotesk). Money is the largest thing.
- One deep "statement" card on Home and on a bill. Everything else is quiet.
- Signature: a 30-day runway showing when money is due.
- Avoid the generic kit: tinted icon tiles, floating action button, identical
  white cards for everything, one radius everywhere, gradients, emoji, huge
  circle behind empty-state icons.
- Radius by role: statement 24, lists 16, controls 12, chips round.
- Icons plain and monochrome. Colour means status (late, soon, paid) or action.
- Light and dark. Four accents. Targets 48px. Text never below 12px.

## Motion
Press feedback, sheets and pushes, bars growing once. Respect reduced motion.

## Quality bar
Loading, empty and error states everywhere. No overflow at 320px. Vault asks
every time. Then: separate reviewers (design, code and security, user QA), fix
what they find, run the flows again.
