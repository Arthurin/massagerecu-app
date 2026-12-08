import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    qualities: [90],
  },
  async rewrites() {
    return [
      {
        source: "/decouverte",
        destination: "/massages",
      },
      {
        source: "/detente",
        destination: "/massages",
      },
      {
        source: "/bienetre",
        destination: "/massages",
      },
    ];
  },
};

export default nextConfig;
