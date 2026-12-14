// غلاف شكل قسم المعاملات: كل صفحات /requests تأخذ تصميم الجدول الكحلي والذهبي (globals.css: .tx-zone)
export default function RequestsLayout({ children }: { children: React.ReactNode }) {
  return <div className="tx-zone">{children}</div>;
}
