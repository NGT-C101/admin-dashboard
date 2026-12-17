import { redirect } from "next/navigation";

// لا توجد صفحة مستقلة لـ /requests: نحوّل إلى قائمة كل المعاملات
export default function RequestsIndex() {
  redirect("/requests/all");
}
