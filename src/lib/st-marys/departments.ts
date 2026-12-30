import { interiorSignGreen, type plan } from "./plan";
import { directory, type Level } from "./layout";

export function furnishDepartment({box,sign}: ReturnType<typeof plan>, level: Exclude<Level,5>, accent: string) {
  const steel = "#687473", white = "#e2ddc4", wood = "#80583b", black = "#252e2d";
  const rooms = directory[level];
  sign(rooms.ward.toUpperCase(),-8.87,2,0,2.3,.44,Math.PI/2,interiorSignGreen);
  sign(rooms.records.toUpperCase(),8.87,2,0,2.3,.44,-Math.PI/2,interiorSignGreen);
  function desk(x: number,z: number,width: number) {
    box(x,.45,z,width,.9,.86,wood,"solid");
    box(x,.935,z,width+.08,.07,.96,white);
    for (const s of [-1,1]) box(x+s*width*.25,.55,z,width*.42,.49,.88,accent);
    box(x,.18,z,width,.06,.88,black);
  }
  function chairs(x: number,z: number,n: number,side: number) {
    for (let i=0;i<n;i++) {
      const at = z+i*.86;
      box(x,.46,at,.63,.14,.76,accent,"solid");
      box(x+side*.27,.81,at,.11,.64,.75,accent);
      for (const s of [-1,1]) {
        box(x,.23,at+s*.29,.53,.46,.047,steel,"metal");
        box(x,.702,at+s*.36,.6,.06,.052,steel);
      }
    }
  }
  function counter(x: number) {
    box(x,.49,0,.93,.98,7.3,steel,"solid");
    box(x,1,0,1.03,.08,7.4,white);
    for (let i=-3;i<=3;i++) {
      box(x-.47,.5,i,.04,.82,.94,accent);
      box(x-.51,.77,i,.055,.06,.32,steel,"metal");
    }
  }
  function lightBox(x: number, y: number, z: number) {
    box(x,y,z,.14,1.24,1.62,black);
    box(x+.078,y,z,.035,1.1,1.48,"#adbfba","light");
    for (let i=-3;i<=3;i++) {
      box(x+.11,y+i*.119,z,.04,.048,1.02-.036*i*i,steel);
    }
    box(x+.11,y,z,.04,.97,.092,white);
  }
  if (level===1) {
    // Admissions counter with a service bell, ledgers and a mail sorter.
    box(-6.24,.52,0,1,1.04,4.6,wood,"solid");
    box(-6.24,1.07,0,1.18,.09,4.78,white);
    sign("ADMISSIONS",-5.728,.7,0,1.54,.34,Math.PI/2,interiorSignGreen);
    box(-6,1.14,0,.21,.055,.21,black,"round");
    box(-6,1.21,0,.15,.098,.15,"#d5a14f","round");
    for (let i=0;i<5;i++) box(-6.1,1.14+i*.064,1.3+i*.03,.43,.06,.54,i%2 ? white : accent);
    box(-8.43,1.22,0,.6,2.44,3.4,wood,"solid");
    for (let i=-3;i<=3;i++) for(let j=0;j<5;j++)
      box(-8.12,.85+j*.31,i*.47,.04,.258,.41,black);
    chairs(8,-3,8,1);
    chairs(5.8,-2.5,7,-1);
    box(7,.36,.04,1,.12,2.4,wood,"solid");
    box(7,.17,.04,.54,.34,1.75,black);
    for (let i=0;i<4;i++) box(7,.44+.016*i,-.45+i*.22,.35,.016,.51,i%2 ? accent : white);
  } else if (level===2) {
    // X-ray gantry and film viewers, opposite the sample benches.
    box(-6.7,.44,0,1,.88,2.72,steel,"solid");
    box(-6.7,.97,0,1.22,.18,3.22,white);
    box(-7.7,1.44,0,.3,2.88,.39,steel,"solid");
    box(-7.11,2.69,0,1.56,.23,.31,steel);
    box(-6.7,2.28,0,.74,.73,.81,white);
    box(-6.7,1.88,0,.42,.18,.42,black,"round");
    for (const z of [-2,2]) lightBox(-8.69,1.64,z);
    counter(8.3);
    desk(6.34,2.55,2.1);
    for (let i=0;i<6;i++) {
      const z=i-2.5;
      box(8.24,1.18,z,.42,.1,.78,black);
      for (let j=-2;j<=2;j++) {
        box(8.24,1.29,z+j*.14,.084,.4,.084,j%2 ? "#935f36" : "#62898a","round");
        box(8.24,1.5,z+j*.14,.098,.044,.098,white,"round");
      }
    }
  } else if (level===3) {
    // Surgical theatre with overhead lamps and paired scrub sinks.
    box(-6.43,.48,0,.77,.96,1.07,steel,"solid");
    box(-6.43,1,0,1.21,.13,2.9,white);
    for (const z of [-1,0,1]) box(-6.43,1.14,z,1.14,.19,.96,accent);
    for (const s of [-1,1]) {
      const z=s*.97;
      box(-6.43,3,z,.07,.81,.07,steel,"round");
      box(-6.43,2.59,z,.97,.19,.97,steel,"round");
      box(-6.43,2.48,z,.86,.054,.86,"#fcf6cb","light");
      box(-8,.6,s*3,.95,1.2,.7,steel,"solid");
      box(-7.51,.92,s*3,.038,.43,.54,black);
      for (let i=0;i<3;i++) box(-7.48,.81+i*.085,s*3,.024,.018,.31,"#82b994","light");
    }
    counter(8.27);
    for (const z of [-2,0,2]) {
      box(8.24,1.045,z,.64,.034,1.19,black);
      box(8.24,1.067,z,.55,.023,1.11,steel);
      box(8.56,1.28,z,.068,.5,.068,steel,"round");
      box(8.39,1.51,z,.38,.057,.07,steel);
      box(8.24,1.45,z,.073,.15,.073,steel);
    }
    chairs(5.8,-3,3,-1);
  } else {
    // Parallel therapy rails, wall bars and a nurses’ desk.
    for (const x of [-7.46,-6.18]) {
      box(x,1.04,0,.095,.093,5.1,wood,"solid");
      for (const z of [-2.4,0,2.4]) box(x,.52,z,.071,1.04,.071,steel,"round");
    }
    for (const z of [-.73,.73]) box(-8.65,1.32,z,.087,2.64,.12,wood);
    for (let i=0;i<10;i++) box(-8.62,.3+i*.245,0,.097,.077,1.52,wood);
    for (const s of [-1,1]) {
      desk(6.7,s*2.7,3.24);
      box(6.66,1.23,s*2.7,.84,.53,.52,steel);
      box(6.66,1.23,s*2.43,.72,.4,.04,black);
      box(7.68,1.03,s*2.7,.5,.1,.71,white);
    }
    chairs(8,-.82,3,1);
  }
}
