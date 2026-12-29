"use client";

import { useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { useSignMessage } from "wagmi";
import { verifyWallet } from "@/lib/verify-wallet";

type Ready = {kind:"desktop"; url:string} | {kind:"share"; file:File} | {kind:"zip"};
const glbType = "model/gltf-binary";

function canShareFile(file: File) {
  try {
    return typeof navigator.share==="function" && navigator.canShare?.({files:[file]})===true;
  } catch {
    return false;
  }
}

function delivery(filename: string) {
  const nav = globalThis.navigator;
  // iPad can report a desktop user agent. Keep touch-enabled Windows PCs on the desktop path.
  if (!nav) return "desktop";
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent);
  const touch = nav.maxTouchPoints > 0 && !/Windows/i.test(nav.userAgent);
  if (!mobile && !touch) return "desktop";
  if (typeof File!=="undefined" && typeof nav.share==="function") {
    if (canShareFile(new File(["glTF"],filename,{type:glbType}))) return "share";
    if (canShareFile(new File(["PK"],filename.replace(/\.glb$/,".zip"),{type:"application/zip"}))) return "shareZip";
  }
  return "zip";
}

export function GhostModelDownload({address,tokenId}: {address: Address; tokenId: number}) {
  const { mutateAsync:signMessage } = useSignMessage();
  const [status,setStatus] = useState("");
  const [error,setError] = useState("");
  const [ready,setReady] = useState<Ready | null>(null);
  const pending = useRef<AbortController | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const filename = `Gary-Ghosts-V2-${tokenId}.glb`;
  const endpoint = "/api/v2-ghosts/model?tokenId="+tokenId;

  useEffect(() => () => pending.current?.abort(),[]);
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(()=>setReady(null),60000);
    return () => {
      clearTimeout(timer);
      if (ready.kind==="desktop") URL.revokeObjectURL(ready.url);
    };
  },[ready]);

  async function share(file: File) {
    // Call from a fresh tap so wallet verification can't consume the gesture.
    try {
      await navigator.share({files:[file]});
    } catch (err) {
      if ((err as Error)?.name==="AbortError") return;
      setReady({kind:"zip"});
      setError("This browser couldn't share the file. Try the ZIP download.");
    }
  }

  async function download() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const {signal} = controller;
    const mode = delivery(filename);
    const zipped = mode==="shareZip";
    const request = () => fetch(endpoint,{
      method:mode==="zip" ? "HEAD" : zipped ? "POST" : "GET",
      body:zipped ? new URLSearchParams({address}) : undefined,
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
      if (response.status!==200) throw new Error("download");
      if (signal.aborted || !container.current) return;
      if (mode==="zip") return setReady({kind:"zip"});
      if (response.headers.get("Content-Type")!==(zipped ? "application/zip" : glbType)) throw new Error("download");
      const blob = await response.blob();
      if (zipped) {
        const end = new DataView(await blob.slice(-22).arrayBuffer());
        if (end.getUint32(0,true)!==0x06054b50) throw new Error("incomplete ZIP");
      } else {
        const header = new DataView(await blob.slice(0,12).arrayBuffer());
        if (header.getUint32(0,true)!==0x46546c67 || header.getUint32(8,true)!==blob.size) throw new Error("incomplete");
      }
      if (signal.aborted || !container.current) return;
      if (mode!=="desktop") {
        const file = new File([blob],zipped ? filename.replace(/\.glb$/,".zip") : filename,{type:blob.type});
        return setReady(canShareFile(file) ? {kind:"share",file} : {kind:"zip"});
      }
      const url = URL.createObjectURL(blob);
      setReady({kind:"desktop",url});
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

  const zipForm = (
    <form method="post" action={endpoint}>
      <input type="hidden" name="address" value={address} />
      <button type="submit" className={ready?.kind==="share" ? "mt-2 p-2 text-sm underline" : "btn btn-outline w-full"}>
        Download ZIP
      </button>
    </form>
  );

  return (
    <div className="mt-3 text-center" ref={container}>
      {ready?.kind==="desktop" ? (
        <a className="btn btn-outline w-full" href={ready.url} download={filename}>Save GLB again</a>
      ) : ready?.kind==="share" ? (
        <button type="button" className="btn btn-outline w-full" onClick={()=>share(ready.file)}>
          Save or share {ready.file.type===glbType ? "GLB" : "ZIP"}
        </button>
      ) : ready?.kind==="zip" ? zipForm : (
        <button type="button" className="btn btn-outline w-full" disabled={!!status}
          onClick={download} aria-live="polite">{status || "Download 3D model"}</button>
      )}
      <p className="mt-2 text-xs text-muted" aria-live="polite">
        {ready?.kind==="share" ? (ready.file.type===glbType
          ? "Choose Save to Files to keep the 3D model."
          : "Choose Save to Files, then open the ZIP to extract the GLB.")
          : ready?.kind==="zip" ? "Open the ZIP in Files to extract the GLB. If downloads are blocked, open My Ghosts in your regular browser."
          : "Static GLB · Wallet sign-in may be required"}
      </p>
      {ready?.kind==="share" && zipForm}
      {error && <p className="mt-2 text-sm text-bone" role="alert">{error}</p>}
    </div>
  );
}
