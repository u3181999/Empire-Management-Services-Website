// Checks of the security rules that need no database. Run with: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TOTP, Secret } from 'otpauth'
import { decryptSecret, encryptSecret, hashRecoveryCode, newRecoveryCodes, newTotpSecret, verifyTotp } from '../lib/mfa'
import { emailAddress, freeText, httpsUrl, personName, phoneNumber, singleLine } from '../lib/validate'
import { sanitizeBlogHtml } from '../lib/sanitize'

process.env.NEXTAUTH_SECRET = 'test-secret-not-used-anywhere'

const codeAt = (secret: string, time: number) =>
  new TOTP({ secret: Secret.fromBase32(secret), digits: 6, period: 30, algorithm: 'SHA1' }).generate({ timestamp: time })

test('authenticator codes: right code accepted once, never again, wrong and old codes refused', () => {
  const secret = newTotpSecret()
  const now = 1_800_000_000_000
  const step = verifyTotp(secret, codeAt(secret, now), 0, now)
  assert.equal(step, Math.floor(now / 30_000))
  assert.equal(verifyTotp(secret, codeAt(secret, now), step!, now), null, 'replay')
  assert.equal(verifyTotp(secret, codeAt(secret, now - 300_000), 0, now), null, 'five minutes old')
  assert.equal(verifyTotp(secret, '12345', 0, now), null)
  assert.equal(verifyTotp(secret, 'abcdef', 0, now), null)
  assert.notEqual(verifyTotp(secret, codeAt(secret, now - 30_000), 0, now), null, 'one step of clock drift')
})

test('stored secrets are encrypted, tamper-evident and survive key rotation', () => {
  const stored = encryptSecret('JBSWY3DPEHPK3PXP')
  assert.ok(!stored.includes('JBSWY3DPEHPK3PXP'))
  assert.notEqual(stored, encryptSecret('JBSWY3DPEHPK3PXP'), 'a fresh IV each time')
  assert.deepEqual(decryptSecret(stored), { secret: 'JBSWY3DPEHPK3PXP', stale: false })
  const parts = stored.split('.')
  parts[3] = Buffer.from('tampered-data').toString('base64url')
  assert.throws(() => decryptSecret(parts.join('.')))
  process.env.MFA_ENCRYPTION_KEY_PREVIOUS = process.env.NEXTAUTH_SECRET
  process.env.MFA_ENCRYPTION_KEY = 'a-new-key'
  assert.deepEqual(decryptSecret(stored), { secret: 'JBSWY3DPEHPK3PXP', stale: true })
  delete process.env.MFA_ENCRYPTION_KEY_PREVIOUS
  assert.deepEqual(decryptSecret(stored), { secret: 'JBSWY3DPEHPK3PXP', stale: true }, 'adding the key later never locks anyone out')
  delete process.env.MFA_ENCRYPTION_KEY
})

test('recovery codes are unique and matched without regard to dashes or case', () => {
  const { codes, hashes } = newRecoveryCodes()
  assert.equal(new Set(codes).size, 8)
  assert.equal(hashRecoveryCode(codes[0].toUpperCase().replace(/-/g, ' ')), hashes[0])
})

test('names cannot carry links, markup or new lines', () => {
  for (const ok of ["Jane O'Neil", 'J. Smith', 'Anne-Marie', 'Nguyễn Văn An', 'ACT Cricket']) assert.ok(personName.safeParse(ok).success, ok)
  for (const bad of ['Win at http://evil.example', 'visit www.evil.example', 'claim prize evil.com', 'a@b.co', '<b>x</b>', 'Jane\r\nBcc: x'])
    assert.ok(!personName.safeParse(bad).success, bad)
})

test('email, phone, free text, subjects and admin links', () => {
  assert.equal(emailAddress.parse('Jane@Example.COM.au'), 'jane@example.com.au')
  assert.ok(!emailAddress.safeParse('jane@example.com\r\nbcc:x@y.com').success)
  assert.ok(phoneNumber.safeParse('+61 (2) 6228 1777').success)
  assert.ok(!phoneNumber.safeParse('call me <script>').success)
  assert.equal(freeText(100, 'x').parse('a\u0000b\r\nc'), 'ab\nc')
  assert.equal(singleLine('Subject\r\nBcc: victim@example.com'), 'Subject Bcc: victim@example.com')
  assert.ok(httpsUrl('x').safeParse('https://example.com/r').success)
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'http://example.com']) assert.ok(!httpsUrl('x').safeParse(bad).success, bad)
})

test('blog HTML loses scripts, event handlers and javascript: links', () => {
  const out = sanitizeBlogHtml('<p onclick="x()">hi<script>alert(1)</script><a href="javascript:alert(1)">l</a><img src=x onerror=alert(1)></p>')
  assert.ok(!/script|onclick|onerror|javascript:/i.test(out), out)
})
