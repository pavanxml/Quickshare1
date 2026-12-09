import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { build, transform } from "esbuild";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import autoprefixer from "autoprefixer";

const output = "hosting-dist";
const backend = "https://quickshare1-xbzn.onrender.com";
await mkdir(output, { recursive: true });
await Promise.all([
    build({
        entryPoints: ["frontend-static/main.tsx"],
        outfile: output + "/app.js",
        bundle: true,
        minify: true,
        jsx: "automatic",
        define: {
            "process.env.NODE_ENV": '"production"',
            "process.env.NEXT_PUBLIC_PARCEL_API_ORIGIN": JSON.stringify(backend),
        },
    }),
    (async () => {
        const from = "src/app/globals.css";
        const input = await readFile(from, "utf8");
        const compiled = await postcss([tailwindcss, autoprefixer]).process(input, { from });
        const minified = await transform(compiled.css, { loader: "css", minify: true });
        await writeFile(output + "/app.css", minified.code);
    })(),
    copyFile("frontend-static/index.html", output + "/index.html"),
]);
