/** Phone photos are often larger than the upload limit, or HEIC. Redraw such
 * a picture smaller in the browser instead of sending the owner away to
 * convert it. Files that already fit are returned untouched. */
export async function fitImage(file: File, maxBytes: number, types: string[]): Promise<File> {
  if (types.includes(file.type) && file.size <= maxBytes) return file;
  const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    for (const edge of [2400, 1800, 1200]) {
      const scale = Math.min(1, edge / Math.max(picture.width, picture.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(picture.width * scale);
      canvas.height = Math.round(picture.height * scale);
      const context = canvas.getContext("2d");
      if (!context) break;
      // JPEG has no transparency; a cut-out picture gets a white page.
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(picture, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.88));
      if (blob && blob.size <= maxBytes)
        return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" });
    }
  } finally {
    picture.close();
  }
  throw new Error("Picture cannot be reduced");
}
