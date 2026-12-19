// Model geometry adapted from Odak10.5-Proje.zip, work/index.txt.
export function buildGalleryModel(T, S, onTextureReady) {
const pi = Math.PI;
S.add(new T.HemisphereLight(0xfff9ee,0xe1d0bb,1.83))
let sun=new T.DirectionalLight(0xffedcf,2.18);sun.position.set(-8,22,9);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-16,right:16,top:16,bottom:-16,near:.1,far:60});sun.shadow.normalBias=.017;sun.shadow.bias=-.00015;S.add(sun)
let seed=218,rnd=()=>((seed=seed*16807%2147483647)/2147483647),pick=a=>a[Math.floor(rnd()*a.length)]
let floors=[],g,batches,unit=new T.Object3D(),geo=[new T.BoxGeometry(),new T.CylinderGeometry(.5,.5,1,20),new T.IcosahedronGeometry(.5,0),new T.SphereGeometry(.5,12,8),new T.CylinderGeometry(.5,.36,1,12),new T.PlaneGeometry()],mat=new T.MeshStandardMaterial({roughness:.83}),glass=new T.MeshPhongMaterial({transparent:true,opacity:.17,depthWrite:false,side:T.DoubleSide}),light=new T.MeshBasicMaterial()
function texture(w,h,draw){let c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'));let t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t}
let ao=new T.MeshBasicMaterial({transparent:true,depthWrite:false,map:texture(128,128,c=>{let a=c.createRadialGradient(64,64,0,64,64,64);a.addColorStop(0,'#26150570');a.addColorStop(.6,'#26150530');a.addColorStop(1,'#26150500');c.fillStyle=a;c.fillRect(0,0,128,128)})})
function box(x,y,z,w,h,d,col,kind=0,ry=0,rx=0,rz=0,m=mat){
let key=kind+'_'+m.id,b=batches[key]??={kind,m,items:[]};unit.position.set(x,y,z);unit.scale.set(w,h,d);unit.rotation.set(rx,ry,rz,'YXZ');unit.updateMatrix();b.items.push([unit.matrix.clone(),new T.Color(col)])}
function flush(){for(let {kind,m,items} of Object.values(batches)){let a=new T.InstancedMesh(geo[kind],m,items.length);items.forEach(([t,c],i)=>{a.setMatrixAt(i,t);a.setColorAt(i,c)});a.castShadow=a.receiveShadow=m===mat;g.add(a)}batches={}}
const shade=(x,z,w,d)=>box(x,.012,z,w,d,1,0xffffff,5,0,-pi/2,0,ao),pane=(x,y,z,w,h,d)=>box(x,y,z,w,h,d,0xaccbdd,0,0,0,0,glass),lit=(x,y,z,w,h,d,k=0)=>box(x,y,z,w,h,d,0xffe4a1,k,0,0,0,light)
const black=0x292c2c,oak=0xc17b40,cream=0xf2e6d2,green=0x18665f,blue=0x183960,orange=0xe17425,white=0xfff9ed
function sign(x,y,z,w,str,bg,angle=0){let t=texture(1024,320,c=>{c.fillStyle=bg;c.fillRect(0,0,1024,320);c.fillStyle='#ffdaa0';c.font='bold 166px Fraunces, serif' ;c.textAlign='center';c.fillText(str,512,184,960);c.font='bold 44px Manrope, sans-serif' ;c.fillText('K Ü T Ü P H A N E   +   K A F E',512,266)}),p=new T.Mesh(new T.PlaneGeometry(w,w*.3125),new T.MeshBasicMaterial({map:t}));p.position.set(x,y,z);p.rotation.y=angle;g.add(p)}
function plant(x,z,s=1,y=0,c=black){
if(!y)shade(x,z,s,s);box(x,y+.21*s,z,.44*s,.42*s,.44*s,c,4);for(let i=0;i<14;i++){let a=i*2.4,h=s*(.37+rnd()*.64),r=s*.18;box(x+r*Math.sin(a),y+.36*s+h*.4,z+r*Math.cos(a),s*.15,h,s*.09,pick([0x34582a,0x68863b,0x477236,0x8eaa43]),3,a,.2+rnd()*.85)}}
function chair(x,z,a,c,fat=false){
let sin=Math.sin(a),cos=Math.cos(a),p=(u,y,v,w,h,d,col,rx=0)=>box(x+u*cos+v*sin,y,z+v*cos-u*sin,w,h,d,col,0,a,rx)
shade(x,z,.98,.98)
for(let u of [-.195,.195])for(let v of [-.19,.19])p(u,.225,v,.036,.45,.036,black)
p(0,.46,0,fat?.78:.5,fat?.25:.085,fat?.72:.48,c);p(0,.72,fat?.33:.235,fat?.78:.5,.43,fat?.16:.07,c,.11)
if(fat)for(let u of [-.34,.34])p(u,.6,0,.13,.32,.69,c)}
function table(x,z,w,d,c){shade(x,z,w*1.6,d*1.6);box(x,.75,z,w,.082,d,c);for(let i of [-1,1])for(let j of [-1,1])box(x+i*(w/2-.09),.36,z+j*(d/2-.09),.052,.72,.052,black)}
function props(x,z,a){
if(rnd()<.45){box(x,.81,z,.38,.026,.26,0x747978,0,a);box(x-.13*Math.sin(a),.93,z-.13*Math.cos(a),.38,.245,.024,black,0,a,-.19)}
else{box(x,.802,z,.34,.014,.25,white,0,a+.14);box(x,.816,z,.17,.012,.018,black,0,a-.12)}
if(rnd()<.6){box(x+.29,.855,z,.09,.13,.09,white,4);box(x+.29,.922,z,.08,.005,.08,0x523729,1)}}
function desk(x,z,n,k){let w=n*1.14,d=k?1.48:1.22;table(x,z,w,d,[0xd99953,0xe6c69e,0xe8d9cb][k])
for(let i=0;i<n;i++){let u=x+(i-(n-1)/2)*1.14
for(let j of [-1,1]){chair(u,z+j*(d/2+.24),j<0?pi:0,[0xa95828,green,0x214f96][k]);if(rnd()<.74)props(u,z+j*d*.29,j<0?pi:0);if(k===2)box(u,.799,z+j*.12,.22,.012,.09,black)}
if(k===1){box(u,1,z,1.11,.41,.045,i%2?0x9e9482:green);if(i)box(u-.57,1,z,.04,.41,d-.06,green)}}
if(k===2){for(let i of [-1,1])box(x+i*(w/2-.2),.99,z,.035,.42,.035,black);box(x,1.19,z,w,.045,.055,black)}
if(!k)plant(x,z,.4,.795,0xab592e)}
function windows(z,start,end,h=2.7){let w=end-start,n=Math.round(w/.85);pane((start+end)/2,h/2,z,w,h,.032)
for(let i=0;i<=n;i++)box(start+i*w/n,h/2,z,.053,h,.07,black)
for(let y of [.06,h*.7,h])box((start+end)/2,y,z,w,.055,.08,black)}
function shelf(x,z,w){box(x,1.2,z,w,2.4,.32,0x553d2a)
for(let j=0;j<6;j++){box(x,.12+j*.38,z+.06,w,.05,.43,black)
for(let u=-w/2+.1;u<w/2-.06;u+=.115){let h=.18+rnd()*.15;box(x+u,.15+j*.38+h/2,z+.15,.102,h,.22,pick([cream,oak,green,blue,0x933f24,0xbaa483]))}}
for(let u=-w/2;u<=w/2;u+=w/3)box(x+u,1.2,z+.24,.04,2.4,.04,black)}
function garden(){
box(0,-.19,7.5,16.4,.34,6,0x665340)
for(let j=0;j<32;j++)box(0,-.025,4.59+j*.185,16.37,.05,.18,pick([0x936041,0x996845,0xa5724e,0xab7958]))
for(let i=0;i<3;i++)box(-4.7,-.07-i*.1,10.64+i*.3,3.5,.105,.32,0xc4b49b)
for(let x of [-6.9,-1.8,1.8,5.5]){table(x,7.49,1.49,.89,oak);for(let j of [-1,1])for(let i of [-1,1])chair(x+i*.4,7.49+j*.73,j<0?pi:0,black);plant(x,7.49,.33,.79,cream);props(x-.4,7.66,0)}
for(let [x,z,w,d] of [[-7.6,9.79,1.1,1.24],[-5.96,9.92,2.22,1.06],[2.79,9.95,10.7,1.05],[11.04,7.95,.98,4.9],[-7.74,6.1,.88,2.85],[.15,5.29,2.55,.7],[5.5,5.2,2.4,.66]]){
box(x,.11,z,w,.22,d,0xb4a28a);box(x,.225,z,w-.12,.02,d-.12,0x493423)
for(let i=0;i<w*d*16;i++){let u=x+(rnd()-.5)*(w-.23),v=z+(rnd()-.5)*(d-.22),h=.3+rnd()*.47;box(u,.21+h*.35,v,.53,h,.52,pick([0x355329,0x5b752d,0x78933a,0x394924]),2);if(i%3===0)box(u,.21+h*.79,v,.18,.15,.18,pick([cream,white,0xe9bb66]),2)}}
for(let [x,z,h] of [[-7.7,5.55,3.8],[10.95,8.6,3.5],[-2,10,2.85],[10.95,5.8,3.1],[-7.4,10,3.35]]){
box(x,h/2,z,.19,h,.19,0x63452c,1);shade(x,z,2,2)
for(let j=0;j<22;j++){let a=j*2.4,r=rnd()*.87;box(x+r*Math.sin(a),h+rnd()*.94-r*.6,z+r*Math.cos(a),1.09,.95,1.06,pick([0x435c23,0x789333,0x698031,0x92a34a]),2)}}
for(let x of [-6.35,0,6.55]){box(x,1.21,9.45,.075,2.42,.075,black,1);box(x,2.29,9.45,.65,.05,.05,black)
for(let u of [x-.26,x+.26]){lit(u,2.48,9.45,.215,.33,.215,4);box(u,2.69,9.45,.31,.1,.31,black,1)}}
for(let i=0;i<32;i++){let x=-8+i*.5,y=2.85-.48*Math.abs(Math.sin(i*pi/16));box(x+.25,y,6.05,.54,.016,.016,black,0,0,0,-.09*Math.cos(i*pi/16)*Math.sign(Math.sin((i+.5)*pi/16)));lit(x,y-.06,6.05,.092,.12,.092,3)}
}
function cafe(){
box(-7.95,1.52,0,.16,3.04,9,0xc57629)
box(-5.3,.49,-.7,.94,.98,6.25,0x93502a);for(let i=0;i<77;i++)box(-4.815,.5,-3.74+i*.08,.045,.96,.047,oak)
box(-5.3,1.02,-.7,1.04,.085,6.38,black)
box(-7.47,.49,-.8,.76,.98,6.9,oak);box(-7.47,1,-.8,.82,.06,6.96,black)
for(let y of [1.53,2.09]){box(-7.69,y,-.7,.42,.055,6,oak);for(let j=0;j<26;j++)box(-7.65,y+.15,-3.5+j*.22,.15,.24,.15,pick([oak,cream,black]),1)}
for(let z of [-3.4,-2.3,-1.2,-.1,1,2.1]){box(-5.3,2.66,z,.021,.8,.021,black,1);lit(-5.3,2.18,z,.25,.28,.25,3)}
pane(-5.26,1.43,-2.36,.87,.77,2.21)
for(let y of [1.14,1.43,1.72]){box(-5.26,y,-2.36,.85,.032,2.21,black);lit(-4.83,y,-2.36,.018,.033,2.2);for(let i=0;i<7;i++)box(-5.12,y+.09,-3.25+i*.295,.34,.16,.23,0xe79736,3)}
box(-5.35,1.3,.64,.67,.51,1.13,black);box(-5.34,1.53,.64,.71,.07,1.14,0xb2afa9)
for(let i=0;i<6;i++)box(-5.35,1.64,.25+i*.16,.125,.15,.125,white,4)
shelf(-2.64,-4.19,3.4);shelf(4.92,-4.19,3.85);sign(.49,1.95,-4.38,2.7,'Odak10.5','#25313a')
for(let x of [-2.38,.58,3.57])desk(x,-.14,2,0)
for(let i=0;i<7;i++){box(7.33,.36,-3+i,.88,.54,.98,0x98532e);box(7.69,.77,-3+i,.23,.81,.98,0xa75d30)}
for(let z of [-2.2,0,2.2]){table(6.4,z,.82,1.55,oak);for(let j of [-1,1])chair(5.73,z+j*.39,-pi/2,oak)}
table(3.51,4,3.48,.57,oak);for(let i=0;i<4;i++)chair(2.24+i*.85,3.4,pi,oak)
for(let x of [-2.2,.35]){box(x,.58,3.36,.81,.074,.81,black,1);box(x,.29,3.36,.1,.58,.1,black,1);for(let i of [-1,1])chair(x+i*.82,3.36,i*pi/2,i===1?0xe79a32:0xc25e39,true)}
for(let x of [-.53,2.45,7.39])plant(x,-3.79,1.22,0,oak)
}

function gardenExtension() {
  // Continue the existing timber terrace around the building, leaving a clear walkway.
  const sideWidth = 3.3;
  const sideLength = 18.7;
  const rearDepth = 3.7;
  const planks = [0x936041,0x996845,0xa5724e,0xab7958];
  for (const x of [-9.85, 9.85]) {
    box(x, -.19, 1.15, sideWidth, .34, sideLength, 0x665340);
    for (let z = -8.1; z < 10.49; z += .185) {
      box(x, -.025, z, sideWidth - .03, .05, .18, pick(planks));
    }
    for (const z of x < 0 ? [-5.9, -.5, 4.9] : [-5.9, -.5, 3.25]) {
      extensionPlanter(x < 0 ? -11.04 : 11.04, z, .82, 3.7);
    }
    for (const z of [-6.8, 1.2]) extensionTree(x < 0 ? -10.95 : 10.95, z);
  }
  box(0, -.19, -6.45, 16.4, .34, rearDepth, 0x665340);
  for (let z = -8.2; z < -4.61; z += .185) {
    box(0, -.025, z, 16.37, .05, .18, pick(planks));
  }
  for (const x of [-5.8, 0, 5.8]) extensionPlanter(x, -7.77, 4.6, .82);
  for (const x of [-5, 5]) extensionTree(x, -7.75);

  // Rear seating stays beside the planters, leaving the path along the building open.
  for (const x of [-6, -2, 2, 6]) {
    const z = -6.75;
    table(x, z, 1.35, .78, oak);
    chair(x - 1, z, -pi / 2, black);
    chair(x + 1, z, pi / 2, black);
    plant(x, z, .33, .79, cream);
  }
}

function extensionPlanter(x, z, w, d) {
  box(x, .11, z, w, .22, d, 0xb4a28a);
  box(x, .225, z, w - .12, .02, d - .12, 0x493423);
  for (let i = 0; i < w * d * 14; i++) {
    const u = x + (rnd() - .5) * (w - .23);
    const v = z + (rnd() - .5) * (d - .23);
    const h = .3 + rnd() * .38;
    box(u, .21 + h * .35, v, .48, h, .48, pick([0x355329,0x5b752d,0x78933a,0x394924]), 2);
    if (i % 4 === 0) box(u, .21 + h * .79, v, .16, .14, .16, pick([cream,white,0xe9bb66]), 2);
  }
}

function extensionTree(x, z) {
  const h = 2.25;
  box(x, h / 2, z, .15, h, .15, 0x63452c, 1);
  shade(x, z, 1.5, 1.5);
  for (let j = 0; j < 16; j++) {
    const a = j * 2.4, r = rnd() * .55;
    box(x + r * Math.sin(a), h + rnd() * .65 - r * .4, z + r * Math.cos(a),
      .8, .75, .8, pick([0x435c23,0x789333,0x698031,0x92a34a]), 2);
  }
}
function study(){
for(let x of [-6.3,-2.1,2.1,6.3]){table(x,-2.81,1.99,.86,0xe5c29c);for(let j of [-1,1])for(let i of [-1,1])chair(x+i*.51,-2.81+j*.68,j<0?pi:0,green)
box(x,1.61,-4.36,2.91,1.18,.06,white);for(let i=0;i<8;i++)box(x-.95+rnd()*1.9,1.4+rnd()*.56,-4.321,.12+rnd()*.35,.013,.01,green,0,0,0,rnd()-.5)
pane(x,1.36,-1.21,3.99,2.72,.04);for(let i of [-1,0,1])box(x+i*1.18,1.36,-1.21,.029,2.72,.05,0x878985)
box(x,2.71,-1.21,4,.07,.07,green)}
for(let x of [-4.2,0,4.2]){pane(x,1.34,-2.8,.05,2.68,3.17);box(x,1.48,-1.21,.23,2.96,.23,green);box(x,1.49,-4.32,.35,2.98,.2,green)}
for(let x of [-5.55,-1.92,1.92,5.55]){desk(x,.55,2,1);desk(x,3.12,2,1)}
for(let x of [-3.72,3.72])box(x,.009,1.62,.068,.01,5.7,green)
for(let x of [-7.55,7.55])for(let z of [-.62,3.93])plant(x,z,1.27)
box(0,1.5,1.88,.68,3,.66,cream);box(0,1.5,2.22,.31,3,.022,green)
}
function silent(){
for(let x of [-5.17,0,5.17])desk(x,0,4,2)
for(let j of [-1,1])for(let x of [-4.98,0,4.98]){
table(x,j*3.95,4.36,.82,0xe5d9cc);box(x,1,j*4.32,4.36,.65,.07,blue)
for(let i=-2;i<=2;i++){let u=x+i*1.09;box(u,.68,j*3.96,.068,1.36,.83,cream);box(u,1.08,j*3.96,.079,.51,.78,blue)
if(i<2){chair(u+.545,j*3.26,j===1?pi:0,0x154182);if(rnd()<.77)props(u+.545,j*3.91,j===1?pi:0)}}
if(j<0)for(let i=-6;i<=6;i++)box(x+i*.075,2,-4.35,.035,1.32,.072,0x7f91ae)}
for(let x of [-2.49,2.49])for(let j of [-1,1]){box(x,1.5,j*4.24,.48,3,.38,blue);plant(x,j*3.47,.95,0,blue)}
for(let x of [-7.49,7.49])for(let z of [-2,2])plant(x,z,1.3,0,blue)
}
function ducts(){for(let j of [-1,1])box(0,-.44,j*4.11, .22,15.9,.22,orange,1,0,0,pi/2)
}
const gardenGroup = new T.Group();
S.add(gardenGroup);
let fronts=[],step=3.32,stone=0xd1bda6
for(let k=0;k<3;k++){
g=new T.Group();batches={};floors.push(g);S.add(g);g.position.y=k*step
box(0,-.16,0,16.2,.3,9.17,black)
for(let i=0;i<32;i++)for(let j=0;j<18;j++)box(i*.5-7.75,-.02,j*.5-4.25,.499,.04,.499,pick([[0xbca995,0xc2ae97,0xc0ab95],[0xd1c8ba,0xccc2b2,0xd4cabb],[0xa7a6aa,0xbfbec1,0xcccccf,0xb5b5b8]][k]))
box(0,1.51,-4.5,16.15,3.02,.18,[0x29323a,cream,blue][k])
if(k){box(-7.98,1.51,0,.16,3.02,9,k===1?cream:blue);sign(-7.88,1.9,0,3.7,'Odak10.5',k===1?'#18665f':'#183960',pi/2)}
if (k === 0) {
    flush();
    const ground = g;
    g = gardenGroup;
    garden();
    flush();
    g = ground;
  }
  ;[cafe,study,silent][k]();flush()
let f=new T.Group();fronts.push(f);g.add(f);g=f
if(k)windows(4.48,-7.55,7.9,3.02)
else{windows(4.48,-7.55,-6.3,3.02);windows(4.48,-3.75,7.9,3.02);box(-5.025,2.82,4.48,2.55,.4,.09,black)
for(let j of [-1,1]){let a=-5.025+j*1.275;box(a,1.32,4.48,.11,2.64,.14,black);pane(a-j*.14,1.3,5,.06,2.6,1.09);for(let y of [.05,2.57])box(a-j*.14,y,5,.07,.06,1.09,black);box(a-j*.14,1.31,5.54,.06,2.6,.07,black)}}
pane(8,1.51,0,.047,3.02,9)
for(let j=-5;j<=5;j++)box(8,1.51,j*.89,.09,3.02,.052,black)
for(let y of [.05,2.1,3])box(8,y,0,.08,.058,9,black)
box(7.98,1.48,4.48,.65,3.68,.64,0x22252b);lit(7.96,1.48,4.816,.068,3.66,.036)
box(-7.94,1.48,4.47,1,3.68,.99,stone)
box(0,3.12,4.51,16,.27,.24,0x212127);box(8,3.12,0,.22,.27,9,0x212127)
flush()
}
let roof=g=new T.Group();S.add(g);roof.position.y=step*3;ducts()
box(0,.71,0,16.55,1.56,9.57,0x20232c)
box(-7.94,.71,4.48,1,1.57,1,stone)
box(0,1.64,0,16.88,.59,10,stone)
for(let i=0;i<16;i++)box(-7.95+i*1.06,1.65,5.006,.012,.58,.012,0x998676)
for(let i=-6;i<=6;i++)lit(i*1.13,-.09,4.76,.111,.058,.13,1)
sign(.96,.68,4.802,4.78,'Odak10.5','#20232c')
let logo=new T.TextureLoader().load(new URL("../assets/images/galeri/dis-cephe-aksam.webp", import.meta.url).href, onTextureReady);logo.colorSpace=T.SRGBColorSpace
let badge=new T.PlaneGeometry(1.65,1.44);badge.setAttribute('uv',new T.Float32BufferAttribute([.375,.86,.465,.878,.375,.696,.465,.714],2))
let badgeMesh=new T.Mesh(badge,new T.MeshBasicMaterial({map:logo}));badgeMesh.position.set(-2.25,.71,4.81);g.add(badgeMesh)
for(let k=0;k<3;k++)for(let x of [-5,0,5])for(let z of [-2,2]){
let y=(k-3)*step+2.84
for(let j of [-1,1]){lit(x+j*1.16,y,z,.044,.046,1.58);lit(x,y,z+j*.79,2.35,.046,.044)}}
flush()
// Build the extension last so existing seeded interior and exterior details stay identical.
g = gardenGroup;
gardenExtension();
flush();
return { floors, fronts, roof, garden: gardenGroup, step, shadowMaterial: ao };
}
