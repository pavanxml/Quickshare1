import { NextRequest, NextResponse } from "next/server";

const hostingOrigins = new Set([
    "https://file-share-pavanxml.web.app",
    "https://file-share-pavanxml.firebaseapp.com",
]);

export function middleware(request: NextRequest) {
    const origin = request.headers.get("origin");
    const response = request.method === "OPTIONS"
        ? new NextResponse(null, { status: 204 })
        : NextResponse.next();
    response.headers.append("Vary", "Origin");
    if (origin && hostingOrigins.has(origin)) {
        response.headers.set("Access-Control-Allow-Origin", origin);
        response.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
        response.headers.set("Access-Control-Allow-Headers", "Content-Type, X-Upload-Id, X-Upload-Offset");
        response.headers.set("Access-Control-Max-Age", "600");
    }
    return response;
}

export const config = {
    matcher: ["/api/healthz", "/api/pastes", "/api/file-transfers"],
};
