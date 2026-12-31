/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Keep these server-only packages out of the webpack server bundle so
  // Vercel's file tracer follows their real `require()` graph. Bundling
  // `firebase-admin` makes the tracer pick the wrong export condition for the
  // transitive `lru-memoizer` → `lru-cache` dependency and drop
  // `dist/esm/node/index.min.js`, which crashes every route that imports the
  // auth/database chain at module load (serving an opaque HTML 500).
  experimental: {
    serverComponentsExternalPackages: ["firebase-admin", "mongoose", "mongodb"],
    // Vercel's file tracer resolves the "require" export condition, but Node
    // 22.10+ makes require() prefer the newer "module-sync" condition. For
    // these packages those conditions point at different files, so only the
    // CommonJS copy is traced while Node loads the ESM one at runtime, and
    // every route importing the auth/database chain dies with MODULE_NOT_FOUND
    // (serving an opaque HTML 500). This is a known upstream bug:
    // https://github.com/vercel/next.js/issues/90567 — the supported workaround
    // is to force the full packages into the traced output.
    // `lru-cache@11` is nested twice: firebase-admin -> jwks-rsa and
    // firebase-admin -> jwks-rsa -> lru-memoizer.
    outputFileTracingIncludes: {
      "/**": [
        "./node_modules/jwks-rsa/node_modules/lru-cache/**/*",
        "./node_modules/lru-memoizer/node_modules/lru-cache/**/*",
        "./node_modules/async-function/**/*",
        "./node_modules/generator-function/**/*",
      ],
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
