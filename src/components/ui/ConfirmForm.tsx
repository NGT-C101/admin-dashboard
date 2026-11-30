"use client";

// فورم بزر واحد يطلب تأكيداً قبل الإرسال (للحذف والإجراءات النهائية)
export default function ConfirmForm({ action, confirm, fields, label, className = "btn-danger !py-1.5" }: {
  action: (fd: FormData) => void | Promise<void>; confirm: string; fields: Record<string, string>; label: string; className?: string;
}) {
  return (
    <form action={action} onSubmit={(e) => { if (!window.confirm(confirm)) e.preventDefault(); }}>
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <button className={className}>{label}</button>
    </form>
  );
}
