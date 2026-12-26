import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // PDF.js runs on the server only, as a plain Node package.
  // ExcelJS too: one of its parts looks for an optional package that we do not use, and packing it would fail.
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas", "sharp", "exceljs"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
