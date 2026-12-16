import NotFoundView from "@/components/system/NotFoundView";

export const metadata = { title: "الصفحة غير موجودة" };

export default function NotFound() {
  return <div className="app-shell"><NotFoundView standalone /></div>;
}
