import { z } from "zod";
import { allowed } from "@/lib/admin";
import { exportBooks } from "@/lib/books-workbook";
import { handle } from "@/lib/http";
import { isPrelaunch } from "@/lib/prelaunch";
import { currentStaff, rateLimit, staff } from "@/lib/security";
import { audit, mutate } from "@/lib/storage";

export async function GET(request: Request) {
  return handle(async () => {
    const actor = await staff("finance");
    await rateLimit("books-export", 20, 600, actor.id);
    const month = z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/).optional().parse(new URL(request.url).searchParams.get("month") ?? undefined);
    const { state, people } = await mutate((state) => {
      const person = currentStaff(state.staff, actor, "finance", state.authChanges);
      audit(state, person.name, "books.exported", month ?? "all");
      return { people: allowed(person, "orders"), state: structuredClone({
        orders: isPrelaunch() ? state.orders.filter((order) => order.prelaunch === true) : state.orders, expenses: state.expenses,
      }) };
    });
    return new Response(new Uint8Array(await exportBooks(state, people, month)), { headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="matba3ty-money${month ? `-${month}` : ""}.xlsx"`,
      "Cache-Control": "no-store",
    } });
  });
}
