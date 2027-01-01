/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Keep these server-only packages out of the webpack server bundle so
  // Vercel's file tracer follows their real `require()` graph instead of
  // bundling them (they have native/dynamic requires that do not bundle well).
  experimental: {
    serverComponentsExternalPackages: ["firebase-admin", "mongoose", "mongodb"],
    // The real fix for the module-load crash lives in package.json `overrides`:
    // `lru-cache` is pinned to v10, which has no "module-sync" export condition.
    // v11 shipped a "module-sync" (ESM) entry that Node 22.10+ selects for
    // require(), while Vercel's file tracer resolves the "require" (CJS) entry —
    // so the file Node actually loads was never traced and every route that
    // imports firebase-admin (-> jwks-rsa -> lru-cache) died with
    // MODULE_NOT_FOUND, served as an opaque HTML 500. Pinning removes the split
    // entirely. This small include is a belt-and-suspenders safety net.
    // Upstream context: https://github.com/vercel/next.js/issues/90567
    outputFileTracingIncludes: {
      "/**": ["./node_modules/lru-cache/**/*"],
    },
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "coresg-normal.trae.ai",
        port: "",
        pathname: "/api/ide/v1/text_to_image/**",
      },
    ],
  },
  async headers() {
    return [
      {
        // API responses are per-user (they depend on the Authorization
        // header), so they must never be cached publicly or shared between
        // users. The handlers are already dynamic; this makes it explicit.
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }],
      },
    ];
  },
};

export default nextConfig;
