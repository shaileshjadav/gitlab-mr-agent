"use client"

import { useState, useTransition } from "react"
import { MailCheckIcon } from "lucide-react"

import { sendContactMessageAction } from "@/app/contact/actions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"

export function ContactForm() {
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit(formData: FormData) {
    const input = {
      name: String(formData.get("name") ?? ""),
      email: String(formData.get("email") ?? ""),
      message: String(formData.get("message") ?? ""),
      website: String(formData.get("website") ?? ""),
    }
    setError(null)
    startTransition(async () => {
      const result = await sendContactMessageAction(input)
      if (result.ok) setSent(true)
      else setError(result.message)
    })
  }

  if (sent) {
    return (
      <div role="status" className="flex flex-col items-center rounded-xl border border-border bg-card p-8 text-center">
        <span className="flex size-10 items-center justify-center rounded-full bg-brand/15 text-primary">
          <MailCheckIcon className="size-5" aria-hidden />
        </span>
        <h2 className="mt-4 font-medium">Message sent</h2>
        <p className="mt-1.5 text-sm text-muted-foreground">Thanks for getting in touch. We&apos;ll reply by email soon.</p>
      </div>
    )
  }

  return (
    <form action={submit} className="grid gap-4 rounded-xl border border-border bg-card p-6">
      <div className="grid gap-2">
        <Label htmlFor="contact-name">Name</Label>
        <Input id="contact-name" name="name" autoComplete="name" maxLength={100} required />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="contact-email">Email</Label>
        <Input
          id="contact-email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          required
        />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="contact-message">Message</Label>
        <Textarea
          id="contact-message"
          name="message"
          rows={6}
          maxLength={5000}
          placeholder="How can we help?"
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "contact-error" : undefined}
        />
      </div>

      {/* Honeypot: hidden from people and screen readers, so only bots fill it in (see sendContactMessageAction). */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />

      {error && (
        <p id="contact-error" role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <Button type="submit" size="lg" className="h-10 w-full" disabled={pending}>
        {pending ? "Sending…" : "Send message"}
      </Button>
    </form>
  )
}
