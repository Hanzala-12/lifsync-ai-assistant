export const accents = [
  ["lime", "Lime", "#c6f24e"],
  ["yellow", "Yellow", "#ffd93d"],
  ["blue", "Blue", "#8cc8ff"],
  ["coral", "Coral", "#ff9c82"],
] as const;
export type Accent = (typeof accents)[number][0];

export const getAccent = (): Accent => (localStorage.getItem("lifesync_accent") as Accent | null) ?? "lime";

export function applyAccent(): void {
  document.documentElement.dataset.accent = getAccent();
}

export function setAccent(accent: Accent): void {
  localStorage.setItem("lifesync_accent", accent);
  applyAccent();
}
