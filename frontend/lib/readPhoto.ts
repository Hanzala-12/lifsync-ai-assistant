import { Capacitor } from "@capacitor/core";
import { Ocr } from "@jcesarmobile/capacitor-ocr";
import { generate, getApiKey } from "@/local/ai";
import { parseDate } from "@/local/billProviders";

/** What could be read off a photo. The person always chooses or corrects before it is saved. */
export type PhotoRead = { numbers: string[]; date?: string };

export const canReadPhotos = () => Capacitor.isNativePlatform() || Boolean(getApiKey());

const dataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** Meter readings are 3 to 7 digits. Those nearest after the last one are the likeliest. */
export function likelyReadings(text: string[], floor?: number): string[] {
  const found = text
    .flatMap((line) => line.replace(/(?<=\d)[ |](?=\d\b)/g, "").match(/\d+(?:\.\d+)?/g) ?? [])
    .map((n) => n.split(".")[0])
    .filter((n) => n.length >= 3 && n.length <= 7)
    .map(Number);
  const unique = [...new Set(found)];
  if (floor != null) unique.sort((a, b) => Number(a < floor) - Number(b < floor) || Math.abs(a - floor) - Math.abs(b - floor));
  return unique.slice(0, 4).map(String);
}

export async function readPhoto(file: File, kind: "meter" | "bill", floor?: number): Promise<PhotoRead> {
  const url = await dataUrl(file);
  if (getApiKey()) {
    const ask = kind === "meter"
      ? "This is a photo of an electricity meter. Give the whole kWh reading."
      : "This is a photo of an electricity bill. Give the PRESENT meter reading and the date it was taken.";
    const answer = await generate([{ inlineData: { mimeType: file.type || "image/jpeg", data: url.split(",")[1] ?? "" } }, { text: `${ask} Reply as JSON: {"reading": number or null, "date": "YYYY-MM-DD" or null}` }], { json: true, endpoint: "meter.photo" });
    const parsed = JSON.parse(answer) as { reading?: number | null; date?: string | null };
    return { numbers: parsed.reading ? [String(Math.floor(parsed.reading))] : [], date: parsed.date ? (parseDate(parsed.date) ?? undefined) : undefined };
  }
  // Without a key the phone reads the text itself, and nothing leaves it.
  const { results } = await Ocr.process({ image: url });
  return { numbers: likelyReadings(results.map((r) => r.text), floor) };
}
