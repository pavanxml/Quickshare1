import { getAdapter } from "@/lib/factory";
import { NextRequest, NextResponse } from "next/server";
import { mkdir, rename, rm, writeFile } from "fs/promises";
import { createWriteStream } from "fs";
import path from "path";
import { nanoid } from "nanoid";
import { pipeline } from "stream/promises";
import { Readable, Transform } from "stream";
import { uploadDir } from "@/lib/transfer-files";
import { MAX_FILE_BYTES, shareLifetime } from "@/lib/transfer-limits";
import { shareExpiresAt } from "@/lib/storage";
import { allowHosting, hostingOptions } from "@/lib/hosting-cors";

// Disable default body parser for streaming is not needed in App Router as it uses web standards
// export const config = {
//     api: {
//         bodyParser: false,
//     },
// };

export const OPTIONS = hostingOptions;
export const POST = allowHosting(async (req: NextRequest) => {
    try {
        const contentType = req.headers.get("content-type") || "";
        const metaHeader = req.headers.get("x-paste-meta");

        // 1. Handle JSON (Text, URL)
        if (!metaHeader && contentType.includes("application/json")) {
            // Manually parse body because bodyParser is false
            const chunks = [];
            for await (const chunk of req.body as any) {
                chunks.push(chunk);
            }
            const bodyText = Buffer.concat(chunks).toString('utf-8');
            const body = JSON.parse(bodyText);

            // Validation
            if (!body.content || typeof body.content !== "string" || body.content.trim().length === 0) {
                return NextResponse.json({ error: "Content is required." }, { status: 400 });
            }
            const ttl = shareLifetime(body.ttl_seconds);
            if (ttl === null) {
                return NextResponse.json({ error: "Choose an expiration of up to 2 days." }, { status: 400 });
            }

            const adapter = getAdapter();
            const id = await adapter.createPaste({
                content: body.content,
                type: body.type || 'text',
                ttl_seconds: ttl,
                max_views: body.max_views ? Number(body.max_views) : undefined,
            });

            const host = req.headers.get("host") || "localhost:3000";
            const protocol = req.headers.get("x-forwarded-proto") || "http";
            const url = `${protocol}://${host}/p/${id}`;

            return NextResponse.json({ id, url });
        }

        // 2. Handle Binary Stream (File/Video)
        // We expect raw file body or binary stream.

        const isMultipart = contentType.includes("multipart/form-data");
        const isBinary = contentType === "application/octet-stream" || contentType.startsWith("video/") || contentType.startsWith("image/") || contentType.startsWith("application/");

        if (metaHeader || isBinary || isMultipart) {
            if (!metaHeader) {
                return NextResponse.json({ error: "Missing x-paste-meta header for streaming upload." }, { status: 400 });
            }
            if (Number(req.headers.get("content-length")) > MAX_FILE_BYTES) {
                return NextResponse.json({ error: "The file exceeds the 10 GB limit." }, { status: 413 });
            }

            let meta: any;
            try {
                meta = JSON.parse(metaHeader);
            } catch (e) {
                return NextResponse.json({ error: "Invalid x-paste-meta header JSON." }, { status: 400 });
            }

            if (!req.body || !meta || typeof meta !== "object" || Array.isArray(meta)) {
                return NextResponse.json({ error: "No file body." }, { status: 400 });
            }
            const ttl = shareLifetime(meta.ttl_seconds);
            if (ttl === null) {
                return NextResponse.json({ error: "Choose an expiration of up to 2 days." }, { status: 400 });
            }

            const ext = typeof meta.extension === "string" && /^\.[A-Za-z0-9]{1,16}$/.test(meta.extension) ? meta.extension : ".bin";
            const filename = `${nanoid()}${ext}`;
            await mkdir(uploadDir, { recursive: true });
            const filePath = path.join(uploadDir, filename);
            const expiryPath = filePath + ".meta";
            const pendingExpiryPath = expiryPath + ".tmp";

            let bytes = 0;
            const checkSize = new Transform({
                transform(chunk: Buffer, _encoding, done) {
                    bytes += chunk.length;
                    done(bytes > MAX_FILE_BYTES ? new Error("The file exceeds the 10 GB limit.") : null, chunk);
                },
            });
            let id;
            try {
                await pipeline(Readable.fromWeb(req.body as Parameters<typeof Readable.fromWeb>[0]),
                    checkSize, createWriteStream(filePath));
                await writeFile(pendingExpiryPath, JSON.stringify({ expiresAt: shareExpiresAt(Date.now(), ttl) }));
                await rename(pendingExpiryPath, expiryPath);
                id = await getAdapter().createPaste({
                    content: meta.content || "File Share",
                    type: "mixed",
                    file_url: `/uploads/${filename}`,
                    mime_type: meta.mime_type || "application/octet-stream",
                    ttl_seconds: ttl,
                    max_views: meta.max_views ? Number(meta.max_views) : undefined,
                });
            } catch (error) {
                await Promise.allSettled([filePath, expiryPath, pendingExpiryPath].map(file => rm(file, { force: true })));
                if (bytes > MAX_FILE_BYTES) {
                    return NextResponse.json({ error: "The file exceeds the 10 GB limit." }, { status: 413 });
                }
                throw error;
            }

            const host = req.headers.get("host") || "localhost:3000";
            const protocol = req.headers.get("x-forwarded-proto") || "http";
            const url = `${protocol}://${host}/p/${id}`;

            return NextResponse.json({ id, url });
        }

        return NextResponse.json({ error: "Unsupported Content-Type" }, { status: 400 });

    } catch (error) {
        console.error("Create paste error:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
});
