const apiOrigin = process.env.NEXT_PUBLIC_PARCEL_API_ORIGIN || "";

export function backendUrl(path: string) {
    return apiOrigin ? new URL(path, apiOrigin).href : path;
}

let warmRequest: Promise<void> | undefined;
let readyUntil = 0;

export function connectTransferServer() {
    if (!apiOrigin || Date.now() < readyUntil) return Promise.resolve();
    warmRequest ??= waitForTransferServer().then(() => {
        readyUntil = Date.now() + 10 * 60 * 1000;
    }).finally(() => {
        warmRequest = undefined;
    });
    return warmRequest;
}

export function warmTransferServer() {
    void connectTransferServer().catch(() => {});
}

async function waitForTransferServer() {
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
        try {
            const response = await fetch(backendUrl("/api/healthz"), {
                cache: "no-store",
                signal: AbortSignal.timeout(Math.min(65_000, deadline - Date.now())),
            });
            if (response.ok && (await response.json()).ok === true) return;
        } catch {
            // Render's startup screen may briefly replace the API response.
        }
        await new Promise(resolve => setTimeout(resolve, 2000));
    }
    throw new Error("The transfer server hasn’t started yet. Please try again shortly.");
}
