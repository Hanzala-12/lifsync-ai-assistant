"""Measures every main screen: nothing cut off, big enough to tap, readable, labelled.

Start `npx vite --port 4200`, then run `python3 tests/screens.py [folder for pictures]`.
Phones x languages x text sizes x amounts of data, then the four accent colours.
"""
import os
import sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE_URL", "http://localhost:4200")
OUT = sys.argv[1] if len(sys.argv) > 1 else ""
SCREENS = ["dashboard", "bills", "tasks", "medicines", "vehicles", "files", "spending", "chat", "settings", "alerts", "search", "help"]

SEED = """async (kind) => {
  const { apiRequest: api } = await import('/lib/api.ts');
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const post = (path, body) => api(path, { method: 'POST', body });
  if (kind === 'empty') return;
  if (kind === 'normal') return void await post('/api/demo/seed', {});
  const many = kind === 'full';
  const bills = many ? [['IESCO', -4], ['LESCO', 0], ['FESCO', 2], ['GEPCO', 6], ['MEPCO', 20]] : [['IESCO', -4]];
  for (const [i, [provider, due]] of bills.entries()) {
    const account = await post('/api/utility/accounts', { category: 'Electricity', provider_id: provider, reference_number: String(11111111111111 + i), nickname: many ? `Upstairs portion with a long name ${i}` : 'Home meter' });
    await post(`/api/utility/accounts/${account.id}/bills`, { amount: 123456 + i, due_date: day(due), month: day(0).slice(0, 7), after_due_amount: 130000 + i, units: 260 });
    if (i < 2) {
      await post(`/api/utility/accounts/${account.id}/meter`, { start: 5000, start_date: day(-12) });
      await post(`/api/utility/accounts/${account.id}/reading`, { value: i ? 5090 : 5231 });
    }
  }
  for (let i = 0; i < (many ? 25 : 1); i++) await post('/api/items', { title: many ? `School fee and transport for the second child, instalment ${i}` : 'School fee', due_date: day(i - 3), amount: 4500 });
  for (let i = 0; i < (many ? 8 : 1); i++) await post('/api/medications', { name: many ? `Amlodipine and valsartan ${i}` : 'Panadol', dosage: '500 mg', frequency: 'daily', quantity_per_fill: 30, days_supply: 30, cost_per_fill_pkr: 900, times: ['00:01', '23:58'], person: 'Ammi' });
}"""

CHECK = """() => {
  const bad = [];
  const seen = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && !e.closest('[inert]'); };
  const name = (e) => (e.getAttribute('aria-label') || e.innerText || e.tagName).trim().slice(0, 40);
  if (document.documentElement.scrollWidth > innerWidth) bad.push(`page is ${document.documentElement.scrollWidth} wide`);
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const rgb = (c) => (c.match(/[\\d.]+/g) || []).map(Number);
  for (const e of document.querySelectorAll('button, a, summary, input:not([hidden]), select, textarea')) {
    if (!seen(e)) continue;
    const r = e.getBoundingClientRect();
    if (r.height < 47.5 || r.width < 47.5) bad.push(`small ${Math.round(r.width)}x${Math.round(r.height)}: ${name(e)}`);
    if (!(e.getAttribute('aria-label') || e.innerText || e.closest('label')?.innerText || '').trim()) bad.push(`no label: ${e.outerHTML.slice(0, 80)}`);
    if ((r.left < -1 || r.right > innerWidth + 1) && !e.closest('.overflow-x-auto')) bad.push(`off the side: ${name(e)}`);
  }
  for (const e of document.querySelectorAll('body *')) {
    const text = [...e.childNodes].filter((n) => n.nodeType === 3 && n.data.trim()).map((n) => n.data.trim()).join(' ');
    if (!text || !seen(e) || e.closest('svg, script, style') || e.closest('button:disabled')) continue;
    const style = getComputedStyle(e);
    const r = e.getBoundingClientRect();
    if ((r.left < -1 || r.right > innerWidth + 1) && !e.closest('.overflow-x-auto')) bad.push(`cut off: ${text.slice(0, 40)}`);
    if (style.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1 && !/long name|Upstairs/.test(text)) bad.push(`shortened: ${text.slice(0, 40)}`);
    let back = e, paint = null;
    while (back && !paint) { const c = rgb(getComputedStyle(back).backgroundColor); if (c.length === 3 || c[3] === 1) paint = c; back = back.parentElement; }
    const [a, b] = [lum(rgb(style.color)), lum(paint || [11, 11, 16])].sort((x, y) => y - x);
    if ((a + 0.05) / (b + 0.05) < 4.5 && !e.closest('[aria-hidden]')) bad.push(`contrast ${((a + 0.05) / (b + 0.05)).toFixed(1)}: ${text.slice(0, 30)}`);
  }
  return [...new Set(bad)];
}"""

# After scrolling to the end, the last thing on the page must sit above the bottom bar.
BAR = """() => {
  scrollTo(0, 1e6);
  const top = Math.min(...[...document.querySelectorAll('nav.fixed, .ask-bar')].filter((e) => e.offsetHeight).map((e) => e.getBoundingClientRect().top), innerHeight);
  const last = [...document.querySelectorAll('main button, main p, main a, main summary, main li')].filter((e) => !e.closest('.fixed, header, details:not([open]) > :not(summary)') && e.offsetHeight).map((e) => e.getBoundingClientRect().bottom);
  return last.length ? Math.round(Math.max(...last) - top) : -1;
}"""

problems = 0
count = 0
with sync_playwright() as p:
    browser = p.chromium.launch()

    def visit(size, lang, text, data, accent="lime", screens=SCREENS):
        global problems, count
        context = browser.new_context(viewport={"width": size[0], "height": size[1]}, reduced_motion="reduce")
        context.add_init_script(f"localStorage.setItem('lifesync_lang','{lang}');localStorage.setItem('lifesync_size','{text}');localStorage.setItem('lifesync_accent','{accent}');localStorage.setItem('lifesync_lock_offered','1')")
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(BASE + "/dashboard")
        page.wait_for_timeout(300)
        offer = page.get_by_role("dialog")
        if offer.count():
            page.keyboard.press("Escape")
        page.evaluate(SEED, data)
        where = f"{size[0]}x{size[1]} {lang} {text}% {data} {accent}"
        todo = list(screens)
        if data != "empty":
            todo.append("bill")
        for screen in todo:
            if screen == "bill":
                page.goto(BASE + "/bills")
                page.locator("article button").first.click()
            else:
                page.goto(f"{BASE}/{screen}")
            page.wait_for_timeout(350)
            count += 1
            if OUT:
                page.screenshot(path=f"{OUT}/{size[0]}-{lang}-{text}-{data}-{accent}-{screen}.png")
            found = page.evaluate(CHECK)
            over = page.evaluate(BAR)
            if over > 0:
                found.append(f"{over}px under the bottom bar")
            for line in found + errors:
                problems += 1
                print(f"{where} /{screen}: {line}")
            errors.clear()
        context.close()

    # PHONE=small or PHONE=large runs one half, so two can go side by side.
    phones = {"small": [(360, 640)], "large": [(412, 915)]}.get(os.environ.get("PHONE", ""), [(360, 640), (412, 915)])
    for size in phones:
        for lang in ["en", "ur"]:
            for text in ["100", "115", "130"]:
                for data in ["empty", "normal", "overdue", "full"]:
                    visit(size, lang, text, data)
    for accent in ["yellow", "blue", "coral"]:
        visit((360, 640), "en", "100", "overdue", accent, ["dashboard", "bills", "tasks", "settings"])
    browser.close()

print(f"{count} screens looked at, {problems} problems")
sys.exit(1 if problems else 0)
