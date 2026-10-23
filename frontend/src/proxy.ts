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
  // `.+` rather than `.*` leaves "/" (the public home/sign-in page) out. apple-icon is listed because its
  // generated URL has no file extension for `.*\..*` to skip; login only redirects to "/" (next.config.ts).
  // privacy and contact are the public privacy policy and contact form.
  matcher: ["/((?!api/auth|login|privacy|contact|_next/static|_next/image|apple-icon|.*\\..*).+)"],
}
