import type { MutableRefObject } from "react";
import type { Room, WalkControls } from "./ammons-interior";

export const houseHotspots = [
  { id: "arrival", number: "01", label: "At the door", section: 0, position: [-0.6, 1.75, 3.92], normal: [0, 0, 1] },
  { id: "accounts", number: "02", label: "The accounts", section: 1, position: [1.65, 2.1, 3.92], normal: [0, 0, 1] },
  { id: "legacy", number: "03", label: "What remains", section: 2, position: [3.35, 0.48, 3.6], normal: [0, 0, 1] },
] as const;

export function hasAmmonsHouseAccess(walletConnected: boolean, balances: readonly (bigint | undefined)[]) {
  return walletConnected && balances.some(balance => balance !== undefined && balance > 0n);
}

export type HouseHotspotId = (typeof houseHotspots)[number]["id"];
export type HouseViewControls = {
  reset: () => void;
  zoom: (factor: number) => void;
  rotate: (horizontal: number, vertical: number) => void;
};
export type HouseSceneProps = {
  inside: boolean;
  walkRef: MutableRefObject<WalkControls | null>;
  onRoomChange: (room: Room) => void;
  night: boolean;
  visible: boolean;
  controlsRef: MutableRefObject<HouseViewControls | null>;
  markerRefs: MutableRefObject<Partial<Record<HouseHotspotId, HTMLButtonElement>>>;
  onReadNote: (text: string) => void;
  onReady: () => void;
  onUnavailable: () => void;
};
