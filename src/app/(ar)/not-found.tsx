import Link from "next/link";
export default function NotFound() {
  return (
    <main className="container section">
      <h1 className="page-title">الصفحة مش موجودة.</h1>
      <Link className="button" href="/">
        ارجع للرئيسية
      </Link>
    </main>
  );
}
