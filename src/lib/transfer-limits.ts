export const MAX_FILE_BYTES = 10_000_000_000;
export const CHUNK_BYTES = 16 * 1024 * 1024;
export const FILE_LINK_SECONDS = 86_400;
export const MAX_FOLDER_FILES = 10_000;

export interface FolderEntry {
    path: string;
    size: number;
}
