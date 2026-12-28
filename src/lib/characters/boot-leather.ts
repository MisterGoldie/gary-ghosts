// Side artwork for the work boots. The two sneaker collaborations use dedicated atlases.
function palette(upper: string, inset: string, toe: string, piping: string, rubber: string, lace: string) {
  return {upper, inset, toe, piping, rubber, lace};
}

// Sampled from the Basic Hands Shoe Colors PNGs and the separate Light Ups frame.
// Match solid uppers across the stitched panels. Reserve contrast for painted accents.
const leathers: Record<string, ReturnType<typeof palette>> = {
  Army: palette("#548546","#53783e","#a7923f","#40432e","#27281c","#a7923f"),
  Blue: palette("#5265e7","#2e43cf","#5265e7","#5265e7","#1e34c4","#14131b"),
  Bred: palette("#181818","#171717","#181818","#181818","#6e121a","#101010"),
  "Bright Yellow": palette("#f3f01b","#ccc90f","#f3f01b","#f8f782","#bfbc0b","#f8f782"),
  "Grey N Red": palette("#5a5248","#5e1a14","#5a5248","#443e37","#392b31","#ffffff"),
  "Light Brown": palette("#ae8f74","#97795e","#ae8f74","#97795e","#8a6c51","#201822"),
  "Light Ups": palette("#c2bfb5","#d64463","#77796d","#666c75","#585e63","#c7c3b4"),
  Orange: palette("#ff8b00","#b76400","#ff8b00","#b76400","#ae5f00","#171717"),
  Pinkish: palette("#bc6179","#89475c","#bc6179","#89475c","#4f2a3b","#181318"),
  "White N Grey": palette("#e8f5f4","#b0aaa5","#e8f5f4","#aca59f","#aaa39e","#181818"),
};

export function bootLeather(name: string) {
  const leather = leathers[name];
  if (!leather) return;
  const {upper,inset,toe,piping,rubber} = leather;
  const lights = name === "Light Ups";
  const welt = lights ? piping : rubber;
  const stitch = name === "Bred" ? "#484848" : "#211820";
  const quarters = lights
    ? "M-5 157L428 233 598 318 402 380 80 259Z"
    : name === "Grey N Red" || name === "Army"
      ? "M80 40L259 84 224 202 366 158 563 365 440 447 193 325 108 240Z"
      : "M37 98Q210 137 298 82L335 175Q263 250 224 229L48 189Z";
  // Separate strips keep the two Light Ups soles in their original left/right colors.
  function panel(offset: number, sole: string) {
    return `<g transform="translate(0 ${offset})" stroke="#201822" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">
      <rect width="960" height="640" fill="${upper}" stroke="none"/>
      <path d="${quarters}" fill="${inset}"/>
      <path d="${quarters}" fill="url(#grain)" stroke="none"/>
      <path d="M0 55L104 61Q95 214 186 334L285 468H0Z" fill="${lights ? piping : inset}"/>
      <path d="M0 310Q162 294 254 451L317 482H0Z" fill="${toe}"/>
      <path d="M0 330Q156 315 239 459M116 89Q121 215 171 264" fill="none" stroke="${stitch}" stroke-width="3" stroke-dasharray="8 8"/>
      <path d="M0 0H500L440 59Q269 121 0 76Z" fill="${inset}"/>
      <path d="M0 61Q270 105 425 45" stroke="${piping}" stroke-width="9" fill="none"/>
      <path d="M252 57Q323 239 507 307L655 358 708 312 445 30Z" fill="${toe}"/>
      <path d="M272 70Q344 235 516 292L661 344" fill="none" stroke="#392529" stroke-dasharray="8 8" stroke-width="4"/>
      <path d="M0 451Q150 410 291 453T633 414L715 381 725 501H0Z" fill="${lights ? "#76af6c" : inset}"/>
      <path d="M571 498Q641 391 783 369L966 340V509Z" fill="${toe}"/>
      <path d="M600 482Q662 403 790 384L960 357M0 460Q163 427 290 465T635 426" stroke="${stitch}" stroke-width="4" stroke-dasharray="9 8" fill="none"/>
      <path d="M611 493Q667 416 787 397L960 370" stroke-width="3" fill="none"/>
      <path d="M140 387L169 358M152 394L180 367M280 314L307 277M296 317L320 286M821 457L859 424M846 455L827 426" stroke-width="3"/>
      <path d="M708 430Q765 401 817 410M182 125L211 131" stroke="white" opacity=".48" stroke-width="9" fill="none"/>
      ${name==="Army" ? '<path d="M849 392L911 457M858 454L904 398" stroke-width="15"/>' : ""}
      <path d="M0 487H960V640H0Z" fill="${sole}"/>
      <path d="M0 492H960V529H0Z" fill="${welt}"/>
      <path d="M0 510H960" fill="none" stroke-dasharray="13 10" stroke-width="4"/>
      ${lights ? Array.from({length:10},(_,i)=>`<circle cx="${50+i*95}" cy="573" r="22" fill="white" stroke="#ffffff" stroke-width="12" stroke-opacity=".35"/>`).join("") :
        '<path d="M0 579H960" stroke="black" opacity=".32" stroke-width="8"/><path d="M0 548H960" stroke="white" opacity=".32" stroke-width="5"/>'}

    </g>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="${lights ? 1280 : 640}">
    <defs>
      <pattern id="grain" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M1 10L10 1" stroke="#211820" stroke-width="3" opacity=".32"/></pattern>
      <linearGradient id="mint"><stop stop-color="#acfeac"/><stop offset="1" stop-color="#7ef1ea"/></linearGradient>
      <linearGradient id="berry"><stop stop-color="#fffca4"/><stop offset="1" stop-color="#ff78d5"/></linearGradient>
    </defs>
    ${panel(0,lights ? "url(#mint)" : rubber)}
    ${lights ? panel(640,"url(#berry)") : ""}
  </svg>`;
  return { ...leather, url: "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg) };
}
