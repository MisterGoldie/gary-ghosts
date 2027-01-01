import type { plan } from "./plan";
import type { Level } from "./layout";

export function addAbandonment(builder: ReturnType<typeof plan>, level: Level) {
  const {box} = builder;
  // Keep debris against walls and out of the corridor, doors and stairs.
  let seed=931+level*83;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for (const side of [-1,1]) {
    for (let i=0;i<9;i++) {
      const x=side*(7.1+random()*1.3), z=-4.75+random()*.38;
      box(x,.027+i*.001,z,.14+random()*.16,.006,.18+random()*.13,
        i%3 ? "#c7bda0" : "#8d8878","detail",0,"fabric");
    }
    // Exposed plaster and curled paint at the lower part of the north wall.
    for (let i=0;i<8;i++) {
      const x=side*(3.2+random()*4.8), y=.2+random()*.72;
      box(x,y,-4.891,.09+random()*.26,.07+random()*.18,.008,"#9f9780","detail",0,"plaster");
      box(x,y+.04,-4.877,.07+random()*.15,.025,.032,"#bdb59b","detail",.12,"plaster");
    }
    // A loose cable follows the skirting in short, uneven segments.
    for(let i=0;i<10;i++)
      box(side*(7.3+i*.12),.045+Math.sin(i*.65)*.012,-4.72+Math.sin(i*.4)*.035,
        .125,.014,.016,"#252e2d","detail",0,"rubber");
    // Dark ceiling leak with smaller mineral deposits around its edge.
    box(side*7.1,3.389,-3.8,.64,.008,.47,"#685f43","detail",0,"plaster");
    for(let i=0;i<7;i++)
      box(side*7.1+(random()-.5)*.9,3.385,-3.8+(random()-.5)*.7,
        .08+random()*.15,.006,.09+random()*.13,"#93876b","detail",0,"plaster");
  }
}
