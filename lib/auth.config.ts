import type { NextAuthConfig } from 'next-auth'

export const authConfig: NextAuthConfig = {
  // 8 idle hours (lib/auth.ts also ends a session 12 hours after sign-in). Set here so the route guard agrees.
  session: { strategy: 'jwt', maxAge: 8 * 60 * 60, updateAge: 15 * 60 },
  pages: { signIn: '/admin/login' },
  providers: [],
  callbacks: {
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user
      const isLoginPage = nextUrl.pathname === '/admin/login'
      const isAdminRoute = nextUrl.pathname.startsWith('/admin')

      if (isLoginPage) {
        if (isLoggedIn) return Response.redirect(new URL('/admin', nextUrl))
        return true
      }
      if (isAdminRoute) return isLoggedIn
      return true
    },
  },
}
