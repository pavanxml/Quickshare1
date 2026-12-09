const origins = new Set([
    "https://file-share-pavanxml.web.app",
    "https://file-share-pavanxml.firebaseapp.com",
]);

function setCors(request: Request, response: Response) {
    response.headers.append("Vary", "Origin");
    const origin = request.headers.get("origin");
    if (origin && origins.has(origin)) response.headers.set("Access-Control-Allow-Origin", origin);
    return response;
}

export function hostingOptions(request: Request) {
    const response = setCors(request, new Response(null, { status: 204 }));
    if (response.headers.has("Access-Control-Allow-Origin")) {
        response.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
        response.headers.set("Access-Control-Allow-Headers", "Content-Type, X-Upload-Id, X-Upload-Offset");
        response.headers.set("Access-Control-Max-Age", "600");
    }
    return response;
}

export function allowHosting<T extends Request>(handler: (request: T) => Promise<Response>) {
    return async (request: T) => setCors(request, await handler(request));
}
