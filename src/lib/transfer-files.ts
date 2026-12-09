import { tmpdir } from "node:os";
import { readdir, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import type { FolderEntry } from "./transfer-limits";
import { shareExpiresAt } from "./storage";

export const uploadDir = process.env.VERCEL === "1" || process.env.NODE_ENV === "production"
    ? path.join(tmpdir(), "uploads")
    : path.join(process.cwd(), "public", "uploads");

export const transferDir = path.join(uploadDir, "transfers");
export const transferIdPattern = /^[A-Za-z0-9_-]{21}$/;
export const legacyFilePattern = /^[A-Za-z0-9_-]{21}\.[A-Za-z0-9]{1,16}$/;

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

export async function legacyFileExpiry(filePath: string, modifiedAt: number) {
    try {
        const { expiresAt } = JSON.parse(await readFile(filePath + ".meta", "utf8"));
        return Math.min(expiresAt, shareExpiresAt(modifiedAt));
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        return shareExpiresAt(modifiedAt);
    }
}

async function uploadedNames(directory: string) {
    try {
        return await readdir(directory);
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        return [];
    }
}

export async function purgeExpiredFiles(nowMs: number) {
    const [transfers, legacyUploads] = await Promise.all([uploadedNames(transferDir), uploadedNames(uploadDir)]);
    for (const entry of transfers) {
        const id = entry.slice(0, -5);
        if (!entry.endsWith(".json") || !transferIdPattern.test(id)) continue;
        const metadataPath = path.join(transferDir, entry);
        try {
            const file = JSON.parse(await readFile(metadataPath, "utf8")) as TransferFile;
            if (file.expiresAt > nowMs) continue;
            await rm(path.join(transferDir, id), { force: true });
            await rm(metadataPath, { force: true });
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
    }
    for (const name of legacyUploads) {
        if (!legacyFilePattern.test(name)) continue;
        const filePath = path.join(uploadDir, name);
        try {
            const { mtimeMs } = await stat(filePath);
            if (await legacyFileExpiry(filePath, mtimeMs) > nowMs) continue;
            await rm(filePath, { force: true });
            await rm(filePath + ".meta", { force: true });
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
    }
}
