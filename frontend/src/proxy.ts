import { withAuth } from "next-auth/middleware"

import { isTokenValid } from "@/lib/token"

// Redirect to the home page (which is the sign-in page) when signed out or when the GitLab token has expired
// (GitLab tokens last 2 hours; since the app is already authorised, signing in again is a quick redirect).
export default withAuth({
  callbacks: {
    authorized: ({ token }) => isTokenValid(token),
  },
  pages: {
    signIn: "/",
  },
})

export const config = {
  // Only the signed-in app. Everything else is public, so unknown URLs reach Next.js and get a real 404
  // instead of a redirect to the sign-in page.
  matcher: ["/repositories/:path*"],
}
