import { chapel, interiorSignGreen, plan, type RoomPlan, type Surface } from "./plan";
import { furnishChapel } from "./chapel";

// The end bays have unused space beyond the existing ward and records walls.
export const sideRooms: Record<number,string> = {
  109: "Security office", 202: "Film reading", 301: "Sterilization",
  409: "Staff lounge", 501: "Private room", 502: "Morgue", 509: "Chapel",
};

export function addSideRoom(builder: ReturnType<typeof plan>, number: number, side: number, z: number, accent: string): RoomPlan {
  const name = sideRooms[number];
  const {box,sign} = builder;
  const steel = "#5c6563", oak = "#784b31", dark = "#242722", cream = "#dfd8bb";
  const door = plan(name);
  const handle = plan("Brass lever");
  door.box(0,1.2,.83,.09,2.38,1.65,oak);
  door.sign(String(number),-side*.052,1.21,.83,.42,.21,-side*Math.PI/2,interiorSignGreen);
  if (number===chapel) {
    door.box(-side*.055,.84,1.47,.026,.16,.1,"#bd9045","metal");
    door.box(-side*.071,.85,1.47,.01,.034,.034,dark);
    door.box(-side*.071,.82,1.47,.01,.05,.018,dark);
  }
  for (const s of [-1,1]) {
    door.box(s*.05,1.73,.83,.035,.66,.66,dark);
    door.box(s*.073,1.73,.83,.02,.56,.56,"#43504b");
    door.box(s*.085,1,1.47,.11,.15,.07,"#c8a367");
    handle.box(s*.15,0,-.07,.06,.06,.22,"#c8a367","metal");
    door.box(s*.05,.21,.83,.02,.31,1.56,steel);
    box(side*2,1.23,z+s*.92,.29,2.46,.16,oak,"solid");
  }
  box(side*2,2.91,z,.18,.98,2,"#c8c1a8");
  box(side*2,2.47,z,.32,.15,2,oak);
  box(side*1.85,2.79,z,.15,.41,1.94,dark);
  sign(number+"  ·  "+name.toUpperCase(),side*1.765,2.79,z,1.9,.36,-side*Math.PI/2,interiorSignGreen);
  box(side*1.81,2.56,z,.14,.052,1.49,"#ffe4a0","light");

  if (number===chapel) {
    furnishChapel(builder,z);
    return {number,name,side,z,leaf:door.finish(),handle:handle.finish()};
  }

  // Local coordinates run from the hallway to the window, mirrored across the hall.
  function part(x: number,y: number,dz: number,w: number,h: number,d: number,
    color: string,kind: Parameters<typeof box>[7]="detail",surface?: Surface) {
    box(side*x,y,z+dz,w,h,d,color,kind,0,surface);
  }
  for (let x=2.25;x<9;x+=.5) for (let dz=-2.75;dz<3;dz+=.5) {
    part(x,-.01,dz,.496,.02,.496,Math.abs(dz)===2.25 ? accent : "#b8ae95","detail","tile");
  }
  part(5.6,3.31,0,1.86,.16,.59,steel);
  part(5.6,3.21,0,1.64,.06,.43,"#ede6c6","light");
  part(8.85,1.99,0,.12,2.2,2.7,oak);
  part(8.77,1.99,0,.065,2,2.52,"#829da2","light");
  for (const dz of [-.63,0,.63]) part(8.72,2,dz,.063,2.03,.048,dark);
  for (const y of [1.62,2.31]) part(8.72,y,0,.063,.052,2.53,dark);
  part(8.72,.93,0,.37,.11,2.83,cream);

  let drawer: RoomPlan["drawer"];
  function counter(x: number,dz: number,w: number) {
    // The bedside drawer opens toward the foot of the bed. The others face the aisle.
    if (number!==202) {
      const bedside = number===501;
      const dx = bedside ? -side : 0, forward = bedside ? 0 : -Math.sign(dz);
      const width = .94;
      const center = bedside ? x : x-w/2+.54;
      const tray = plan("Drawer");
      // Use the front edge as the origin, with positive local Z pointing out.
      function frame(u: number,y: number,v: number,a: number,h: number,b: number,color: string) {
        box(side*center+forward*u+dx*(.465+v),y,z+dz-dx*u+forward*(.465+v),
          bedside?b:a,h,bedside?a:b,color);
      }
      part(x,.29,dz,w,.58,.93,steel,"solid");
      part(x,.94,dz,w+.11,.08,1.04,cream);
      if (!bedside) {
        const remaining = w-1.08;
        part(x+.54,.74,dz,remaining,.32,.93,steel);
        for (const s of [-1,1]) {
          part(x+.54+s*remaining*.25,.5,dz,remaining*.46,.68,.95,accent);
          part(x+.54+s*remaining*.25,.71,dz,remaining*.16,.038,1.04,steel,"metal");
        }
      }
      frame(0,.74,-.86,1,.32,.12,dark);
      for (const s of [-1,1]) frame(s*.505,.74,-.46,.05,.32,.92,steel);
      frame(0,.31,.012,width,.44,.038,accent);
      frame(0,.45,.05,.31,.04,.06,steel);
      tray.box(0,.74,.012,width,.278,.055,accent);
      tray.box(0,.61,-.35,.9,.035,.71,oak);
      tray.box(0,.715,-.69,.9,.19,.036,oak);
      for (const s of [-1,1]) {
        tray.box(s*.435,.71,-.35,.038,.19,.69,oak);
        tray.box(s*.15,.75,.072,.038,.04,.074,steel);
      }
      tray.box(0,.75,.112,.35,.043,.038,steel);
      tray.box(-.085,.647,-.235,.5,.038,.35,"#ae8860");
      tray.box(-.05,.67,-.215,.44,.013,.29,cream);
      drawer = { x: side*center+dx*.465, z: z+dz+forward*.465, dx, dz:forward, width, tray:tray.finish() };
      return;
    }
    part(x,.45,dz,w,.9,.93,steel,"solid");
    part(x,.94,dz,w+.11,.08,1.04,cream,"rounded");
    for (const s of [-1,1]) {
      part(x+s*w*.25,.52,dz,w*.46,.62,.95,accent);
      part(x+s*w*.25,.72,dz,w*.16,.038,1.04,steel,"metal");
    }
  }
  function bench(x: number,dz: number,depth: number,color: string, facing=1) {
    part(x,.46,dz,.67,.14,depth,color,"roundedSolid");
    part(x-facing*.29,.78,dz,.11,.65,depth,color,"rounded");
    for (const s of [-1,1]) part(x,.21,dz+s*(depth/2-.1),.55,.42,.1,oak);
  }
  function deskChair(x: number,dz: number) {
    part(x,.46,dz,.68,.14,.65,accent,"roundedSolid");
    part(x,.78,dz-Math.sign(dz)*.28,.68,.7,.09,accent,"rounded");
    for (const s of [-1,1]) for (const t of [-1,1]) part(x+s*.26,.21,dz+t*.23,.065,.42,.065,steel);
  }

  if (number===109) {
    counter(6,-2.32,4.6);
    deskChair(6.25,-1.22);
    for (const x of [4.68,6,7.32]) {
      part(x,1.43,-2.33,1.21,.9,.74,dark);
      part(x,1.43,-1.95,.96,.69,.04,"#627776");
      for (let i=0;i<6;i++) part(x,1.17+i*.1,-1.92,.9,.018,.015,"#adc2ad","light");
    }
    // Key board with several missing sets.
    part(6.2,1.68,2.83,2.54,1.42,.13,oak);
    for (let i=0;i<14;i++) {
      const x=5.2+(i%7)*.33, y=i<7?2.09:1.53;
      part(x,y,2.72,.068,.07,.13,steel);
      if (i%3) {
        part(x,y-.13,2.67,.043,.29,.041,"#cfa55e");
        part(x+.03,y-.25,2.67,.096,.068,.04,"#cfa55e");
      }
    }
  } else if (number===202) {
    counter(6,2.32,4.7);
    for (const x of [4.56,6,7.44]) {
      part(x,1.91,2.77,1.39,1.65,.12,dark);
      part(x,1.91,2.69,1.26,1.51,.06,"#b8dcda","light");
      part(x,1.93,2.64,1.1,1.36,.03,"#21353a");
      part(x,1.93,2.61,.08,1.3,.03,"#9eb5b8");
      for (let i=0;i<8;i++) part(x,2.43-.138*i,2.61,.94-.026*(i-3)**2,.052,.025,"#809ea4");
    }
    deskChair(5.38,.98);
  } else if (number===301) {
    counter(6.2,2.26,4.5);
    for (const x of [4.9,6.48,8.06]) {
      part(x,1.01,-2.24,1.47,2.02,1.17,steel,"solid");
      part(x,1.27,-1.63,1.21,1.17,.11,dark);
      part(x,1.27,-1.55,1.06,1.01,.09,"#87908a","metal");
      part(x,1.27,-1.45,.54,.091,.12,dark);
      for (const s of [-1,1]) part(x+s*.4,.51,-1.63,.11,.074,.09,s===1?"#ee8654":"#ace2ae","light");
      for (let i=0;i<4;i++) part(x-.36,1.01+i*.092,2.27,.79,.087,.59,i%2?cream:accent);
    }
  } else if (number===409) {
    counter(6.18,-2.32,4.8);
    part(7.44,1.37,-2.34,1.12,.77,.68,cream);
    part(7.36,1.37,-1.98,.79,.51,.06,dark);
    part(5.52,1.29,-2.2,.35,.62,.35,steel,"round");
    for (const x of [4.47,4.93,6.2]) part(x,1.11,-2.09,.2,.26,.2,cream,"round");
    part(6.14,.78,1.02,1.35,.11,2.14,oak,"solid");
    part(6.14,.39,1.02,.31,.78,.81,steel);
    bench(4.88,1.02,1.94,accent);
    bench(7.4,1.02,1.94,accent,-1);
  } else if (number===501) {
    part(6.97,.42,.06,3.09,.2,1.44,steel,"solid");
    part(6.97,.66,.06,2.99,.3,1.39,cream,"rounded");
    part(6.62,.84,.06,2.26,.14,1.43,"#526f67","rounded");
    part(8.05,.89,.06,.55,.19,.99,"#eee4c8","rounded");
    for (const x of [5.48,8.46]) {
      part(x,1.14,.06,.08,.085,1.48,steel,"metal");
      for (let i=-2;i<=2;i++) part(x,.57,.06+i*.34,.055,1.14,.055,steel,"round");
    }
    counter(7.92,1.6,1.03);
    part(7.91,1.17,1.62,.18,.39,.18,"#98704b","round");
    bench(6,-1.65,.82,oak);
  } else if (number===502) {
    const enamel = "#abbab4", chrome = "#89989c", rubber = "#292f32";
    // Refrigerated bays with recessed seals, lever latches and paper tags.
    part(5.55,1.36,-2.43,5.94,2.72,.86,rubber,"solid");
    for (let i=0;i<6;i++) {
      const x=3.61+(i%3)*1.94, y=i<3 ? .76 : 2;
      part(x,y,-1.97,1.88,1.18,.08,chrome,"metal");
      part(x,y,-1.92,1.75,1.06,.045,dark);
      part(x,y,-1.875,1.68,1,.07,enamel,"metal");
      for (const s of [-1,1]) part(x-.77,y+s*.32,-1.81,.18,.1,.08,steel,"metal");
      part(x+.63,y,-1.8,.13,.3,.09,steel,"metal");
      part(x+.52,y,-1.73,.32,.06,.07,chrome,"metal");
      part(x,y+.23,-1.83,.4,.16,.03,rubber);
      if (i!==4) {
        part(x,y+.23,-1.81,.355,.12,.014,cream);
        for (const s of [-1,1]) part(x-.035,y+.23+s*.025,-1.8,.19+s*.06,.01,.005,steel);
      }
    }
    // Raised steel table with a draining surface and a folded linen sheet.
    part(6.22,.91,0,2.42,.15,.96,chrome,"solid");
    part(6.22,.99,0,2.29,.025,.84,steel,"metal");
    for (const s of [-1,1]) {
      part(6.22,1,s*.45,2.42,.08,.06,enamel,"metal");
      part(6.22+s*.83,.45,0,.19,.84,.68,steel);
      part(6.22+s*.83,.06,0,.45,.12,.81,rubber);
    }
    for (let i=0;i<12;i++) part(5.21+i*.135,1.01,0,.04,.022,.74,chrome,"metal");
    for (let i=0;i<3;i++) part(7.02+i*.012,1.03+i*.055,0,.54,.055,.72,cream);
    part(6.28,2.85,0,.065,.8,.065,steel,"round");
    part(6.28,2.46,0,.82,.17,.82,steel,"round");
    for (let i=0;i<6;i++) {
      const a=i*Math.PI/3;
      part(6.28+.24*Math.cos(a),2.36,.24*Math.sin(a),.13,.035,.13,"#d3f8ff","light");
    }
    // Deep sink, taps and a trolley parked beside the door.
    part(6.95,.48,2.34,2.74,.94,.92,steel,"solid");
    part(6.95,.98,2.34,2.82,.08,.97,enamel);
    part(6.95,1.025,2.3,1.14,.018,.59,rubber);
    part(6.95,1.23,2.72,.06,.43,.06,chrome,"round");
    part(6.95,1.43,2.5,.06,.06,.47,chrome,"metal");
    for (const s of [-1,1]) part(6.95+s*.24,1.08,2.68,.09,.14,.09,s<0?"#84342e":"#31566d","round");
    for (const y of [.24,.86]) part(3.88,y,2.09,1.19,.065,.65,chrome,y>.5?"solid":"metal");
    for (const s of [-1,1]) for (const t of [-1,1]) {
      part(3.88+s*.54,.53,2.09+t*.27,.04,.84,.04,steel,"round");
      part(3.88+s*.54,.09,2.09+t*.27,.15,.15,.15,rubber,"round");
    }
    for (let i=0;i<3;i++) {
      part(3.58+i*.2,1.015,2.08,.13,.245,.13,"#714529","round");
      part(3.58+i*.2,1.16,2.08,.1,.05,.1,cream,"round");
    }
  }
  return {number,name,side,z,leaf:door.finish(),handle:handle.finish(),drawer};
}
