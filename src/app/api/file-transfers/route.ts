import { createWriteStream } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, stat, statfs, truncate, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { nanoid } from "nanoid";
import { NextRequest, NextResponse } from "next/server";
import { getAdapter } from "@/lib/factory";
import { allowHosting, hostingOptions } from "@/lib/hosting-cors";
import { previewMime, transferDir, transferIdPattern, type TransferFile } from "@/lib/transfer-files";
import { CHUNK_BYTES, FILE_LINK_SECONDS, MAX_FILE_BYTES, MAX_FOLDER_FILES, type FolderEntry } from "@/lib/transfer-limits";

export const runtime = "nodejs";
export const OPTIONS = hostingOptions;

const idleMs = 30 * 60 * 1000;
const diskHeadroom = 256 * 1024 * 1024;
const maxPending = 24;

interface Upload {
    file: TransferFile;
    size: number;
    received: number;
    caption: string;
    ttl: number;
    maxViews?: number;
    touched: number;
    writing: boolean;
    pasteId?: string;
}

const uploads = new Map<string, Upload>();
let lastSweep = 0;

function failure(error: string, status: number) {
    return NextResponse.json({ error }, { status });
}

function progress(upload: Upload) {
    return NextResponse.json({ received: upload.received, id: upload.pasteId });
}

async function readDetails(req: NextRequest) {
    if (!req.body) return null;
    let size = 0;
    const chunks = [];
    for await (const chunk of Readable.fromWeb(req.body as Parameters<typeof Readable.fromWeb>[0])) {
        size += chunk.length;
        if (size > 16 * 1024 * 1024) throw new RangeError("The folder’s file list is too large.");
        chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function folderEntries(input: unknown, size: number): FolderEntry[] | undefined {
    if (input === undefined) return;
    if (!Array.isArray(input) || !input.length || input.length > MAX_FOLDER_FILES) {
        throw new Error(`Choose a folder with up to ${MAX_FOLDER_FILES.toLocaleString("en-US")} files.`);
    }
    let total = 0;
    const names = new Set<string>();
    const entries = [];
    for (const entry of input) {
        if (!entry || typeof entry.path !== "string" || Buffer.byteLength(entry.path) > 1024 ||
            /[\\:\u0000-\u001f\u007f]/.test(entry.path) ||
            entry.path.split("/").some((part: string) => !part || part === "." || part === "..") ||
            names.has(entry.path) || !Number.isSafeInteger(entry.size) || entry.size < 0) {
            throw new Error("The folder contains an unsupported file path or size.");
        }
        names.add(entry.path);
        total += entry.size;
        entries.push({ path: entry.path, size: entry.size });
    }
    if (total !== size) throw new Error("The folder size does not match its files.");
    return entries;
}

async function sweep(now: number) {
    if (now - lastSweep < 60_000) return;
    lastSweep = now;
    for (const [id, upload] of uploads) {
        if (upload.writing || now - upload.touched < idleMs) continue;
        uploads.delete(id);
        if (!upload.pasteId) {
            await Promise.all(["", ".part", ".json", ".meta"].map(suffix =>
                rm(path.join(transferDir, id + suffix), { force: true })
            ));
        }
    }
    for (const entry of await readdir(transferDir)) {
        const id = entry.slice(0, -5);
        if (!transferIdPattern.test(id)) continue;
        const entryPath = path.join(transferDir, entry);
        try {
            if (entry.endsWith(".json")) {
                const file: TransferFile = JSON.parse(await readFile(entryPath, "utf8"));
                if (now < file.expiresAt) continue;
                await rm(path.join(transferDir, id), { force: true });
                await rm(entryPath, { force: true });
            } else if (entry.endsWith(".part") && !uploads.has(id) && now - (await stat(entryPath)).mtimeMs >= idleMs) {
                await rm(entryPath, { force: true });
            }
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
    }
}

export const POST = allowHosting(async (req: NextRequest) => {
    try {
        let body;
        try {
            body = await readDetails(req);
        } catch (error) {
            if (error instanceof RangeError) return failure(error.message, 413);
            return failure("Invalid upload details.", 400);
        }
        if (!body || typeof body.name !== "string" || !body.name.trim() ||
            !Number.isSafeInteger(body.size) || body.size <= 0) {
            return failure("Choose a non-empty file.", 400);
        }
        if (body.size > MAX_FILE_BYTES) return failure("The file exceeds the 10 GB limit.", 413);
        let entries;
        try {
            entries = folderEntries(body.entries, body.size);
        } catch (error) {
            return failure((error as Error).message, 400);
        }
        const ttl = body.ttl_seconds ?? FILE_LINK_SECONDS;
        if (!Number.isSafeInteger(ttl) || ttl < 1 || ttl > FILE_LINK_SECONDS ||
            (body.max_views !== undefined && (!Number.isSafeInteger(body.max_views) || body.max_views < 1))) {
            return failure("Choose a valid expiration and view limit.", 400);
        }

        await mkdir(transferDir, { recursive: true });
        await sweep(Date.now());
        const disk = await statfs(transferDir);
        let reserved = 0;
        let pending = 0;
        for (const upload of uploads.values()) {
            if (upload.pasteId) continue;
            pending++;
            reserved += upload.size - upload.received;
        }
        if (pending >= maxPending) return failure("The server is busy. Try again shortly.", 503);
        if (body.size + reserved + diskHeadroom > disk.bavail * disk.bsize) {
            return failure("There is not enough storage for this file right now.", 507);
        }

        const id = nanoid();
        uploads.set(id, {
            size: body.size,
            received: 0,
            caption: typeof body.caption === "string" ? body.caption.slice(0, 4000) : "",
            file: {
                name: body.name.replace(/[\\/\u0000-\u001f\u007f]/g, "_").trim().slice(0, 240),
                mime: entries ? "application/zip" : previewMime(body.mime),
                expiresAt: 0,
                entries,
            },
            ttl,
            maxViews: body.max_views,
            touched: Date.now(),
            writing: false,
        });
        return NextResponse.json({ uploadId: id });
    } catch (error) {
        console.error("Could not open file transfer:", error);
        return failure("Could not start the upload. Please try again.", 500);
    }
});

export const PUT = allowHosting(async (req: NextRequest) => {
    const id = req.headers.get("x-upload-id");
    const offsetValue = req.headers.get("x-upload-offset");
    const upload = id && transferIdPattern.test(id) ? uploads.get(id) : undefined;
    if (!id || !upload || Date.now() - upload.touched >= idleMs) {
        return failure("This upload expired. Start the file again.", 404);
    }
    if (!offsetValue || !/^\d+$/.test(offsetValue) || !req.body) {
        return failure("Missing upload part or offset.", 400);
    }
    const offset = Number(offsetValue);
    if (!Number.isSafeInteger(offset)) return failure("Invalid upload offset.", 400);
    if (upload.writing) return failure("The previous part is still uploading. Retry this part.", 409);
    if (offset < upload.received && (upload.received < upload.size || upload.pasteId)) return progress(upload);
    const length = Math.min(CHUNK_BYTES, upload.size - offset);
    const contentLength = req.headers.get("content-length");
    const finalizing = upload.received === upload.size && offset === Math.floor((upload.size - 1) / CHUNK_BYTES) * CHUNK_BYTES;
    if ((!finalizing && offset !== upload.received) || length <= 0 ||
        (contentLength !== null && Number(contentLength) !== length)) {
        return failure("Unexpected size or position for this upload part.", 400);
    }

    upload.writing = true;
    upload.touched = Date.now();
    const finalPath = path.join(transferDir, id);
    const partPath = finalPath + ".part";
    const metadataPath = finalPath + ".json";
    try {
        if (!finalizing) {
            let bytes = 0;
            const checkSize = new Transform({
                transform(chunk: Buffer, _encoding, done) {
                    bytes += chunk.length;
                    done(bytes > length ? new Error("Part is too large.") : null, chunk);
                },
            });
            try {
                await pipeline(Readable.fromWeb(req.body as Parameters<typeof Readable.fromWeb>[0]), checkSize,
                    createWriteStream(partPath, { flags: offset === 0 ? "w" : "r+", start: offset }));
                if (bytes !== length) throw new Error("Incomplete upload part.");
            } catch (error) {
                await truncate(partPath, offset).catch(() => {});
                const code = (error as NodeJS.ErrnoException).code;
                if (code === "ENOSPC" || code === "EDQUOT" || code === "EFBIG") {
                    console.warn("File Share storage rejected an upload chunk:", code, "at offset", offset);
                    return failure(code === "EFBIG" ? "The host reached its file size limit." : "The server ran out of storage during upload.", 507);
                }
                return failure("This upload part was interrupted. Retry the part.", 409);
            }
            upload.received += length;
        }

        if (upload.received === upload.size) {
            // Publish the file only after all parts arrive. A retry can finish publishing without re-uploading.
            if (await stat(partPath).catch(() => null)) await rename(partPath, finalPath);
            upload.file.expiresAt = Date.now() + upload.ttl * 1000;
            await writeFile(finalPath + ".meta", JSON.stringify(upload.file));
            await rename(finalPath + ".meta", metadataPath);
            upload.pasteId = await getAdapter().createPaste({
                content: upload.caption || "File Share",
                type: "mixed",
                file_url: `/uploads/${id}`,
                mime_type: upload.file.mime,
                ttl_seconds: upload.ttl,
                max_views: upload.maxViews,
            });
        }
        return progress(upload);
    } catch (error) {
        console.error("Could not complete file transfer:", error);
        return failure("Could not save this upload part. Please try again.", 500);
    } finally {
        upload.touched = Date.now();
        upload.writing = false;
    }
});
