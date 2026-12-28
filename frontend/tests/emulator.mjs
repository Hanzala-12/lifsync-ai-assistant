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
    await go("/dashboard");
    await page.getByRole("button", { name: "Try sample data" }).click().catch(() => {});
    await page.waitForTimeout(3000);
    await page.getByRole("button", { name: "Enter the reading on your last bill" }).click();
    const reading = page.getByRole("dialog").last();
    await reading.getByLabel("Meter number").fill("5000");
    await reading.getByRole("button", { name: "Save reading" }).click();
    await see("Now read your meter");
    console.log("ok  meter guard works in the installed app");
    await shot("home");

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

    await go("/bills");
    await see("Emulator meter");
    await shot("bills");
    console.log("ok  bill saved in the installed app");
    // Give the WebView time to write its storage to disk.
    await page.waitForTimeout(5000);
    sh("input keyevent KEYCODE_HOME");
    await new Promise((done) => setTimeout(done, 5000));
    const alarms = sh("dumpsys alarm").split("\n").filter((line) => line.includes(ID)).length;
    console.log(alarms ? `ok  reminders are scheduled with Android (${alarms} lines)` : "note no reminder alarm seen");
  }
} catch (error) {
  await shot("failure");
  throw error;
} finally {
  await view.page().then((p) => p.context().close()).catch(() => {});
  await device.close();
}
