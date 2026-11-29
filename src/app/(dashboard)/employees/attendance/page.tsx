import { redirect } from "next/navigation";

// الحضور والانصراف أصبح قسماً مستقلاً
export default function OldAttendancePage() {
  redirect("/attendance/today");
}
