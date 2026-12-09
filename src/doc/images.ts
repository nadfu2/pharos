/** Shrinks a picture before embedding it. Your whole account is saved as one record limited to 2 MB, so embedded pictures must stay small. */
export async function shrinkImage(file: File, maxW = 1000): Promise<{ src: string; bytes: number }> {
  if (!file.type.startsWith('image/')) throw new Error('That file is not a picture.');
  if (file.size > 15 * 1024 * 1024) throw new Error('That picture is over 15 MB. Pick a smaller one.');
  if (file.type === 'image/svg+xml') {
    if (file.size > 60 * 1024) throw new Error('That SVG is too large to embed.');
    const t = await file.text(); const src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(t))); return { src, bytes: src.length };
  }
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxW / bmp.width);
  const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d')!;
  const keepAlpha = file.type === 'image/png' || file.type === 'image/gif' || file.type === 'image/webp';
  if (!keepAlpha) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
  ctx.drawImage(bmp, 0, 0, w, h); bmp.close?.();
  let src = cv.toDataURL('image/jpeg', 0.72);
  if (keepAlpha) { const png = cv.toDataURL('image/png'); if (png.length < 260_000) src = png; else { ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); src = cv.toDataURL('image/jpeg', 0.72); } }
  if (src.length > 450_000) src = cv.toDataURL('image/jpeg', 0.5);
  if (src.length > 450_000) throw new Error('That picture is still too big after shrinking. Try a smaller one.');
  return { src, bytes: src.length };
}
