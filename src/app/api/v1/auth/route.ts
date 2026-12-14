import { cookies } from "next/headers";
import { z } from "zod";
import { body, handle, json } from "@/lib/http";
import { guardOrigin, HttpError, rateLimit } from "@/lib/security";
import { isDemo, readState, supabase } from "@/lib/storage";

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    await rateLimit("login", 8, 900);
    const input = z
      .object({ email: z.string().max(200), password: z.string().max(300) })
      .parse(await body(request));
    const jar = await cookies();
    const options = {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict" as const,
      path: "/",
      maxAge: 3600,
    };
    if (isDemo()) {
      jar.set("mt_demo", "owner", options);
      return json({ ok: true });
    }
    const client = supabase();
    if (!input.email.includes("@")) {
      const owner = (await readState()).staff.find(
        (s) => s.active && s.username === input.email.trim().toLowerCase(),
      );
      const email =
        owner &&
        (await client.auth.admin.getUserById(owner.id)).data.user?.email;
      if (!email) throw new HttpError(401, "راجع بيانات الدخول.");
      input.email = email;
    }
    const { data, error } = await client.auth.signInWithPassword(input);
    if (
      error ||
      !data.session ||
      !(await readState()).staff.some(
        (person) => person.id === data.user.id && person.active,
      )
    )
      throw new HttpError(401, "راجع البيانات وحاول تاني.");
    jar.set("mt_access", data.session.access_token, {
      ...options,
      maxAge: data.session.expires_in,
    });
    return json({ ok: true });
  });
}
export async function DELETE(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const jar = await cookies();
    const token = jar.get("mt_access")?.value;
    if (token && !isDemo()) {
      const client = supabase();
      await client.auth.admin.signOut(token);
    }
    jar.delete("mt_access");
    jar.delete("mt_demo");
    return json({ ok: true });
  });
}
