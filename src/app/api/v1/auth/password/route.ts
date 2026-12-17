import { cookies } from "next/headers";
import { randomBytes, randomUUID } from "node:crypto";
import {
  changedPasswordMetadata,
  credentialVersion,
  markPasswordChangeUpdating,
  passwordChangeSchema,
  releasePasswordChange,
  reservePasswordChange,
  sameAppMetadata,
  verifiedStaffTokenMatches,
  type AuthChange,
} from "@/lib/auth-policy";
import { body, handle, json } from "@/lib/http";
import {
  authenticatedStaff, currentStaff, guardOrigin, HttpError, rateLimit,
  staffLoginCookie,
} from "@/lib/security";
import { audit, mutate, supabase } from "@/lib/storage";

const failure = "راجع البيانات وحاول تاني.";

async function releaseOwnedChange(operation: AuthChange, ownerReady = false, allowOwnUpdatingTransition = false) {
  try {
    await mutate((state) => {
        const current = state.authChanges ?? [];
      const persisted = current.find(change => change.id === operation.id);
      if (!persisted) return;
      const sameReservation = persisted.userId === operation.userId &&
        persisted.credentialVersion === operation.credentialVersion && persisted.startedAt === operation.startedAt;
      const expectedPhase = persisted.phase === operation.phase ||
        (allowOwnUpdatingTransition && operation.phase === "reserved" && persisted.phase === "updating");
      if (!sameReservation || !expectedPhase) throw new HttpError(409, failure);
      const releaseOperation = { ...operation, phase: persisted.phase };
      const released = releasePasswordChange(current, releaseOperation);
      if (!released || released.some(change => change.id === operation.id)) throw new HttpError(409, failure);
      state.authChanges = released;
      const owner = state.staff.find(person => person.id === operation.userId && person.role === "owner" && person.active);
      if (ownerReady && owner && state.ownerReady !== true) {
        state.ownerReady = true;
        audit(state, owner.name, "shop.owner.ready", "Owner completed the first password change.");
      }
    });
  } catch {
    throw new HttpError(503, "يلزم استعادة الحساب قبل المتابعة.");
  }
}

export async function POST(request: Request) {
  return handle(async () => {
    await guardOrigin(request);
    const identity = await authenticatedStaff({ allowPasswordChange: true });
    if (identity.demo) throw new HttpError(404, failure);
    if (identity.accountRecoveryRequired)
      throw new HttpError(409, "يلزم استعادة الحساب قبل المتابعة.");
    await rateLimit("password-change", 5, 900, identity.user.id);
    const parsed = passwordChangeSchema.safeParse(await body(request));
    if (!parsed.success) throw new HttpError(400, failure);
    const input = parsed.data;
    if (!identity.user.email) throw new HttpError(401, failure);

    const operation: AuthChange = {
      id: randomUUID(),
      userId: identity.user.id,
      credentialVersion: credentialVersion(identity.user.app_metadata),
      startedAt: new Date().toISOString(),
      phase: "reserved",
    };
    // Reserve through the revision-checked shop save before verifying a password.
    // The callback is pure with respect to Auth and can safely be retried.
    const admin = supabase();
    let reauthenticatedToken: string | undefined;
    let phase: AuthChange["phase"] = "reserved";
    let providerAttempted = false;
    let globalSignOutConfirmed = false;
    let updatingTransitionApplied = false;
    try {
      await mutate((state) => {
        currentStaff(state.staff, identity.person);
        const reserved = reservePasswordChange(state.authChanges, operation);
        if (!reserved) throw new HttpError(409, "يلزم استعادة الحساب قبل المتابعة.");
        state.authChanges = reserved;
      });
      const locked = await authenticatedStaff({ allowPasswordChange: true });
      if (locked.demo || locked.user.id !== identity.user.id ||
          locked.user.email !== identity.user.email ||
          !sameAppMetadata(identity.user.app_metadata, locked.user.app_metadata))
        throw new HttpError(409, failure);

      // Keep the reauthentication session out of the admin client and browser.
      const reauthentication = await supabase().auth.signInWithPassword({
        email: identity.user.email,
        password: input.currentPassword,
      });
      reauthenticatedToken = reauthentication.data.session?.access_token;
      if (reauthentication.error || !reauthenticatedToken ||
          reauthentication.data.user?.id !== identity.user.id)
        throw new HttpError(401, failure);
      const verified = await admin.auth.getUser(reauthenticatedToken);
      if (verified.error || !verified.data.user ||
          verified.data.user.id !== identity.user.id ||
          !verifiedStaffTokenMatches(reauthenticatedToken, verified.data.user) ||
          !sameAppMetadata(identity.user.app_metadata, verified.data.user.app_metadata))
        throw new HttpError(409, failure);

      const current = await authenticatedStaff({ allowPasswordChange: true });
      if (current.demo || current.user.id !== identity.user.id ||
          current.user.email !== identity.user.email ||
          verified.data.user.email !== current.user.email ||
          !sameAppMetadata(identity.user.app_metadata, current.user.app_metadata))
        throw new HttpError(409, failure);

      await mutate((state) => {
        updatingTransitionApplied = false;
        currentStaff(state.staff, identity.person);
        const updating = markPasswordChangeUpdating(state.authChanges, operation);
        if (!updating) throw new HttpError(409, failure);
        updatingTransitionApplied = true;
        state.authChanges = updating;
      });
      phase = "updating";
      const latest = await admin.auth.getUser(current.token);
      if (latest.error || !latest.data.user ||
          latest.data.user.id !== current.user.id ||
          latest.data.user.email !== current.user.email ||
          !verifiedStaffTokenMatches(current.token, latest.data.user) ||
          !sameAppMetadata(current.user.app_metadata, latest.data.user.app_metadata))
        throw new HttpError(409, failure);

      const metadata = changedPasswordMetadata(
        latest.data.user.app_metadata,
        randomBytes(32).toString("hex"),
        operation.id,
      );
      // One Auth update commits the password and server-owned policy together.
      // Never put this external write inside the retried shop-state transaction.
      // From this point an error or lost response leaves the durable lock intact.
      // Neither this request nor a subsequent request may replay the Auth write.
      providerAttempted = true;
      const updated = await admin.auth.admin.updateUserById(current.user.id, {
        password: input.newPassword,
        app_metadata: metadata,
      });
      if (updated.error || !updated.data.user ||
          updated.data.user.id !== current.user.id ||
          !sameAppMetadata(metadata, updated.data.user.app_metadata))
        throw new HttpError(503, failure);

      const persisted = await admin.auth.getUser(current.token);
      if (persisted.error || !persisted.data.user ||
          persisted.data.user.id !== current.user.id ||
          !sameAppMetadata(metadata, persisted.data.user.app_metadata))
        throw new HttpError(409, failure);

      const revoked = await admin.auth.admin.signOut(identity.token, "global");
      if (revoked.error) throw new HttpError(503, failure);
      globalSignOutConfirmed = true;
      const finalUser = await admin.auth.admin.getUserById(current.user.id);
      if (finalUser.error || !finalUser.data.user ||
          finalUser.data.user.id !== current.user.id ||
          !sameAppMetadata(metadata, finalUser.data.user.app_metadata))
        throw new HttpError(409, failure);
      await releaseOwnedChange({ ...operation, phase: "updating" }, true);
    } catch (error) {
      if (providerAttempted)
        throw new HttpError(503, "تعذّر تأكيد التغيير. تواصل مع مسؤول الحساب لاستعادة الوصول.");
      throw error;
    } finally {
      if (providerAttempted) {
        const jar = await cookies();
        jar.delete("mt_access");
        jar.delete(staffLoginCookie);
        jar.delete("mt_demo");
      }
      if (providerAttempted && !globalSignOutConfirmed) {
        // Revocation can be retried safely; a password update cannot.
        await admin.auth.admin.signOut(identity.token, "global").catch(() => undefined);
      } else if (!providerAttempted && reauthenticatedToken) {
        await admin.auth.admin.signOut(reauthenticatedToken, "local").catch(() => undefined);
      }
      if (!providerAttempted) {
        await releaseOwnedChange({ ...operation, phase }, false, updatingTransitionApplied);
      }
    }
    return json({ ok: true, reauthenticationRequired: true });
  });
}
