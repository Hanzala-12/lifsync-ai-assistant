export const accents = [
  ["yellow", "Yellow", "#ffd21f"],
  ["blue", "Blue", "#a9d3ff"],
  ["coral", "Coral", "#ffb4a0"],
  ["graphite", "Grey", "#d9d9d2"],
] as const;
export type Accent = (typeof accents)[number][0];

export const getAccent = (): Accent => (localStorage.getItem("lifesync_accent") as Accent | null) ?? "yellow";

export function applyAccent(): void {
  document.documentElement.dataset.accent = getAccent();
}

export function setAccent(accent: Accent): void {
  localStorage.setItem("lifesync_accent", accent);
  applyAccent();
}
