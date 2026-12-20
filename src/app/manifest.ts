import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "אפליקציה למורי נהיגה",
    short_name: "מורי נהיגה",
    lang: "he",
    dir: "rtl",
    start_url: "/home",
    display: "standalone",
    background_color: "#f6f7f9",
    theme_color: "#1f6feb",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    // Android: lets the teacher pick this app in "Share" from Adi Mobile.
    // Not supported on iPhone (Safari): there the teacher uses the upload button.
    share_target: {
      action: "/income/share",
      method: "POST",
      enctype: "multipart/form-data",
      params: { files: [{ name: "file", accept: ["application/pdf", ".pdf"] }] },
    },
  } as MetadataRoute.Manifest;
}
