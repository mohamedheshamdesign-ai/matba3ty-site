import { site } from "@/lib/discoverability";

// People, ad accounts and app forms look for /privacy; the text itself is
// part of the policies page.
export function GET() {
  return Response.redirect(new URL("/policies#privacy", site), 308);
}
