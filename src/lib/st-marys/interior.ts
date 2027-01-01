import { chapel, chapelEnd, chapelWidth, interiorSignGreen, plan, type InteriorPlans } from "./plan";
import { corridorFixtures, directory, levels, wingFixture, type Level } from "./layout";
import { addStairs, addElevator } from "./landings";
import { furnishDepartment } from "./departments";
import { addAbandonment } from "./abandonment";
import { addSideRoom, sideRooms } from "./side-rooms";

const plaster = "#c8c1a8", sage = "#64817a", trim = "#344941", enamel = "#ded8bf";
const iron = "#535c58", wood = "#774838", frames = "#46332b";

// Each wall segment carries its own dado, bumper rail and baseboard.
function wallFor({box}: ReturnType<typeof plan>) {
  return function wall(x: number, z: number, length: number, alongZ = false) {
    const section = (y: number, height: number, thickness: number, color: string, solid = false) => {
      const args = [x,y,z,alongZ ? thickness : length,height,alongZ ? length : thickness,color] as const;
      if (solid) box(...args,"solid",0,"plaster");
      else box(...args);
    };
    section(1.7,3.4,.18,plaster,true);
    section(.64,1.28,.19,sage);
    section(1.28,.05,.21,trim);
    section(.9,.13,.29,frames);
    section(.09,.18,.24,trim);
  };
}

export function hospitalInteriorPlan(): InteriorPlans {
  const shell = plan("Hospital shell");
  const { box, finish } = shell;
  const wall = wallFor(shell);
  function windowBay({box}: ReturnType<typeof plan>, x: number, z: number, side: number, alongZ = false) {
    const pane = (u: number, y: number, w: number, h: number, depth: number, color: string, lit = false) =>
      box(x+(alongZ ? depth*side : u), y, z+(alongZ ? u : depth*side),
        alongZ ? .06 : w, h, alongZ ? w : .06, color, lit ? "light" : "detail");
    pane(0,2,2.56,2.04,.145,trim);
    pane(0,2,2.38,1.89,.18,"#96b5bb",true);
    for (const a of [-.6,0,.6]) pane(a,2,.05,1.91,.22,trim);
    for (const a of [1.61,2.33]) pane(0,a,2.4,.06,.22,trim);
    pane(0,.99,2.69,.1,.23,enamel);
  }
  box(0,-.07,0,18,.12,24,trim);
  for (let i=-18;i<18;i++) for (let j=-24;j<24;j++) {
    if (Math.abs(i+.5)>4 && Math.abs(j+.5)>10) continue;
    const stripe = Math.abs(i+.5) === 2.5;
    box(i*.5+.25,-.01,j*.5+.25,.496,.02,.496,stripe ? sage : (i+j)%2 ? "#b3ac92" : "#c3bda8","detail",0,"tile");
  }
  box(0,3.48,0,18.2,.16,24.2,"#a69e89");
  for (const side of [-1,1]) {
    if (side===1) wall(9,0,10,true);
    for (const end of [-1,1]) {
      wall(side*5.5,end*5,7);
      wall(side*2,end*4.15,5.7,true);
      if (side===1) windowBay(shell,9,end*2.65,-1,true);
      box(side*2,1.26,end*1.29,.29,2.52,.14,trim);
      closedDoor(shell,side,end*4);
    }
    box(side*2,2.97,0,.19,.86,2.6,plaster);
    box(side*2,2.53,0,.29,.16,2.72,trim);
    for (const z of wingFixture.offsets) {
      box(side*wingFixture.x,wingFixture.y+.08,z,2.54,.14,.52,iron);
      box(side*wingFixture.x,wingFixture.y,z,2.38,.03,.4,"#e1edd5","light");
    }
  }
  for (const {z,y,dim} of corridorFixtures) {
    box(0,y+.11,z,.64,.18,2.09,iron);
    for (const x of [-.16,.16]) box(x,y,z,.18,.05,1.92,dim ? "#bdc7ac" : "#fffdeb","light");
  }
  return { shell: finish(), levels: levels.map(level => {
    const wing = plan("West wall");
    const edge = level===3 ? 12.5 : 9;
    const west = wallFor(wing);
    west(-edge,0,10,true);
    for (const end of [-1,1]) {
      windowBay(wing,-edge,end*2.65,1,true);
      if (level===3) west(-10.75,end*5,3.5);
    }
    if (level===3) {
      wing.box(-10.75,-.07,0,3.5,.12,10,trim);
      wing.box(-10.8,3.48,0,3.4,.16,10,"#a69e89");
      for (let i=-25;i<-18;i++) for (let j=-10;j<10;j++)
        wing.box(i*.5+.25,-.01,j*.5+.25,.496,.02,.496,(i+j)%2 ? "#b3ac92" : "#c3bda8","detail",0,"tile");
    }
    const floor = department(level);
    floor.boxes.push(...wing.finish().boxes);
    return floor;
  }) };
}

function closedDoor({box}: ReturnType<typeof plan>, side: number, z: number) {
  box(side*1.84,1.21,z,.055,2.42,1.51,frames);
  box(side*1.8,1.16,z,.045,2.32,1.31,wood);
  box(side*1.77,1.72,z,.03,.59,.54,iron);
  box(side*1.75,1.72,z,.025,.51,.46,"#24333a");
  box(side*1.72,1.02,z+.49,.14,.07,.08,"#c8a367","metal");
  box(side*1.77,.23,z,.03,.36,1.29,iron);
}

function department(level: Level) {
  const builder = plan("St. Mary’s Mercy · " + directory[level].hall);
  const {box,sign,finish} = builder;
  const rooms = directory[level];
  const wall = wallFor(builder);
  const doors = addElevator(builder,level);
  const accessible = [];
  const color = ["#733d30","#345772","#406354","#734b41","#344941"][level-1];
  for (const side of [-1,1]) {
    for (const z of [-8,-4,4,8]) {
      const number = level*100 + (z+8)/2 + (side===1 ? 2 : 1);
      if (Math.abs(z)===8) {
        const end = Math.sign(z);
        wall(side*2,end*10.5,3,true);
        if (side===1 && z===8) {
          box(2,3,8,.18,.8,2,plaster);
          continue;
        }
        if (sideRooms[number]) {
          if (number===chapel) {
            // The ward wall stops at x=-9. Close the extension beyond it
            // and join the new outer wall to the existing stairwell.
            const start = z-3, center = start+chapelWidth/2;
            wall(-chapelEnd,center,chapelWidth,true);
            wall(-(chapelEnd+2)/2,start+chapelWidth,chapelEnd-2);
            wall(-(chapelEnd+9)/2,start,chapelEnd-9);
            box(-(chapelEnd+9)/2,-.07,center,chapelEnd-9,.12,chapelWidth,trim);
            box(-(chapelEnd+9.1)/2,3.48,center,chapelEnd-9.1,.16,chapelWidth,"#a69e89");
          } else {
            wall(side*9,z,6,true);
            wall(side*5.5,end*11,7);
          }
          accessible.push(addSideRoom(builder,number,side,z,color));
          continue;
        }
        wall(side*2,z,2,true);
        closedDoor(builder,side,z);
      }
      sign(String(number),side*1.77,1.75,z-Math.sign(z)*1.09,.42,.23,-side*Math.PI/2,interiorSignGreen);
    }
    for (const x of [-1,1]) box(x,3.16,side*1.6,.025,.48,.025,iron);
    box(0,2.73,side*1.6,2.98,.48,.07,trim);
    const names = [rooms.ward, rooms.records];
    if (side<0) names.reverse();
    sign(("← " + names.join("  ·  ") + " →").toUpperCase(),0,2.73,side*1.64,2.95,.46,side===1 ? 0 : Math.PI,interiorSignGreen);
    sign(level+"   •   "+rooms.hall.toUpperCase(),-1.84,1.75,side*5.72,1.42,.38,Math.PI/2,interiorSignGreen);
  }
  addStairs(builder,level);
  addAbandonment(builder,level);
  if (level===5) furnishFifthFloor(builder);
  else furnishDepartment(builder,level,color);
  return { ...finish(), doors, rooms: accessible };
}

function furnishFifthFloor({box,sign}: ReturnType<typeof plan>) {
  // Iron bedsteads, folded blankets, pillows and drip stands.
  for (const z of [-3,0,3]) {
    box(-7.25,.46,z,2.37,.14,1.14,iron,"solid",0,"steel");
    box(-7.25,.62,z,2.32,.21,1.1,enamel);
    box(-6.94,.7,z,1.71,.16,1.13,z===0 ? "#827660" : "#446462");
    box(-7.7,.781,z,.18,.034,1.14,"#b5b299");
    box(-8.1,.8,z,.45,.16,.85,"#eee5ca");
    for (const side of [-1,1]) {
      const x=-7.25+side*1.17, height=side===1 ? .93 : 1.23;
      box(x,height,z,.07,.07,1.17,enamel,"metal");
      for (let i=-2;i<=2;i++) {
        box(x,height/2,z+i*.27,.054,height,.054,enamel,"round");
        if (Math.abs(i)===2) box(x,.064,z+i*.27,.12,.12,.12,trim,"round");
      }
    }
    box(-7.8,.05,z+.93,.45,.1,.45,iron,"solid");
    box(-7.8,1.03,z+.93,.035,2,.035,iron,"round");
    box(-7.8,2,z+.93,.48,.035,.035,iron,"metal");
    box(-7.63,1.83,z+.93,.14,.31,.07,"#abb5a3");
  }
  // Archive stacks run along the walls, leaving two browsable aisles.
  for (const z of [-4.48,1.35,4.48]) {
    const face = z<0 ? 1 : -1;
    for (let i=0;i<5;i++) {
      const x=5.51+i*.71;
      box(x,1.12,z,.695,2.24,.82,trim,"solid");
      for (let j=0;j<5;j++) {
        const y=.28+j*.428;
        const pull = i===2 && j===2 ? .22 : 0;
        box(x,y,z+face*(.41+pull/2),.65,.404,.05+pull,(i+j)%3 ? "#647269" : "#828775","metal");
        box(x,y+.065,z+face*(.445+pull),.23,.075,.022,enamel);
        box(x,y-.04,z+face*(.48+pull),.19,.038,.1,iron,"metal");
      }
      if (i%2) {
        box(x,2.43,z,.59,.38,.58,"#a78960");
        box(x,2.61,z,.64,.08,.62,"#c1a779");
        box(x,2.48,z+face*.3,.18,.045,.025,frames);
      }
    }
  }
  sign("MEDICAL RECORDS",8.87,2,0,2.24,.4,-Math.PI/2,interiorSignGreen);
  for (let i=0;i<14;i++) box(4.6+Math.sin(i*7)*1.3,.006+i*.0005,Math.cos(i*11)*2.5,.21,.005,.3,i%2 ? enamel : "#bfa779");
}
