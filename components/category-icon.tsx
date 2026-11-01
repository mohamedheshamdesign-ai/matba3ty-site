import {
  BookOpen,
  CreditCard,
  FileText,
  Gift,
  Maximize,
  Package,
  PenTool,
  ShoppingBag,
  Stethoscope,
  Tag,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  CreditCard,
  FileText,
  Tag,
  Stethoscope,
  Package,
  ShoppingBag,
  Maximize,
  Gift,
  PenTool,
  BookOpen,
};

export function CategoryIcon({
  name,
  className,
}: {
  name: string | null;
  className?: string;
}) {
  const Icon = (name && ICONS[name]) || Package;
  return <Icon className={className} aria-hidden strokeWidth={1.6} />;
}
