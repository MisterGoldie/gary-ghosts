import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { createWindowLightEffects } from "@/lib/exploration/window-light-effects";

export function WindowLightEffects({ interior, active, reduced, night }: {
  interior: "hospital" | "ammons";
  active: boolean;
  reduced: { current: boolean };
  night: boolean;
}) {
  const effects = useMemo(() => createWindowLightEffects(interior), [interior]);
  useEffect(() => () => effects.dispose(), [effects]);
  useFrame((_, delta) => effects.update(night, active, reduced.current, delta));
  return <primitive object={effects.group} dispose={null} />;
}
