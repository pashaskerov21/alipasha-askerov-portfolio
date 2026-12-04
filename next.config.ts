import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // project captures are served sharper than the default 75
  images: { qualities: [75, 90] },
};

export default nextConfig;
