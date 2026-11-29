import { redirect } from "next/navigation";

export default function AttendanceIndex() {
  redirect("/attendance/today");
}
