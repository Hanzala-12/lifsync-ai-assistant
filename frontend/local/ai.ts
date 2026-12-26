/** Calls Google's Gemini API straight from the phone, with the user's own key. */
import { fail } from "./router";
import { load, nowIso, type Row } from "./db";

const KEY = "lifesync_gemini_key";
const MODEL = "lifesync_gemini_model";
export const DEFAULT_MODEL = "gemini-3.8-flash";

const read = (key: string) => {
  try {
    return localStorage.getItem(key)?.trim() ?? "";
  } catch {
    return "";
  }
};

export const getApiKey = () => read(KEY);
export const getModel = () => read(MODEL) || DEFAULT_MODEL;

export function setAiSettings(apiKey: string, model: string): void {
  for (const [key, value] of [[KEY, apiKey.trim()], [MODEL, model.trim()]]) {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  }
}

export type Part = { text: string } | { inlineData: { mimeType: string; data: string } };
type Content = { role: "user" | "model"; parts: Part[] };

export async function generate(
  contents: Content[] | Part[],
  options: { system?: string; json?: boolean; endpoint?: string } = {}
): Promise<string> {
  const apiKey = getApiKey();
  if (!apiKey) fail(400, "Add your Gemini API key in Settings to use AI features.");

  const turns = "role" in (contents[0] as object) ? contents : [{ role: "user", parts: contents }];
  let response: Response;
  try {
    response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(getModel())}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: turns,
        ...(options.system ? { systemInstruction: { parts: [{ text: options.system }] } } : {}),
        ...(options.json ? { generationConfig: { responseMimeType: "application/json" } } : {}),
      }),
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    fail(503, "Could not reach the AI service. Check your internet connection and try again.");
  }

  if (!response.ok) {
    const error = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
    const detail = error?.error?.message ?? "";
    if (/api key/i.test(detail) || response.status === 401 || response.status === 403) {
      fail(400, "Gemini rejected your API key. Check it in Settings.");
    }
    if (response.status === 429) fail(429, "Your Gemini key has reached its limit for now. Try again later.");
    if (response.status === 404) fail(400, `The AI model "${getModel()}" is not available. Change it in Settings.`);
    fail(503, "The AI service is temporarily unavailable. Try again.");
  }

  const data = (await response.json().catch(() => null)) as Row | null;
  if (!data) fail(503, "The AI service sent an answer the app could not read. Try again.");
  const text = ((data.candidates?.[0]?.content?.parts ?? []) as Row[])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? "")
    .join("")
    .trim();
  if (!text) fail(503, "The AI service returned an empty answer. Try again.");

  const db = await load();
  db.usage.push({ at: nowIso(), endpoint: options.endpoint ?? "ai", tokens: data.usageMetadata?.totalTokenCount ?? 0 });
  return text;
}

export function parseJson(text: string): unknown {
  const cleaned = text.replace(/```(json)?/gi, "").trim();
  const starts = [cleaned.indexOf("{"), cleaned.indexOf("[")].filter((i) => i >= 0);
  return JSON.parse(cleaned.slice(Math.min(...starts, cleaned.length), Math.max(cleaned.lastIndexOf("}"), cleaned.lastIndexOf("]")) + 1));
}
