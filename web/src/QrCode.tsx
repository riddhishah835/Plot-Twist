import qrcode from 'qrcode-generator';
import { useMemo } from 'react';

export function QrCode({ text, size }: { text: string; size: number }) {
  const { path, cells } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const cells = qr.getModuleCount();
    let path = '';
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
    }
    return { path, cells };
  }, [text]);
  return (
    <svg className="qr" role="img" aria-label="QR code to join this room" width={size} height={size} viewBox={`-3 -3 ${cells + 6} ${cells + 6}`} shapeRendering="crispEdges">
      <path d={path} fill="#3B12B0" />
    </svg>
  );
}
