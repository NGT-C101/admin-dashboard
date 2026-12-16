// الرابط القديم «حساب العميل» صار جزءاً من بوابة العميل (بالرمز نفسه)
import { redirect } from "next/navigation";

export default async function OldClientAccount({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  redirect(`/portal/${token}/invoices`);
}
