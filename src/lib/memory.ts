import { effectiveExpiry, shareExpiresAt, type CreatePasteOptions, type Paste, type StorageAdapter } from "./storage";
import { nanoid } from "nanoid";

export class MemoryAdapter implements StorageAdapter {
    private store = new Map<string, Paste>();

    async createPaste(options: CreatePasteOptions): Promise<string> {
        const id = nanoid(8);
        const now = Date.now();

        const paste: Paste = {
            id,
            content: options.content,
            type: options.type || 'text',
            file_url: options.file_url,
            mime_type: options.mime_type,
            views_left: options.max_views ?? null,
            initial_views: options.max_views ?? null,
            expires_at: shareExpiresAt(now, options.ttl_seconds),
            created_at: now,
        };

        this.store.set(id, paste);
        return id;
    }

    async fetchPaste(id: string, nowMs: number): Promise<Paste | null> {
        const paste = this.store.get(id);
        if (!paste) return null;

        // Check TTL
        const expires_at = effectiveExpiry(paste);
        if (nowMs >= expires_at) {
            this.store.delete(id);
            return null;
        }

        // Check Views
        let currentViews = paste.views_left;

        if (currentViews !== null) {
            if (currentViews <= 0) {
                return null;
            }
            // Decrement
            currentViews -= 1;
            paste.views_left = currentViews;
        }

        // Since this is memory, the object mutation is "atomic" enough for single-threaded nodejs event loop
        return { ...paste, expires_at, views_left: currentViews };
    }

    async purgeExpired(nowMs: number): Promise<void> {
        for (const [id, paste] of this.store) {
            if (effectiveExpiry(paste) <= nowMs) this.store.delete(id);
        }
    }

    async isHealthy(): Promise<boolean> {
        return true;
    }
}
