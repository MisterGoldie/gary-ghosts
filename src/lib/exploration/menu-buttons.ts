// Require release after opening so A cannot immediately skip the first page.
export function menuButtons() {
  let armed = false;
  return (a: boolean, b: boolean, x: boolean) => {
    const action = armed ? b ? "close" : x ? "previous" : a ? "next" : undefined : undefined;
    armed = !a && !b && !x;
    return action;
  };
}

function trackMenu(menu: HTMLElement) {
  menu.dataset.tourMenu = "true";
  const buttons = menuButtons();
  let frame = 0;
  function tick() {
    frame = requestAnimationFrame(tick);
    if (!document.hasFocus()) return;
    let pads: (Gamepad | null)[];
    try { pads = navigator.getGamepads(); } catch { return; }
    let a = false, b = false, x = false;
    for (const pad of pads) {
      if (!pad?.connected || (pad.mapping !== "standard" && !/Xbox|XInput/i.test(pad.id))) continue;
      menu.dataset.gamepad = "true";
      a ||= !!pad.buttons[0]?.pressed;
      b ||= !!pad.buttons[1]?.pressed;
      x ||= !!pad.buttons[2]?.pressed;
    }
    const action = buttons(a,b,x);
    if (!action) return;
    const selector = action === "close" ? 'button[aria-label^="Close"]' : 'button[data-page="' + action + '"]';
    menu.querySelector<HTMLButtonElement>(selector)?.click();
  }
  frame = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(frame);
    delete menu.dataset.tourMenu;
    delete menu.dataset.gamepad;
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
