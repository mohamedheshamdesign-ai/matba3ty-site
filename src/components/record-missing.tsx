/** An address of something that is not here, or not for this account. */
export function RecordMissing({ what, back }: { what: string; back: () => void }) {
  return <p className="admin-empty" role="status">{what} مش موجود، أو مش ضمن صلاحيات حسابك. <button type="button" className="text-link" onClick={back}>رجوع للقايمة</button></p>;
}
