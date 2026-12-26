/** The open vault key, kept in memory only. `picking` is set while the camera or file picker is up. */
export const vault: { token?: string; viewing?: boolean; picking?: number } = {};
