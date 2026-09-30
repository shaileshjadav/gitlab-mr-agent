import { withAuth } from "next-auth/middleware"

import { isTokenValid } from "@/lib/token"

// Redirect to /login when signed out or when the GitLab token has expired (GitLab tokens last 2 hours;
// since the app is already authorised, signing in again is a quick redirect).
export default withAuth({
  callbacks: {
    authorized: ({ token }) => isTokenValid(token),
  },
  pages: {
    signIn: "/login",
  },
})

export const config = {
  // apple-icon is listed because its generated URL has no file extension for `.*\..*` to skip.
  matcher: ["/((?!api/auth|login|_next/static|_next/image|apple-icon|.*\\..*).*)"],
}
