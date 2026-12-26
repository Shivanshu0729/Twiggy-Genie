const backend = process.env.API_ORIGIN || "http://127.0.0.1:8100";
// Only Cloud builds are displayed inside ChatGPT. Public installs keep SAMEORIGIN.
const framePolicy = process.env.CODEX_PREVIEW_HOST?.endsWith(
  "--preview.chatgpt.site",
)
  ? {
      key: "Content-Security-Policy",
      value:
        "frame-ancestors 'self' https://chatgpt.com https://*.chatgpt.com https://chat.openai.com",
    }
  : { key: "X-Frame-Options", value: "SAMEORIGIN" };

export default {
  devIndicators: false,
  compress: false,
  allowedDevOrigins: process.env.CODEX_PREVIEW_HOST
    ? [process.env.CODEX_PREVIEW_HOST]
    : [],
  async rewrites() {
    return ["/api/:path*", "/mcp", "/health"].map((source) => ({
      source,
      destination: backend + source,
    }));
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          framePolicy,
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};
