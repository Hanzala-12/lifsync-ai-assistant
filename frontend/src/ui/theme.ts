export const accents = [
  ["lime", "Lime"],
  ["yellow", "Yellow"],
  ["blue", "Blue"],
  ["coral", "Coral"],
] as const;
export type Accent = (typeof accents)[number][0];

export const getAccent = (): Accent => (localStorage.getItem("lifesync_accent") as Accent | null) ?? "lime";

export const getSize = () => localStorage.getItem("lifesync_size") ?? "100";
export function setSize(size: string): void {
  localStorage.setItem("lifesync_size", size);
  applyAccent();
}

export function applyAccent(): void {
  // Everything is sized from the root, so this enlarges the whole app.
  document.documentElement.style.fontSize = `${getSize()}%`;
  document.documentElement.dataset.size = getSize();
  document.documentElement.dataset.accent = getAccent();
}

export function setAccent(accent: Accent): void {
  localStorage.setItem("lifesync_accent", accent);
  applyAccent();
}
