/** Kept in memory only, so the vault locks again when the app is closed. */
export const vault: { token: string | undefined; viewing: boolean } = { token: undefined, viewing: false };
