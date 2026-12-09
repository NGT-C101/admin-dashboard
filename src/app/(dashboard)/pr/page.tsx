import { redirect } from "next/navigation";

// مؤقتاً حتى تكتمل لوحة العلاقات العامة
export default function PrHome() {
  redirect("/pr/surveys");
}
