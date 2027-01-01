import '@fortawesome/fontawesome-free/css/solid.min.css';

export function Glyph({ codePoint, color }: { codePoint: number; color?: string }) {
  return (
    <span
      aria-hidden
      style={{
        fontFamily: '"Font Awesome 7 Free"',
        fontWeight: 900,
        fontStyle: 'normal',
        ...(color && { color }),
      }}
    >
      {String.fromCodePoint(codePoint)}
    </span>
  );
}
