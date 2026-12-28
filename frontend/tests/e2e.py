"""Browser tests for the app. Start `npx vite --port 4200`, then run `python3 tests/e2e.py`."""
import os
from datetime import date, timedelta
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE_URL", "http://localhost:4200")
HERE = Path(__file__).parent

with sync_playwright() as p:
    browser = p.chromium.launch()
    context = browser.new_context(viewport={"width": 360, "height": 740}, accept_downloads=True)
    context.add_init_script(path=HERE / "fake-ptcl.js")
    page = context.new_page()
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def see(text):
        page.get_by_text(text).first.wait_for(state="visible")

    def dialog():
        return page.get_by_role("dialog").last

    page.goto(BASE + "/dashboard")
    page.get_by_role("button", name="Not now").click()
    see("Set up your home")

    # A PTCL bill, fetched with the picture code.
    page.goto(BASE + "/bills")
    page.get_by_role("button", name="Add a bill").first.click()
    dialog().get_by_label("Type", exact=True).select_option("Internet")
    dialog().get_by_label("Company", exact=True).select_option("PTCL_LANDLINE")
    dialog().get_by_label("Account ID", exact=True).fill("100000000001")
    dialog().locator("button[type=submit]").click()
    see("asks you to type the letters")
    dialog().get_by_label("Phone number with area code").fill("0511234567")
    dialog().get_by_label("Letters in the picture").fill("ZZZZ")
    dialog().get_by_role("button", name="Get bill").click()
    see("PTCL did not accept that")
    dialog().get_by_label("Letters in the picture").fill("AB12CD")
    dialog().get_by_role("button", name="Get bill").click()
    see("Your new bill is here")
    see("Rs 3,210")
    print("ok  PTCL fetch")

    # An SNGPL gas bill: a wrong code, then the bill, then the original and its PDF.
    page.goto(BASE + "/bills")
    page.get_by_role("button", name="Add a bill").first.click()
    dialog().get_by_label("Type", exact=True).select_option("Gas")
    dialog().get_by_label("Company", exact=True).select_option("SNGPL")
    dialog().get_by_label("Consumer number (Account ID)").fill("11111111111")
    dialog().locator("button[type=submit]").click()
    see("asks you to type the letters")
    dialog().get_by_label("Letters in the picture").fill("zzzz")
    dialog().get_by_role("button", name="Get bill").click()
    see("That did not match")
    dialog().get_by_label("Letters in the picture").fill("aB12cD")
    dialog().get_by_role("button", name="Get bill").click()
    see("Your new bill is here")
    see("Rs 980")
    see("11 Jan")
    page.get_by_role("button", name="See original bill").click()
    page.frame_locator("iframe").get_by_text("TEST PERSON").wait_for()
    page.wait_for_timeout(500)
    assert not page.evaluate("window.__ran"), "a script from the bill page ran"
    assert not [u for u in page.evaluate("window.__ptcl.map((c) => c.url)") if "elsewhere" in u], "asked another website"
    if os.environ.get("PICTURES"):
        page.screenshot(path=os.environ["PICTURES"] + "/original.png")
    with page.expect_download() as download:
        page.get_by_role("button", name="Save PDF").click()
    pdf = Path(download.value.path()).read_bytes()
    assert pdf.startswith(b"%PDF") and len(pdf) > 20_000, len(pdf)
    if os.environ.get("PICTURES"):
        Path(os.environ["PICTURES"] + "/original.pdf").write_bytes(pdf)
    page.keyboard.press("Escape")
    print("ok  SNGPL fetch, original bill and PDF")

    # Paying opens a choice of apps and moves no money by itself.
    page.get_by_role("button", name="Pay", exact=True).first.click()
    see("Open Easypaisa")
    see("Open JazzCash")
    page.keyboard.press("Escape")
    print("ok  pay sheet")

    # A family message fills the add form.
    page.goto(BASE + "/bills")
    page.get_by_role("button", name="Add a bill").first.click()
    dialog().get_by_label("Message from family").fill("Meter bill. Add it in LifeSync: LifeSync:IESCO:11111111111111")
    assert dialog().get_by_label("Company", exact=True).input_value() == "IESCO"
    assert dialog().get_by_label("Reference number", exact=True).input_value() == "11111111111111"
    dialog().locator("button[type=submit]").click()
    page.wait_for_url("**/bills/*get=1")
    page.wait_for_timeout(800)
    page.keyboard.press("Escape")
    print("ok  family message")

    # The 200-unit meter guard, on the home screen.
    today = page.evaluate("() => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()] }")
    ten_days_ago = (date(*today) - timedelta(days=10)).isoformat()
    page.goto(BASE + "/dashboard")
    page.get_by_role("button", name="Open meter").click()
    page.get_by_role("button", name="Enter the reading on your last bill").click()
    dialog().get_by_label("Meter reading").fill("5000")
    dialog().get_by_label("Day it was taken").fill(ten_days_ago)
    dialog().get_by_role("button", name="Save reading").click()
    see("Now read your meter")

    def reading(value):
        page.get_by_role("button", name="Add reading").click()
        dialog().get_by_label("Meter reading").fill(value)
        dialog().get_by_role("button", name="Save reading").click()

    reading("4000")
    see("The meter cannot go down")
    page.keyboard.press("Escape")
    reading("5040")
    see("At this pace")
    reading("5087")
    see("At this pace you will cross 200 around")
    reading("5230")
    see("You are 30 units over 200 this month.")
    print("ok  meter guard")

    # Every state of the meter, with the sums done by hand.
    says = page.evaluate("""async () => {
      const { meterSays, meterStatus } = await import('/lib/meter.ts');
      const c = (...readings) => ({ start: 1000, start_date: '2026-12-01', readings: readings.map(([date, value]) => ({ date, value })) });
      const s = (cycle, today, has = true) => { const r = meterSays(cycle, has, today, (d) => d); return `${r.state}|${r.text}`; };
      return [
        s(null, '2026-12-10', false), s(null, '2026-12-10'), s(c(), '2026-12-10'),
        s(c(['2026-12-02', 1008]), '2026-12-02'),
        s(c(['2026-12-11', 1050]), '2026-12-11'),   // 5 a day: 50 + 5 x 20 = 150
        s(c(['2026-12-11', 1100]), '2026-12-11'),   // 10 a day: 200 is reached 10 days later
        s(c(['2026-12-28', 1185]), '2026-12-28'),   // 6.85 a day for 3 more days: 206
        s(c(['2026-12-11', 1050]), '2026-12-17'),
        s(c(['2026-12-11', 1100]), '2026-12-24'),   // by now probably past 200
        s(c(['2026-12-20', 1230]), '2026-12-21'),
        s(c(['2026-12-30', 1150]), '2026-12-31'),
        s(c(['2026-12-30', 1150]), '2027-01-10'),
        s(c(['2026-12-30', 1190]), '2026-12-30'),
      ];
    }""")
    expected = [
        ("none", ""), ("start", "Enter the reading on your last bill"), ("first", "Counting from 1000"), ("few", ""), ("ok", "about 150 units"), ("close", "around 2026-12-21"),
        ("close", "around 2026-12-31"), ("old", "6 days ago"), ("close", "may already be over 200"), ("over", "30 units over"), ("ended", "30 days are over"), ("start", "newest bill"), ("close", "Only 10 units left for 1 day."),
    ]
    for got, (state, words) in zip(says, expected, strict=True):
        assert got.startswith(state + "|") and words in got, (got, state, words)
    print("ok  meter states")

    # The home screen leads to every part of the house.
    page.goto(BASE + "/dashboard")
    see("You are 30 units over 200 this month.")
    for tile, path in [("Bills", "/bills"), ("Tasks", "/tasks"), ("Medicines", "/medicines"), ("Fuel", "/vehicles"), ("Documents", "/files"), ("Spending", "/spending"), ("Vault", "/files")]:
        page.goto(BASE + "/dashboard")
        page.get_by_role("button", name=tile, exact=True).click()
        page.wait_for_url("**" + path)
    page.goto(BASE + "/dashboard")
    page.get_by_role("link", name="Ask", exact=True).click()
    see("Ask about your home")
    print("ok  home leads everywhere")
    page.goto(BASE + "/dashboard")
    page.get_by_role("button", name="Open meter").click()

    # A photo can only be read in the Android app or with a key.
    page.get_by_role("button", name="Add reading").click()
    see("The Android app can read the number from a photo.")
    page.keyboard.press("Escape")

    # Vehicles are picked from a searchable list.
    page.goto(BASE + "/vehicles")
    page.get_by_role("button", name="Add a vehicle").first.click()
    dialog().get_by_label("Search car or bike").fill("alto")
    dialog().get_by_role("button", name="Suzuki Alto").click()
    dialog().get_by_role("button", name="Add vehicle").click()
    see("Suzuki Alto, this month")
    print("ok  vehicle search")

    # PSO's page dates old tables too; the newest date is the one in force.
    newest = page.evaluate("async () => (await import('/local/fuelPrices.ts')).latestEffective('Effective From: December 26, 2026 Petrol 305 Effective From 2022-08-16')")
    assert newest == "2026-12-26", newest
    found = page.evaluate("async () => (await import('/lib/readPhoto.ts')).likelyReadings(['kWh 0 5 1 4 2', '2019', '220V'], 5100)")
    assert found[0] == "5142", found
    print("ok  price date and reading choice")

    # Own tasks, medicine times, a paper saved without any AI key, and search.
    page.goto(BASE + "/tasks")
    page.get_by_role("button", name="Add a task").first.click()
    dialog().get_by_label("What do you need to do?").fill("School fee")
    dialog().get_by_label("Amount (Rs)").fill("4500")
    dialog().locator("button[type=submit]").click()
    see("School fee")
    page.goto(BASE + "/medicines")
    page.get_by_role("button", name="Add a medicine").first.click()
    dialog().get_by_label("Medicine name").fill("Panadol")
    dialog().get_by_role("button", name="Night").click()
    dialog().get_by_label("Who takes it").fill("Ammi")
    dialog().locator("button[type=submit]").click()
    page.get_by_role("button", name="Taken: Panadol 9:00 pm").click()
    see("Taken")
    page.goto(BASE + "/tasks")
    see("Medicines today")
    page.goto(BASE + "/search")
    page.get_by_role("searchbox").or_(page.get_by_placeholder("Bills, medicines, cars, files")).first.fill("dawai")
    see("Panadol")
    page.goto(BASE + "/add/text")
    page.get_by_label("Message or note").fill("School closed on Friday")
    page.get_by_label("Name").fill("School notice")
    page.get_by_label("Remind me on").fill((date(*today) + timedelta(days=3)).isoformat())
    page.get_by_role("button", name="Save", exact=True).click()
    page.wait_for_url("**/files/*")
    see("School notice")
    page.goto(BASE + "/chat")
    page.get_by_role("button", name="Which medicines do I take?").click()
    page.get_by_text("Panadol").first.wait_for()
    print("ok  tasks, medicines, papers, search, assistant")

    # The Next list: late first, one tap to finish, and Undo.
    page.goto(BASE + "/tasks")
    page.get_by_role("button", name="Add a task").first.click()
    dialog().get_by_label("What do you need to do?").fill("Late thing")
    dialog().get_by_label("Date").fill((date(*today) - timedelta(days=2)).isoformat())
    dialog().locator("button[type=submit]").click()
    see("Late thing")
    page.goto(BASE + "/dashboard")
    first = page.locator("main li").first
    first.get_by_text("Late thing").wait_for()
    first.get_by_text("2 days late").wait_for()
    assert page.locator("main li").count() <= 5
    page.get_by_role("button", name="Done: Late thing").click()
    page.get_by_role("button", name="Undo").first.click()
    page.get_by_role("button", name="Done: Late thing").wait_for()
    page.goto(BASE + "/chat")
    page.get_by_role("button", name="What should I pay first?").click()
    see("Total: Rs")
    assert page.get_by_text("Late thing").count() == 0, "a task without an amount is not a payment"
    page.reload()
    page.get_by_role("button", name="Is anything late?").click()
    page.get_by_role("button", name="Late thing").wait_for()
    print("ok  next list and answer sources")

    # Paying can be taken back.
    page.goto(BASE + "/bills")
    page.locator("article button").filter(has_text="PTCL").first.click()
    page.get_by_role("button", name="Copy reference number").wait_for()
    page.get_by_role("button", name="Mark as paid").click()
    page.get_by_role("button", name="Not paid yet? Undo").click()
    page.get_by_role("button", name="Mark as paid").wait_for()
    print("ok  undo paid")

    # Urdu.
    page.goto(BASE + "/settings")
    page.get_by_role("button", name="اردو").click()
    see("سیٹنگز")
    assert page.evaluate("document.documentElement.dir") == "rtl"
    see("حروف کا سائز")
    see("بیک اپ محفوظ کریں")
    page.goto(BASE + "/bills")
    see("بل")
    page.goto(BASE + "/tasks")
    see("آج کی دوائیں")
    page.goto(BASE + "/settings")
    page.get_by_role("button", name="English").click()
    see("Colour")
    print("ok  language")

    # Two weeks without a copy brings up the reminder, and saving one is offered.
    page.evaluate("() => { localStorage.removeItem('lifesync_backup_at'); localStorage.setItem('lifesync_first_data', String(Date.now() - 15 * 86400000)); }")
    page.goto(BASE + "/dashboard")
    see("Save a copy of your data")
    page.goto(BASE + "/settings")
    with page.expect_download() as download:
        page.get_by_role("button", name="Save backup").click()
    backup = Path(download.value.path()).read_bytes()
    page.goto(BASE + "/dashboard")
    see("To pay in the next 30 days")
    assert page.get_by_text("Save a copy of your data").count() == 0
    print("ok  backup reminder")

    # The backup brings the bills back on an empty phone.
    other = browser.new_context(viewport={"width": 360, "height": 740}).new_page()
    other.set_default_timeout(8000)
    other.goto(BASE + "/settings")
    other.get_by_label("Backup file").set_input_files({"name": "b.json", "mimeType": "application/json", "buffer": backup})
    other.get_by_role("button", name="Restore", exact=True).click()
    other.wait_for_timeout(1500)
    other.goto(BASE + "/bills")
    other.get_by_text("Rs 3,210").first.wait_for()
    print("ok  restore")

    assert not errors, errors
    browser.close()
