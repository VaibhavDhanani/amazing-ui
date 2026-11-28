import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  async redirects() {
    return [
      // amazing-ui hosts several sub-projects under /<name>; Bladestorm is the default.
      // Not permanent, so browsers don't cache it if / later becomes a project index.
      { source: "/", destination: "/bladestorm", permanent: false },
    ];
  },
};

export default nextConfig;
