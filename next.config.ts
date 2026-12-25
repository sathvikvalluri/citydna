import type { NextConfig } from "next";

// Static export: every calculation runs in the browser, so there is no server
// that could receive (or log) a salary. See docs in ARCHITECTURE.md.
const config: NextConfig = { output: "export", trailingSlash: true, reactStrictMode: true };
export default config;
