import type { Metadata } from 'next'
import QRCode from 'qrcode'
import { prisma } from '@/lib/prisma'
import { requireAdminPage } from '@/lib/admin-guard'
import { decryptSecret, encryptSecret, newTotpSecret, otpauthUri } from '@/lib/mfa'
import { NewCodesForm, SetUpForm } from './MfaForms'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Sign-in security' }

const ACTIONS: Record<string, string> = {
  'sign-in.ok': 'Signed in',
  'sign-in.failed': 'Failed sign-in',
  'sign-in.blocked': 'Sign-in blocked',
  'mfa.enabled': 'Two-factor sign-in turned on',
  'mfa.recovery-code-used': 'Recovery code used',
  'mfa.recovery-codes-replaced': 'New recovery codes created',
}

export default async function SecurityPage() {
  const admin = await requireAdminPage({ allowWithoutMfa: true })
  const record = await prisma.admin.findUniqueOrThrow({
    where: { id: admin.id },
    select: { totpSecret: true, totpEnabledAt: true, recoveryCodes: true },
  })

  let setup: { qr: string; secret: string } | null = null
  if (!record.totpEnabledAt) {
    // The same pending secret is shown until it is confirmed, so refreshing the page does not break the setup.
    let secret = record.totpSecret ? decryptSecret(record.totpSecret).secret : null
    if (!secret) {
      secret = newTotpSecret()
      await prisma.admin.update({ where: { id: admin.id }, data: { totpSecret: encryptSecret(secret) } })
    }
    setup = { secret, qr: await QRCode.toDataURL(otpauthUri(secret, admin.email), { margin: 1, width: 220 }) }
  }

  const events = record.totpEnabledAt
    ? await prisma.adminAudit.findMany({ orderBy: { createdAt: 'desc' }, take: 30 })
    : []

  return (
    <div className="max-w-2xl space-y-8">
      <h1 className="text-2xl font-bold text-gray-900">Sign-in security</h1>

      {setup ? (
        <section className="space-y-5 rounded-2xl border border-gray-200 bg-white p-6">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Set up two-factor sign-in (required)</h2>
            <p className="mt-1 text-sm text-gray-600">
              From now on signing in needs your password and a code from your phone. This takes about two minutes.
            </p>
          </div>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-700">
            <li>Install an authenticator app on your phone (Microsoft Authenticator or Google Authenticator).</li>
            <li>In the app, add an account and scan this square. </li>
            <li>Type the 6-digit code the app shows.</li>
          </ol>
          {/* A data: image made on the server, so the secret is never sent to anyone else */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qr} alt="QR code to scan with your authenticator app" width={220} height={220} className="rounded-lg border border-gray-200" />
          <p className="text-sm text-gray-600">
            Cannot scan? Enter this key by hand: <code className="break-all rounded bg-gray-100 px-2 py-1">{setup.secret}</code>
          </p>
          <SetUpForm />
        </section>
      ) : (
        <>
          <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-6">
            <h2 className="text-lg font-semibold text-gray-900">Two-factor sign-in is on</h2>
            <p className="text-sm text-gray-600">{record.recoveryCodes.length} unused recovery codes left.</p>
            <NewCodesForm />
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-6">
            <h2 className="text-lg font-semibold text-gray-900">Recent activity</h2>
            <table className="mt-3 w-full text-left text-sm">
              <thead className="text-gray-600">
                <tr><th className="py-1 pr-3 font-medium">When (Canberra)</th><th className="py-1 pr-3 font-medium">What</th><th className="py-1 font-medium">Detail</th></tr>
              </thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id} className="border-t border-gray-100">
                    <td className="py-1.5 pr-3 whitespace-nowrap">{e.createdAt.toLocaleString('en-AU', { timeZone: 'Australia/Canberra', dateStyle: 'medium', timeStyle: 'short' })}</td>
                    <td className="py-1.5 pr-3">{ACTIONS[e.action] ?? e.action}</td>
                    <td className="py-1.5 text-gray-600">{e.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  )
}
