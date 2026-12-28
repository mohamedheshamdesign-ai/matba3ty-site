/** The shop's own public pages, given by the owner on 29 December 2026. */
export const socialPages = [
  { id: "facebook", name: "فيسبوك", nameEn: "Facebook", url: "https://www.facebook.com/profile.php?id=61585776346870" },
  { id: "instagram", name: "إنستجرام", nameEn: "Instagram", url: "https://www.instagram.com/matba3ty.store/" },
] as const;

/** A page the owner added in the dashboard that is not already shown. */
export function otherSocialPage(url: string | undefined) {
  if (!url) return false;
  return !socialPages.some((page) => url.includes(`${page.id}.com/`));
}
