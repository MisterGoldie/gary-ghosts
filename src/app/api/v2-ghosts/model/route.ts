import type { NextRequest } from "next/server";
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

export async function GET(request: NextRequest) {
  const id = new URL(request.url).searchParams.get("tokenId");
  if (!id || !/^[1-9]\d{0,2}$/.test(id) || Number(id)>gen2Supply) {
    return Response.json({error:"Invalid V2 model."},{status:400,headers});
  }
  const limited = checkApiRateLimit(request,"model");
  if (limited) return limited;
  try {
    const session = await getWalletSession(request.cookies.get(AUTH_COOKIE)?.value);
    if (!session || !isSessionForWallet(session.address,request.headers.get("X-Wallet-Address") ?? undefined)) {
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
      const bytes = await exportGhost(Number(id),request.signal);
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
        ...headers, "Content-Type":"model/gltf-binary",
        "Content-Disposition":`attachment; filename="Gary-Ghosts-V2-${id}.glb"`,
      }});
    },request.signal);
  } catch {
    return Response.json({error:"Model download temporarily unavailable."},{status:503,headers});
  }
}
