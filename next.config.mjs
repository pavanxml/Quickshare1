/** @type {import('next').NextConfig} */
const nextConfig = {
    serverExternalPackages: ["better-sqlite3", "@google-cloud/firestore"],
};

export default nextConfig;
