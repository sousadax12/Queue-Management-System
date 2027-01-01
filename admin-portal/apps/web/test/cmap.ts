/** The code points an OpenType font maps to a glyph: its `cmap` table, formats 4 and 12. */
export function glyphsOf(font: Buffer): Set<number> {
  const tables = font.readUInt16BE(4);
  let cmap = -1;
  for (let t = 0; t < tables; t++) {
    const at = 12 + t * 16;
    if (font.toString('latin1', at, at + 4) === 'cmap') cmap = font.readUInt32BE(at + 8);
  }
  if (cmap < 0) throw new Error('no cmap table');

  const points = new Set<number>();
  const subtables = font.readUInt16BE(cmap + 2);
  for (let s = 0; s < subtables; s++) {
    const at = cmap + font.readUInt32BE(cmap + 4 + s * 8 + 4);
    const format = font.readUInt16BE(at);
    if (format === 12) {
      for (let g = 0; g < font.readUInt32BE(at + 12); g++) {
        const group = at + 16 + g * 12;
        const end = font.readUInt32BE(group + 4);
        for (let c = font.readUInt32BE(group); c <= end; c++) points.add(c);
      }
    } else if (format === 4) {
      const segments = font.readUInt16BE(at + 6) / 2;
      const ends = at + 14;
      const starts = ends + segments * 2 + 2;
      const deltas = starts + segments * 2;
      const ranges = deltas + segments * 2;
      for (let i = 0; i < segments; i++) {
        const end = font.readUInt16BE(ends + i * 2);
        for (let c = font.readUInt16BE(starts + i * 2); c <= end && c < 0xffff; c++) {
          const offset = font.readUInt16BE(ranges + i * 2);
          const glyph =
            offset === 0
              ? (c + font.readInt16BE(deltas + i * 2)) & 0xffff
              : font.readUInt16BE(
                  ranges + i * 2 + offset + (c - font.readUInt16BE(starts + i * 2)) * 2,
                );
          if (glyph !== 0) points.add(c);
        }
      }
    }
  }
  return points;
}
