/** An address as a code to scan. */
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** Only the computer the game runs on can open this address, so a phone that scans it finds nothing. */
export const onlyHere = (address: string) => {
  try {
    return /^(localhost|127(\.\d+){3}|\[::1\])$/.test(new URL(address).hostname);
  } catch {
    return false;
  }
};

/** A code to scan, or what to do about it when no phone could open its address. */
export function Qr({ text }: { text: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    void QRCode.toDataURL(text, { margin: 2, width: 392 }).then(setSrc);
  }, [text]);
  if (onlyHere(text))
    return (
      <div className="join-qr no-code">
        Phones can’t open localhost. Open this page with this computer’s network address instead.
      </div>
    );
  return src ? <img className="join-qr pixel" src={src} alt={text} /> : <div className="join-qr" />;
}
