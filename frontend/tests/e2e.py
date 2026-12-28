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

    # Paying opens a choice of apps and moves no money by itself.
    page.get_by_role("button", name="Pay", exact=True).click()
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
    page.get_by_role("button", name="Meter", exact=True).click()
    page.get_by_role("button", name="Enter the reading on your last bill").click()
    dialog().get_by_label("Meter reading").fill("5000")
    dialog().get_by_label("Day it was taken").fill(ten_days_ago)
    dialog().get_by_role("button", name="Save reading").click()
    see("Now read your meter")

    def reading(value):
        page.get_by_role("button", name="Add today's reading").click()
        dialog().get_by_label("Meter reading").fill(value)
        dialog().get_by_role("button", name="Save reading").click()

    reading("4000")
    see("The meter cannot go down")
    page.keyboard.press("Escape")
    reading("5040")
    see("40 of 200 used")
    reading("5087")
    see("Heading for 261 units")
    reading("5230")
    see("30 over 200")
    print("ok  meter guard")

    # The home screen leads to every part of the house.
    page.goto(BASE + "/dashboard")
    see("30 units over 200")
    for tile, path in [("Bills", "/bills"), ("Medicines", "/medicines"), ("Fuel", "/vehicles"), ("Documents", "/files"), ("Spending", "/spending")]:
        page.goto(BASE + "/dashboard")
        page.get_by_role("button", name=tile, exact=True).click()
        page.wait_for_url("**" + path)
    page.goto(BASE + "/dashboard")
    page.get_by_role("link", name="Ask", exact=True).click()
    see("Ask about your home")
    print("ok  home leads everywhere")
    page.goto(BASE + "/dashboard")
    page.get_by_role("button", name="Meter", exact=True).click()

    # A photo can only be read in the Android app or with a key.
    page.get_by_role("button", name="Add today's reading").click()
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

    # Paying can be taken back.
    page.goto(BASE + "/bills")
    page.get_by_text("PTCL").first.click()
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
