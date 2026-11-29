import { useEffect, useState } from "react";
import QRCode from "qrcode";
import type { Asset } from "../../engineering/assets";
import { Dialog } from "./UI";
export function AssetQR({
  asset,
  onClose,
}: {
  asset: Asset;
  onClose: () => void;
}) {
  const [qr, setQR] = useState(""),
    [error, setError] = useState("");
  const url = new URL(`/assets/${asset.id}`, window.location.origin).href;
  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(url, {
      width: 600,
      margin: 4,
      errorCorrectionLevel: "M",
    })
      .then((value) => {
        if (active) setQR(value);
      })
      .catch(() => setError("The QR label could not be generated."));
    return () => {
      active = false;
    };
  }, [url]);
  return (
    <Dialog title="Equipment QR label" onClose={onClose}>
      <div className="asset-qr-label text-center">
        <p className="text-xl font-bold">{asset.assetTag}</p>
        <h3 className="mt-2 font-semibold">{asset.name}</h3>
        <p className="mt-1 text-sm text-slate-500">{asset.location}</p>
        {qr && (
          <img
            className="mx-auto my-4 h-64 w-64"
            src={qr}
            alt={`QR code for ${asset.assetTag}`}
          />
        )}
        <p className="break-all text-sm text-slate-500">{url}</p>
        <p className="mt-3 text-sm">
          Scan to open this asset. Staff card sign-in is still required.
        </p>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="asset-qr-actions mt-6 flex flex-wrap justify-end gap-3">
        <button className="secondary-button" onClick={onClose}>
          Close
        </button>
        {qr && (
          <>
            <a
              className="secondary-button"
              download={`${asset.assetTag.replace(/[^a-z0-9_-]/gi, "_")}-qr.png`}
              href={qr}
            >
              Download QR image
            </a>
            <button className="primary-button" onClick={() => window.print()}>
              Print label
            </button>
          </>
        )}
      </div>
      <p className="asset-qr-actions mt-4 text-sm text-slate-500">
        Print labels using your deployed HTTPS address. Localhost links cannot
        open this workstation app from another device.
      </p>
    </Dialog>
  );
}
