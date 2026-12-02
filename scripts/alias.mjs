// Lets plain Node run the app's TypeScript: maps "@/x" to src/x and adds the ".ts" that Next.js lets imports leave out.
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const SRC = new URL("../src/", import.meta.url);

registerHooks({
  resolve(specifier, context, next) {
    let url = null;
    if (specifier.startsWith("@/")) url = new URL(specifier.slice(2), SRC);
    else if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) url = new URL(specifier, context.parentURL);
    if (url && !/\.[cm]?[jt]s$/.test(url.pathname)) {
      const file = fileURLToPath(url);
      const found = [".ts", "/index.ts"].map((ext) => file + ext).find(existsSync);
      if (found) return next(pathToFileURL(found).href, context);
    }
    return next(specifier.startsWith("@/") ? url.href : specifier, context); // leave other imports to Node
  },
});
