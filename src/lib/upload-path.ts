const segment = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export function isSafeObjectPath(path: string) {
  if (!path || path.length > 512 || path.startsWith("/") || path.includes("\\") || /^[A-Za-z]:/.test(path))
    return false;
  const parts = path.split("/");
  return parts.length <= 8 && parts.every(part => part !== "." && part !== ".." && segment.test(part));
}

export function isSafeUploadPath(upload: { id: string; path: string; sessionHash?: string }) {
  if (!isSafeObjectPath(upload.path)) return false;
  if (upload.sessionHash === undefined) return true; // Legacy keys remain confined to safe relative segments.
  return /^[a-f0-9]{64}$/.test(upload.sessionHash) && upload.path === `${upload.sessionHash}/${upload.id}`;
}
