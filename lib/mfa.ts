import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto'
import { Secret, TOTP } from 'otpauth'

// Two-factor sign-in with an authenticator app (TOTP, RFC 6238), using the standard `otpauth` library.
//
// The shared secret is encrypted in the database with AES-256-GCM. The key is derived from a value that lives only
// in the hosting settings (never in the database): MFA_ENCRYPTION_KEY if set, otherwise NEXTAUTH_SECRET.
// To rotate the key: put the old value in MFA_ENCRYPTION_KEY_PREVIOUS and the new one in MFA_ENCRYPTION_KEY;
// existing secrets keep working and are re-encrypted with the new key at the next sign-in. Secrets saved before
// MFA_ENCRYPTION_KEY existed (encrypted with NEXTAUTH_SECRET) are still read, so adding it never locks anyone out.

const ISSUER = 'Empire Admin'

function keyFrom(material: string): Buffer {
  return Buffer.from(hkdfSync('sha256', material, 'empire-management-services', 'admin-mfa-v1', 32))
}

function currentMaterial(): string {
  const material = process.env.MFA_ENCRYPTION_KEY || process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET
  if (!material) throw new Error('No secret configured for two-factor sign-in')
  return material
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyFrom(currentMaterial()), iv)
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return ['v1', iv, cipher.getAuthTag(), data].map((p) => (typeof p === 'string' ? p : p.toString('base64url'))).join('.')
}

/** `stale` means it was encrypted with the previous key and should be saved again. */
export function decryptSecret(stored: string): { secret: string; stale: boolean } {
  const [version, iv, tag, data] = stored.split('.')
  if (version !== 'v1' || !iv || !tag || !data) throw new Error('Unrecognised encrypted value')
  const materials = [
    ...new Set([currentMaterial(), process.env.MFA_ENCRYPTION_KEY_PREVIOUS, process.env.NEXTAUTH_SECRET, process.env.AUTH_SECRET].filter(Boolean) as string[]),
  ]
  for (const [index, material] of materials.entries()) {
    try {
      const decipher = createDecipheriv('aes-256-gcm', keyFrom(material), Buffer.from(iv, 'base64url'))
      decipher.setAuthTag(Buffer.from(tag, 'base64url'))
      const secret = Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8')
      return { secret, stale: index > 0 }
    } catch {
      // Wrong key: try the next one.
    }
  }
  throw new Error('Could not decrypt the two-factor secret: has the encryption key changed?')
}

const totpFor = (secret: string, label: string) =>
  new TOTP({ issuer: ISSUER, label, secret: Secret.fromBase32(secret), algorithm: 'SHA1', digits: 6, period: 30 })

export const newTotpSecret = () => new Secret({ size: 20 }).base32

export const otpauthUri = (secret: string, email: string) => totpFor(secret, email).toString()

/**
 * Checks a six-digit code, allowing one 30-second step either side for clock drift. Returns the time step used,
 * which the caller stores so the same code can never be accepted twice, or null if the code is wrong or reused.
 */
export function verifyTotp(secret: string, code: string, lastStep: number, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null
  const delta = totpFor(secret, 'admin').validate({ token: code, window: 1, timestamp: now })
  if (delta === null) return null
  const step = Math.floor(now / 30_000) + delta
  return step > lastStep ? step : null
}

// One-time recovery codes for a lost phone: 50 random bits each, so a fast hash is enough to store them.
export const hashRecoveryCode = (code: string) =>
  createHash('sha256').update(code.replace(/[\s-]/g, '').toLowerCase()).digest('hex')

export function newRecoveryCodes(count = 8): { codes: string[]; hashes: string[] } {
  const codes = Array.from({ length: count }, () => {
    const hex = randomBytes(7).toString('hex').slice(0, 12)
    return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8)}`
  })
  return { codes, hashes: codes.map(hashRecoveryCode) }
}
