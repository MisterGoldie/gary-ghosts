import type { NextRequest } from "next/server";
import { zipSync } from "fflate";
import { checkApiRateLimit, createWorkPool } from "@/lib/api-protection";
import { AUTH_COOKIE, getWalletSession } from "@/lib/wallet-auth";
import { isSessionForWallet } from "@/lib/exploration/access";
import { gen2Contract, gen2Supply } from "@/lib/config";
import { ogGalleryAbi } from "@/lib/og-gallery";
import { ogReadClient } from "@/lib/og-gallery-server";
import { exportGhost } from "@/lib/characters/export-ghost";

export const runtime = "nodejs";
export const maxDuration = 60;
const run = createWorkPool(2, 4);
const headers = { "Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff" };

// A native download form can't attach the wallet header. Accept its address
// only on same-origin POSTs and check it against the same signed session.
async function model(request: NextRequest) {
  const url = new URL(request.url);
  const id = url.searchParams.get("tokenId");
  if (!id || !/^[1-9]\d{0,2}$/.test(id) || Number(id)>gen2Supply) {
    return Response.json({error:"Invalid V2 model."},{status:400,headers});
  }
  const limited = checkApiRateLimit(request,"model");
  if (limited) return limited;
  try {
    const session = await getWalletSession(request.cookies.get(AUTH_COOKIE)?.value);
    const zip = request.method==="POST";
    const walletHeader = request.headers.get("X-Wallet-Address");
    let wallet = walletHeader;
    if (zip && session) {
      if (request.headers.get("origin")!==url.origin ||
          request.headers.get("content-type")?.split(";")[0]!=="application/x-www-form-urlencoded" ||
          Number(request.headers.get("content-length"))>128) {
        return Response.json({error:"Invalid download form."},{status:400,headers});
      }
      const address = (await request.formData()).get("address");
      wallet = typeof address==="string" ? address : null;
    }
    if (!session || !isSessionForWallet(session.address,wallet ?? undefined) ||
        (walletHeader!==null && !isSessionForWallet(session.address,walletHeader))) {
      return Response.json({error:"Verify the connected wallet."},{status:401,headers});
    }
    return await run(async () => {
      // A gallery result or an earlier sign-in can outlive a transfer.
      const owner = await ogReadClient.readContract({
        address:gen2Contract, abi:ogGalleryAbi, functionName:"ownerOf", args:[BigInt(id)], blockTag:"latest",
      });
      if (!isSessionForWallet(owner,session.address)) {
        return Response.json({error:"This wallet does not own that V2 ghost."},{status:403,headers});
      }
      request.signal.throwIfAborted();
      // Check access before offering the native form without generating twice.
      if (request.method==="HEAD") return new Response(null,{status:200,headers});
      const name = `Gary-Ghosts-V2-${id}`;
      const glb = await exportGhost(Number(id),request.signal);
      const bytes = zip ? zipSync({[`${name}.glb`]:glb},{level:1}) : glb;
      // Some textured models exceed the buffered function response limit.
      let offset = 0;
      const stream = new ReadableStream<Uint8Array>({
        pull(controller) {
          const chunk = bytes.subarray(offset,offset+65536);
          controller.enqueue(chunk);
          offset += chunk.length;
          if (offset===bytes.length) controller.close();
        },
      });
      return new Response(stream,{headers:{
        ...headers, "Content-Type":zip ? "application/zip" : "model/gltf-binary",
        "Content-Disposition":`attachment; filename="${name}.${zip ? "zip" : "glb"}"`,
      }});
    },request.signal);
  } catch {
    return Response.json({error:"Model download temporarily unavailable."},{status:503,headers});
  }
}

export { model as GET, model as HEAD, model as POST };
