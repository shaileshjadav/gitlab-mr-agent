import { withAuth } from "next-auth/middleware"

// Redirect signed-out users to /login for every route except auth, login and static assets.
export default withAuth({
  pages: {
    signIn: "/login",
  },
})

export const config = {
  matcher: ["/((?!api/auth|login|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
}
