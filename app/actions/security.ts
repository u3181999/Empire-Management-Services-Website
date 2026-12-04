'use server'

import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/admin-guard'
import { decryptSecret, newRecoveryCodes, verifyTotp } from '@/lib/mfa'
import { audit, securityAlert } from '@/lib/audit'

export type MfaResult = { recoveryCodes?: string[]; error?: string } | null

const WRONG_CODE = 'That code did not match. Check the time on your phone is automatic, then enter the newest code.'

async function checkCode(adminId: string, formData: FormData): Promise<number | null> {
  const admin = await prisma.admin.findUnique({ where: { id: adminId } })
  if (!admin?.totpSecret) return null
  const code = String(formData.get('code') ?? '').replace(/\s/g, '')
  return verifyTotp(decryptSecret(admin.totpSecret).secret, code, admin.lastTotpStep)
}

/** Switches two-factor sign-in on, once the admin proves their app produces the right code. */
export async function confirmMfa(_prev: MfaResult, formData: FormData): Promise<MfaResult> {
  const admin = await requireAdmin({ allowWithoutMfa: true })
  if (admin.totpEnabledAt) return { error: 'Two-factor sign-in is already on.' }

  const step = await checkCode(admin.id, formData)
  if (step === null) return { error: WRONG_CODE }

  const { codes, hashes } = newRecoveryCodes()
  await prisma.admin.update({
    where: { id: admin.id },
    data: { totpEnabledAt: new Date(), lastTotpStep: step, recoveryCodes: hashes },
  })
  const h = await headers()
  await audit('mfa.enabled', '', h)
  await securityAlert('Two-factor sign-in was set up for the website admin', h)
  // Not revalidated here: reloading the page now would lose the recovery codes before they are written down.
  return { recoveryCodes: codes }
}

/** Replaces the recovery codes (the old ones stop working). Needs a current authenticator code. */
export async function regenerateRecoveryCodes(_prev: MfaResult, formData: FormData): Promise<MfaResult> {
  const admin = await requireAdmin()
  const step = await checkCode(admin.id, formData)
  if (step === null) return { error: WRONG_CODE }

  const { codes, hashes } = newRecoveryCodes()
  await prisma.admin.update({ where: { id: admin.id }, data: { lastTotpStep: step, recoveryCodes: hashes } })
  await audit('mfa.recovery-codes-replaced', '', await headers())
  revalidatePath('/admin/security')
  return { recoveryCodes: codes }
}
