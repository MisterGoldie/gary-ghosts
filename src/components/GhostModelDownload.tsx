"use client";

import { useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { useSignMessage } from "wagmi";
import { verifyWallet } from "@/lib/verify-wallet";

export function GhostModelDownload({address,tokenId}: {address: Address; tokenId: number}) {
  const { mutateAsync:signMessage } = useSignMessage();
  const [status,setStatus] = useState("");
  const [error,setError] = useState("");
  const [file,setFile] = useState("");
  const pending = useRef<AbortController | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const filename = `Gary-Ghosts-V2-${tokenId}.glb`;

  useEffect(() => () => pending.current?.abort(),[]);
  useEffect(() => {
    if (!file) return;
    const timer = setTimeout(()=>setFile(""),60000);
    return () => { clearTimeout(timer); URL.revokeObjectURL(file); };
  },[file]);

  async function download() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const {signal} = controller;
    const request = () => fetch("/api/v2-ghosts/model?tokenId="+tokenId,{
      headers:{"X-Wallet-Address":address}, cache:"no-store", signal,
    });
    setError("");
    setStatus("Preparing model…");
    let verifying = false;
    try {
      let response = await request();
      if (response.status===401) {
        verifying = true;
        setStatus("Verify in your wallet…");
        await verifyWallet(address,message=>signMessage({account:address,message}),signal);
        verifying = false;
        setStatus("Preparing model…");
        response = await request();
      }
      if (response.status===403) return setError("This wallet no longer owns this ghost. Refresh My Ghosts.");
      if (response.status===429) return setError("Please wait a minute before downloading again.");
      if (!response.ok || response.headers.get("Content-Type")!=="model/gltf-binary") throw new Error("download");
      const blob = await response.blob();
      const header = new DataView(await blob.slice(0,12).arrayBuffer());
      if (header.getUint32(0,true)!==0x46546c67 || header.getUint32(8,true)!==blob.size) throw new Error("incomplete");
      if (signal.aborted || !container.current) return;
      const url = URL.createObjectURL(blob);
      setFile(url);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      container.current.append(link);
      link.click();
      link.remove();
    } catch {
      if (!signal.aborted) setError(verifying
        ? "Wallet verification was not completed. No transaction was sent."
        : "Could not download this model. Please try again.");
    } finally {
      pending.current = null;
      if (!signal.aborted) setStatus("");
    }
  }

  return (
    <div className="mt-3 text-center" ref={container}>
      {file ? (
        <a className="btn btn-outline w-full" href={file} download={filename}>Save GLB again</a>
      ) : (
        <button type="button" className="btn btn-outline w-full" disabled={!!status}
          onClick={download} aria-live="polite">{status || "Download 3D model"}</button>
      )}
      <p className="mt-2 text-xs text-muted">Static GLB · Wallet sign-in may be required</p>
      {error && <p className="mt-2 text-sm text-bone" role="alert">{error}</p>}
    </div>
  );
}
