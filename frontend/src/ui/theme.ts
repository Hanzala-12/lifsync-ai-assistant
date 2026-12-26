export const accents = [
  ["blue", "Blue", "#2b59d9"],
  ["violet", "Violet", "#6d45d8"],
  ["coral", "Coral", "#c2462c"],
  ["graphite", "Graphite", "#2a2e37"],
] as const;
export type Accent = (typeof accents)[number][0];

export const getAccent = (): Accent => (localStorage.getItem("lifesync_accent") as Accent | null) ?? "blue";

export function applyAccent(): void {
  document.documentElement.dataset.accent = getAccent();
}

export function setAccent(accent: Accent): void {
  localStorage.setItem("lifesync_accent", accent);
  applyAccent();
}
