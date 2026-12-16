import { handle } from "@/lib/http";
import { shopBackup } from "@/lib/backup";
import { currentStaff, HttpError, staff } from "@/lib/security";
import { audit, mutate } from "@/lib/storage";
import { isPrelaunch } from "@/lib/prelaunch";
export async function GET() {
  return handle(async () => {
    if (isPrelaunch())
      throw new HttpError(403, "تنزيل النسخة الاحتياطية الكاملة غير متاح من الإدارة العامة. استخدم الإدارة المحمية.");
    const person = await staff("backup");
    const snapshot = await mutate((state) => {
      currentStaff(state.staff, person, "backup", state.authChanges);
      audit(state, person.name, "backup.exported", "Full private shop backup");
      return structuredClone(state);
    });
    return new Response(JSON.stringify(shopBackup(snapshot)), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": 'attachment; filename="matba3ty-backup.json"',
        "Cache-Control": "no-store",
      },
    });
  });
}
