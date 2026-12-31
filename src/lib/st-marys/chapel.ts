import { chapelEnd, chapelWidth, type plan } from "./plan";

// Coordinates follow the center aisle from the door towards the sanctuary.
export function furnishChapel({box}: ReturnType<typeof plan>, aisle: number) {
  const oak = "#70422a", walnut = "#3d261e", brass = "#bd9045", wax = "#fff1c4";
  const velvet = "#762631", linen = "#e4d6ac";
  function part(x: number,y: number,z: number,w: number,h: number,d: number,
    color: string,kind: Parameters<typeof box>[7]="detail",tilt = 0) {
    box(-x,y,aisle+z,w,h,d,color,kind,tilt);
  }
  for (let x=2.25;x<chapelEnd;x+=.5) for (let z=-2.75;z<chapelWidth-3;z+=.5) {
    part(x,-.01,z,.496,.02,.496,Number.isInteger(x+z) ? "#86776a" : "#b3a28a");
  }
  part(6.13,.004,0,7.98,.008,1.29,velvet);
  for (const s of [-1,1]) {
    for (const edge of [.52,.58]) part(6.13,.01,s*edge,7.98,.004,.017,brass);
    const z = s<0 ? -2.82 : chapelWidth-3.18;
    part(7.23,.63,z,10.26,1.26,.08,walnut);
    part(7.23,1.29,z,10.26,.076,.16,oak);
    for (let x=2.68;x<12.25;x+=1.02) part(x,.65,z-s*.05,.89,.99,.043,oak);
  }

  // Pairs of carved pews with kneelers, book ledges and scattered hymnals.
  for (let row=0;row<4;row++) for (const s of [-1,1]) {
    const x = 4.27+row*1.24, z = s*1.65;
    part(x,.47,z,.57,.12,1.78,oak,"solid");
    part(x-.25,.79,z,.085,.64,1.78,walnut);
    part(x-.25,1.1,z,.13,.065,1.85,oak);
    part(x-.35,.73,z,.17,.05,1.56,oak);
    part(x-.47,.16,z,.21,.09,1.55,velvet);
    for (const end of [-1,1]) {
      part(x,.41,z+end*.85,.58,.82,.088,walnut);
      part(x,.84,z+end*.85,.62,.06,.11,oak);
    }
    const book = z+s*(row%2 ? .39 : -.17);
    part(x-.35,.886,book,.053,.265,.18,row%2 ? velvet : "#29443c");
    part(x-.35,1.02,book,.041,.009,.16,linen);
    part(x-.379,.9,book,.009,.085,.012,brass);
    part(x-.379,.92,book,.009,.012,.056,brass);
  }

  // Timber ceiling ribs, angled braces and pendant lanterns.
  for (const x of [3.15,5.95,8.75,11.6]) {
    part(x,3.26,.5,.19,.24,chapelWidth-.2,walnut);
    for (const s of [-1,1]) {
      part(x,2.79,.5+s*2.92,.14,1.32,.13,oak,"detail",-s*.79);
      part(x,2.97,s*1.62,.032,.38,.032,brass,"round");
      part(x,2.64,s*1.62,.19,.32,.19,"#ffda94","light");
      for (const y of [2.46,2.82]) part(x,y,s*1.62,.29,.05,.29,walnut,"round");
    }
  }

  function candle(x: number,z: number,y: number,h: number) {
    part(x,y+.02,z,.125,.04,.125,brass,"round");
    part(x,y+.04+h/2,z,.076,h,.076,wax,"round");
    part(x,y+.085+h,z,.024,.077,.024,"#ffb04d","light");
    part(x,y+.07+h,z,.031,.04,.031,"#fff2aa","light");
  }
  // Linen altar, embroidered frontal and a gilt cross against the central glass.
  part(10.77,.48,0,.84,.96,2.67,walnut,"solid");
  part(10.77,.99,0,1.06,.08,2.92,linen);
  part(10.32,.56,0,.09,.84,.86,velvet);
  part(10.26,.59,0,.035,.46,.06,brass);
  part(10.26,.69,0,.035,.055,.33,brass);
  part(10.26,.19,0,.035,.035,.86,brass);
  part(11.06,1.08,0,.26,.1,.49,walnut);
  part(11.06,2.04,0,.14,1.85,.16,walnut);
  part(11.06,2.33,0,.14,.16,1.14,walnut);
  part(10.98,2.04,0,.033,1.77,.073,brass,"metal");
  part(10.98,2.33,0,.033,.072,1.06,brass,"metal");
  for (const s of [-1,1]) {
    candle(10.71,s*.96,1.03,.31);
    candle(10.71,s*1.23,1.03,.22);
  }

  // Lectern with an open Bible and a red ribbon down the spine.
  part(9.67,.08,-1.95,.62,.16,.67,walnut,"solid");
  part(9.67,.61,-1.95,.27,.94,.34,oak);
  part(9.67,1.11,-1.95,.56,.09,.8,walnut);
  part(9.67,1.17,-1.95,.43,.04,.66,velvet);
  for (const s of [-1,1]) part(9.67,1.216,-1.95+s*.154,.397,.065,.3,linen,"detail",s*.09);
  part(9.61,1.25,-1.95,.54,.012,.02,velvet);

  // Votives of different heights fill the wider side aisle.
  part(10.48,.44,3.2,2.2,.88,.6,walnut,"solid");
  part(10.48,.91,3.2,2.32,.06,.66,brass);
  for (let i=0;i<9;i++) {
    candle(9.57+i*.23,3.33,.94,.19+.031*(i%4));
    if (i%3) candle(9.57+i*.23,3.07,.94,.09+.02*(i%3));
  }
  for (const z of [-1.72,0,1.72]) {
    part(chapelEnd-.23,.86,z,.34,.115,1.55,walnut);
    for (const s of [-1,1]) part(chapelEnd-.19,1.69,z+s*.67,.16,1.56,.087,oak);
  }
}
