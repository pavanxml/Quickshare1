import { CHUNK_BYTES, MAX_FILE_BYTES, MAX_FOLDER_FILES, type FolderEntry } from "./transfer-limits";
import { backendUrl } from "./backend-url";

interface FileDetails {
    caption: string;
    ttl_seconds?: number;
    max_views?: number;
}

interface UploadSource {
    name: string;
    size: number;
    mime: string;
    entries?: FolderEntry[];
    part(offset: number, end: number): Blob;
}

class PartError extends Error {
    constructor(message: string, readonly canRetry: boolean) {
        super(message);
    }
}

function uploadPart(id: string, offset: number, part: Blob, report: (loaded: number) => void) {
    return new Promise<{ received: number; id?: string }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", backendUrl("/api/file-transfers"));
        xhr.responseType = "json";
        xhr.timeout = 5 * 60 * 1000;
        xhr.setRequestHeader("Content-Type", "application/octet-stream");
        xhr.setRequestHeader("x-upload-id", id);
        xhr.setRequestHeader("x-upload-offset", String(offset));
        xhr.upload.onprogress = event => report(event.loaded);
        xhr.onload = () => {
            if (xhr.status === 200 && Number.isSafeInteger(xhr.response?.received)) {
                resolve(xhr.response);
                return;
            }
            const retry = xhr.status === 409 || xhr.status === 429 || (xhr.status >= 500 && xhr.status !== 507);
            reject(new PartError(xhr.response?.error || `Upload failed (HTTP ${xhr.status}).`, retry));
        };
        xhr.onerror = xhr.ontimeout = () => reject(new PartError("The connection was interrupted.", true));
        xhr.send(part);
    });
}

export function sendFile(file: File, details: FileDetails, onProgress: (progress: number) => void) {
    return sendUpload({
        name: file.name, size: file.size, mime: file.type,
        part: (offset, end) => file.slice(offset, end),
    }, details, onProgress);
}

export function sendFolder(files: File[], details: FileDetails, onProgress: (progress: number) => void) {
    if (!files.length || files.length > MAX_FOLDER_FILES) {
        throw new Error(`Choose a folder with up to ${MAX_FOLDER_FILES.toLocaleString("en-US")} files.`);
    }
    const entries = files.map(file => ({ path: file.webkitRelativePath, size: file.size }));
    const size = entries.reduce((sum, entry) => sum + entry.size, 0);
    if (!size) throw new Error("Choose a folder with at least one non-empty file.");
    const root = entries[0].path.split("/")[0];
    let index = 0;
    let position = 0;
    return sendUpload({
        name: root + ".zip", size, mime: "application/zip", entries,
        part(offset, end) {
            let remaining = end - offset;
            const pieces: Blob[] = [];
            while (remaining > 0) {
                const file = files[index];
                const bytes = Math.min(file.size - position, remaining);
                if (bytes > 0) pieces.push(file.slice(position, position + bytes));
                remaining -= bytes;
                position += bytes;
                if (position === file.size) {
                    index++;
                    position = 0;
                }
            }
            return new Blob(pieces);
        },
    }, details, onProgress);
}

async function sendUpload(source: UploadSource, details: FileDetails, onProgress: (progress: number) => void) {
    const { name, size, mime, entries } = source;
    if (size === 0) throw new Error("Choose a non-empty file.");
    if (size > MAX_FILE_BYTES) throw new Error("Choose a file or folder up to 10 GB.");

    const start = await fetch(backendUrl("/api/file-transfers"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...details, name, size, mime, entries }),
    });
    const session = await start.json().catch(() => null);
    if (!start.ok || !session?.uploadId) {
        throw new Error(session?.error || "Could not start the upload. Please try again.");
    }

    let offset = 0;
    while (offset < size) {
        const end = Math.min(offset + CHUNK_BYTES, size);
        const part = source.part(offset, end);
        const report = (loaded: number) => onProgress(Math.min(99, Math.floor((offset + loaded) / size * 100)));
        let retries = 0;
        while (true) {
            try {
                const uploaded = await uploadPart(session.uploadId, offset, part, report);
                if (uploaded.received !== end || (end === size && !uploaded.id)) {
                    throw new Error("Could not verify this upload part.");
                }
                offset = end;
                if (uploaded.id) {
                    onProgress(100);
                    const url = new URL(backendUrl(`/p/${uploaded.id}`), window.location.origin);
                    return { id: uploaded.id, url: url.href };
                }
                break;
            } catch (error) {
                if (!(error instanceof PartError) || !error.canRetry || retries === 3) throw error;
                await new Promise(resolve => setTimeout(resolve, 500 * 2 ** retries++));
            }
        }
    }
    throw new Error("The upload finished without a share link.");
}
