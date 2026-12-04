import { z } from 'zod'

// Shared checks for what the public may send us. Used by all three forms so they cannot drift apart.

/** Control characters (including new lines): never allowed in a one-line field or an email subject. */
const CONTROL = /\p{Cc}/u

// Anything that an email program would turn into a clickable link or an address. The booking acknowledgement is
// sent to whatever address was typed and greets the person by "name", so a link in the name field would let a
// stranger send their own link to anyone, from our domain.
const LINK_LIKE = /(https?:|www\.|:\/\/|@|\b[a-z0-9-]{2,}\.(com|net|org|au|io|co|info|biz|xyz|ru|cn|top|link|click|app|ly|me)\b)/i

export const personName = z
  .string()
  .min(2, 'Please enter your full name')
  .max(100, 'Please keep your name under 100 characters')
  .refine((v) => !CONTROL.test(v) && !/[<>]/.test(v), { message: 'Please remove any < or > characters from your name' })
  .refine((v) => !LINK_LIKE.test(v), { message: 'Please enter your name only, without web or email addresses' })

export const emailAddress = z
  .string()
  .max(254, 'Please enter a valid email address, like jane@company.com.au')
  .email('Please enter a valid email address, like jane@company.com.au')
  // Stored in lower case so the per-address limits cannot be dodged with Jane@ and jane@.
  .transform((v) => v.toLowerCase())

export const phoneNumber = z
  .string()
  .max(20, 'Please keep your phone number under 20 characters')
  .regex(/^\+?[\d\s()-]+$/, 'Please use only numbers, spaces, + ( ) and - in your phone number')
  .refine((v) => v.replace(/\D/g, '').length >= 8, {
    message: 'Please enter a phone number we can reach you on, with the area code',
  })

/** Free text over several lines: new lines and tabs are fine, other control characters are not. */
export const freeText = (max: number, tooLong: string) =>
  z
    .string()
    .max(max, tooLong)
    .transform((v) => v.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n\t]/gu, ''))

/** For anything that goes into an email subject: one line, no control characters. */
export function singleLine(value: string, max = 150): string {
  return value.replace(/[\p{Cc}\s]+/gu, ' ').trim().slice(0, max)
}

/** A link staff can save in the admin area. Only https, so no javascript: or data: addresses. */
export const httpsUrl = (message: string) => z.string().max(2000).url(message).startsWith('https://', message)
