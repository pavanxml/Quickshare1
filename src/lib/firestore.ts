import { Firestore } from "@google-cloud/firestore";
import { nanoid } from "nanoid";
import { effectiveExpiry, shareExpiresAt, type CreatePasteOptions, type Paste, type StorageAdapter } from "./storage";
import { SHARE_LIFETIME_SECONDS } from "./transfer-limits";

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
            expires_at: shareExpiresAt(now, options.ttl_seconds),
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
            const expires_at = effectiveExpiry(data);
            if (nowMs >= expires_at) return null;
            if (data.views_left === null) return { ...data, expires_at };
            if (data.views_left <= 0) return null;
            const views_left = data.views_left - 1;
            transaction.update(reference, { views_left });
            return { ...data, expires_at, views_left };
        });
        return paste === undefined ? this.previous.fetchPaste(id, nowMs) : paste;
    }

    async purgeExpired(nowMs: number): Promise<void> {
        const shares = this.db.collection("shares").select("created_at", "expires_at").limit(250);
        for (const query of [
            shares.where("created_at", "<=", nowMs - SHARE_LIFETIME_SECONDS * 1000),
            shares.where("expires_at", "<=", nowMs),
        ]) {
            for (let batchNumber = 0; batchNumber < 4; batchNumber++) {
                const snapshot = await query.get();
                const expired = snapshot.docs.filter(document => effectiveExpiry(document.data() as Paste) <= nowMs);
                if (!expired.length) break;
                const batch = this.db.batch();
                for (const document of expired) batch.delete(document.ref);
                await batch.commit();
                if (snapshot.size < 250) break;
            }
        }
        await this.previous.purgeExpired?.(nowMs);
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
