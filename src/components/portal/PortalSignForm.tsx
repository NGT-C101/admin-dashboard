"use client";

// نموذج قرار العميل على عرض أو عقد: اعتماد/توقيع (اسم + صفة + توقيع مرسوم + إقرار) أو اعتذار مع السبب
import { useState } from "react";
import ActionForm from "@/components/ui/ActionForm";
import type { FormState } from "@/lib/forms";
import SignaturePad from "./SignaturePad";

type L = { decide: string; yes: string; no: string; name: string; role: string; draw: string; clear: string; drawHint: string; reason: string; note: string; consent: string; submit: string; sending: string };

export default function PortalSignForm({ action, portal, id, l }: { action: (p: FormState, fd: FormData) => Promise<FormState>; portal: string; id: string; l: L }) {
  const [sign, setSign] = useState(true);
  const input = "w-full rounded-xl border border-neutral-300 bg-white p-2.5 text-sm";
  return (
    <ActionForm action={action} submitLabel={l.submit} pendingLabel={l.sending} resetOnSuccess={false} tone={sign ? "success" : "danger"} className="space-y-3">
      <input type="hidden" name="portal" value={portal} />
      <input type="hidden" name="id" value={id} />
      <fieldset className="flex flex-wrap gap-4 text-sm">
        <legend className="mb-1 font-bold text-[#0d1a3d]">{l.decide}</legend>
        <label className="flex items-center gap-1.5"><input type="radio" name="decision" value="sign" checked={sign} onChange={() => setSign(true)} className="size-4 accent-emerald-600" /> {l.yes}</label>
        <label className="flex items-center gap-1.5"><input type="radio" name="decision" value="decline" checked={!sign} onChange={() => setSign(false)} className="size-4 accent-rose-600" /> {l.no}</label>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm"><span className="mb-1 block font-semibold text-neutral-800">{l.name}</span><input name="signerName" required minLength={3} maxLength={100} autoComplete="name" className={input} /></label>
        <label className="block text-sm"><span className="mb-1 block font-semibold text-neutral-800">{l.role}</span><input name="signerTitle" maxLength={80} autoComplete="organization-title" className={input} /></label>
      </div>
      {sign ? (
        <>
          <SignaturePad name="signature" label={l.draw} clearLabel={l.clear} hint={l.drawHint} />
          <label className="block text-sm"><span className="mb-1 block font-semibold text-neutral-800">{l.note}</span><textarea name="note" rows={2} maxLength={1000} className={input} /></label>
          <label className="flex items-start gap-2 text-xs text-neutral-700">
            <input type="checkbox" name="agree" required className="mt-0.5 size-4 accent-emerald-600" /> {l.consent}
          </label>
        </>
      ) : (
        <label className="block text-sm"><span className="mb-1 block font-semibold text-neutral-800">{l.reason}</span><textarea name="note" rows={3} required maxLength={1000} className={input} /></label>
      )}
    </ActionForm>
  );
}
