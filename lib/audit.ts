import { Resend } from 'resend'
import { prisma } from '@/lib/prisma'
import { hashKey, ipFromHeaders } from '@/lib/client-ip'
import { COMPANY } from '@/lib/constants'

// A record of sign-ins and changes in the admin area, and an email when something security-related happens.
// Never put passwords, codes, tokens or customer details in `detail`. Neither function may break the action it records.

export async function audit(action: string, detail = '', headers?: Headers) {
  try {
    await prisma.adminAudit.create({
      data: { action, detail: detail.slice(0, 200), ipHash: headers ? hashKey(ipFromHeaders(headers)) : '' },
    })
  } catch (error) {
    console.error('[audit] could not record', action, error instanceof Error ? error.message : error)
  }
}

export async function securityAlert(what: string, headers?: Headers) {
  console.warn('[security]', what)
  if (!process.env.RESEND_API_KEY) return
  const when = new Date().toLocaleString('en-AU', { timeZone: 'Australia/Canberra' })
  // The country is supplied by the hosting platform; the IP address itself is not put in the email.
  const country = headers?.get('x-vercel-ip-country')
  const domain = COMPANY.email.split('@')[1]
  try {
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: `${COMPANY.name} <noreply@${domain}>`,
      to: process.env.ADMIN_EMAIL ?? COMPANY.email,
      subject: `Website security alert: ${what}`,
      text: `${what}\nTime (Canberra): ${when}${country ? `\nCountry: ${country}` : ''}\n\nIf this was not you or your staff, change the admin password straight away and contact whoever maintains the website.`,
    })
    if (error) console.error('[security] alert email rejected', error.message)
  } catch (error) {
    console.error('[security] alert email failed', error instanceof Error ? error.message : error)
  }
}
