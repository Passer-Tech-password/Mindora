/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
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
