import ImageUploader from "@/components/ImageUploader";
import { uploadEmployeePhoto } from "@/app/(dashboard)/employees/hr-actions";

// رفع صورة الموظف (قص مربع)
export default function PhotoUploader({ employeeId, hasPhoto }: { employeeId: string; hasPhoto: boolean }) {
  return <ImageUploader action={uploadEmployeePhoto} id={employeeId} has={hasPhoto} />;
}
