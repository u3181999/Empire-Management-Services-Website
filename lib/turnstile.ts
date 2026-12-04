import { headers } from 'next/headers'
import { ipFromHeaders } from '@/lib/client-ip'
import { COMPANY } from '@/lib/constants'

// Cloudflare Turnstile (a CAPTCHA that usually needs no clicking). OFF until BOTH keys are set in the hosting
// settings: NEXT_PUBLIC_TURNSTILE_SITE_KEY (public) and TURNSTILE_SECRET_KEY (secret). With only one, it stays off,
// so a half-finished setup can never block real customers. See the Privacy Policy before switching it on.

export const TURNSTILE_FIELD = 'cf-turnstile-response'

const enabled = () => Boolean(process.env.TURNSTILE_SECRET_KEY && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY)

const FAILED = `We could not confirm you are not a robot. Please try again, or call us on ${COMPANY.phone}.`

/** Checked on the server: the browser's word is never enough. */
export async function verifyTurnstile(formData: FormData): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!enabled()) return { ok: true }

  const token = String(formData.get(TURNSTILE_FIELD) ?? '')
  if (!token || token.length > 2048) return { ok: false, error: FAILED }

  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({
        secret: process.env.TURNSTILE_SECRET_KEY!,
        response: token,
        remoteip: ipFromHeaders(await headers()),
      }),
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    })
    const result = (await res.json()) as { success?: boolean }
    return result.success ? { ok: true } : { ok: false, error: FAILED }
  } catch (error) {
    // Cloudflare unreachable: let the person through. The honeypot, timing check and rate limits still apply,
    // and losing a real enquiry is worse than one spam message.
    console.error('[turnstile] could not verify; allowing', error instanceof Error ? error.message : error)
    return { ok: true }
  }
}
