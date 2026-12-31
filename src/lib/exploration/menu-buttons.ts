// Require release after opening so A cannot immediately skip the first page.
export function menuButtons() {
  let armed = false;
  return (a: boolean, b: boolean, x: boolean) => {
    const action = armed ? b ? "close" : x ? "previous" : a ? "next" : undefined : undefined;
    armed = !a && !b && !x;
    return action;
  };
}

function highlight(previous: HTMLElement | undefined, next?: HTMLElement) {
  if (previous === next) return next;
  previous?.removeAttribute("data-pad-choice");
  if (next) {
    next.dataset.padChoice = "true";
    next.scrollIntoView({block:"nearest",inline:"nearest"});
  }
  return next;
}

export function cycleChoice<T>(items: T[], current: T | undefined, direction: number) {
  if (!items.length) return;
  const index = current === undefined ? -1 : items.indexOf(current);
  if (index < 0) return items[direction < 0 ? items.length-1 : 0];
  return items[(index + direction + items.length) % items.length];
}

function trackMenu(menu: HTMLElement) {
  const guide = menu.classList.contains("tour-guide");
  // Leave movement disabled while reading the controls.
  if (!guide) menu.dataset.tourMenu = "true";
  let nextScroll = 0;
  const buttons = menuButtons();
  let choice: HTMLButtonElement | undefined;
  let lastDirection = 0;
  let frame = 0;
  function tick() {
    frame = requestAnimationFrame(tick);
    if (!document.hasFocus()) return;
    let pads: (Gamepad | null)[];
    try { pads = navigator.getGamepads(); } catch { return; }
    let a = false, b = false, x = false, direction = 0, connected = false;
    for (const pad of pads) {
      if (!pad?.connected || (pad.mapping !== "standard" && !/Xbox|XInput/i.test(pad.id))) continue;
      connected = true;
      if (!menu.dataset.gamepad) menu.dataset.gamepad = "true";
      if (pad.buttons[12]?.pressed || pad.buttons[14]?.pressed) direction = -1;
      if (pad.buttons[13]?.pressed || pad.buttons[15]?.pressed) direction = 1;
      a ||= !!pad.buttons[0]?.pressed;
      b ||= !!pad.buttons[1]?.pressed;
      x ||= !!pad.buttons[2]?.pressed;
    }
    const action = buttons(a,b,x);
    if (guide) {
      if (action === "close") menu.querySelector<HTMLButtonElement>("button")?.click();
      const now = performance.now();
      if (direction && (direction !== lastDirection || now >= nextScroll)) {
        menu.scrollTop += direction * 72;
        nextScroll = now + 170;
      }
      lastDirection = direction;
      return;
    }
    if (connected && !menu.querySelector("[data-page]") && (!choice || direction !== lastDirection || choice.disabled)) {
      const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('button:enabled:not([aria-label^="Close"])'));
      const next = cycleChoice(items,choice,direction);
      highlight(choice,next);
      choice = next;
    }
    lastDirection = direction;
    if (!action) return;
    if (action === "next" && choice) return choice.click();
    const selector = action === "close" ? 'button[aria-label^="Close"]' : 'button[data-page="' + action + '"]';
    menu.querySelector<HTMLButtonElement>(selector)?.click();
  }
  frame = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(frame);
    highlight(choice);
    delete menu.dataset.tourMenu;
    delete menu.dataset.gamepad;
  };
}

export function watchTourMenus(section: HTMLElement) {
  if (!navigator.getGamepads) return;
  const records = document.getElementById("ammons-records");
  let active: HTMLElement | null = null;
  let stop: (() => void) | undefined;
  let choice: HTMLElement | undefined;
  let held = true, frame = 0;
  function clear() { choice = highlight(choice); }
  function poll() {
    frame = requestAnimationFrame(poll);
    if (section.querySelector(".tour-enter") && !section.contains(document.activeElement)) {
      held = true;
      clear();
      return;
    }
    if (active || !document.hasFocus() || document.querySelector("dialog[open], [aria-modal=true]")) {
      held = true;
      clear();
      return;
    }
    let pads: (Gamepad | null)[];
    try { pads = navigator.getGamepads(); } catch { return; }
    const pad = pads.find(p => p?.connected && (p.mapping==="standard" || /Xbox|XInput/i.test(p.id)));
    if (!pad) { clear(); held = true; return; }
    const down = (i:number) => !!pad.buttons[i]?.pressed;
    const direction = Number(down(5))-Number(down(4));
    const pressed = !!direction || down(0) || down(1) || down(2) || down(3);
    const fire = pressed && !held;
    held = pressed;
    if (choice && (!choice.isConnected || choice.matches(":disabled") || (!pressed && pad.axes.some(axis=>Math.abs(axis)>.3)))) clear();
    if (!fire) return;
    if (down(3)) {
      clear();
      section.querySelector<HTMLButtonElement>(".tour-guide-trigger")?.click();
    } else if (direction) {
      const controls = Array.from(section.querySelectorAll<HTMLElement>(
        ".ammons-case-trigger:enabled, .tour-rooms button:enabled, .tour-tools :is(button,select):enabled, .tour-chapter-button:enabled, .tour-read-story:enabled"
      )).filter(item=>item.getClientRects().length);
      choice = highlight(choice,cycleChoice(controls,choice,direction));
    } else if (down(2)) {
      if (!choice) section.querySelector<HTMLButtonElement>("button[data-pad-door]:enabled")?.click();
    } else if (choice) {
      if (down(1)) clear();
      else if (choice instanceof HTMLSelectElement) {
        choice.selectedIndex = (choice.selectedIndex+1)%choice.options.length;
        choice.dispatchEvent(new Event("change",{bubbles:true}));
      } else choice.click();
    } else if (down(0)) {
      // Rooms use their own proximity tests. Only use a visible fallback action.
      section.querySelector<HTMLButtonElement>("button[data-pad-default]:enabled")?.click();
    }
  }
  frame = requestAnimationFrame(poll);
  section.addEventListener("pointerdown",clear);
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
  return () => {
    cancelAnimationFrame(frame);
    section.removeEventListener("pointerdown",clear);
    clear();
    observer.disconnect();
    stop?.();
  };
}
