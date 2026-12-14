// غلاف قسم العملاء: يطبّق هوية «العملاء» البصرية (كحلي + بطاقات زجاجية فضية + ذهبي) على كل صفحاته
export default function ClientsLayout({ children }: { children: React.ReactNode }) {
  return <div className="cl-zone tx-zone">{children}</div>;
}
