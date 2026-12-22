// يُعاد إنشاؤه مع كل انتقال بين الصفحات: دخول ناعم للصفحة الجديدة (يتوقف مع «تقليل الحركة»)
export default function DashboardTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
