import rarity from "@/data/v2-rarity.json";

// The final replacement artwork for these two tokens uses a different layer
// from the one named in the original rarity snapshot.
const replacements: Record<number, string> = { 399: "Infared", 415: "Zima Blue" };

export function previewBackground(tokenId: number) {
  // These three special editions were produced outside the Basic Hands set.
  if (tokenId === 484) return "url(/standardbg.webp) center / cover";
  if (tokenId === 288) return "url(/sideprofilebg.webp) center / cover";
  if (tokenId === 675) return "#d2b627";

  const ghost = rarity.ghosts.find(g => g.id === tokenId);
  const trait = ghost?.traits.map(i => rarity.traits[i]).find(t => t.category === "Background");
  const layer = replacements[tokenId] ?? trait?.value;
  if (!layer) return undefined;
  return "url(/ghost-backgrounds/" + layer.toLowerCase().replaceAll(" ", "-") + ".webp) center / cover";
}
