"use client";

import { useState, useRef } from "react";
import { FileUp, FolderOpen } from "lucide-react";
import { APP_NAME } from "@/lib/brand";
import { backendUrl, connectTransferServer, warmTransferServer } from "@/lib/backend-url";
import { sendFile, sendFolder } from "@/lib/upload-file";
import { FILE_LINK_SECONDS } from "@/lib/transfer-limits";

const GlassCard = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
    <div className={`backdrop-blur-xl bg-white/10 border border-white/20 shadow-[0_8px_32px_0_rgba(31,38,135,0.37)] rounded-2xl ${className}`}>
        {children}
    </div>
);

export default function Home() {
    const [mode, setMode] = useState<'text' | 'video' | 'url'>('text');
    const [content, setContent] = useState("");
    const [file, setFile] = useState<File | null>(null);
    const [folder, setFolder] = useState<File[]>([]);
    const [ttl, setTtl] = useState<string>("");
    const [maxViews, setMaxViews] = useState<string>("");
    const [result, setResult] = useState<{ id: string; url: string } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [progress, setProgress] = useState(0);
    const [copied, setCopied] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const folderInputRef = useRef<HTMLInputElement>(null);
    const selection = file?.name || folder[0]?.webkitRelativePath.split("/")[0];
    const selectedSize = file?.size ?? folder.reduce((size, entry) => size + entry.size, 0);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        setResult(null);
        setProgress(0);

        try {
            if (mode === 'video' && !file && !folder.length) throw new Error("Choose a file or folder.");
            await connectTransferServer();
            if (mode === 'video') {
                const details = {
                    caption: content,
                    ttl_seconds: ttl ? Number(ttl) : FILE_LINK_SECONDS,
                    max_views: maxViews ? Number(maxViews) : undefined,
                };
                const report = (value: number) => setProgress(previous => Math.max(previous, value));
                setResult(await (file ? sendFile(file, details, report) : sendFolder(folder, details, report)));

            } else {
                // Text or URL
                const body: any = {
                    content,
                    type: mode,
                    ttl_seconds: ttl ? parseInt(ttl) : undefined,
                    max_views: maxViews ? parseInt(maxViews) : undefined
                };

                const res = await fetch(backendUrl("/api/pastes"), {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(body),
                });

                const data = await res.json().catch(() => null);
                if (!res.ok || !data?.url) throw new Error(data?.error || "The transfer server is warming up. Please try again shortly.");
                setResult(data);
            }
        } catch (err) {
            setError(err instanceof TypeError
                ? "The transfer server may still be starting. Please try again shortly."
                : err instanceof Error ? err.message : "Could not create the share link. Please try again.");
        } finally {
            setLoading(false);
            if (mode !== 'video') setProgress(0);
        }
    };

    const handleCopy = () => {
        if (result?.url) {
            navigator.clipboard.writeText(result.url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }
    };

    return (
        <main className="min-h-screen relative overflow-hidden flex flex-col items-center justify-center p-4">
            {/* Dynamic Background */}
            <div className="absolute inset-0 bg-neutral-900 z-0">
                <div className="absolute top-[-20%] left-[-20%] w-[50%] h-[50%] rounded-full bg-purple-600/30 blur-[100px] animate-pulse" />
                <div className="absolute bottom-[-20%] right-[-20%] w-[50%] h-[50%] rounded-full bg-blue-600/30 blur-[100px] animate-pulse delay-1000" />
            </div>

            <div className="w-full max-w-2xl z-10">
                <header className="mb-12 text-center">
                    <h1 className="text-6xl font-black tracking-tighter mb-4 bg-gradient-to-br from-white via-white to-white/50 bg-clip-text text-transparent drop-shadow-sm">
                        {APP_NAME}
                    </h1>
                    <p className="text-lg text-white/60 font-light tracking-wide">
                        Share files, folders, notes, and links.
                    </p>
                </header>

                {result ? (
                    <GlassCard className="p-8 animate-in fade-in zoom-in duration-300 border-green-500/30">
                        <div className="text-center mb-8">
                            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-green-500/20 text-green-400 mb-4 ring-1 ring-green-500/50">
                                <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                            </div>
                            <h2 className="text-2xl font-bold text-white mb-2">Ready to Share</h2>
                            <p className="text-white/50 text-sm">Your secure link has been generated.</p>
                        </div>

                        <div className="space-y-6">
                            <div className="bg-black/30 p-2 rounded-xl flex items-center gap-2 border border-white/5 group transition-all hover:border-white/20">
                                <input
                                    readOnly
                                    value={result.url}
                                    className="flex-1 bg-transparent border-none text-white/90 text-sm font-mono px-4 focus:ring-0 outline-none"
                                />
                                <button
                                    onClick={handleCopy}
                                    className="p-3 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-all active:scale-95"
                                >
                                    {copied ? (
                                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                                    ) : (
                                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                                    )}
                                </button>
                            </div>

                            <div className="flex gap-4">
                                <a
                                    href={result.url}
                                    target="_blank"
                                    className="flex-1 text-center bg-indigo-600 hover:bg-indigo-500 text-white py-3 rounded-xl font-medium transition-all shadow-lg shadow-indigo-500/25"
                                >
                                    Visit Link
                                </a>
                                <button
                                    onClick={() => {
                                        setResult(null);
                                        setContent("");
                                        setFile(null);
                                        setTtl("");
                                        setMaxViews("");
                                        setProgress(0);
                                    }}
                                    className="flex-1 text-center bg-white/5 hover:bg-white/10 text-white/80 py-3 rounded-xl font-medium transition-all border border-white/5"
                                >
                                    Create Another
                                </button>
                            </div>
                        </div>
                    </GlassCard>
                ) : (
                    <GlassCard className="p-1">
                        <div className="flex p-1 bg-black/20 rounded-xl mb-6 backdrop-blur-md overflow-x-auto">
                            <button
                                onClick={() => setMode('text')}
                                className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-lg text-sm font-bold transition-all whitespace-nowrap ${mode === 'text'
                                    ? 'bg-white/10 text-white shadow-sm'
                                    : 'text-white/40 hover:text-white/70'
                                    }`}
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                                Text Note
                            </button>
                            <button
                                onClick={() => setMode('video')}
                                className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-lg text-sm font-bold transition-all whitespace-nowrap ${mode === 'video'
                                    ? 'bg-white/10 text-white shadow-sm'
                                    : 'text-white/40 hover:text-white/70'
                                    }`}
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                                Files & Folders
                            </button>
                            <button
                                onClick={() => setMode('url')}
                                className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-lg text-sm font-bold transition-all whitespace-nowrap ${mode === 'url'
                                    ? 'bg-white/10 text-white shadow-sm'
                                    : 'text-white/40 hover:text-white/70'
                                    }`}
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>
                                Website
                            </button>
                        </div>

                        <form onSubmit={handleSubmit} onFocus={warmTransferServer} className="px-6 pb-6">
                            {mode === 'text' && (
                                <div className="mb-6 group">
                                    <textarea
                                        value={content}
                                        onChange={(e) => setContent(e.target.value)}
                                        required
                                        rows={8}
                                        placeholder="Type your secure message here..."
                                        className="w-full bg-black/20 border-2 border-transparent focus:border-white/10 rounded-xl p-4 text-white placeholder-white/30 focus:outline-none focus:bg-black/30 transition-all resize-none font-mono text-sm leading-relaxed"
                                    />
                                </div>
                            )}

                            {mode === 'url' && (
                                <div className="mb-6 group">
                                    <input
                                        type="url"
                                        value={content}
                                        onChange={(e) => setContent(e.target.value)}
                                        required
                                        placeholder="https://example.com"
                                        className="w-full bg-black/20 border-2 border-transparent focus:border-white/10 rounded-xl p-4 text-white placeholder-white/30 focus:outline-none focus:bg-black/30 transition-all text-sm leading-relaxed"
                                    />
                                </div>
                            )}

                            {mode === 'video' && (
                                <div className="mb-6 space-y-4">
                                    <div className="rounded-xl border border-dashed border-white/20 bg-black/10 p-4 text-center">
                                        <input
                                            ref={fileInputRef}
                                            type="file"
                                            className="hidden"
                                            onChange={(event) => {
                                                const nextFile = event.currentTarget.files?.[0];
                                                if (nextFile) { setFile(nextFile); setFolder([]); setError(null); }
                                                event.currentTarget.value = "";
                                            }}
                                        />
                                        <input ref={folderInputRef} type="file" className="hidden" {...{ webkitdirectory: "" }}
                                            onChange={(event) => {
                                                const files = Array.from(event.currentTarget.files ?? []);
                                                if (files.length) { setFolder(files); setFile(null); setError(null); }
                                                event.currentTarget.value = "";
                                            }}
                                        />
                                        <div className="flex flex-wrap justify-center gap-2">
                                            <button type="button" disabled={loading} onClick={() => fileInputRef.current?.click()}
                                                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-white/10 px-3 text-sm font-semibold text-white hover:bg-white/20">
                                                <FileUp size={17} aria-hidden="true" /> Choose file
                                            </button>
                                            <button type="button" disabled={loading} onClick={() => {
                                                if (folderInputRef.current && "webkitdirectory" in folderInputRef.current) folderInputRef.current.click();
                                                else setError("This browser cannot pick folders. Select a ZIP file instead.");
                                            }} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-white/10 px-3 text-sm font-semibold text-white hover:bg-white/20">
                                                <FolderOpen size={17} aria-hidden="true" /> Choose folder
                                            </button>
                                        </div>
                                        {selection ? (
                                            <div className="mt-3">
                                                <p className="break-all font-medium text-white">{selection}</p>
                                                <p className="text-sm text-white/65">
                                                    {folder.length > 0 && `${folder.length} files · ZIP download · `}
                                                    {selectedSize >= 1e9 ? `${(selectedSize / 1e9).toFixed(2)} GB` : `${(selectedSize / 1e6).toFixed(2)} MB`}
                                                </p>
                                            </div>
                                        ) : (
                                            <p className="mt-3 text-sm text-white/60">Up to 10 GB per file or folder</p>
                                        )}
                                    </div>
                                    <textarea
                                        value={content}
                                        onChange={(e) => setContent(e.target.value)}
                                        rows={2}
                                        maxLength={4000}
                                        placeholder="Add a caption (optional)..."
                                        className="w-full bg-black/20 border-2 border-transparent focus:border-white/10 rounded-xl p-4 text-white placeholder-white/30 focus:outline-none focus:bg-black/30 transition-all resize-none font-sans text-sm"
                                    />
                                    {loading && progress > 0 && (
                                        <div className="w-full bg-white/10 rounded-full h-2 overflow-hidden">
                                            <div
                                                className="bg-green-500 h-full transition-all duration-300 ease-out"
                                                style={{ width: `${progress}%` }}
                                            />
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="grid grid-cols-2 gap-4 mb-6">
                                <div>
                                    <label className="block text-xs font-semibold text-white/40 uppercase tracking-wider mb-2 pl-1">
                                        Expires in
                                    </label>
                                    <div className="relative">
                                        <select
                                            value={mode === 'video' && !ttl ? String(FILE_LINK_SECONDS) : ttl}
                                            onChange={(e) => setTtl(e.target.value)}
                                            className="w-full bg-black/20 text-white rounded-xl p-3 text-sm border border-transparent focus:border-white/10 outline-none appearance-none cursor-pointer hover:bg-black/30 transition-colors"
                                        >
                                            {mode !== 'video' && <option value="" className="bg-neutral-800">Never</option>}
                                            <option value="60" className="bg-neutral-800">1 Minute</option>
                                            <option value="300" className="bg-neutral-800">5 Minutes</option>
                                            <option value="3600" className="bg-neutral-800">1 Hour</option>
                                            <option value="86400" className="bg-neutral-800">1 Day</option>
                                        </select>
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-white/40 uppercase tracking-wider mb-2 pl-1">
                                        View Limit
                                    </label>
                                    <input
                                        type="number"
                                        min="1"
                                        value={maxViews}
                                        onChange={(e) => setMaxViews(e.target.value)}
                                        placeholder="No Limit"
                                        className="w-full bg-black/20 text-white rounded-xl p-3 text-sm border border-transparent focus:border-white/10 outline-none placeholder-white/20"
                                    />
                                </div>
                            </div>

                            {error && (
                                <div className="mb-6 p-4 bg-red-500/10 border border-red-500/20 text-red-200 rounded-lg text-sm flex items-center gap-2">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                                    {error}
                                </div>
                            )}

                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full bg-white text-black font-bold py-4 rounded-xl shadow-[0_0_20px_rgba(255,255,255,0.3)] hover:shadow-[0_0_30px_rgba(255,255,255,0.5)] transition-all transform hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {loading ? (mode === 'video' && progress > 0 ? `Uploading ${progress}%` : "Connecting to server…") : "Create Share Link"}
                            </button>
                        </form>
                    </GlassCard>
                )}
            </div>

            {/* Footer */}
            <div className="absolute bottom-4 text-white/20 text-xs font-light">
                Secure. Private. Ephemeral.
            </div>
        </main>
    );
}
