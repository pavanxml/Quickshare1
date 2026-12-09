import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { Readable, type PassThrough } from "node:stream";
import { NextRequest } from "next/server";
import { ZipFile } from "yazl";
import { legacyFileExpiry, legacyFilePattern, previewMime, transferDir, transferIdPattern, uploadDir, type TransferFile } from "@/lib/transfer-files";

const legacyMime: Record<string, string> = {
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
    ".gif": "image/gif", ".avif": "image/avif", ".mp4": "video/mp4", ".webm": "video/webm",
    ".mov": "video/quicktime", ".ogv": "video/ogg",
};

function byteRange(header: string, size: number) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(header);
    if (!match || (!match[1] && !match[2])) return null;
    const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end) return null;
    return { start, end };
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ filename: string }> }) {
    const { filename } = await params;
    const transfer = transferIdPattern.test(filename);
    if (!transfer && !legacyFilePattern.test(filename)) {
        return new Response("File not found", { status: 404 });
    }
    const filePath = path.join(transfer ? transferDir : uploadDir, filename);
    try {
        const { size, mtimeMs } = await stat(filePath);
        const file: TransferFile = transfer
            ? JSON.parse(await readFile(filePath + ".json", "utf8"))
            : {
                name: filename,
                mime: legacyMime[path.extname(filename).toLowerCase()] || "application/octet-stream",
                expiresAt: await legacyFileExpiry(filePath, mtimeMs),
            };
        if (Date.now() >= file.expiresAt) return new Response("File has expired", { status: 404 });
        const mime = file.entries ? "application/zip" : previewMime(file.mime);
        const disposition = file.entries || mime === "application/octet-stream" || request.nextUrl.searchParams.has("download")
            ? "attachment"
            : "inline";
        const name = encodeURIComponent(Buffer.from(file.name, "utf8").toString("utf8"))
            .replace(/['()*]/g, char => "%" + char.charCodeAt(0).toString(16));
        const headers = new Headers({
            "Accept-Ranges": "bytes",
            "Cache-Control": "private, no-store",
            "Content-Type": mime,
            "Content-Disposition": `${disposition}; filename*=UTF-8''${name}`,
            "X-Content-Type-Options": "nosniff",
        });

        if (file.entries) {
            const zip = new ZipFile();
            const output = zip.outputStream as PassThrough;
            zip.on("error", error => output.destroy(error));
            let offset = 0;
            for (const entry of file.entries) {
                const start = offset;
                offset += entry.size;
                if (entry.size === 0) {
                    zip.addBuffer(Buffer.alloc(0), entry.path, { compress: false });
                } else {
                    zip.addReadStreamLazy(entry.path, { compress: false, size: entry.size }, callback => {
                        callback(null, createReadStream(filePath, { start, end: start + entry.size - 1, signal: request.signal }));
                    });
                }
            }
            if (offset !== size) return new Response("The folder is incomplete", { status: 404 });
            headers.delete("Accept-Ranges");
            zip.end();
            return new Response(Readable.toWeb(output) as ReadableStream<Uint8Array>, { headers });
        }

        const requestedRange = request.headers.get("range");
        const range = requestedRange ? byteRange(requestedRange, size) : null;
        if (requestedRange && !range) {
            headers.set("Content-Range", `bytes */${size}`);
            return new Response(null, { status: 416, headers });
        }
        if (range) headers.set("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
        headers.set("Content-Length", String(range ? range.end - range.start + 1 : size));
        const stream = createReadStream(filePath, { ...range, signal: request.signal });
        return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
            status: range ? 206 : 200,
            headers,
        });
    } catch {
        return new Response("File not found", { status: 404 });
    }
}
