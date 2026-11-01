import { all } from "@/lib/db";

export const dynamic = "force-dynamic";

type AuditRow = {
  id: string;
  actor_email: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  details_json: string | null;
  created_at: string;
};

export default function AdminAuditPage() {
  const rows = all<AuditRow>(
    "SELECT id, actor_email, action, entity, entity_id, details_json, created_at FROM audit_log ORDER BY created_at DESC LIMIT 200",
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">سجل النشاط</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          آخر 200 عملية إدارية. السجل للقراءة فقط.
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="card p-8 text-center text-sm text-ink-muted">
          لا توجد عمليات مسجلة بعد.
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-muted text-xs text-ink-muted">
                <tr>
                  <th className="px-4 py-3 text-start font-medium">التاريخ</th>
                  <th className="px-4 py-3 text-start font-medium">المستخدم</th>
                  <th className="px-4 py-3 text-start font-medium">العملية</th>
                  <th className="px-4 py-3 text-start font-medium">الكيان</th>
                  <th className="px-4 py-3 text-start font-medium">التفاصيل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3 text-xs text-ink-muted whitespace-nowrap">
                      {new Intl.DateTimeFormat("ar-EG", {
                        dateStyle: "short",
                        timeStyle: "short",
                      }).format(new Date(row.created_at))}
                    </td>
                    <td className="px-4 py-3 text-xs" dir="ltr">
                      {row.actor_email || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <span className="badge" dir="ltr">{row.action}</span>
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-secondary">
                      {row.entity}
                      {row.entity_id && (
                        <span className="block text-ink-muted" dir="ltr">
                          {row.entity_id.slice(0, 12)}…
                        </span>
                      )}
                    </td>
                    <td className="max-w-xs px-4 py-3">
                      <p className="truncate text-xs text-ink-muted" dir="ltr" title={row.details_json || ""}>
                        {row.details_json || "—"}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
