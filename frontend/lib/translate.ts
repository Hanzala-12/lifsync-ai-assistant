/** When Urdu is chosen, turns every phrase on screen into Urdu as it appears. */
import { getLang } from "./i18n";
import { toUrdu } from "./urdu";

const done = new WeakMap<Text, { from: string; to: string }>();
const ATTRIBUTES = ["placeholder", "aria-label"];

function element(el: Element) {
  if (el.closest("[data-no-translate], textarea, script, style")) return;
  for (const name of ATTRIBUTES) {
    const value = el.getAttribute(name);
    if (value && toUrdu(value) !== value) el.setAttribute(name, toUrdu(value));
  }
  // React writes "{count} units" as two pieces; they are read and written together.
  let run: Text[] = [];
  const flush = () => {
    if (!run.length) return;
    const from = run.map((node) => (done.get(node)?.to === node.data ? done.get(node)!.from : node.data));
    const whole = from.join("");
    const turned = toUrdu(whole);
    run.forEach((node, i) => {
      const next = turned === whole ? from[i] : i === 0 ? turned : "";
      if (next === from[i]) done.delete(node);
      else done.set(node, { from: from[i], to: next });
      if (node.data !== next) node.data = next;
    });
    run = [];
  };
  for (const child of el.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) run.push(child as Text);
    else if (child.nodeType === Node.ELEMENT_NODE) flush();
  }
  flush();
}

function tree(node: Element) {
  element(node);
  node.querySelectorAll("*").forEach(element);
}

export function startTranslating() {
  if (getLang() !== "ur") return;
  document.documentElement.lang = "ur";
  document.documentElement.dir = "rtl";
  tree(document.body);
  new MutationObserver((changes) => {
    for (const change of changes) {
      if (change.type === "childList") {
        change.addedNodes.forEach((node) => node instanceof Element && tree(node));
        if (change.target instanceof Element) element(change.target);
      } else {
        const el = change.target instanceof Element ? change.target : change.target.parentElement;
        if (el) element(el);
      }
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
}
