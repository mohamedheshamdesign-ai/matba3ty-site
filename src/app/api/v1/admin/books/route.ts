import { saveBookEntry } from "@/lib/books-server";
import { body, handle, json } from "@/lib/http";
import { guardOrigin, rateLimit, staff } from "@/lib/security";

export function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    // Which permission is needed depends on the entry; saveBookEntry checks it.
    const person = await staff();
    await rateLimit("books", 300, 3600, person.id);
    return json(await saveBookEntry(person, await body(request)));
  });
}
