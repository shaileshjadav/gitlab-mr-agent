import { ImageResponse } from "next/og"

// Share image for every page (link previews on LinkedIn, Slack, X…), using the same mark and colours as apple-icon.tsx.
export const alt = "CodeOrin: AI code review for GitLab merge requests"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "80px",
          background: "#fdfbec",
          color: "#11141c",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "24px" }}>
          <div
            style={{
              width: "96px",
              height: "96px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: "20px",
              background: "#588a7e",
            }}
          >
            <svg
              width="64"
              height="64"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#fdfbec"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 7V5a2 2 0 0 1 2-2h2" />
              <path d="M17 3h2a2 2 0 0 1 2 2v2" />
              <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
              <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
              <circle cx="12" cy="12" r="1" />
              <path d="M18.944 12.33a1 1 0 0 0 0-.66 7.5 7.5 0 0 0-13.888 0 1 1 0 0 0 0 .66 7.5 7.5 0 0 0 13.888 0" />
            </svg>
          </div>
          <div style={{ fontSize: "56px", fontWeight: 700 }}>CodeOrin</div>
        </div>

        <div style={{ marginTop: "56px", fontSize: "72px", fontWeight: 700, lineHeight: 1.1, display: "flex", flexWrap: "wrap" }}>
          See what your reviewers&nbsp;<span style={{ color: "#3f6a60" }}>would miss.</span>
        </div>
        <div style={{ marginTop: "28px", fontSize: "34px", color: "#5b5f68" }}>
          AI code review for GitLab merge requests, with your whole codebase in context.
        </div>
      </div>
    ),
    size,
  )
}
