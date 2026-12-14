// Only these two original demo records have a matching bundled photograph.
export function productImage(id: string, image: string) {
  if (image) return image;
  if (id === "business-cards") return "printing-business-cards";
  if (id === "flyers") return "printing-flyers";
  return "";
}
