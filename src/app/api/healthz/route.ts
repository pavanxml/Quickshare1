import { getAdapter } from "@/lib/factory";
import { NextResponse } from "next/server";
import { allowHosting, hostingOptions } from "@/lib/hosting-cors";

export const dynamic = 'force-dynamic';

export const OPTIONS = hostingOptions;
export const GET = allowHosting(async () => {
    const adapter = getAdapter();
    const healthy = await adapter.isHealthy();

    if (!healthy) {
        return NextResponse.json({ ok: false }, { status: 503 });
    }

    return NextResponse.json({ ok: true });
});
