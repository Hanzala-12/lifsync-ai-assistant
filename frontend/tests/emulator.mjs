// Drives the installed test APK through its WebView.
import { _android } from "playwright";
import { execSync } from "node:child_process";

const ID = "com.hanzala.lifesync";
const sh = (command) => execSync(`adb shell ${command}`).toString();
const [device] = await _android.devices();
sh(`monkey -p ${ID} -c android.intent.category.LAUNCHER 1`);
const view = await device.webView({ pkg: ID }, { timeout: 60_000 });
const page = await view.page();
page.setDefaultTimeout(30_000);
const see = (text) => page.getByText(text).first().waitFor();
const shot = async (name) => device.screenshot({ path: `results/${name}.png` });
const go = async (path) => {
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);
  await page.waitForTimeout(800);
};
const notNow = async () => {
  const button = page.getByRole("button", { name: "Not now" });
  if (await button.waitFor({ timeout: 8000 }).then(() => true, () => false)) await button.click();
};

try {
  await notNow();
  if (process.argv[2] === "restored") {
    await go("/bills");
    await see("Emulator meter");
    console.log("ok  data came back after uninstall and reinstall");
  } else {
    await go("/bills");
    await page.getByRole("button", { name: "Add a bill" }).first().click();
    const sheet = page.getByRole("dialog").last();
    await sheet.getByLabel("Reference number", { exact: true }).fill("11111111111111");
    await sheet.getByLabel("Name", { exact: true }).fill("Emulator meter");
    await sheet.locator("button[type=submit]").click();
    await page.waitForTimeout(12_000);
    await shot("iesco-picture-code");
    // Whether the real site answers a data centre abroad is not ours to control, so this only reports.
    const picture = await page.getByRole("dialog").last().locator("img").count().catch(() => 0);
    console.log(picture ? "ok  IESCO's real picture code loaded in the app" : "note IESCO's picture code did not load from here");
    await page.keyboard.press("Escape");

    await go("/dashboard");
    await page.getByRole("button", { name: "Open meter" }).click();
    await page.getByRole("button", { name: "Enter the reading on your last bill" }).click();
    const reading = page.getByRole("dialog").last();
    await reading.getByLabel("Meter reading").fill("5000");
    await reading.getByRole("button", { name: "Save reading" }).click();
    await see("Now read your meter");
    console.log("ok  meter guard works in the installed app");
    // A gas bill asks for SNGPL's picture code inside the app.
    const addGas = async (company, number) => {
      await go("/bills");
      await page.getByRole("button", { name: "Add a bill" }).first().click();
      const form = page.getByRole("dialog").last();
      await form.getByLabel("Type", { exact: true }).selectOption("Gas");
      await form.getByLabel("Company", { exact: true }).selectOption(company);
      await form.getByLabel(/Consumer number|Reference number/).fill(number);
      await form.locator("button[type=submit]").click();
      await page.waitForTimeout(12_000);
    };
    await addGas("SNGPL", "11111111111");
    await shot("sngpl-picture-code");
    const gas = await page.getByRole("dialog").last().locator("img").count().catch(() => 0);
    console.log(gas ? "ok  SNGPL's real picture code loaded in the app" : `note SNGPL's picture code did not load from here: ${(await page.getByRole("dialog").last().innerText().catch(() => "")).slice(0, 200)}`);
    await page.keyboard.press("Escape");

    // SSGC wants its own website, which opens in a window of this app and not in Chrome.
    await addGas("SSGC", "1111111111");
    await page.getByRole("button", { name: "Get bill" }).click();
    await new Promise((done) => setTimeout(done, 15_000));
    await shot("ssgc-in-app");
    const front = sh("dumpsys activity activities | grep -m1 -E 'topResumedActivity|mResumedActivity'");
    if (!front.includes(ID)) throw new Error(`The website opened outside the app: ${front}`);
    console.log("ok  a company website opens inside the app");
    sh("input keyevent KEYCODE_BACK");
    await page.waitForTimeout(1500);
    if (!(await page.getByRole("button", { name: "Get bill" }).isVisible())) throw new Error("Back did not return to the bill");

    // A saved bill lands in Downloads.
    await page.evaluate(() => window.Capacitor.Plugins.Filesystem.writeFile({ path: "Download/lifesync-test.pdf", data: btoa("%PDF-1.4"), directory: "EXTERNAL_STORAGE", recursive: true }));
    if (!sh("ls /sdcard/Download").includes("lifesync-test.pdf")) throw new Error("The file is not in Downloads");
    console.log("ok  a bill can be saved in Downloads");

    // The phone's own text reader, on a picture with a number on it.
    const read = await page.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 900;
      canvas.height = 300;
      const paint = canvas.getContext("2d");
      paint.fillStyle = "white";
      paint.fillRect(0, 0, 900, 300);
      paint.fillStyle = "black";
      paint.font = "bold 150px sans-serif";
      paint.fillText("05142 kWh", 40, 200);
      const found = await window.Capacitor.Plugins.Ocr.process({ image: canvas.toDataURL("image/png") });
      return found.results.map((r) => r.text).join(" ");
    });
    if (!read.includes("5142")) throw new Error(`The phone read "${read}" instead of 05142`);
    console.log("ok  the phone reads a printed number from a picture without any key");
    await page.waitForTimeout(2000);
    const pending = await page.evaluate(async () => (await window.Capacitor.Plugins.LocalNotifications.getPending()).notifications.length);
    if (!pending) throw new Error("No reminder was handed to Android");
    console.log(`ok  ${pending} reminders are waiting in Android`);
    await shot("home");

    await go("/bills");
    await see("Emulator meter");
    await shot("bills");
    console.log("ok  bill saved in the installed app");
    // Give the WebView time to write its storage to disk.
    await page.waitForTimeout(5000);
    sh("input keyevent KEYCODE_HOME");
    await new Promise((done) => setTimeout(done, 5000));
  }
} catch (error) {
  await shot("failure");
  console.log("On screen:", (await page.locator("body").innerText().catch(() => "?")).slice(0, 1500));
  throw error;
} finally {
  await view.page().then((p) => p.context().close()).catch(() => {});
  await device.close();
}
