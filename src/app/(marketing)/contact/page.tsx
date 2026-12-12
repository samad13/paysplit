import type { Metadata } from "next";
import { sendContact } from "@/app/actions/contact";
import { ActionForm, Field, FormMessage, SubmitButton, TextAreaField } from "@/components/form";
import { MarketingShell } from "@/components/landing";

export const metadata: Metadata = { title: "Contact" };

/** The landing page's Contact link: a message form, emailed to SUPPORT_EMAIL. */
export default function ContactPage() {
  return (
    <MarketingShell active="contact">
      <main className="relative mx-auto grid w-full max-w-360 flex-1 items-center gap-10 px-4 pb-20 sm:px-9 lg:grid-cols-[minmax(0,28rem)_minmax(0,30rem)] lg:justify-between">
        <div className="pt-6 lg:pt-0">
          <h1 className="font-display text-[40px] leading-[1.1] font-normal tracking-tight sm:text-[52px]">Get in touch</h1>
          <p className="mt-5 max-w-md text-base text-white/70">
            Questions about PaySplit, your salary account or your split rules? Send us a message and we&apos;ll reply by email.
          </p>
        </div>

        <section aria-labelledby="contact-form-title" className="relative overflow-hidden rounded-xl bg-surface text-ink shadow-2xl">
          <div aria-hidden className="absolute inset-x-0 top-0 h-28 bg-[radial-gradient(120%_100%_at_50%_0%,#eef0f2_0%,#f7f8f9_45%,transparent_75%)]" />
          <div className="relative px-5 pt-7 pb-6 sm:px-6">
            <h2 id="contact-form-title" className="text-center text-lg font-medium">Send us a message</h2>
            <p className="mt-1 mb-6 text-center text-xs text-muted">We&apos;ll reply to the email address you enter.</p>
            <ActionForm action={sendContact} resetOnSuccess className="space-y-1">
              <Field label="Name" name="name" autoComplete="name" placeholder="Enter your name" required maxLength={80} />
              <Field label="Email" name="email" type="email" autoComplete="email" placeholder="Enter your email" required maxLength={200} />
              <TextAreaField label="Message" name="message" placeholder="How can we help?" required minLength={10} maxLength={2000} rows={5} />
              {/* Left empty by people; bots fill it in (see actions/contact.ts). */}
              <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
                <label>
                  Company <input type="text" name="company" tabIndex={-1} autoComplete="off" />
                </label>
              </div>
              <FormMessage />
              <div className="-mx-5 mt-4 border-t border-line px-5 pt-5 sm:-mx-6 sm:px-6">
                <SubmitButton className="h-12 w-full">Send message</SubmitButton>
              </div>
            </ActionForm>
          </div>
        </section>
      </main>
    </MarketingShell>
  );
}
