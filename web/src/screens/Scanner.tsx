import { parseRoomCode } from '@plot-twist/shared';
import { useEffect, useRef, useState } from 'react';

/** Full-screen camera that looks for a Plot Twist room QR code. */
export function Scanner({ onFound, onClose }: { onFound(code: string): void; onClose(): void }) {
  const video = useRef<HTMLVideoElement>(null);
  const found = useRef(onFound);
  found.current = onFound;
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer = 0;
    let stopped = false;

    async function run() {
      const { default: jsQR } = await import('jsqr');
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      if (stopped) return stream.getTracks().forEach((track) => track.stop());
      const element = video.current!;
      element.srcObject = stream;
      await element.play();
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { willReadFrequently: true })!;
      timer = window.setInterval(() => {
        if (!element.videoWidth) return;
        const scale = Math.min(1, 640 / element.videoWidth);
        canvas.width = element.videoWidth * scale;
        canvas.height = element.videoHeight * scale;
        context.drawImage(element, 0, 0, canvas.width, canvas.height);
        const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
        const text = jsQR(data, width, height)?.data;
        if (!text) return;
        const code = parseRoomCode(text);
        if (code) found.current(code);
        else setProblem('That isn’t a Plot Twist room.');
      }, 200);
    }
    run().catch(() => {
      if (!stopped) setProblem('The camera isn’t available. Type the room code instead.');
    });
    return () => {
      stopped = true;
      clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  return (
    <div className="scanner" role="dialog" aria-modal="true" aria-label="Scan a QR code">
      <video ref={video} muted playsInline />
      <p role="status">{problem || 'Point the camera at the room’s QR code.'}</p>
      <button type="button" className="button sunny" autoFocus onClick={onClose}>Close</button>
    </div>
  );
}
