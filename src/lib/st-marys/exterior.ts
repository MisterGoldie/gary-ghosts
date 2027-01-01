import { plan, type Plan } from "./plan";

// Massing follows the long, offset wings and rear annex in hospital.webp.
// The street facade and decorative details are an interpretation.
export function hospitalExteriorPlan() {
  const { box, sign, finish } = plan("St. Mary’s Mercy · Tyler Street");
  const stone = "#c6bda3", sill = "#9b947f", iron = "#263336", tar = "#484745";
  const glass = ["#2e4147", "#41535a", "#203137", "#344347", "#182529"];
  let seed = 540;
  const random = () => ((seed = seed * 16807 % 2147483647) / 2147483647);

  function wing(x: number, z: number, bays: number, depth: number, floors: number, brick: string, entrance = false) {
    const width = bays * 3, h = floors * 3.45 + 0.8;
    if (entrance) {
      // Leave a recessed lobby in the central wing, beneath the upper storeys.
      box(0, (h+4)/2, 0, width, h-4, depth, brick);
      box(0, 2, -3, width, 4, 8, brick);
      box(0, .54, -3.1, width+.22, 1.08, 8.02, sill);
      for (const s of [-1,1]) {
        box(s*4.4, 2, 4, 3.2, 4, 6, brick);
        box(s*4.455, .54, 4, 3.31, 1.08, 6.22, sill);
      }
    } else {
      box(x, h/2, z, width, h, depth, brick);
      box(x, 0.54, z, width+.22, 1.08, depth+.22, sill);
    }
    box(x, h-.9, z, width+.14, .19, depth+.14, stone);
    box(x, h-.19, z, width+.48, .44, depth+.48, stone);
    box(x, h+.08, z, width-.38, .11, depth-.38, tar);
    box(x, 4.11, z, width+.23, .21, depth+.23, stone);
    for (const side of [-1, 1]) {
      for (const end of [false, true]) {
        const span = end ? depth : width, count = Math.floor(span/3);
        function detail(u: number, y: number, offset: number, w: number, height: number,
          d: number, color: string, lit = false) {
          const face = side * ((end ? width : depth)/2 + offset);
          box(x + (end ? face : u), y, z + (end ? u : face), end ? d : w, height,
            end ? w : d, color, lit ? "window" : "detail");
        }
        for (let i = 0; i <= count; i++) {
          const u = span*(i/count - .5);
          if (i % 3 === 0 || i === count) {
            detail(u, h/2, .04, .39, h-.6, .18, brick);
            detail(u, h-1.32, .13, .5, .35, .22, stone);
          }
          if (i === count) break;
          const center = u + span/count/2;
          for (let f = 0; f < floors; f++) {
            const y = 2.52 + 3.45*f;
            const lit = random() < .071;
            const tint = glass[Math.floor(random()*glass.length)];
            if (entrance && !end && side === 1 && f === 0 && Math.abs(center) < 3) continue;
            detail(center, y, .04, 1.83, 2.24, .1, f === 0 ? stone : "#554437");
            detail(center, y, .105, 1.57, 2.02, .05, tint, lit);
            detail(center, y, .15, .091, 2.05, .06, iron);
            detail(center, y+.29, .155, 1.6, .082, .06, iron);
            detail(center, y-1.1, .14, 1.99, .16, .29, stone);
            if (f === floors-1) detail(center, y+1.08, .12, 1.98, .18, .17, sill);
          }
        }
      }
    }
    for (const s of [-1, 1]) {
      box(x+s*(width/2-.1), h+.28, z, .24, .46, depth, stone);
      box(x, h+.28, z+s*(depth/2-.1), width-.44, .46, .24, stone);
      box(x+s*width*.25, h+.69, z-1, 2.6, 1.1, 2, "#79786e");
      box(x+s*width*.25, h+1.28, z-1, 2.75, .16, 2.12, iron);
    }
  }

  // Three separate street volumes, joined to a rear service court.
  wing(-17.95, -1.6, 8, 11, 6, "#855344");
  wing(17.95, -2.85, 8, 9, 5, "#785044");
  wing(0, 0, 4, 14, 6, "#95624c", true);
  wing(-14.5, -21, 5, 9, 3, "#775046");
  box(-9, 3.4, -11.8, 5, 6.8, 10, "#875848");
  box(-9, 6.85, -11.8, 5.3, .23, 10, stone);
  box(0, 22.85, -1, 6, 2.5, 5, "#754538");
  box(0, 24.17, -1, 6.4, .28, 5.4, stone);
  for (const x of [-5.78, -3, 3, 5.78]) {
    box(x, 11, 7.23, .56, 20.8, .56, stone);
    box(x, 20.7, 7.28, .93, .55, .72, sill);
    box(x, 2.25, 7.25, .99, 4.5, .97, sill);
  }
  box(0, 20.01, 7.25, 4.85, 4.23, .44, "#884e3f");
  box(0, 20.18, 7.51, .45, 3.14, .18, stone);
  box(0, 20.54, 7.51, 2.07, .45, .18, stone);
  const doors: NonNullable<Plan["doors"]> = [];
  const brass = "#c8a66a", timber = "#633a29";
  box(0, 4.13, 7.44, 5.7, .86, 1, iron);
  box(0, .33, 7.96, 3.4, .08, .36, brass);
  // A tiled vestibule with a recessed elevator visible through the opening.
  box(0, .16, 3.5, 5.6, .32, 5, iron);
  for (let i=0; i<8; i++) for (let j=0; j<7; j++) {
    box((i-3.5)*.7, .34, 1.45+j*.7, .69, .04, .69, (i+j)%2 ? "#938c75" : "#47524b");
  }
  box(0, 2.15, 1.1, 5.6, 3.7, .2, "#65766e");
  box(0, 1.78, 1.24, 2.8, 2.9, .14, iron);
  box(0, 3.84, 4, 5.6, .32, 6, "#6a6559");
  box(0, 3.65, 4, 1.5, .08, .46, "#fff0ce", "light");
  sign("1   •   LOBBY", 0, 3.44, 1.23, 2.05, .37);
  for (const s of [-1,1]) {
    box(s*2.74, 2, 4, .12, 3.4, 6, "#64776e");
    box(s*2.63, 1.23, 4, .12, .1, 6, timber);
    box(s*.63, 1.76, 1.33, 1.23, 2.76, .08, "#746451");
    box(s*.13, 1.76, 1.39, .035, 2.7, .05, brass);
    box(s*2.265, 2, 7.44, 1.17, 3.4, 1, iron);
    box(s*1.7, 2, 7.99, .11, 3.4, .15, brass);
    // Glass, rails and pull bars all rotate about the same outside hinge.
    const leaf = plan(s < 0 ? "Left entrance door" : "Right entrance door");
    const mid = -s*.84;
    leaf.box(mid, 2.04, 0, 1.66, 3.31, .12, timber);
    leaf.box(mid, 2.5, .07, 1.34, 1.93, .045, brass);
    leaf.box(mid, 2.5, .1, 1.26, 1.85, .03, "#283736");
    leaf.box(mid, 2.5, .12, .055, 1.87, .035, timber);
    leaf.box(mid, 2.92, .13, 1.28, .055, .04, timber);
    leaf.box(mid, .94, .07, 1.35, .76, .06, "#42271f");
    leaf.box(mid, .94, .11, 1.22, .64, .04, "#714633");
    leaf.box(mid, .52, .08, 1.58, .19, .05, brass);
    for (const y of [1.45, 2.09]) leaf.box(-s*1.47, y, .155, .08, .08, .2, brass);
    leaf.box(-s*1.47, 1.77, .25, .065, .72, .065, brass, "round");
    doors.push({ x: s*1.68, z: 7.98, leaf: leaf.finish() });
    for (const z of [8.2, 11.37]) {
      box(s*4.65, 2.31, z, .52, 4.62, .52, stone, "round");
      box(s*4.65, .52, z, .89, 1.04, .89, sill);
      box(s*4.65, 4.4, z, .84, .41, .84, sill);
    }
    box(s*2.3, 2.6, 8.07, .36, .83, .22, "#ffd18d", "light");
  }
  box(0, 4.74, 9.53, 10.83, .51, 5.2, stone);
  box(0, 5.13, 9.53, 11, .3, 5.34, iron);
  box(0, 4.02, 11.81, 8.7, .96, .21, iron);
  sign("ST. MARY’S MERCY HOSPITAL", 0, 4.02, 11.925, 8.56, .9);
  for (let i=0;i<3;i++) box(0, .06+i*.12, 9, 9.2-i*.5, .12, 6-i*.92, stone);

  box(0, -.26, 0, 560, .5, 560, "#48523e");
  box(0, .018, 13.5, 550, .05, 2.8, "#aaa692");
  box(0, .026, 10, 10, .065, 6, sill);
  box(0, .01, 19.9, 550, .035, 10, "#343b40");
  for (const edge of [15,24.8]) {
    box(0,.066,edge,550,.13,.24,sill);
    box(0,.034,edge + (edge<20 ? .51 : -.51),550,.012,.09,"#bcb8a2");
  }
  for (let x=-272;x<=272;x+=5) box(x, .035, 20, 2.7, .015, .105, "#d5b978");
  for (const side of [-1,1]) {
    box(side*18, .03, 6, 23.8, .06, 1.8, sill);
    for (const x of [7, 24, 39]) {
      box(side*x, 2.29, 13.83, .13, 4.58, .13, iron, "round");
      box(side*x, 4.62, 13.83, .48, .66, .48, "#f9d798", "light");
      box(side*x, 5.01, 13.83, .68, .15, .68, iron);
    }
    for(let i=0; i<14; i++) {
      const x = side*(i<3 ? 10+i*9 : 34+random()*15);
      const z = i<3 ? 9.8 : 10-random()*42;
      const h = 3.1+random()*3;
      const bark="#3d3027", trunkHeight=h+2.2;
      box(x,trunkHeight/2,z,.36,trunkHeight,.36,bark,"round");
      // Flared root collar and narrower upper leader break the pole silhouette.
      for(let segment=0;segment<5;segment++) {
        const width=.58-segment*.045;
        box(x,.1+segment*.16,z,width,.22,width,bark,"round",0,"wood");
      }
      box(x+.04,trunkHeight+.35,z,.19,.9,.19,bark,"round",.09,"wood");
      const foliageColors=["#41472a","#71602e","#68532d","#525131","#69643a"];
      const leaf = (cx: number, cy: number, cz: number, width: number, height: number, depth: number) => {
        // Overlapping small sprays leave gaps around the twigs instead of a solid ball.
        for(let spray=0;spray<9;spray++) {
          const angle=random()*Math.PI*2, radius=Math.sqrt(random())*.68;
          const dy=(random()-.5)*height*.85;
          const size=.36+random()*.39;
          box(cx+Math.cos(angle)*radius*width,cy+dy,cz+Math.sin(angle)*radius*depth,
            width*size,height*(.26+random()*.23),depth*size,
            foliageColors[Math.floor(random()*foliageColors.length)],"foliage",
            (random()-.5)*.8,undefined,angle);
        }
      };
      for (let branch=0;branch<5;branch++) {
        const yaw=branch*Math.PI*2/5+(random()-.5)*.24;
        const tilt=.65+random()*.42, length=1.85+random()*1.35, baseY=h*(.53+branch*.055);
        const spread=Math.sin(tilt)*length, rise=Math.cos(tilt)*length;
        const dx=Math.sin(yaw)*spread, dz=Math.cos(yaw)*spread;
        box(x+dx/2,baseY+rise/2,z+dz/2,.16,length,.16,bark,"round",tilt,undefined,yaw);
        const tipX=x+dx, tipY=baseY+rise, tipZ=z+dz;
        leaf(tipX,tipY,tipZ,1.15+random()*.25,1.45+random()*.3,1.05+random()*.25);

        const forkYaw=yaw+(branch%2 ? 1 : -1)*(.38+random()*.2);
        const forkTilt=.78+random()*.14, forkLength=1.05+random()*.3;
        const forkSpread=Math.sin(forkTilt)*forkLength, forkRise=Math.cos(forkTilt)*forkLength;
        const forkStartX=x+dx*.62, forkStartY=baseY+rise*.62, forkStartZ=z+dz*.62;
        const forkX=Math.sin(forkYaw)*forkSpread, forkZ=Math.cos(forkYaw)*forkSpread;
        box(forkStartX+forkX/2,forkStartY+forkRise/2,forkStartZ+forkZ/2,
          .1,forkLength,.1,bark,"round",forkTilt,undefined,forkYaw);
        leaf(forkStartX+forkX,forkStartY+forkRise,forkStartZ+forkZ,
          .85+random()*.2,1.15+random()*.25,.8+random()*.2);
      }
      leaf(x,h+1.8,z,.95,1.7,.95);
    }
  }
  return { ...finish(), doors };
}
