type Pointer = { pointerId: number; clientX: number; clientY: number; pointerType?: string };

export function createInteriorGesture<T>(hitTest: (x: number, y: number, touch: boolean) => T,
  turn: (dx: number, dy: number) => void, activate: (target: T) => void,
  touchTolerance: (target: T) => number = () => 8) {
  let drag: { id: number; startX: number; startY: number; x: number; y: number; moved: boolean; target: T; tolerance: number } | null = null;
  let armed = false;
  return {
    aim(bounds: DOMRect, pressed: boolean | undefined) {
      const fire = armed && pressed;
      armed = pressed === false;
      if (pressed === undefined || drag) return false;
      const target = hitTest(bounds.left + bounds.width/2, bounds.top + bounds.height/2, false);
      if (fire && target) activate(target);
      return !!target;
    },
    start(event: Pointer & { button: number; isPrimary: boolean }) {
      if (!event.isPrimary || drag) { drag = null; return false; }
      if (event.button !== 0) return false;
      const touch = event.pointerType === "touch";
      const target = hitTest(event.clientX, event.clientY, touch);
      drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY,
        x: event.clientX, y: event.clientY, moved: false, target, tolerance: touch ? touchTolerance(target) : 8 };
      return true;
    },
    move(event: Pointer) {
      if (drag?.id !== event.pointerId) return;
      // Allow normal finger jitter without rotating the object out from under a tap.
      if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) <= drag.tolerance) return;
      drag.moved = true;
      turn(event.clientX - drag.x, event.clientY - drag.y);
      drag.x = event.clientX;
      drag.y = event.clientY;
    },
    end(event: Pointer) {
      if (drag?.id !== event.pointerId) return;
      const target = drag.target;
      const tap = !drag.moved && target && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) <= drag.tolerance;
      drag = null;
      if (tap && hitTest(event.clientX, event.clientY, event.pointerType === "touch") === target) activate(target);
    },
    cancel() { drag = null; },
  };
}
