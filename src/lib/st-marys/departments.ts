import { interiorSignGreen, type plan } from "./plan";
import { directory, type Level } from "./layout";

export function furnishDepartment({box,sign}: ReturnType<typeof plan>, level: Exclude<Level,5>, accent: string) {
  const steel = "#687473", white = "#e2ddc4", wood = "#80583b", black = "#252e2d";
  const rooms = directory[level];
  sign(rooms.ward.toUpperCase(),level===3 ? -12.37 : -8.87,2,0,2.3,.44,Math.PI/2,interiorSignGreen);
  sign(rooms.records.toUpperCase(),8.87,2,0,2.3,.44,-Math.PI/2,interiorSignGreen);
  function desk(x: number,z: number,width: number) {
    box(x,.45,z,width,.9,.86,wood,"solid",0,"wood");
    box(x,.935,z,width+.08,.07,.96,white,"rounded",0,"enamel");
    for (const s of [-1,1]) box(x+s*width*.25,.55,z,width*.42,.49,.88,accent);
    box(x,.18,z,width,.06,.88,black);
    for (const s of [-1,1]) {
      box(x+s*width*.25,.55,z-.452,width*.34,.026,.028,steel,"metal");
      for (const y of [.34,.59,.78]) box(x+s*width*.25,y,z-.447,width*.38,.009,.012,black);
    }
  }
  function chairs(x: number,z: number,n: number,side: number) {
    for (let i=0;i<n;i++) {
      const at = z+i*.86;
      box(x,.46,at,.63,.14,.76,accent,"roundedSolid",0,"fabric");
      box(x+side*.27,.81,at,.11,.64,.75,accent,"rounded",0,"fabric");
      for (const end of [-1,1]) {
        box(x,.493,at+end*.351,.51,.012,.013,black,"rounded",0,"fabric");
        box(x+side*.207,.81,at+end*.32,.012,.49,.014,black,"rounded",0,"fabric");
        for (const leg of [-1,1]) box(x+leg*.22,.026,at+end*.29,.075,.052,.075,black,"rounded",0,"rubber");
      }
      for (const s of [-1,1]) {
        box(x,.23,at+s*.29,.53,.46,.047,steel,"metal");
        box(x,.702,at+s*.36,.6,.06,.052,steel);
      }
    }
  }
  function counter(x: number) {
    box(x,.49,0,.93,.98,7.3,steel,"solid",0,"steel");
    box(x,1,0,1.03,.08,7.4,white,"rounded",0,"enamel");
    for (let i=-3;i<=3;i++) {
      box(x-.47,.5,i,.04,.82,.94,accent);
      box(x-.51,.77,i,.055,.06,.32,steel,"metal");
      for (const hinge of [-.3,.3]) box(x-.498,.5+hinge,i+.37,.022,.09,.035,steel,"metal");
    }
  }
  function lightBox(x: number, y: number, z: number) {
    // Face into the room from the north wall, clear of the west windows.
    box(x,y,z,1.62,1.24,.14,black);
    box(x,y,z+.078,1.48,1.1,.035,"#adbfba","light");
    for (let i=-3;i<=3;i++) {
      box(x,y+i*.119,z+.11,1.02-.036*i*i,.048,.04,steel);
    }
    box(x,y,z+.124,.092,.97,.036,white);
  }
  if (level===1) {
    // Admissions counter with a service bell, ledgers and a mail sorter.
    box(-6.24,.52,0,1,1.04,4.6,wood,"solid",0,"wood");
    box(-6.24,1.07,0,1.18,.09,4.78,white,"detail",0,"enamel");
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
    box(-6.7,.44,0,1,.88,2.72,steel,"solid",0,"steel");
    box(-6.7,.97,0,1.22,.18,3.22,white);
    box(-7.7,1.44,0,.3,2.88,.39,steel,"solid");
    box(-6.93,2.69,0,1.28,.23,.31,steel);
    box(-6.7,2.28,0,.74,.73,.81,white,"rounded");
    for(let i=0;i<6;i++) box(-6.321,2.12+i*.053,0,.016,.021,.43,black);
    box(-6.7,1.88,0,.42,.18,.42,black,"round");
    for (const x of [-7.65,-5.65]) lightBox(x,1.96,-4.835);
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
    // Hydraulic operating table, segmented pads and articulated lamp heads.
    const chrome = "#a7b6b3", teal = "#387072", lamp = "#efffee";
    box(-7.2,.11,0,.95,.22,1.6,black);
    box(-7.2,.51,0,.52,.8,.52,chrome,"round");
    box(-7.2,.96,0,1.12,.13,2.72,steel,"solid",0,"steel");
    for (const z of [-.91,0,.91]) {
      box(-7.2,1.1,z,1,.16,.88,teal,"rounded",0,"fabric");
      for(const s of [-1,1]) box(-7.2+s*.474,1.12,z,.012,.018,.71,black,"rounded",0,"fabric");
    }
    box(-7.2,1.25,-1,.76,.14,.41,white,"rounded",0,"fabric");
    box(-7.2,3.16,0,.2,.45,.2,steel,"round");
    for (const s of [-1,1]) {
      const z=s*.84;
      box(-7.2+s*.57,1.05,0,.047,.06,2.52,chrome,"metal");
      box(-7.2,3,z/2,.12,.11,.92,white);
      box(-7.2,2.8,z,.09,.46,.09,steel,"round");
      box(-7.2,2.58,z,1.05,.18,1.05,white,"round");
      box(-7.2,2.48,z,.96,.04,.96,black,"round");
      box(-7.2,2.4,z,.068,.16,.068,chrome,"round");
      for (let i=0;i<8;i++) {
        const a=i*Math.PI/4;
        box(-7.2+.33*Math.cos(a),2.45,z+.33*Math.sin(a),.185,.034,.185,lamp,"round");
      }
      box(-10.55,3.32,s*2.7,1.97,.16,.63,steel);
      box(-10.55,3.22,s*2.7,1.84,.045,.51,"#cceded","light");
    }
    // Anaesthesia machine, paired gas bottles and illuminated ECG trace.
    box(-8.62,.52,-3.35,1.05,1.04,.78,steel,"solid");
    box(-8.62,1.08,-3.35,1.16,.08,.91,chrome);
    box(-8.62,1.5,-3.34,.98,.76,.48,white,"rounded");
    for(let i=0;i<7;i++) box(-9.117,1.31+i*.054,-3.34,.016,.024,.24,black);
    for(const x of [-8.94,-8.3]) {
      box(x,1.26,-3.086,.1,.1,.026,chrome,"rounded");
      box(x,1.26,-3.067,.014,.064,.016,black);
    }
    box(-8.62,1.54,-3.09,.83,.48,.04,black);
    const wave = [0,0,1,0,0,-1,5,-3,0,0,1,1,0,0];
    wave.forEach((v,i) => box(-8.98+i*.055,1.53+v*.035,-3.064,.054,.026,.012,"#6cffad","light"));
    for (let i=0;i<3;i++) {
      box(-8.62,.23+i*.32,-2.94,.94,.285,.055,teal);
      box(-8.62,.29+i*.32,-2.89,.32,.035,.06,chrome);
      box(-8.9+i*.13,1.2,-3.08,.063,.06,.06,i===0?"#e86c43":steel);
    }
    box(-9.55,.1,-3.36,.73,.2,.56,black,"solid");
    for (const x of [-9.72,-9.39]) {
      // End the tank wall at the white band's lower edge (1.27).
      box(x,.725,-3.36,.29,1.09,.29,teal,"round");
      box(x,1.34,-3.36,.29,.14,.29,white,"round");
      box(x,1.49,-3.36,.094,.18,.094,chrome,"round");
      box(x,1.59,-3.36,.16,.035,.16,"#a34331","round");
    }
    // Instrument trolley and mobile recovery stretcher with casters.
    function cart(x:number,z:number,length:number,width:number,height:number) {
      box(x,height,z,length,.09,width,chrome,"solid");
      box(x,.29,z,length,.055,width,steel);
      for (const a of [-1,1]) for (const b of [-1,1]) {
        const u=x+a*(length/2-.08), v=z+b*(width/2-.08);
        box(u,height/2+.075,v,.055,height-.15,.055,chrome,"round");
        box(u,.095,v,.15,.19,.15,black,"round");
      }
    }
    cart(-9.92,.14,.78,1.42,.94);
    box(-9.92,1,.14,.69,.034,1.31,teal);
    for (let i=0;i<5;i++) {
      const z=-.32+i*.17;
      box(-9.97,1.034,z,.39,.023,.02,chrome,"metal");
      box(-9.75,1.034,z,.16,.029,.055,white);
    }
    cart(-8.76,3.67,2.68,.91,.81);
    box(-8.76,.95,3.67,2.6,.19,.87,white,"detail",0,"fabric");
    box(-9.72,1.11,3.67,.47,.14,.71,"#c0ccbc");
    box(-8.24,1.08,3.67,1.33,.07,.9,teal,"detail",0,"fabric");
    for (const s of [-1,1]) {
      box(-8.76,1.19,3.67+s*.46,1.65,.05,.05,steel);
      for (const x of [-9.5,-8.02]) box(x,1,3.67+s*.46,.04,.42,.04,chrome,"round");
    }
    // IV bag and a wall of supply drawers under the operating room sign.
    box(-10.6,.06,3.6,.5,.12,.5,steel,"solid");
    box(-10.6,1.14,3.6,.043,2.21,.043,chrome,"round");
    box(-10.6,2.21,3.6,.54,.045,.045,chrome);
    box(-10.41,1.99,3.6,.18,.4,.09,"#ccded4");
    box(-10.41,1.62,3.6,.016,.37,.016,white,"round");
    box(-11.91,.51,0,.74,1.02,7.85,steel,"solid");
    box(-11.91,1.05,0,.85,.075,7.96,white);
    for(let i=-3;i<=3;i++) for(let j=0;j<3;j++) {
      box(-11.52,.22+j*.31,i*1.1,.056,.28,1.04,accent);
      box(-11.47,.27+j*.31,i*1.1,.063,.036,.35,chrome);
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
