import { stickVector } from "./movement";

// Wait for release after opening a dialog so one press can't fire twice.
export function menuButtons() {
  let armed = false;
  return (a: boolean, b: boolean) => {
    const action = armed ? b ? "close" : a ? "select" : undefined : undefined;
    armed = !a && !b;
    return action;
  };
}

function menuPad() {
  try {
    for (const pad of navigator.getGamepads()) {
      if (!pad?.connected || (pad.mapping !== "standard" && !/Xbox|XInput/i.test(pad.id))) continue;
      const stick = stickVector(pad.axes[0], pad.axes[1]) ?? stickVector(pad.axes[2], pad.axes[3]);
      const a = !!pad.buttons[0]?.pressed, b = !!pad.buttons[1]?.pressed;
      if (stick || a || b) return { stick, a, b };
    }
  } catch {
    // Pointer and keyboard controls still work if gamepad access is denied.
  }
}

function trackMenu(menu: HTMLElement) {
  const cursor = document.createElement("span");
  cursor.className = "tour-menu-cursor";
  cursor.setAttribute("aria-hidden", "true");
  // Native modal dialogs occupy the browser's top layer. Notes are rotated,
  // so keep their cursor outside the transformed element.
  const host = menu instanceof HTMLDialogElement ? menu : document.body;
  const buttons = menuButtons();
  let x = 0, y = 0, frame = 0, last = performance.now();
  const hide = () => cursor.remove();
  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(.05, (now-last)/1000);
    last = now;
    if (!document.hasFocus()) return hide();
    const pad = menuPad();
    const action = buttons(!!pad?.a, !!pad?.b);
    if (!pad) return;
    const close = menu.querySelector<HTMLButtonElement>('button[aria-label^="Close"]');
    if (action === "close") return close?.click();
    const box = menu.getBoundingClientRect();
    if (!cursor.isConnected) {
      const start = close?.getBoundingClientRect() ?? box;
      x = start.left + start.width/2;
      y = start.top + start.height/2;
      host.appendChild(cursor);
    }
    const speed = Math.max(420, box.width * 1.15) * dt;
    x = Math.max(box.left+6, Math.min(box.right-6, x + (pad.stick?.right ?? 0)*speed));
    y = Math.max(box.top+6, Math.min(box.bottom-6, y - (pad.stick?.forward ?? 0)*speed));
    cursor.style.left = x + "px";
    cursor.style.top = y + "px";
    const hit = document.elementFromPoint(x,y)?.closest<HTMLElement>("button:enabled, a[href]");
    const target = hit && menu.contains(hit) ? hit : null;
    cursor.classList.toggle("is-target", !!target);
    if (action === "select") target?.click();
  }
  frame = requestAnimationFrame(tick);
  window.addEventListener("pointerdown", hide);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("pointerdown", hide);
    hide();
  };
}

export function watchTourMenus(section: HTMLElement) {
  if (!navigator.getGamepads) return;
  const records = document.getElementById("ammons-records");
  let active: HTMLElement | null = null;
  let stop: (() => void) | undefined;
  function sync() {
    const menu = records?.matches("dialog[open]") ? records :
      section.querySelector<HTMLElement>("dialog[open], .ammons-book-note");
    if (active === menu) return;
    stop?.();
    active = menu;
    stop = menu ? trackMenu(menu) : undefined;
  }
  const observer = new MutationObserver(sync);
  observer.observe(section, { childList:true, subtree:true, attributeFilter:["open"] });
  if (records) observer.observe(records, { attributeFilter:["open"] });
  sync();
  return () => { observer.disconnect(); stop?.(); };
}
