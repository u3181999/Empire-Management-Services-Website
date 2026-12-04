'use client'

import { useEffect, useRef, useState } from 'react'
import Script from 'next/script'
import { HONEYPOT_FIELD, STARTED_FIELD } from '@/lib/form-guard-fields'

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY

type Turnstile = {
  render: (el: HTMLElement, options: { sitekey: string; theme: 'light' }) => string
  reset: (id: string) => void
  remove: (id: string) => void
}
const turnstile = () => (window as unknown as { turnstile?: Turnstile }).turnstile

/**
 * Anti-spam fields for the public forms (checked on the server):
 *  - a honeypot that people never see but bots fill in
 *  - a timestamp set when the form appears, so instant bot submissions can be spotted
 *  - Cloudflare Turnstile, only when a site key is configured
 *
 * Pass the form's latest result as `attempt`: a Turnstile token works once, so the widget is renewed after
 * every submission.
 */
export default function FormGuardFields({ attempt }: { attempt?: unknown }) {
  const [startedAt, setStartedAt] = useState('')
  const [ready, setReady] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const widget = useRef<string | null>(null)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStartedAt(String(Date.now()))
  }, [])

  useEffect(() => {
    if (!SITE_KEY || !ready || !box.current || widget.current) return
    widget.current = turnstile()?.render(box.current, { sitekey: SITE_KEY, theme: 'light' }) ?? null
    return () => {
      if (widget.current) turnstile()?.remove(widget.current)
      widget.current = null
    }
  }, [ready])

  useEffect(() => {
    if (attempt && widget.current) turnstile()?.reset(widget.current)
  }, [attempt])

  return (
    <>
      <div style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
        <label>
          Leave this field empty
          <input type="text" name={HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>
      <input type="hidden" name={STARTED_FIELD} value={startedAt} />
      {SITE_KEY && (
        <>
          <Script
            src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
            strategy="afterInteractive"
            onReady={() => setReady(true)}
          />
          <div ref={box} />
        </>
      )}
    </>
  )
}
