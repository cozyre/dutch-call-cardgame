import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dev badge sits over the bottom of the mobile board and blocks the
  // action bar; the board owns that space.
  devIndicators: false,
};

export default nextConfig;
