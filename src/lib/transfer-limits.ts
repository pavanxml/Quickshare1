export const MAX_FILE_BYTES = 10_000_000_000;
export const CHUNK_BYTES = 16 * 1024 * 1024;
export const SHARE_LIFETIME_SECONDS = 172_800;

export function shareLifetime(value: unknown) {
    if (value === undefined || value === null || value === "") return SHARE_LIFETIME_SECONDS;
    if (typeof value !== "number" && typeof value !== "string") return null;
    const seconds = Number(value);
    return Number.isSafeInteger(seconds) && seconds > 0 && seconds <= SHARE_LIFETIME_SECONDS ? seconds : null;
}

export const MAX_FOLDER_FILES = 50_000;

export interface FolderEntry {
    path: string;
    size: number;
}
