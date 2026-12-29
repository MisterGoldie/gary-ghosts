export const ownershipStatement = "Sign in to verify Gary Ghost ownership for 3D tours and downloads of your V2 models.";

// Set to null when the hospital opens to holders.
const hospitalPreviewWallet: string | null = "0xcbBcf40247425932d728585dA2678567e7F8E42f";

export function hospitalMode(address: string | undefined) {
  if (hospitalPreviewWallet === null) return "holders";
  return isSessionForWallet(hospitalPreviewWallet, address) ? "preview" : "locked";
}

export function holderAccess(balances: readonly (bigint | undefined)[]) {
  const count = balances.reduce<bigint>((total, balance) => total + (balance ?? 0n), 0n);
  return { canAccessHouse: count >= 1n, canAccessHospital: count >= 2n };
}

export function locationAccess(address: string | undefined, balances: readonly (bigint | undefined)[]) {
  const access = holderAccess(balances);
  const mode = hospitalMode(address);
  if (mode !== "holders") access.canAccessHospital = mode === "preview";
  return access;
}

export type LocationAccess = ReturnType<typeof locationAccess>;

export function isSessionForWallet(sessionAddress: string | undefined, walletAddress: string | undefined) {
  return Boolean(sessionAddress && walletAddress && sessionAddress.toLowerCase() === walletAddress.toLowerCase());
}
