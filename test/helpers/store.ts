import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import { openStore, type OpenStoreOptions } from "../../src/db/index.js";

/**
 * Node finds the wasm binary itself; a browser has to be told where to fetch
 * it, which is exactly what an app bundled with Vite does.
 */
export function openTestStore(options: OpenStoreOptions = {}) {
  const inBrowser = typeof window !== "undefined";
  return openStore(inBrowser ? { locateFile: () => wasmUrl, ...options } : options);
}
