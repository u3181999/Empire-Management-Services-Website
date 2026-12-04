'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import { confirmMfa, regenerateRecoveryCodes, type MfaResult } from '@/app/actions/security'

function RecoveryCodes({ codes }: { codes: string[] }) {
  return (
    <div role="status" className="rounded-xl border border-green-300 bg-green-50 p-5">
      <p className="font-semibold text-green-900">Write these recovery codes down now. They are shown only once.</p>
      <p className="mt-1 text-sm text-green-900">
        Each works once, if you lose your phone. Keep them somewhere safe, not in your email.
      </p>
      <ul className="mt-3 grid grid-cols-2 gap-2 font-mono text-sm text-gray-900">
        {codes.map((c) => (
          <li key={c} className="rounded bg-white px-3 py-1.5">{c}</li>
        ))}
      </ul>
      <Link href="/admin" className="mt-4 inline-block py-1 text-sm font-semibold text-green-900 underline">
        I have saved them: go to the dashboard
      </Link>
    </div>
  )
}

function CodeForm({
  action,
  button,
}: {
  action: (prev: MfaResult, formData: FormData) => Promise<MfaResult>
  button: string
}) {
  const [state, formAction, pending] = useActionState(action, null)
  if (state?.recoveryCodes) return <RecoveryCodes codes={state.recoveryCodes} />
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3">
      <div>
        <label htmlFor="code" className="mb-1 block text-sm font-medium text-gray-700">6-digit code from the app</label>
        <input
          id="code"
          name="code"
          required
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          className="w-44 rounded-lg border border-gray-300 px-3 py-2 text-sm tracking-widest focus:outline-none focus:ring-2 focus:ring-[#d4a017]"
        />
      </div>
      <button disabled={pending} className="min-h-[40px] rounded-lg bg-[#102a43] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0b1f31] disabled:opacity-60">
        {pending ? 'Checking…' : button}
      </button>
      <p role="alert" className="w-full text-sm text-red-700">{state?.error}</p>
    </form>
  )
}

export const SetUpForm = () => <CodeForm action={confirmMfa} button="Turn on two-factor sign-in" />
export const NewCodesForm = () => <CodeForm action={regenerateRecoveryCodes} button="Create new recovery codes" />
