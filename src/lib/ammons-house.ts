import type { ViewControls } from "./exploration/view";
import type { MutableRefObject } from "react";
import type { GaryStory } from "./gary-stories";
import type { Room, WalkControls } from "./ammons-interior";

export const houseChapters = [
  { id: "arrival", number: "01", label: "At the door", section: 0 },
  { id: "accounts", number: "02", label: "The accounts", section: 1 },
  { id: "legacy", number: "03", label: "What remains", section: 2 },
] as const;

export type HouseSceneProps = {
  wallet: string;
  inside: boolean;
  thirdPerson: boolean;
  avatarId?: number;
  avatarOptions?: readonly { tokenId: number }[];
  passage: "enter" | "exit" | null;
  entryShade: MutableRefObject<HTMLDivElement | null>;
  onThreshold: (inside: boolean) => void;
  onDoorOpen: () => void;
  onStep: () => void;
  onCoffeeSip: () => void;
  walkRef: MutableRefObject<WalkControls | null>;
  onRoomChange: (room: Room) => void;
  onControllerPrompt: (label: string) => void;
  onNearCouch: (near: boolean) => void;
  onSeatChange: (seated: boolean) => void;
  night: boolean;
  visible: boolean;
  controlsRef: MutableRefObject<ViewControls | null>;
  onReadNote: (text: string) => void;
  onReadBook: (story: GaryStory) => void;
  onInspectShoe: (shoe: import("three").Object3D) => void;
  onReady: () => void;
  onUnavailable: () => void;
};
