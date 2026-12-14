import { handle } from "@/lib/http";
import { staff } from "@/lib/security";
import { audit, mutate } from "@/lib/storage";
export async function GET() {
  return handle(async () => {
    const person = await staff("backup");
    const snapshot = await mutate((state) => {
      audit(state, person.name, "backup.exported", "Full private shop backup");
      return structuredClone(state);
    });
    return new Response(
      JSON.stringify({
        format: "matba3ty-backup-v1",
        exportedAt: new Date().toISOString(),
        state: snapshot,
      }),
      {
        headers: {
          "Content-Type": "application/json",
          "Content-Disposition": 'attachment; filename="matba3ty-backup.json"',
          "Cache-Control": "no-store",
        },
      },
    );
  });
}
