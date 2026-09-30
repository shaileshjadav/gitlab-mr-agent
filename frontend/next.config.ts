import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The sign-in page moved to the home page; keep old /login links working (query params are passed through).
  async redirects() {
    return [{ source: "/login", destination: "/", permanent: false }];
  },
};

export default nextConfig;
