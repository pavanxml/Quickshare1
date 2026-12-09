import { tmpdir } from "node:os";
import path from "node:path";
import type { FolderEntry } from "./transfer-limits";

export const uploadDir = process.env.VERCEL === "1" || process.env.NODE_ENV === "production"
    ? path.join(tmpdir(), "uploads")
    : path.join(process.cwd(), "public", "uploads");

export const transferDir = path.join(uploadDir, "transfers");
export const transferIdPattern = /^[A-Za-z0-9_-]{21}$/;

export interface TransferFile {
    name: string;
    mime: string;
    expiresAt: number;
    entries?: FolderEntry[];
}

const previewTypes = new Set([
    "image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "image/bmp",
    "video/mp4", "video/webm", "video/ogg", "video/quicktime",
    "audio/mpeg", "audio/mp4", "audio/webm", "audio/ogg", "audio/wav",
]);

export function previewMime(mime: string) {
    return previewTypes.has(mime) ? mime : "application/octet-stream";
}
