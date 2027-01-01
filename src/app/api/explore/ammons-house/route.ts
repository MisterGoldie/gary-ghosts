import type { NextRequest } from "next/server";
import { checkApiRateLimit } from "@/lib/api-protection";
import { createAmmonsHouseModel } from "@/lib/ammons-house-model";
import { createAmmonsInteriorModel } from "@/lib/ammons-interior-model";
import { isSessionForWallet } from "@/lib/exploration/access";
import { AUTH_COOKIE, getWalletSession, walletLocationAccess } from "@/lib/wallet-auth";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie, X-Wallet-Address" };

function box(bounds: { min: { toArray(): number[] }; max: { toArray(): number[] } }) {
  return { min: bounds.min.toArray(), max: bounds.max.toArray() };
}

export async function GET(request: NextRequest) {
  const limited = checkApiRateLimit(request, "model");
  if (limited) return limited;
  const scene = new URL(request.url).searchParams.get("scene");
  if (scene !== "exterior" && scene !== "interior") {
    return Response.json({ error: "Unknown house scene." }, { status: 400, headers });
  }
  let dispose: (() => void) | undefined;
  try {
    const session = await getWalletSession(request.cookies.get(AUTH_COOKIE)?.value);
    if (!session || !isSessionForWallet(session.address, request.headers.get("X-Wallet-Address") ?? undefined)) {
      return Response.json({ error: "Verify the connected wallet." }, { status: 401, headers });
    }
    if (!(await walletLocationAccess(session.address)).canAccessHouse) {
      return Response.json({ error: "A Gary Ghost is required." }, { status: 403, headers });
    }

    if (scene === "exterior") {
      const model = createAmmonsHouseModel();
      dispose = model.dispose;
      // Object3D.toJSON reads local matrices. No renderer has updated them on the server.
      model.group.updateMatrixWorld(true);
      return Response.json({ scene: model.group.toJSON(), metadata: { door: model.door.name } }, { headers });
    }

    const model = createAmmonsInteriorModel();
    dispose = model.dispose;
    model.group.updateMatrixWorld(true);
    return Response.json({
      scene: model.group.toJSON(),
      metadata: {
        frontDoor: model.frontDoor.name,
        refrigerator: model.refrigerator.name,
        obstacles: model.obstacles,
        chairObstacle: model.chairObstacle,
        recordBounds: box(model.recordBounds),
        groceryBounds: box(model.groceryBounds),
        coffeeBounds: box(model.coffee.bounds),
        books: model.bookcase.books.map(book => ({ id: book.story.id, title: book.story.title, bounds: box(book.bounds) })),
      },
    }, { headers });
  } catch {
    return Response.json({ error: "House access is temporarily unavailable." }, { status: 503, headers });
  } finally {
    dispose?.();
  }
}
