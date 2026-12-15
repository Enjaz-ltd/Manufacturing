// Runs scripts/seed.ts with TypeScript and the "@/" alias (jiti).
import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..").replace(/\\/g, "/") + "/";
const jiti = createJiti(import.meta.url, { alias: { "@/": root } });
await jiti.import(process.argv[2] ?? "./seed.ts");
