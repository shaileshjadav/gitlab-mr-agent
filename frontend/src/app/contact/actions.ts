"use server"

import { Resend } from "resend"

export type ContactInput = { name: string; email: string; message: string; website: string }
export type SendContactResult = { ok: true } | { ok: false; message: string }

const MAX_NAME = 100
const MAX_MESSAGE = 5000
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Called from the contact page form; emails the message to CONTACT_TO_EMAIL through Resend, with Reply-To set to the
// sender so replying from the inbox goes straight back to them. Nothing is stored.
export async function sendContactMessageAction(input: ContactInput): Promise<SendContactResult> {
  // `website` is a hidden honeypot field: people never see it, bots fill it in. Pretend it worked so they move on.
  if (input.website) return { ok: true }

  // Newlines stripped so the name can't break the subject line.
  const name = input.name.replace(/[\r\n]+/g, " ").trim()
  const email = input.email.trim()
  const message = input.message.trim()

  if (!name || name.length > MAX_NAME) return { ok: false, message: "Please enter your name." }
  if (!EMAIL_PATTERN.test(email)) return { ok: false, message: "Please enter a valid email address." }
  if (!message) return { ok: false, message: "Please enter a message." }
  if (message.length > MAX_MESSAGE) {
    return { ok: false, message: `Please keep your message under ${MAX_MESSAGE} characters.` }
  }

  const { RESEND_API_KEY, CONTACT_TO_EMAIL, CONTACT_FROM_EMAIL } = process.env
  if (!RESEND_API_KEY || !CONTACT_TO_EMAIL || !CONTACT_FROM_EMAIL) {
    console.error("Contact form: RESEND_API_KEY, CONTACT_TO_EMAIL or CONTACT_FROM_EMAIL is not configured")
    return { ok: false, message: "Something went wrong. Please try again later." }
  }

  // Plain text only, so nothing the sender types is rendered as HTML.
  const { error } = await new Resend(RESEND_API_KEY).emails.send({
    from: CONTACT_FROM_EMAIL,
    to: CONTACT_TO_EMAIL,
    replyTo: email,
    subject: `CodeOrin contact: ${name}`,
    text: `Name: ${name}\nEmail: ${email}\n\n${message}`,
  })

  if (error) {
    console.error("Contact form: Resend failed", error)
    return { ok: false, message: "Something went wrong. Please try again later." }
  }
  return { ok: true }
}
