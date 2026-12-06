// Turn a chosen image file into a small square icon (data URL) we can store encrypted
// in the vault. Shrinking keeps the vault small and never touches the network.
export function fileToIcon(file: File, size = 128): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("decode"));
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d")!;
        // cover-fit the image into a square
        const scale = Math.max(size / img.width, size / img.height);
        const w = img.width * scale, h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        try { resolve(canvas.toDataURL("image/webp", 0.85)); }
        catch { resolve(canvas.toDataURL("image/png")); }
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}
