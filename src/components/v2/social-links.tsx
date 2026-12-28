import { Facebook, Instagram } from "lucide-react";
import { socialPages } from "@/lib/social";

const icons = { facebook: Facebook, instagram: Instagram };

/** Links to the shop's own pages, in the footer and on the contact page. */
export function SocialLinks({ en = false }: { en?: boolean }) {
  return (
    <div className="social-links">
      {socialPages.map((page) => {
        const Icon = icons[page.id];
        return (
          <a key={page.id} href={page.url} target="_blank" rel="noopener noreferrer">
            <Icon size={20} aria-hidden="true" /> {en ? page.nameEn : page.name}
          </a>
        );
      })}
    </div>
  );
}
