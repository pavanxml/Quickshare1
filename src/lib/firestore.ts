import { Firestore } from "@google-cloud/firestore";
import { nanoid } from "nanoid";
import type { CreatePasteOptions, Paste, StorageAdapter } from "./storage";

export class FirestoreAdapter implements StorageAdapter {
    private readonly db: Firestore;

    constructor(keyFilename: string, private readonly previous: StorageAdapter) {
        this.db = new Firestore({ keyFilename, ignoreUndefinedProperties: true });
    }

    async createPaste(options: CreatePasteOptions): Promise<string> {
        const id = nanoid(8);
        const now = Date.now();
        const paste: Paste = {
            id,
            content: options.content,
            type: options.type || "text",
            file_url: options.file_url,
            mime_type: options.mime_type,
            views_left: options.max_views ?? null,
            initial_views: options.max_views ?? null,
            expires_at: options.ttl_seconds ? now + options.ttl_seconds * 1000 : null,
            created_at: now,
        };
        await this.db.collection("shares").doc(id).create(paste);
        return id;
    }

    async fetchPaste(id: string, nowMs: number): Promise<Paste | null> {
        if (!/^[A-Za-z0-9_-]{8}$/.test(id)) return null;
        const reference = this.db.collection("shares").doc(id);
        const paste = await this.db.runTransaction(async transaction => {
            const document = await transaction.get(reference);
            if (!document.exists) return undefined;
            const data = document.data() as Paste;
            if (data.expires_at !== null && nowMs >= data.expires_at) return null;
            if (data.views_left === null) return data;
            if (data.views_left <= 0) return null;
            const views_left = data.views_left - 1;
            transaction.update(reference, { views_left });
            return { ...data, views_left };
        });
        return paste === undefined ? this.previous.fetchPaste(id, nowMs) : paste;
    }

    async isHealthy(): Promise<boolean> {
        try {
            await this.db.collection("shares").doc("_health").get();
            return true;
        } catch (error) {
            console.error("File Share database connection failed:", error instanceof Error ? error.message : error);
            return false;
        }
    }
}
