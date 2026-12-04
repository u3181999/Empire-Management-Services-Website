import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { Pool } from 'pg'

// For a lost phone with no recovery codes left. Turns two-factor sign-in off for the admin in ADMIN_LOGIN_EMAIL;
// they are made to set it up again the next time they sign in. Needs database access, which is the point.
// Usage: npm run admin:reset-mfa

const email = process.env.ADMIN_LOGIN_EMAIL
const pool = new Pool({ connectionString: process.env.DATABASE_URL })
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) } as never)

async function main() {
  if (!email) throw new Error('Set ADMIN_LOGIN_EMAIL (in your local .env file) to the admin sign-in email.')
  await prisma.admin.update({
    where: { email },
    data: { totpSecret: null, totpEnabledAt: null, lastTotpStep: 0, recoveryCodes: [] },
  })
  await prisma.adminAudit.create({ data: { action: 'mfa.reset', detail: 'reset from the command line' } })
  console.log('Two-factor sign-in reset. Sign in with the password and set it up again.')
}

main()
  .catch((err) => {
    console.error(err.message)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
