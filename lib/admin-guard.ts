import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

// Two-factor sign-in is required: until an admin has set it up, the only page they can use is /admin/security.

async function currentAdmin() {
  const session = await auth()
  const id = session?.user?.id
  if (!id) return null
  return prisma.admin.findUnique({ where: { id }, select: { id: true, email: true, totpEnabledAt: true } })
}

/**
 * Call at the top of every admin PAGE (not the login page).
 *
 * The proxy (proxy.ts) already keeps signed-out visitors out of /admin, but it is a single layer:
 * if it were ever bypassed, misconfigured or removed, these pages would serve customer details to
 * anyone. Checking the session again here means a page can never render without one. (A layout
 * can't do this on its own: layouts are not re-run when you move between pages.)
 *
 * Pass { allowWithoutMfa: true } only on the page where two-factor sign-in is set up.
 */
export async function requireAdminPage({ allowWithoutMfa = false } = {}) {
  const admin = await currentAdmin()
  if (!admin) redirect('/admin/login')
  if (!admin.totpEnabledAt && !allowWithoutMfa) redirect('/admin/security')
  return admin
}

/** Call at the top of every admin SERVER ACTION: actions can be invoked without loading any page. */
export async function requireAdmin({ allowWithoutMfa = false } = {}) {
  const admin = await currentAdmin()
  if (!admin || (!admin.totpEnabledAt && !allowWithoutMfa)) throw new Error('Unauthorized')
  return admin
}
