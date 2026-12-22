export default function Badge({ children, className }: { children: React.ReactNode; className: string }) {
  return <span className={`ng-badge inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${className}`}>{children}</span>;
}
