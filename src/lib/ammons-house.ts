import type { MutableRefObject } from "react";
import type { GaryStory } from "./gary-stories";
import type { Room, WalkControls } from "./ammons-interior";

export const houseChapters = [
  { id: "arrival", number: "01", label: "At the door", section: 0 },
  { id: "accounts", number: "02", label: "The accounts", section: 1 },
  { id: "legacy", number: "03", label: "What remains", section: 2 },
] as const;

export function hasAmmonsHouseAccess(walletConnected: boolean, balances: readonly (bigint | undefined)[]) {
  return walletConnected && balances.some(balance => balance !== undefined && balance > 0n);
}

export function isHouseSessionForWallet(sessionAddress: string | undefined, walletAddress: string | undefined) {
  return Boolean(sessionAddress && walletAddress && sessionAddress.toLowerCase() === walletAddress.toLowerCase());
}

export type HouseChapterId = (typeof houseChapters)[number]["id"];
export type HouseViewControls = {
  reset: () => void;
  zoom: (factor: number) => void;
  rotate: (horizontal: number, vertical: number) => void;
};
export type HouseSceneProps = {
  inside: boolean;
  thirdPerson: boolean;
  avatarId?: number;
  passage: "enter" | "exit" | null;
  entryShade: MutableRefObject<HTMLDivElement | null>;
  onThreshold: (inside: boolean) => void;
  onDoorOpen: () => void;
  onStep: () => void;
  onCoffeeSip: () => void;
  walkRef: MutableRefObject<WalkControls | null>;
  onRoomChange: (room: Room) => void;
  onSeatChange: (seated: boolean) => void;
  night: boolean;
  visible: boolean;
  controlsRef: MutableRefObject<HouseViewControls | null>;
  onReadNote: (text: string) => void;
  onReadBook: (story: GaryStory) => void;
  onInspectShoe: (shoe: import("three").Object3D) => void;
  onReady: () => void;
  onUnavailable: () => void;
};
