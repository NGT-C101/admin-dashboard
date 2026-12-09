"use client";

// قائمة منسدلة تحفظ مباشرة عند التغيير (مثل حالة الضيف)
export default function AutoSelect({ action, fields, name, value, options, label }: {
  action: (fd: FormData) => void | Promise<void>; fields: Record<string, string>; name: string; value: string;
  options: [string, string][]; label: string;
}) {
  return (
    <form action={action}>
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <select name={name} defaultValue={value} aria-label={label} className="input !w-auto !py-1 text-xs"
        onChange={(e) => e.currentTarget.form?.requestSubmit()}>
        {options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
    </form>
  );
}
