/** A line inside a shared message that another LifeSync can read back. */
export const familyLine = (provider: string, reference: string) => `LifeSync:${provider}:${reference}`;

export function readFamilyMessage(text: string): { provider: string; reference: string } | null {
  const match = /LifeSync:([A-Z0-9_]+):(\d{5,20})/.exec(text);
  return match ? { provider: match[1], reference: match[2] } : null;
}
