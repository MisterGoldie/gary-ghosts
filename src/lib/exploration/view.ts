export type ViewControls = {
  reset: () => void;
  zoom: (factor: number) => void;
  rotate: (horizontal: number, vertical: number) => void;
};
