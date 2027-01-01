import { interiorSignGreen, plan, type Plan } from "./plan";
import { elevatorZ, stairs, storey, type Level } from "./layout";

type Builder = ReturnType<typeof plan>;
const plaster = "#bcb7a0", iron = "#364441", brass = "#bf955b", stone = "#837d6f";

export function addStairs({box,sign}: Builder, level: Level) {
  const {start,run,landing,steps} = stairs;
  const rise = storey/(steps*2), tread = run/steps;
  for (const end of [-1,1]) {
    const yaw = end === 1 ? Math.PI : 0;
    const far = start+run+landing;
    for (const x of [-2,2]) box(x,storey/2,end*(start+far)/2,.18,storey,far-start,plaster,"solid",0,"plaster");
    box(0,storey/2,end*far,4,storey,.18,plaster,"solid",0,"plaster");
    box(0,storey/2,end*(start+run/2),.17,storey,run,iron,"solid",0,"steel");
    box(0,3.08,end*start,4,.64,.18,iron);
    for (const direction of [1,-1]) {
      const next = level+direction;
      const x = -direction;
      if (next<1 || next>5) {
        box(x,1.4,end*start,1.88,2.8,.17,plaster,"solid");
        sign("FLOOR  "+level,x,1.66,end*(start-.1),1.08,.46,yaw,interiorSignGreen);
        continue;
      }
      sign((direction>0 ? "UP" : "DOWN")+"  •  "+next,x,3.07,end*(start-.11),1.7,.38,yaw,interiorSignGreen);
    }
    if (level===5) {
      box(0,3.5,end*(start+far)/2,4,.2,far-start,"#a69e89");
      continue;
    }
    // Each storey owns both flights to the one above, joined at the far wall.
    box(0,storey/2-.1,end*(far-landing/2),4,.2,landing,stone);
    sign("STAIRS   "+level+"  /  "+(level+1),0,storey/2+1.5,end*(far-.1),1.7,.46,yaw,interiorSignGreen);
    box(0,storey/2+2.22,end*(far-.12),1.45,.12,.09,"#f2dea4","light");
    for (const x of [-1,1]) {
      const center = storey/2 + x*storey/4 + rise/2;
      box(x*1.84,center+.86,end*(start+run/2),.078,.078,Math.hypot(run,storey/2),
        iron,"metal",end*x*Math.atan2(storey/2,run));
    }
    for (let i=0;i<steps;i++) {
      const z = end*(start+(i+.5)*tread);
      for (const x of [-1,1]) {
        const top = x<0 ? (i+1)*rise : storey-i*rise;
        box(x,top-.145,z,1.88,.29,tread,stone);
        box(x,top+.003,z+end*x*(tread/2-.035),1.84,.006,.06,brass);
        if (i%3===0) box(x*1.88,top+.845,z,.11,.08,.047,iron);
      }
    }
  }
}

export function addElevator({box,sign}: Builder, level: Level): NonNullable<Plan["doors"]> {
  const z = elevatorZ;
  const doors: NonNullable<Plan["doors"]> = [];
  // The doorway is solid for free walking. Only the ride moves into the cab.
  box(2,2.62,z,.19,.085,2,iron,"solid");
  box(3.44,-.04,z,2.9,.08,2.16,"#796452");
  box(3.44,2.62,z,2.9,.13,2.15,iron);
  box(3.55,2.54,z,1.33,.04,.64,"#ffe8ab","light");
  box(4.88,1.3,z,.12,2.6,2.2,"#694836");
  sign("ST. MARY’S",4.81,1.59,z,1.43,.29,-Math.PI/2,interiorSignGreen);
  for (const s of [-1,1]) {
    box(3.45,1.3,z+s*1.1,2.9,2.6,.12,"#76513d");
    box(3.53,.93,z+s*.982,2.54,.075,.084,brass);
    box(1.91,1.29,z+s*1.03,.25,2.6,.14,iron);
    box(2.13,1.28,z+s*1.51,.12,2.56,1.08,iron);
    for (const x of [2.5,3.5,4.5]) box(x,1.3,z+s*1.03,.04,2.6,.03,brass);
    const leaf = plan("Elevator door");
    leaf.box(0,1.28,0,.08,2.56,1,"#948674");
    leaf.box(0,1.28,-s*.48,.094,2.56,.032,brass);
    doors.push({x:2.025,z:z+s*.5,leaf:leaf.finish()});
  }
  box(1.94,2.81,z,.28,.52,2.2,iron);
  sign("ELEVATOR   •   "+level,1.787,2.8,z,1.93,.38,-Math.PI/2,interiorSignGreen);
  box(1.83,1.23,z+1.32,.105,.46,.2,iron);
  box(1.77,1.23,z+1.32,.04,.107,.106,"#ffdb72","light");
  box(1.748,1.23,z+1.32,.006,.077,.076,"#fff5bc","light");
  return doors;
}
