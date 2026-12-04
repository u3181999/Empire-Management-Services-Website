import NextAuth, { CredentialsSignin } from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import { authConfig } from './auth.config'
import { prisma } from './prisma'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { assertLoginAllowed, recordFailedLogin, clearFailedLogins } from './login-guard'
import { decryptSecret, encryptSecret, hashRecoveryCode, verifyTotp } from './mfa'
import { audit, securityAlert } from './audit'
import { hashKey } from './client-ip'

// Compared against when the email is unknown, so "no such admin" takes as long as "wrong password"
// and the response time does not reveal which emails exist. It MUST use the same bcrypt cost (12) as the
// real admin passwords (see prisma/set-admin-password.ts); a cheaper hash would make unknown emails answer
// measurably faster.
const TIMING_EQUALISER_HASH = '$2b$12$gXKDMKCxa8c7ijf46vjZH.nxIIhhx0zm8qDpATSn25P8E7clRR4w.'

// Sessions end after 8 idle hours (auth.config.ts), and 12 hours after signing in however busy they have been.
const MAX_SECONDS = 12 * 60 * 60

/** The password was right but a code is needed. Only ever thrown after the password has been checked. */
class MfaRequired extends CredentialsSignin {
  code = 'mfa_required'
}
class MfaInvalid extends CredentialsSignin {
  code = 'mfa_invalid'
}

/** Changes whenever the password does, so a password change signs out every existing session. */
const fingerprint = (passwordHash: string) => hashKey(`session|${passwordHash}`)

type AdminRecord = NonNullable<Awaited<ReturnType<typeof prisma.admin.findUnique>>>

/** Accepts an authenticator code or an unused recovery code, and uses it up. */
async function checkSecondFactor(admin: AdminRecord, code: string): Promise<'app' | 'recovery' | null> {
  const cleaned = code.replace(/\s/g, '')
  if (/^\d{6}$/.test(cleaned)) {
    const { secret, stale } = decryptSecret(admin.totpSecret!)
    const step = verifyTotp(secret, cleaned, admin.lastTotpStep)
    if (step === null) return null
    // Only one request can move the step forward, so a captured code cannot be replayed alongside the real one.
    const used = await prisma.admin.updateMany({
      where: { id: admin.id, lastTotpStep: { lt: step } },
      data: { lastTotpStep: step, ...(stale ? { totpSecret: encryptSecret(secret) } : {}) },
    })
    return used.count === 1 ? 'app' : null
  }
  const hash = hashRecoveryCode(cleaned)
  if (!admin.recoveryCodes.includes(hash)) return null
  const used = await prisma.admin.updateMany({
    where: { id: admin.id, recoveryCodes: { has: hash } },
    data: { recoveryCodes: admin.recoveryCodes.filter((c) => c !== hash) },
  })
  return used.count === 1 ? 'recovery' : null
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
        code: { label: 'Authentication code', type: 'text' },
      },
      async authorize(credentials, request) {
        const parsed = z
          .object({ email: z.string().email().max(254), password: z.string().min(8).max(200), code: z.string().max(40).optional() })
          .safeParse(credentials)

        if (!parsed.success) return null

        const { email, password, code } = parsed.data

        // Refuse (with a recognisable error) if this connection has failed too many times recently.
        try {
          await assertLoginAllowed(request.headers, email)
        } catch (error) {
          await audit('sign-in.blocked', 'too many failed attempts', request.headers)
          await securityAlert('Admin sign-in blocked after repeated failed attempts', request.headers)
          throw error
        }

        const admin = await prisma.admin.findUnique({ where: { email } })

        const valid = await bcrypt.compare(password, admin?.password ?? TIMING_EQUALISER_HASH)
        if (!admin || !valid) {
          await recordFailedLogin(request.headers, email)
          await audit('sign-in.failed', 'wrong email or password', request.headers)
          return null
        }

        if (admin.totpEnabledAt && admin.totpSecret) {
          if (!code) throw new MfaRequired()
          const method = await checkSecondFactor(admin, code)
          if (!method) {
            await recordFailedLogin(request.headers, email)
            await audit('sign-in.failed', 'wrong authentication code', request.headers)
            await securityAlert('Correct admin password but wrong authentication code', request.headers)
            throw new MfaInvalid()
          }
          if (method === 'recovery') await audit('mfa.recovery-code-used', `${admin.recoveryCodes.length - 1} left`, request.headers)
        }

        await clearFailedLogins(request.headers, email)
        await audit('sign-in.ok', '', request.headers)
        await securityAlert('Someone signed in to the website admin area', request.headers)
        return { id: admin.id, email: admin.email, name: admin.name }
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user }) {
      if (user) {
        const admin = await prisma.admin.findUnique({ where: { id: user.id! }, select: { password: true } })
        return { ...token, sub: user.id, fp: admin ? fingerprint(admin.password) : '', since: Math.floor(Date.now() / 1000) }
      }
      // Every later read: the account must still exist, with the same password, within the time limit.
      if (typeof token.since !== 'number' || Date.now() / 1000 - token.since > MAX_SECONDS) return null
      const admin = await prisma.admin.findUnique({ where: { id: token.sub ?? '' }, select: { password: true } })
      return admin && fingerprint(admin.password) === token.fp ? token : null
    },
    session({ session, token }) {
      if (session.user && token.sub) session.user.id = token.sub
      return session
    },
  },
})
