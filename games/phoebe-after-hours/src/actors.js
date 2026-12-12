import { ZOMBIE_TYPES } from './enemy-types.js';
import { attachWeapon } from './weapons.js';
import * as T from 'three';

// One rig, two indexed surface sets. Geometry and materials are immutable and
// shared by clones; choosing an LOD never adds a joint or another draw call.
const fine = {
  box: new T.BoxGeometry(1, 1, 1),
  oval: new T.SphereGeometry(.5, 20, 12),
  portrait: new T.SphereGeometry(.5, 36, 24),
  gem: new T.OctahedronGeometry(.5),
  flare: new T.CylinderGeometry(.33, .5, 1, 24),
  ring: new T.CylinderGeometry(.5, .5, 1, 24),
  spike: new T.ConeGeometry(.5, 1, 7),
  bezel: new T.TorusGeometry(.46, .04, 6, 32),
  stud: new T.SphereGeometry(.5, 10, 6),
  // The PA bells taper through a rolled lip, a neck and a narrow waist.
  bell: new T.LatheGeometry([
    [.42,-.5],[.49,-.5],[.5,-.46],[.49,-.43],[.44,-.42],
    [.345,-.29],[.255,-.065],[.19,.245],[.19,.42],[.23,.45],[.23,.5]
  ].map(([r,y])=>new T.Vector2(r,y)),24),
};
const coarse = {
  box:fine.box, gem:fine.gem, oval:new T.SphereGeometry(.5,8,6),
  portrait:new T.SphereGeometry(.5,12,8),
  flare:new T.CylinderGeometry(.33,.5,1,8),
  ring:new T.CylinderGeometry(.5,.5,1,8),
  spike:new T.ConeGeometry(.5,1,5)
};
coarse.bell=coarse.flare;

// Model the pleats themselves rather than adding a second layer of cloth.
// The panel amplitude fades towards the waistband, keeping the seams aligned.
fine.pleats=new T.CylinderGeometry(.33,.5,1,80,4);
{
  const g=fine.pleats,p=g.attributes.position;
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const wave=1+.041*(.5-y)*Math.cos(16*Math.atan2(x,z));
    p.setXYZ(i,x*wave,y,z*wave);
  }
  g.computeVertexNormals();
  // Average the two duplicated vertices along the visible rear UV seam.
  const normals=g.attributes.normal, left=new T.Vector3(), right=new T.Vector3();
  const {radialSegments:cols,heightSegments:rows}=g.parameters;
  for(let row=0;row<=rows;row++) {
    const a=row*(cols+1),b=a+cols;
    left.fromBufferAttribute(normals,a).add(right.fromBufferAttribute(normals,b)).normalize();
    normals.setXYZ(a,left.x,left.y,left.z);
    normals.setXYZ(b,left.x,left.y,left.z);
  }
}
coarse.pleats=coarse.flare;
const paint = new T.MeshStandardMaterial({
  vertexColors: true, roughness: .8, metalness: .045,
  emissive: 0x221b26, emissiveIntensity: .28
});
const glow = new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const templates = new Map(), lods = new WeakMap();
const sides = [-1,1];
const bone = (parent, name, x, y, z) => {
  const joint = new T.Group();
  joint.name=name;
  joint.position.set(x,y,z);
  parent.add(joint);
  return joint;
};

function detailSelector(root) {
  const entries=[];
  root.traverse(obj=>{
    const far=obj.isMesh&&lods.get(obj.geometry);
    if(far)entries.push({obj,near:obj.geometry,far});
  });
  let detailed=true;
  const reach=root.name==='boss'?11:7.5;
  // Enter and leave on different thresholds to avoid flicker while walking.
  return (distanceSquared,software=false)=>{
    const radius=reach+(detailed?.75:-.75);
    const next=!software&&distanceSquared<radius*radius;
    if(next===detailed)return;
    detailed=next;
    for(const {obj,near,far} of entries)obj.geometry=detailed?near:far;
  };
}

// Keep source indices and transform the authored normals by inverse transpose.
// Closed shapes stay smooth; boxes, seams and cut jewellery keep hard edges.
// Pack normals/linear colour to 16 bits per channel, not 8-bit sRGB.
function surface(luminous) {
  const xyz=[],rgb=[],normals=[],indices=[];
  const point=new T.Vector3(),normal=new T.Vector3(),normalMatrix=new T.Matrix3();
  return {
    append(g,m,c) {
      const {position:p,normal:n}=g.attributes;
      const offset=xyz.length/3;
      const cr=Math.round(c.r*65535),cg=Math.round(c.g*65535),cb=Math.round(c.b*65535);
      if(!luminous)normalMatrix.getNormalMatrix(m);
      for(let i=0;i<p.count;i++){
        point.fromBufferAttribute(p,i).applyMatrix4(m);
        xyz.push(point.x,point.y,point.z);
        rgb.push(cr,cg,cb);
        if(!luminous) {
          normal.fromBufferAttribute(n,i).applyNormalMatrix(normalMatrix);
          normals.push(Math.round(normal.x*32767),Math.round(normal.y*32767),Math.round(normal.z*32767));
        }
      }
      if(g.index)for(const id of g.index.array)indices.push(id+offset);
      else for(let i=0;i<p.count;i++)indices.push(i+offset);
    },
    finish() {
      if(!xyz.length)return;
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
      g.setAttribute('color',new T.Uint16BufferAttribute(rgb,3,true));
      if(!luminous)g.setAttribute('normal',new T.Int16BufferAttribute(normals,3,true));
      g.setIndex(indices);
      g.computeBoundingSphere();
      return g;
    }
  };
}
function batch(parent,luminous=false) {
  const near=surface(luminous),far=surface(luminous);
  const m=new T.Matrix4(),euler=new T.Euler(),scale=new T.Vector3(),c=new T.Color();
  function add(detail,shape,color,x,y,z,w,h,d,rx=0,ry=0,rz=0) {
    m.makeRotationFromEuler(euler.set(rx,ry,rz));
    m.scale(scale.set(w,h,d));
    m.setPosition(x,y,z);
    c.set(color);
    near.append(fine[shape],m,c);
    if(!detail)far.append(coarse[shape],m,c);
  }
  return {
    add:add.bind(null,false),
    trim:add.bind(null,true),
    finish(){
      const geometry=near.finish();
      if(!geometry)return;
      const simple=far.finish();
      if(simple)lods.set(geometry,simple);
      const mesh=new T.Mesh(geometry,luminous?glow:paint);
      mesh.castShadow=mesh.receiveShadow=!luminous;
      parent.add(mesh);
      return mesh;
    }
  };
}

function outfit(kind) {
  const fish = kind === 'fish', hero = !fish;
  const hair = hero ? 0xf4cd83 : 0x274798;
  const shade = hero ? 0xbd7944 : 0x162d64;
  const highlight = hero ? 0xffe7a8 : 0x6597ec;
  const skin = 0xffdbc3;
  const trim = hero ? 0xe8b757 : 0x74dce9;
  const cloth = hero ? 0xf2eee1 : 0x3863ab;
  const dark = hero ? 0x292d4e : 0x192440;
  const iris = hero ? 0x947cc6 : 0x57c3ef;
  const root = new T.Group();
  root.name = kind;
  const body = bone(root, 'pose', 0, 0, 0);
  const chest = bone(body, 'chest', 0, .51, 0);
  const head = bone(chest, 'head', 0, .65, -.015);
  const eyes = bone(head, 'eyes', 0, -.029, -.283);
  const skirt = batch(chest), face = batch(head), gaze = batch(eyes, true);
  const lights = batch(chest, true), jeweled = batch(head, true);

  // Tunic, contrasting petticoat and courier's little leather satchel.
  skirt.add('flare', dark, 0, .2, 0, .42, .4, .3);
  skirt.add('flare', cloth, 0, .23, -.005, .4, .31, .32);
  skirt.add('pleats', dark, 0, .012, .01, .565, .232, .437);
  skirt.add('pleats', cloth, 0, .052, .011, .55, .22, .424);
  skirt.add('pleats', trim, 0, -.037, .011, .545, .03, .421);
  skirt.add('ring', dark, 0, .15, 0, .39, .054, .324);
  skirt.add('oval', dark, 0, .365, 0, .427, .135, .35);
  skirt.add('gem', trim, 0, .333, -.188, .098, .13, .051);
  lights.add('gem', 0xb7f9ff, 0, .345, -.212, .05, .064, .025);
  {
    skirt.add('box', dark, .01, .255, .132, .295, .23, .125, .05);
    skirt.add('box', hero ? 0x925536 : 0x375385, .01, .255, .15, .269, .209, .125, .05);
    skirt.add('box', dark, .01, .289, .21, .27, .052, .035);
    skirt.add('box', trim, .01, .278, .232, .052, .068, .025);
    // A folded leather flap, a line of saddle stitching and corner studs
    // sit on the side of the satchel the follow camera sees.
    skirt.trim('box', shade, .01, .244, .215, .251, .027, .018, .05);
    skirt.trim('box', trim, .01, .267, .247, .028, .016, .006);
    for (let i=-4;i<=4;i++) {
      skirt.trim('box', highlight, .01+i*.026, .181, .218, .014, .004, .004);
    }
    for (const s of sides) {
      for(const y of [.201,.301])
        skirt.trim('stud',trim,.01+s*.109,y,.226,.016,.016,.011);
      skirt.trim('box',trim,s*.043,.286,-.153,.012,.161,.01,0,0,-s*.343);
      skirt.trim('gem',highlight,s*.102,.379,-.154,.027,.041,.021,0,0,s*.37);
      skirt.add('box', dark, s * .11, .33, .11, .044, .18, .095, -.36, 0, s * .09);
      skirt.add('box', trim, s * .078, .418, .164, .082, .115, .04, .2, 0, s * -.7);
    }
  }
  // Face and swept fringe. The nose points toward negative Z.
  face.add('portrait', hair, 0, .05, .032, .694, .67, .615);
  face.add('portrait', skin, 0, -.018, -.08, .586, .515, .469);
  face.add('portrait', hair, 0, .178, .012, .684, .414, .613);
  for (const s of sides) {
    face.add('oval', hair, s * .276, -.052, -.036, .146, .457, .31, -.12, 0, s * .075);
    face.add('oval', shade, s * .245, -.112, .081, .185, .367, .261, -.15, 0, -s * .115);
    face.add('oval', highlight, s * .291, .06, -.106, .045, .21, .094, -.28, 0, s * .09);
    face.add('oval', 0xf0a79e, s * .182, -.09, -.254, .071, .028, .019, 0, -s * .6);
    // Each eye has an ink contour, glint and a separate coloured crescent.
    gaze.add('oval', 0x282038, s * .118, .002, -.003, .118, .148, .042, 0, -s * .35);
    gaze.add('oval', iris, s * .118, -.005, -.016, .082, .113, .04, 0, -s * .35);
    gaze.add('oval', 0x211b37, s * .118, .013, -.029, .058, .078, .026, 0, -s * .35);
    gaze.add('oval', 0xffffff, s * .118 + .008, .024, -.045, .026, .028, .011);
    gaze.trim('stud', highlight, s * .118 - .009, -.037, -.036, .015, .016, .008);
    gaze.trim('box', 0x282038, s*.166, .042, .007, .038, .012, .016,0,-s*.35,.48*s);
    face.trim('gem', trim, s*.282,-.128,-.181,.04,.079,.037,0,0,-.2*s);
    face.trim('stud', highlight, s*.278,-.096,-.183,.02,.022,.018);
    face.add('box', dark, s * .119, .067, -.277, .091, .018, .017, 0, -s * .45, s * (-.11));
    face.add('oval', hair, s * .181, .177, -.207, .201, .301, .184, -.3, -.13 * s, s * .46);
    face.add('oval', hair, s * .244, .047, -.202, .09, .25, .126, -.17, 0, s * .14);
  }
  face.add('oval', hair, -.028, .183, -.266, .168, .244, .123, -.2, -.2, -.54);
  face.add('oval', shade, 0, -.134, -.296, .041, .017, .019);

  // Long bob/tails plus a back motif: readable over the shoulder.
  const tuft = bone(head, 'tuft', 0, .099, .222);
  const locks = batch(tuft);
  for (let i = -2; i <= 2; ++i) {
    const x = i * .099;
    locks.add('oval', i % 2 ? hair : highlight, x, -.142, -.016 - x * x,
      .173, .443 - Math.abs(x) * .16, .168, -.09, 0, .56 * x);
  }
  if (hero) {
    // Indigo-and-ivory travel hood with a gold compass star at the back.
    face.add('portrait', dark, 0, .222, .058, .705, .372, .605, .052);
    face.add('portrait', cloth, 0, .243, .06, .693, .345, .595, .052);
    face.add('portrait', dark, 0, .205, .214, .49, .21, .338, -.25);
    face.add('portrait', cloth, 0, .22, .218, .474, .182, .333, -.25);
    // A compass brooch with a toothed setting. Its recessed base intersects
    // the cloth; the raised star and the old glint stay visible from behind.
    face.trim('ring', dark,0,.191,.361,.198,.04,.198,Math.PI/2);
    face.trim('bezel',trim,0,.191,.383,.187,.187,.155);
    face.trim('bezel',shade,0,.191,.384,.139,.139,.091);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      face.trim('gem',i%3?trim:highlight,Math.sin(a)*.079,.191+Math.cos(a)*.079,.39,
        .011,i%3?.019:.035,.014,0,0,-a);
    }
    face.add('gem', trim, 0, .191, .387, .111, .128, .049);
    face.add('gem', trim, 0, .191, .387, .155, .055, .048);
    jeweled.add('gem', 0xffecb8, 0, .191, .409, .046, .056, .018);
    face.add('box', dark, .209, .11, -.278, .094, .034, .022, 0, -.47, .14);
    face.add('box', dark, .201, .112, -.285, .029, .08, .022, 0, -.47, .14);
    for (const s of sides) {
      locks.add('box', dark, s * .088, -.194, .119, .084, .306, .033, -.16, 0, s * .27);
      locks.add('box', trim, s * .122, -.319, .137, .086, .032, .031, -.16, 0, s * .27);
    }
  } else {
    for (let i = -3; i <= 3; i++) {
      face.add('oval', 0xf9f2ea, i * .086, .368 - i * i * .008, .013,
        .122, .121, .23, 0, 0, -i * .133);
    }
    for (const s of sides) {
      face.add('oval', shade, s * .318, -.116, .128, .18, .411, .236, -.16, 0, .19 * s);
      face.add('gem', trim, s * .324, .044, .132, .125, .178, .175);
      for(let k=0;k<3;k++){
        face.trim('gem',highlight,s*(.324+.029*k),.055+.029*k,.128,
          .048,.122-.02*k,.077,0,0,-s*(.52+k*.21));
      }
    }
    face.add('oval', hair, .093, .433, .061, .039, .221, .041, 0, 0, -.7);
  }
  skirt.finish(); face.finish(); gaze.finish(); locks.finish(); lights.finish(); jeweled.finish();

  for (const s of sides) {
    const leg = bone(body, 'leg' + s, s * .106, .455, .005);
    const foot = batch(leg);
    foot.add('ring', dark, 0, -.184, 0, .133, .372, .141);
    foot.add('ring', trim, 0, -.202, 0, .146, .032, .148);
    foot.add('ring', shade, 0, -.324, 0, .156, .165, .157);
    foot.add('box', dark, 0, -.387, -.035, .153, .126, .231);
    foot.add('box', 0x191b29, 0, -.439, -.035, .16, .032, .239);
    foot.trim('oval',dark,0,-.385,-.101,.155,.118,.137);
    foot.trim('ring',dark,0,-.297,0,.166,.045,.171);
    foot.trim('box',trim,s*.079,-.297,0,.014,.04,.054);
    foot.finish();
    const shoulder = bone(chest, 'arm' + s, s * .218, .342, -.003);
    const sleeve = batch(shoulder);
    sleeve.add('oval', cloth, 0, -.061, 0, .173, .213, .172);
    sleeve.add('flare', dark, 0, -.196, 0, .14, .194, .14);
    sleeve.add('ring', trim, 0, -.26, 0, .141, .036, .14);
    sleeve.trim('ring',trim,0,-.157,0,.116,.009,.121);
    sleeve.trim('gem',highlight,s*.068,-.252,0,.019,.044,.036);
    sleeve.finish();
    const wrist = bone(shoulder, 'wrist' + s, 0, -.272, 0);
    const glove = batch(wrist);
    glove.add('flare', cloth, 0, -.059, 0, .129, .136, .13);
    glove.add('oval', dark, 0, -.138, 0, .107, .132, .118);
    glove.trim('oval',dark,-s*.039,-.14,-.032,.045,.066,.046,.18,0,.3*s);
    glove.finish();
  }
  return root;
}


// All echoes still use the same anatomical rig. Costume mesh, idle pose and
// movement timing are keyed by the same IDs as the encounter director.
const looks = {
  //           coat      seams     cuffs     piping    hair      eyes     stature  pace
  lurcher:  [0x805975,0x563f60,0xa47787,0xd6818c,0x665574,0xff6854, 1,    5.34],
  stalker:  [0x45466b,0x262a4d,0x6267a1,0x9c93c7,0x31344b,0xff9244, .99,  6.2],
  crawler:  [0x56978d,0x274b56,0x97c8aa,0xe69b53,0x3f5d70,0xff9547, 1,    6.6],
  sprinter: [0xc74850,0x6b243c,0xe4696d,0xffd595,0x45263a,0xffef85, .97,  9.5],
  heavy:    [0x8f693f,0x584237,0xc59348,0xf3c67f,0x424156,0xff793e, 1.11, 4.25],
  shell:    [0x547a91,0x37495a,0x8393ae,0xffbe4e,0x31394c,0xff6632, 1.03, 5.3],
  twitcher: [0x644391,0x453060,0xb18fdb,0xef96dc,0xaf9aca,0xff87c4, .99,  7.04],
  screamer: [0x8a3854,0x561b37,0xb35b63,0xff915b,0xdbc0ba,0xff5239, 1,    5],
  bellows:  [0x52785f,0x2c4544,0x79b18c,0xd0e478,0x42594d,0xe5ff7f, 1.02, 4.92],
  mimic:    [0xb1abb1,0x635976,0xe9dce1,0x9a5489,0xccc6cf,0xff437d, .98,  6.73],
  boss:     [0xe3d2bc,0x4d304b,0x6c3449,0xff9360,0xbab5be,0xff4d44, 1.27, 6.07]
};
const colorInk=0x211f36, gold=0xe4ad66, coral=0xff5861;

// Cylinders run along +Y in the batcher. Span a pair of rig-local points
// with a single baked part instead of creating a transform per ornament.
function link(set, color, a, b, width, shape='ring') {
  const from=new T.Vector3(...a), to=new T.Vector3(...b);
  const delta=to.clone().sub(from), mid=from.lerp(to,.5), length=delta.length();
  const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());
  const e=new T.Euler().setFromQuaternion(q);
  set.add(shape,color,mid.x,mid.y,mid.z,width,length,width,e.x,e.y,e.z);
}

// An echo hatches like an unravelling magnetic tape, never a gore effect.
// The luminous ends and the small independent creature share this silhouette.
function ribbons() {
  if (!templates.has('ribbons')) {
    const base=new T.Group(), silk=batch(base), tips=batch(base,true);
    for (const s of sides) for (let i=0;i<3;i++) {
      const a=[s*.05,0,.02*i], b=[s*(.12+.044*i),.142-.069*i,.038];
      const c=[s*(.186+i*.069),.184-.135*i,-.005];
      const d=[s*(.274+i*.061),.24-.131*i,-.098];
      link(silk,0xb52868,a,b,.047,'flare');
      link(silk,0xf7477e,b,c,.03,'flare');
      link(tips,0xff79aa,c,d,.017,'flare');
      tips.add('gem',0xffdfb1,...d,.036,.071,.044,0,0,s*.49);
    }
    silk.finish(); tips.finish();
    templates.set('ribbons',base);
  }
  return templates.get('ribbons').clone(true);
}

function costume(type, chest, head, suit, face, lamps) {
  const [coat,seam,cuff,hem,hair,eye]=looks[type];
  const signal=bone(chest,'warning',0,type==='boss'?.368:.393,-.157), warn=batch(signal,true);
  if(type==='crawler') signal.rotation.x=Math.PI;
  if(type==='boss') {
    for(let i=0;i<8;i++){
      const a=i*Math.PI*.25;
      warn.add('gem',i%2?coral:0xffcb78,Math.sin(a)*.087,Math.cos(a)*.087,0,.023,.046,.022,0,0,-a);
    }
  } else {
    for (const s of sides)
      warn.add('box',0xff572e,s*.028,.008,0,.021,.09,.018,0,0,-s*.52);
    warn.add('gem',0xffe7b3,0,-.002,-.012,.035,.07,.029);
  }
  warn.finish();
  if(type!=='boss') {
    const spray=ribbons();
    spray.name='burst';
    spray.position.set(0,.507,.049);
    chest.add(spray);
  }
  if(type==='shell') {
    const visor=bone(head,'guard',0,0,0), cap=batch(visor), glass=batch(visor,true);
    cap.add('ring',hem,0,.066,0,.213,.084,.226);
    cap.add('box',colorInk,0,.029,-.042,.236,.029,.216);
    cap.add('box',seam,0,-.012,-.111,.178,.096,.035);
    cap.add('box',colorInk,0,-.002,-.132,.155,.036,.017);
    glass.add('box',0xff9947,0,-.002,-.143,.121,.009,.006);
    for (const s of sides) {
      cap.add('box',gold,s*.085,-.023,-.109,.023,.103,.047,0,0,-s*.1);
      cap.add('box',cuff,s*.099,-.002,-.016,.026,.111,.086);
    }
    cap.finish(); glass.finish();
  }
  if(type==='sprinter') {
    suit.add('box',hem,.007,.318,-.129,.047,.426,.024,0,0,.64);
    suit.add('ring',coat,0,.558,0,.284,.098,.272);
    face.add('ring',hem,0,.039,-.003,.193,.031,.213);
    const tail=batch(bone(chest,'scarf',.076,.561,.113));
    for (const s of sides) {
      const c=s>0?coat:hem;
      tail.add('box',c,s*.042,-.026,.148,.072,.022,.321,.154,s*.279,.12);
      tail.add('box',c,s*.102,-.022,.384,.066,.02,.209,-.214,s*.191,-.17);
      tail.add('gem',c,s*.13,-.015,.514,.079,.023,.177,.239,s*.18,.01);
    }
    tail.finish();
  }
  if(type==='stalker') {
    face.add('oval',seam,0,.011,.035,.225,.243,.222);
    face.add('box',cuff,.006,.04,-.095,.189,.04,.027,0,0,-.27);
    suit.add('flare',seam,0,.506,.045,.532,.201,.314);
    suit.add('box',cuff,-.084,.482,-.161,.305,.051,.02,0,0,.34);
    for (let i=0;i<4;i++)
      suit.add('box',i%2?seam:coat,-.192-i*.035,.191+.051*i,.085,
        .086,.673-.09*i,.062,-.34,.047,-.23);
  }
  if(type==='heavy') {
    suit.add('box',seam,0,.286,.137,.53,.524,.274);
    suit.add('box',cuff,0,.266,.207,.47,.421,.234);
    suit.add('flare',coat,0,.225,0,.443,.434,.329);
    suit.add('ring',seam,0,.202,0,.411,.091,.329);
    face.add('ring',cuff,0,.071,.002,.201,.071,.212);
  }
  if(type==='crawler') {
    for(let j=0;j<5;j++)
      suit.add('box',j%2?cuff:seam,0,.1+j*.087,.132,.26+j*.02,.069,.062);
    face.add('box',colorInk,0,.052,-.102,.134,.038,.043);
    lamps.add('box',0xf8c168,0,.052,-.126,.082,.021,.01);
  }
  if(type==='mimic') {
    face.add('box',cuff,0,.044,-.099,.184,.045,.018,0,0,.114);
    suit.add('flare',cuff,0,.405,.041,.49,.342,.273);
    suit.add('gem',seam,0,.445,-.136,.179,.193,.062);
    suit.add('gem',hem,0,.445,-.166,.085,.11,.029);
  }
  if(type==='screamer') {
    face.add('box',colorInk,0,-.062,-.102,.082,.062,.041);
    for(let j=-2;j<=2;j++)
      face.add('box',gold,j*.014,-.062,-.125,.005,.046,.006);
    suit.add('ring',colorInk,0,.531,0,.286,.121,.278);
  }
  if(type==='boss') {
    // Frozen at 21:17. The dial is a prop, not a second damage zone.
    suit.add('ring',gold,0,.368,-.171,.237,.062,.237,Math.PI/2);
    suit.add('ring',colorInk,0,.368,-.206,.199,.021,.199,Math.PI/2);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      suit.add('box',gold,Math.sin(a)*.084,.368+Math.cos(a)*.084,-.221,.009,.017,.01,0,0,-a);
    }
    // From the front (−X is screen right), 21:17 gives the minute hand a
    // 102° angle clockwise from noon and the short hand a 278.5° angle.
    suit.trim('bezel',gold,0,.368,-.221,.225,.225,.24);
    suit.trim('bezel',cuff,0,.368,-.22,.144,.144,.093);
    for(let i=0;i<60;i++) {
      if(i%5===0)continue;
      const a=i*Math.PI/30;
      suit.trim('box',0xc98d52,Math.sin(a)*.089,.368+Math.cos(a)*.089,-.222,.003,.007,.004,0,0,-a);
    }
    link(suit,0xffeed7,[0,.368,-.23],[.0554,.3763,-.23],.013);
    link(suit,0xffeed7,[0,.368,-.234],[-.0763,.3518,-.234],.009);
    suit.add('gem',coral,0,.368,-.241,.033,.039,.019);
    // The PA host wears a stage curtain and two banks of brass horns.
    // At intermission the folded frames lift away, crossing the spotlight.
    suit.add('box',seam,0,.208,.115,.385,.665,.128,-.155);
    suit.add('gem',gold,0,.269,-.143,.126,.167,.046);
    face.add('box',colorInk,0,.006,-.104,.165,.052,.022);
    lamps.add('box',coral,0,.003,-.122,.138,.013,.011);
    for (let j=0;j<7;j++)
      suit.add('box',j%2?seam:cuff,(j-3)*.083,-.008,.221,
        .098,.981-.113*Math.abs(j-3),.046,-.232,0,(j-3)*.057);
  }
  const pods=type==='bellows'?bone(chest,'pods',0,.413,.11):null;
  const shell=pods&&batch(pods), pore=pods&&batch(pods,true);
  for (const s of sides) {
    if(type==='heavy') {
      suit.add('box',seam,s*.189,.418,.021,.176,.29,.265,.084,0,-s*.16);
      suit.add('box',hem,s*.121,.371,-.132,.066,.364,.064,.057,-s*.28,-s*.18);
      suit.add('box',gold,s*.129,.306,-.166,.084,.058,.032,0,-s*.28,-s*.16);
    }
    if(type==='mimic') {
      face.add('gem',hem,s*.097,.047,.035,.115,.134,.072,0,0,-.39*s);
      face.add('box',hair,s*.085,-.11,.072,.062,.282,.081,-.31,0,s*.108);
      suit.add('box',coat,s*.172,.233,.114,.119,.609,.054,-.32,0,.16*s);
    }
    if(type==='twitcher') {
      for(let i=0;i<(s===1?4:2);i++) {
        const a=[s*.126,.434,.07], b=[s*(.276+i*.064),.691-i*.11,.131];
        link(suit,i%2?hem:cuff,a,b,.08,'spike');
        suit.add('gem',coat,b[0],b[1],b[2],.045,.108,.039,0,0,s*.43);
      }
      suit.add('box',cuff,s*.076,.333,-.123,.116,.039,.017,0,0,s*.39);
    }
    if(type==='screamer') {
      for (let i=0;i<2;i++) {
        const x=s*(.197+i*.094), y=.574-.132*i;
        const mouth=[x+s*.019,y+.021,-.142];
        link(suit,gold,mouth,[x-s*.069,y-.031,.104],.204-i*.023,'flare');
        link(suit,colorInk,[x+s*.024,y+.024,-.16],mouth,.173-i*.023);
        link(suit,hem,[x+s*.026,y+.026,-.171],mouth,.089);
      }
    }
    if(type==='bellows') {
      const x=.226*s;
      shell.add('oval',seam,x,0,0,.249,.372,.263);
      shell.add('oval',cuff,x+s*.022,.012,-.026,.225,.34,.248);
      for(let i=-1;i<=1;i++) {
        shell.add('ring',coat,x+.012*s,.069*i,0,.246,.026,.264);
        pore.add('gem',eye,x+.077*s,.069*i,-.112,.044,.052,.035);
      }
      shell.add('ring',hem,x,.169,-.022,.112,.049,.121);
      link(suit,seam,[s*.196,.55,.107],[s*.075,.497,-.144],.048);
    }
    if(type==='boss') {
      const armature=bone(chest,'frame'+s,s*.203,.52,.134);
      const bronze=batch(armature), bulbs=batch(armature,true);
      link(bronze,colorInk,[0,0,0],[s*.15,.636,.011],.061);
      link(bronze,gold,[s*.06,.12,0],[s*.227,.551,0],.025);
      for (let i=0;i<3;i++) {
        const x=s*(.065+i*.105), y=.604-i*.235, d=.192-i*.026;
        link(bronze,gold,[s*.039,.123,.016],[x,y,.009],.025);
        bronze.add('bell',gold,x,y,0,d,.214,d,Math.PI/2);
        bronze.add('ring',colorInk,x,y,-.106,d*.87,.043,d*.87,Math.PI/2);
        bronze.trim('bezel',0xf9da91,x,y,-.125,d*.96,d*.96,d*.87);
        bronze.trim('bezel',0x94513e,x,y,-.129,d*.67,d*.67,d*.63);
        bronze.trim('ring',cuff,x,y,.101,d*.49,.042,d*.49,Math.PI/2);
        bronze.trim('ring',gold,x,y,.127,d*.32,.013,d*.32,Math.PI/2);
        // Six brass tie rods interrupt the glowing fabric rather than hiding it.
        for(let j=0;j<6;j++){
          const a=j*Math.PI/3;
          bronze.trim('box',gold,x+Math.sin(a)*d*.355,y+Math.cos(a)*d*.355,-.132,
            .008,d*.147,.013,0,0,-a);
        }
        bulbs.add('ring',i===0?0xffd178:coral,x,y,-.132,d*.499,.018,d*.49,Math.PI/2);
        bronze.add('box',seam,x,y-.129,.022,.071,.259,.027,-.19);
        bronze.add('gem',gold,x,y-.27,.048,.064,.115,.03);
      }
      bronze.finish(); bulbs.finish();
      suit.add('flare',seam,s*.224,.419,0,.185,.216,.204);
      suit.add('ring',gold,s*.224,.492,0,.185,.086,.213);
    }
  }
  if(pods) { shell.finish(); pore.finish(); }
}

function sleeveDetails(type,s,sleeve,lower) {
  const [coat,seam,cuff,hem]=looks[type];
  if(type==='heavy' || type==='boss') {
    sleeve.add('flare',cuff,0,-.066,0,.216,.166,.214);
    sleeve.add('ring',hem,0,-.139,0,.214,.048,.221);
    lower.add('flare',seam,0,-.136,0,.158,.19,.154);
    lower.add('ring',hem,0,-.194,0,.153,.045,.155);
  } else if(type==='crawler') {
    lower.add('box',seam,0,-.14,-.013,.136,.229,.112);
    for(let j=0;j<3;j++)
      lower.add('box',hem,0,-.068-.067*j,-.064,.141,.027,.03);
  } else if(type==='shell') {
    sleeve.add('box',cuff,s*.039,-.079,-.008,.133,.188,.17,.03,0,-s*.21);
    sleeve.add('box',hem,s*.069,-.112,-.014,.094,.041,.185,0,0,-s*.21);
  } else if(type==='sprinter' || type==='twitcher') {
    lower.add('ring',coat,0,-.199,0,.113,.097,.118);
    for(let j=0;j<2;j++)
      lower.add('ring',hem,0,-.183-j*.031,0,.12,.014,.123);
  }
}

// The two survivors keep their super-deformed proportions. The echoes are
// adult-sized shop attendants: 1.82 m from sole to crown, 20.2 cm head,
// excluding the ear ornaments. Every rigid piece is baked into its own joint.
const THIGH = .443, SHIN = .454, HIP_Y = .96, SKULL_Y = .759;
function echoOutfit(kind,type) {
  const boss = kind === 'boss';
  const root = new T.Group();
  root.name = kind;
  const scale = bone(root, 'stature', 0, 0, 0);
  root.userData.variant=type;
  scale.scale.setScalar(looks[type][6]);
  const hips = bone(scale, 'pose', 0, HIP_Y, 0);
  const chest = bone(hips, 'chest', 0, 0, 0);
  const neck = bone(chest, 'neck', 0, .581, 0);
  const head = bone(neck, 'head', 0, SKULL_Y-.581, -.018);
  const ink = 0x211f36, boot = 0x323046, brass = 0xdca46e;
  const skin = boss ? 0xd7d9dd : 0xc4c9cd;
  const [coat,seam,cuff,hem,hair,eye]=looks[type];
  const suit = batch(chest), apron = batch(hips), face = batch(head), light = batch(head,true);
  const pennant = batch(neck);
  // High-waisted uniform, torn front bib and brass staff badge.
  suit.add('flare', seam, 0,.17,0, .313,.35,.244);
  suit.add('oval', coat, 0,.385,0, .36,.385,.25);
  suit.add('oval', coat, 0,.505,0, .412,.14,.231);
  suit.add('oval', ink, 0,.549,0, .253,.082,.231);
  suit.add('flare', coat, 0,.065,0, .334,.217,.24);
  suit.add('ring', ink, 0,.118,0,.287,.06,.221);
  suit.add('box', brass, -.018,.114,-.115,.038,.035,.014);
  suit.add('box', cuff, -.106,.381,-.099,.078,.116,.021,.055,-.28,-.14);
  suit.add('box', skin, -.106,.39,-.112,.056,.05,.01,.055,-.28,-.14);
  suit.add('box', hem, .066,.291,-.115,.034,.35,.023,0,0,.24);
  for (const s of sides) {
    suit.add('box',skin, s*.073,.475,-.112,.055,.176,.024,.02,s*-.18,-s*.54);
    suit.add('box',hem, s*.038,.519,-.135,.077,.038,.036,0,0,s*.27);
  }
  suit.add('gem',brass, 0,.51,-.158,.038,.052,.026);
  // Traces of the same employee uniform survive on each costume. The front
  // fasteners are deliberately off centre to leave the attack cue legible.
  for(let i=0;i<3;i++) {
    suit.trim('stud',brass,.047+.014*i,.356-.061*i,-.124+.007*i,.016,.016,.012);
    suit.trim('box',seam,-.107,.386-.011*i,-.12,.042-.009*i,.004,.005,.055,-.28,-.14);
  }
  suit.trim('ring',brass,-.109,.421,-.115,.013,.007,.013,Math.PI/2);
  suit.trim('box',ink,-.101,.439,-.109,.018,.027,.015,.055,-.28,-.14);
  for(const s of sides){
    suit.trim('box',seam,s*.116,.393,.098,.025,.287,.033,.04,s*.24,s*.231);
    suit.trim('box',cuff,s*.113,.392,.119,.012,.26,.01,.04,s*.24,s*.231);
  }
  if (boss) {
    // High collar on the closed-circuit announcer.
    suit.add('flare', ink,0,.432,.043,.528,.208,.271);
    for (const s of sides) {
      suit.add('box',brass, s*.207,.54,0,.125,.055,.173,0,0,-s*.33);
      suit.add('box',hem, s*.183,.48,-.067,.046,.086,.033,0,0,s*.28);
    }
    for(const s of sides) for(let i=0;i<5;i++) {
      const x=s*(.167+i*.024);
      suit.trim('ring',gold,x,.468-.004*i,.006,.013,.09+.011*i,.013,0,0,s*.08);
      suit.trim('gem',0xffdb98,x,.422-.01*i,.006,.018,.035,.017);
    }
    suit.add('gem',hem,0,.45,-.155,.103,.185,.046);
    suit.add('gem',brass,0,.451,-.171,.061,.104,.038);
  }
  costume(type,chest,head,suit,face,light);
  suit.finish();
  if(type==='crawler') {
    apron.add('oval',seam,0,-.014,.048,.39,.253,.321);
    apron.add('box',cuff,0,.07,.016,.397,.055,.184,.14);
    for(const s of sides) apron.add('box',coat,s*.18,.004,.083,.095,.162,.162);
  } else if(boss) {
    // Long split-front conductor's coat with a contrasting inner lining.
    apron.add('flare',ink,0,-.061,0,.421,.278,.285);
    apron.add('ring',brass,0,.043,0,.362,.043,.286);
    for (const s of sides) {
      apron.add('box',seam,s*.167,-.219,.01,.169,.608,.189,-.28,0,s*.238);
      apron.add('box',cuff,s*.143,-.239,-.097,.141,.601,.054,-.28,0,s*.23);
      apron.add('box',brass,s*.084,-.21,-.128,.018,.611,.031,-.28,0,s*.23);
      apron.add('gem',brass,s*.211,-.46,-.099,.054,.144,.047,0,0,s*.26);
    }
    apron.add('gem',gold,0,-.044,-.178,.093,.178,.033);
  } else {
    apron.add('flare',ink,0,-.05,.002,.386,.249,.275);
    apron.add('pleats',coat,0,-.074,.003,.385,.231,.275);
    apron.add('pleats',seam,0,-.11,.021,.405,.22,.264);
    for (let k=0; k<11; ++k) {
      const u=k*2*Math.PI/11, x=Math.sin(u), z=Math.cos(u);
      const length=type==='mimic'?.067+.031*Math.cos(k*2.63):.125+.05*Math.cos(k*2.63);
      apron.add('box', k%2?coat:cuff, x*.159,-.167-length*.37,.017+z*.11,
        .091,length,.034,-z*.25,u,x*.20);
    }
  }
  apron.finish();
  pennant.add('ring',skin,0,.044,.001,.099,.154,.106);
  pennant.add('ring',seam,0,.023,0,.11,.034,.117);
  pennant.finish();
  // A narrow mask, two tiny lamps in dark sockets, and a torn ear.
  face.add('portrait',skin,0,-.008,-.012,.157,.186,.17);
  face.add('portrait',hair,0,.015,.016,.185,.172,.183);
  face.add('oval',hair,0,.06,-.024,.173,.079,.148);
  face.add('box',ink,0,-.055,-.086,.038,.012,.017,.03,0,.12);
  face.add('gem',skin,0,-.026,-.098,.022,.036,.023);
  for (const s of sides) {
    face.add('oval',ink,s*.035,-.008,-.089,.055,.042,.027,0,-s*.28,s*.08);
    light.add('oval',eye,s*.035,-.01,-.102,.034,.015,.015,0,-s*.27,s*.12);
    light.add('box',0xffecd5,s*.035,-.011,-.109,.011,.021,.007);
    face.add('oval',hair,s*.073,.008,-.005,.046,.169,.131,0,0,s*.05);
    if(!boss) {
      face.add('spike',ink,s*.057,.092,.023,.077,s===1?.105:.071,.066,-.2,0,-s*.36);
      face.add('spike',hem,s*.059,.095,-.002,.045,s===1?.067:.047,.037,-.16,0,-s*.31);
    } else {
      face.add('box',gold,s*.083,-.012,-.048,.038,.102,.087,0,-s*.1,-s*.14);
    }
    face.add('box',seam,s*.051,-.034,-.079,.009,.033,.013,0,-s*.31,s*.18);
    face.trim('box',ink,s*.038,.012,-.093,.051,.006,.011,0,-s*.24,s*.25);
    face.trim('box',seam,s*.046,-.047,-.078,.006,.019,.009,.11,-s*.24,-s*.71);
    face.trim('box',ink,s*.059,-.056,-.067,.005,.02,.009,.11,-s*.24,s*.338);
    face.trim('stud',brass,s*.078,-.044,-.046,.012,.014,.011);
    if(boss) {
      face.trim('ring',brass,s*.097,-.009,-.048,.07,.026,.071,0,0,Math.PI/2);
      face.trim('ring',ink,s*.111,-.009,-.048,.044,.007,.046,0,0,Math.PI/2);
    }
  }
  face.add('oval',hair,-.024,.054,-.085,.047,.092,.049,-.14,-.14,-.64);
  face.add('oval',hair,.043,.051,-.078,.063,.077,.044,-.21,.04,.51);
  if (boss) {
    face.add('box',seam,0,-.058,-.096,.104,.063,.041);
    for(let i=-2;i<=2;i++) face.add('box',gold,i*.017,-.056,-.119,.007,.042,.008);
    face.add('ring',ink,0,.079,.009,.206,.035,.207);
    face.add('ring',brass,0,.092,.01,.21,.018,.211);
    for(let i=-1;i<=1;i++)
      light.add('gem',eye,i*.048,.109,-.074,.025,.037,.023,0,0,-i*.21);
  }
  face.finish(); light.finish().name='lamps';
  const locks = batch(bone(head,'tuft',0,.016,.07));
  if(!boss) for(let i=-2;i<=2;i++) {
    const len=.157+.026*Math.sin(i*2.39);
    locks.add('box',i%2?hair:seam,i*.032,-len*.39,.001-i*i*.009,.047,len,.048,-.09,0,.058*i);
  }
  locks.finish();
  for(const s of sides) {
    const shoulder=bone(chest,'arm'+s,(type==='heavy'?.243:.195)*s,.502,0);
    const elbow=bone(shoulder,'elbow'+s,0,-.316,0);
    const wrist=bone(elbow,'wrist'+s,0,-.279,0);
    const sleeve=batch(shoulder), lower=batch(elbow), hand=batch(wrist);
    sleeve.add('oval',coat,0,-.04,0,.145,.172,.141);
    sleeve.add('ring',s===1?coat:seam,0,-.177,0,.106,.291,.108);
    sleeve.add('ring',hem,0,-.135,0,.113,.031,.119);
    sleeve.add('ring',s===1?ink:skin,0,-.291,0,.104,.069,.105);
    sleeveDetails(type,s,sleeve,lower);
    sleeve.finish();
    lower.add('oval',s===1?seam:skin,0,-.119,0,.095,.313,.096);
    lower.add('ring',s===1?cuff:seam,0,-.221,.001,.082,.094,.086);
    lower.add('ring',hem,0,-.258,0,.086,.024,.089);
    lower.trim('box',ink,s*.042,-.237,0,.009,.042,.034);
    lower.trim('stud',brass,s*.047,-.237,0,.012,.016,.016);
    lower.finish();
    hand.add('oval',skin,0,-.047,0,.082,.139,.056);
    hand.add('box',skin,-s*.039,-.05,0,.025,.064,.026,0,0,s*-.39);
    for(let f=-1;f<=1;f++)
      hand.add('box',skin,f*.022,-.117,-.004,.02,.067-.01*Math.abs(f),.026,.21,0,f*.05);
    hand.finish();
    const leg=bone(hips,'leg'+s,s*.086,0,0);
    const shin=bone(leg,'shin'+s,0,-THIGH,0);
    const ankle=bone(shin,'ankle'+s,0,-SHIN,0);
    const thigh=batch(leg), calf=batch(shin), shoe=batch(ankle);
    thigh.add('oval',boot,0,-.198,0,.163,.526,.166);
    thigh.add('ring',boot,0,-.349,0,.12,.196,.124);
    thigh.add('ring',s===-1?hem:seam,0,-.327,0,.132,.037,.134);
    thigh.finish();
    calf.add('oval',seam,0,-.12,.006,.126,.347,.132);
    calf.add('ring',ink,0,-.284,0,.105,.314,.109);
    calf.add('ring',boot,0,-.304,0,.116,.236,.123);
    calf.add('ring',cuff,0,-.217,0,.119,.034,.13);
    calf.finish();
    shoe.add('box',ink,0,-.026,-.047,.125,.079,.219);
    shoe.add('box',boot,0,.004,-.03,.12,.1,.163);
    shoe.add('box',0x131627,0,-.065,-.047,.132,.026,.225);
    shoe.trim('oval',boot,0,-.01,-.094,.126,.103,.139);
    for(let j=0;j<3;j++) {
      shoe.trim('box',seam,0,.042-j*.007,-.061-j*.021,.082,.009,.011,.31,0,(j%2?-.07:.07));
    }
    shoe.finish();
  }
  return root;
}

function hitRig(root) {
  const anchors=[], volumes=[];
  function bind(joint, x,y,z, r, zone='body') {
    anchors.push({ joint, off:new T.Vector3(x,y,z), r });
    volumes.push({ center:new T.Vector3(), radius:r, zone });
  }
  function getHitVolumes() {
    root.updateWorldMatrix(true,true);
    for (let i=0;i<anchors.length;i++) {
      const { joint,off,r }=anchors[i], hit=volumes[i];
      hit.center.copy(off).applyMatrix4(joint.matrixWorld);
      hit.radius=r*joint.matrixWorld.getMaxScaleOnAxis();
    }
    return volumes;
  }
  return {bind,getHitVolumes};
}

function makeParasite() {
  if(!templates.has('parasite')) {
    const base=new T.Group();
    base.name='parasite';
    const pose=bone(base,'pose',0,.44,0), head=bone(pose,'head',0,0,-.108);
    const body=batch(pose), lights=batch(head,true);
    body.add('gem',0xb73270,0,0,.085,.25,.245,.338,.08);
    body.add('oval',0x6f234f,0,0,-.087,.235,.237,.228);
    for(const s of sides) {
      body.add('gem',0xff8795,s*.096,.011,-.076,.069,.196,.164,.15,0,s*.58);
      body.add('gem',0x98386e,s*.046,.03,.227,.087,.142,.221,-.26,-s*.28);
      for(let i=0;i<3;i++) {
        body.trim('oval',i%2?0x7e2550:0xbb4877,s*(.071-i*.013),.032,.051+i*.06,
          .092-.008*i,.143-.013*i,.109,-.265,-s*.16,-s*.19);
      }
    }
    lights.add('gem',0xff417f,0,.012,-.063,.182,.185,.132);
    lights.add('gem',0xffefba,0,.012,-.122,.056,.116,.053);
    const silk=ribbons(); silk.name='tendrils'; pose.add(silk);
    body.finish(); lights.finish();
    templates.set('parasite',base);
  }
  const root=templates.get('parasite').clone(true);
  root.userData.variant='parasite';
  const pose=root.getObjectByName('pose'), head=root.getObjectByName('head');
  const tendrils=root.getObjectByName('tendrils');
  const {bind,getHitVolumes}=hitRig(root);
  bind(head,0,0,0,.116,'head');
  bind(pose,0,0,.119,.109);
  let t=Math.random()*7, leap=0, fall=0;
  function animate(dt,{moving=false,attacking=false,telegraph=0,dead=false}={}) {
    const d=T.MathUtils.clamp(Number(dt)||0,0,.12);
    t+=d;
    const cue=T.MathUtils.clamp(Number(telegraph)||0,0,1);
    const crouch=Math.sin(Math.PI*cue);
    leap=T.MathUtils.damp(leap,attacking&&cue>.61&&!dead?1:0,attacking?15:8,d);
    fall=dead?Math.min(1,fall+d*3.7):0;
    pose.position.set((moving?.082:.023)*Math.sin(7*t),.44+.057*Math.sin(t*8)
      -.211*crouch+.482*leap-.318*fall,-.223*leap);
    pose.rotation.set(.092*Math.cos(t*6)-.39*leap,0,.134*Math.sin(9*t)+fall*1.37);
    tendrils.rotation.set(.14*Math.sin(7.39*t),0,.1*Math.sin(11*t));
    tendrils.scale.set(1-.37*crouch+.31*leap, .64+.28*Math.sin(11*t)+.65*cue, 1);
  }
  animate(0);
  return {root,animate,setDetail:detailSelector(root),getHitVolumes,headAnchor:head,variant:'parasite'};
}

// Keep the same thigh, shin, upper-arm and forearm lengths on the floor.
// A low pose needs the wrists to pull the torso, not a scaled standing mesh.
function crawl(hips,chest,neck,head,limbs,stride,gait,swing) {
  const sway=Math.sin(stride)*gait;
  hips.position.set(-sway*.056,.263+.012*Math.sin(stride*2),.123);
  chest.rotation.set(-1.28+.038*sway+.182*swing,.081*sway,.067*sway);
  neck.rotation.set(.596+.063*Math.sin(stride*2),-.066*sway,0);
  head.rotation.set(.61,.143*sway,-.187+.089*Math.cos(stride));
  for(const {s,leg,shin,ankle,arm,elbow,wrist} of limbs) {
    const step=s*sway, lift=Math.max(0,s*Math.cos(stride))*gait;
    const kneeY=.084+.029*lift;
    const angle=-Math.acos((hips.position.y-kneeY)/THIGH);
    leg.rotation.set(angle,.14*s,s*(.11+.08*step));
    shin.rotation.set(-Math.PI*.5-angle-(.096-kneeY)/SHIN,.119*step,0);
    ankle.quaternion.copy(leg.quaternion).multiply(shin.quaternion).invert();
    const down=hips.position.y+.502*Math.cos(chest.rotation.x)-.084-.082*lift;
    const forward=.164+.183*step+.161*swing;
    const length=Math.hypot(down,forward);
    const upper=.316, lower=.379; // forearm plus extended palm
    const a=Math.atan2(forward,down)-Math.acos(T.MathUtils.clamp(
      (upper*upper+length*length-lower*lower)/(2*upper*length),-1,1));
    const b=Math.acos(T.MathUtils.clamp(
      (length*length-upper*upper-lower*lower)/(2*upper*lower),-1,1));
    arm.rotation.set(a-chest.rotation.x,-.117*s,.254*s);
    elbow.rotation.set(b,.108*s,-.152*s);
    wrist.rotation.set(-.211,0,-.123*s);
  }
}

function makeEcho(kind,type) {
  const key='echo/'+type;
  if (!templates.has(key)) templates.set(key,echoOutfit(kind,type));
  const root=templates.get(key).clone(true), part=n=>root.getObjectByName(n);
  const boss=kind==='boss', hips=part('pose');
  const warning=part('warning'), guard=part('guard'), spray=part('burst');
  const eyes=part('lamps'), scarf=part('scarf'), pods=part('pods');
  const chest=part('chest'), neck=part('neck'), head=part('head'), tuft=part('tuft');
  const limbs=sides.map(s=>({
    s, leg:part('leg'+s), shin:part('shin'+s), ankle:part('ankle'+s),
    arm:part('arm'+s), elbow:part('elbow'+s), wrist:part('wrist'+s),
    frame:part('frame'+s)
  }));

  // Body samples follow the skeleton instead of assuming a vertical capsule.
  // The head is its own moving sphere, not the ears, crown or hanging hair.
  const {bind,getHitVolumes}=hitRig(root);
  bind(head,0,0,0,.096,'head');
  bind(neck,0,.019,0,.055);
  bind(chest,0,.485,0,.127);
  bind(chest,0,.343,0,.143);
  bind(chest,0,.212,0,.125);
  bind(hips,0,.061,0,.137);
  bind(hips,0,-.065,0,.142);
  for (const {s,leg,shin,ankle,arm,elbow,wrist} of limbs) {
    bind(chest,s*.116,.495,0,.084);
    if(type==='heavy') {
      bind(chest,.15*s,.272,.123,.145);
      bind(chest,.134*s,.307,.227,.124);
      bind(arm,0,-.067,0,.103);
    }
    if(pods) bind(pods,.24*s,0,0,.117);
    bind(arm,0,-.049,0,.073);
    for(const y of [-.149,-.241,-.31]) bind(arm,0,y,0,.056);
    for(const y of [-.07,-.155,-.237]) bind(elbow,0,y,0,.049);
    bind(wrist,0,-.045,0,.05);
    bind(wrist,0,-.112,0,.034);
    for(const y of [-.109,-.239,-.358,-.435]) bind(leg,0,y,0,y<-.3?.065:.078);
    for(const y of [-.083,-.19,-.299,-.393]) bind(shin,0,y,0,.064);
    bind(ankle,0,-.015,-.021,.065);
    bind(ankle,0,-.028,-.108,.059);
  }
  // Off-beat weight transfer: one long forward step, one dragging foot,
  // then the neck catches up. No randomness inside a frame or in hit tests.
  let clock=Math.random()*9, stride=clock, gait=0, swing=0, fall=0;
  const limp=Math.random()>.5?1:-1;
  const cadence=looks[type][7]+.32*Math.random();
  let conceal=0, opened=0;
  const {sin,cos,acos,atan2,hypot,max,min}=Math;
  const bounded=t=>T.MathUtils.clamp(t,-1,1);
  function animate(dt, {moving=false,attacking=false,dead=false,hidden=false,
    guarded=true,phase=1,telegraph=0,burst=0}={}) {
    const d=min(.12,max(0,Number(dt)||0));
    clock+=d;
    gait=T.MathUtils.damp(gait,moving&&!dead?1:0,12,d);
    swing=T.MathUtils.damp(swing,attacking&&!dead?1:0,attacking?7:12,d);
    fall=dead?min(1,fall+1.91*d):0;
    const drop=fall*fall*(3-2*fall);
    const cue=dead?0:T.MathUtils.clamp(Number(telegraph)||0,0,1);
    const blooming=dead?T.MathUtils.clamp(Number(burst)||0,0,1):0;
    const sleeper=type==='mimic', skulk=type==='stalker';
    // First update must already show the right pose before a surprise reveal.
    if(!dead) conceal=hidden?1:T.MathUtils.damp(conceal,0,8.5,d);
    opened=T.MathUtils.damp(opened,boss&&phase>=2?1:0,6,d);
    warning.visible=cue>.001;
    warning.scale.setScalar(.68+cue*1.32);
    const low=type==='crawler';
    warning.position.z=low?.175:(boss?-.252:-.178-.033*cue);
    if(guard) guard.visible=guarded;
    if(spray) {
      spray.visible=blooming>.001;
      spray.scale.setScalar(.001+(1.14+.092*sin(20*clock))*Math.sqrt(blooming));
      spray.position.set(0,.48,(low?.161:-.172)*drop);
      spray.rotation.set((low?1:-1)*drop*1.41,0,.19*sin(13*clock));
    }
    if(sleeper) eyes.visible=conceal<.92;
    const jolt=type==='twitcher'?Math.tanh(4.2*sin(clock*7.69+.49*sin(5*clock))):0;
    const hurry=type==='sprinter'?gait:0;
    const hunch=skulk?.11+conceal*.21:0;
    const doze=sleeper?conceal:0;
    stride+=d*cadence*(1+.245*opened)*(.23+.77*gait)*(1+.19*sin(stride+limp*.51)+.08*sin(clock*3.91));
    const lilt=sin(stride-.42)*gait, offset=sin(2*stride+.8)*gait;
    const snap=Math.pow(max(0,sin(clock*2.39+.8)),12);
    const sway=.112*lilt+.037*offset+.029*sin(clock*2.78)+.152*jolt;
    const dip=.013+.018*(1-cos(stride*2-.45))*gait+.011*snap+.028*swing+hunch+.657*doze;
    hips.position.set(.031*lilt,HIP_Y-dip,0);
    hips.rotation.set(0,0,drop*.09*limp);
    chest.rotation.set(-.18-.095*snap-.06*offset-.23*swing-.253*hurry,
      .112*lilt+.092*sin(clock*2.1)-.12*swing,limp*.083+sway);
    neck.rotation.set(-.138+.065*sin(stride*2-.33)-.137*snap,
      -.093*lilt,-limp*.14+.17*sin(stride-.97)*gait);
    head.rotation.set(.155+.095*sin(clock*2.33)+.17*swing,.083*sin(clock*1.79)-.1*lilt,
      -.201*limp-.19*snap+.053*cos(2*stride)+.164*jolt);
    tuft.rotation.set(-.14-.18*offset+.08*sin(clock*4.1),0,-.21*lilt);
    for(const {s,leg,shin,ankle,arm,elbow,wrist} of limbs) {
      const trailing=s===limp;
      const step=stride+(s>0?0:Math.PI);
      const forward=((trailing?.128:.195)+.103*hurry)*sin(step)*gait-(trailing?.051:-.01)+doze*(.618+s*.077);
      const lift=max(0,cos(step))**2*gait*((trailing?.026:.083)+.063*hurry);
      const down=HIP_Y-dip-.083-lift;
      const reach=min(THIGH+SHIN-.001, hypot(down,forward));
      // Inverse kinematics keeps a planted heel while the torso pitches.
      const a=atan2(forward,down)+acos(bounded((THIGH*THIGH+reach*reach-SHIN*SHIN)/(2*THIGH*reach)));
      const b=-acos(bounded((reach*reach-THIGH*THIGH-SHIN*SHIN)/(2*THIGH*SHIN)));
      leg.rotation.set(a,.064*s,s*(trailing?.048:.075));
      shin.rotation.x=b;
      ankle.rotation.set(-a-b-(trailing?.096:.041)*lift*10,.07*s,0);
      const reachOut=trailing?1.31:.84;
      arm.rotation.set(reachOut+.21*sin(step+.7)*gait+.11*sin(clock*2.1+s)
        +swing*(trailing?.59:1.04)-.28*snap,-s*.12,
        s*(.195+.085*cos(step)*gait+.06*sin(clock*3.04)));
      elbow.rotation.set((trailing?.31:.48)+.123*sin(clock*3.28+s)-.26*swing,
        -.09*s, s*(trailing?.11:.26));
      wrist.rotation.set(-.754+.185*sin(clock*3.13+s)+.43*swing,0,-s*.13);
    }
    if(scarf) scarf.rotation.set(.23+.25*offset+.11*sin(6*clock),.3*lilt,0);
    if(low) crawl(hips,chest,neck,head,limbs,stride,gait,swing);
    if(type==='heavy') {
      chest.rotation.x-=.113-.264*cue;
      head.rotation.x+=.143;
    }
    if(type==='screamer') {
      chest.rotation.x+=.256*cue;
      head.rotation.x+=.359*cue;
    }
    if(type==='bellows') chest.rotation.x+=.134*cue;
    if(skulk) {
      chest.rotation.x-=hunch*.79;
      chest.rotation.z+=.157*limp;
      head.rotation.x+=hunch;
    }
    if(doze>.001) {
      chest.rotation.set(-.586*doze+chest.rotation.x*(1-doze),-.06*doze,.112*doze);
      head.rotation.x-=.666*doze;
    }
    if(boss) {
      chest.rotation.x+=.153-.148*opened+.131*cue;
      head.rotation.x-=.059;
      head.rotation.z*=.42;
    }
    if(pods) pods.scale.setScalar(1+.035*sin(clock*4.71)+.204*cue);
    for (const {s,arm,elbow,wrist,frame} of limbs) {
      if(frame) {
        // Closed banks of speakers swing up into a second-stage crown.
        frame.rotation.set(.097*sin(clock*1.54+s)-.16*cue,
          -s*(.08+.17*cue), -s*(2.25-2.02*opened-.24*cue+.052*sin(clock*3)));
        arm.rotation.z+=s*(.249+.264*opened+.554*cue);
        arm.rotation.x-=.42-.268*cue;
        elbow.rotation.x+=.29+.33*cue;
      }
      if(type==='heavy') {
        arm.rotation.x-=.613-1.21*cue;
        arm.rotation.z+=s*(.205+.151*cue);
        elbow.rotation.x+=.33*cue;
      }
      if(type==='screamer') {
        arm.rotation.z+=s*(.283+.516*cue);
        elbow.rotation.x+=.712*cue;
      }
      if(skulk) {
        arm.rotation.x+=s*.34;
        elbow.rotation.x+=s*.21;
      }
      if(hurry>0) {
        arm.rotation.x+=(.495*s*lilt-.817)*hurry*(1-swing);
        elbow.rotation.x+=.58*hurry;
        wrist.rotation.x+=.298*hurry;
      }
      if(jolt) {
        arm.rotation.z+=s*.244+.139*jolt;
        arm.rotation.x+=.282*jolt*s;
      }
      if(doze>.001) {
        const awake=1-doze;
        arm.rotation.set(.967*doze+arm.rotation.x*awake,arm.rotation.y*awake,
          arm.rotation.z*awake+s*.21*doze);
        elbow.rotation.set(.208*doze+elbow.rotation.x*awake,elbow.rotation.y*awake,
          elbow.rotation.z*awake-s*.044*doze);
        wrist.rotation.x=wrist.rotation.x*awake-.148*doze;
      }
    }
    // Turn the shoulders face-up. No submerged host: the magenta ribbons
    // should be visible for the entire hatch warning, including after a fall.
    if(drop>0&&low) {
      // A prone crawler sags in place instead of tumbling through the floor.
      const stay=1-drop;
      hips.rotation.z=0;
      hips.position.y=hips.position.y*stay+.162*drop;
      chest.rotation.x=chest.rotation.x*stay-1.526*drop;
      neck.rotation.x*=stay;
      for(const {s,leg,shin,ankle,arm,elbow,wrist} of limbs) {
        leg.rotation.x=leg.rotation.x*stay-1.405*drop;
        shin.rotation.x=shin.rotation.x*stay-.164*drop;
        ankle.quaternion.copy(leg.quaternion).multiply(shin.quaternion).invert();
        arm.rotation.set(arm.rotation.x*stay+2.98*drop,0,-s*.14);
        elbow.rotation.set(elbow.rotation.x*stay+.142*drop,0,s*.29);
        wrist.rotation.x*=stay;
      }
    } else if(drop>0) {
      const stay=1-drop;
      hips.rotation.x=1.515*drop;
      hips.position.y=hips.position.y*stay+.16*drop;
      chest.rotation.x*=stay;
      chest.rotation.z*=stay;
      neck.rotation.x*=stay;
      for(const {s,leg,shin,ankle,arm,elbow,wrist} of limbs) {
        leg.rotation.x*=stay;
        shin.rotation.x*=stay;
        ankle.rotation.x*=stay;
        arm.rotation.x=arm.rotation.x*stay+.13*drop;
        arm.rotation.z=arm.rotation.z*stay+s*.68*drop;
        elbow.rotation.x=elbow.rotation.x*stay+.09*drop;
        wrist.rotation.x*=stay;
      }
    }
  }
  animate(0);
  return {root,animate,setDetail:detailSelector(root),getHitVolumes,headAnchor:head,variant:type};
}

export function makeActor(kind = 'phoebe',options={}) {
  if(kind==='parasite') return makeParasite();
  if(kind==='boss') return makeEcho('boss','boss');
  if(kind==='zombie') {
    const v=typeof options==='string'?options:options?.variant;
    return makeEcho(kind,ZOMBIE_TYPES.includes(v)?v:'lurcher');
  }
  if (!templates.has(kind)) templates.set(kind, outfit(kind));
  const root = templates.get(kind).clone(true);
  const player = kind === 'phoebe';
  const part = name => root.getObjectByName(name);
  const body = part('pose'), chest = part('chest'), head = part('head');
  const eyes = part('eyes'), tuft = part('tuft');
  const limbs = sides.map(s => ({
    s, arm: part('arm' + s), wrist: part('wrist' + s), leg: part('leg' + s)
  }));
  let clock = Math.random() * 5, stride = clock, gait = 0, aim = 0, attack = 0, fall = 0;
  const prop = player ? attachWeapon(part('wrist1')) : null;
  const height = body.scale.y;
  function animate(dt, { moving = false, aiming = false, attacking = false, dead = false, reloading = false, aimPitch = 0, aimYaw = 0 } = {}) {
    const delta = Math.min(.12, Math.max(0, Number(dt) || 0));
    clock += delta;
    prop?.update(delta, attacking, reloading);
    gait = T.MathUtils.damp(gait, moving && !dead ? 1 : 0, 13, delta);
    aim = T.MathUtils.damp(aim, aiming && !dead ? 1 : 0, 16, delta);
    attack = attacking && !dead ? 1 : Math.max(0, attack - delta * 4.6);
    fall = dead ? Math.min(1, fall + delta * 1.7) : 0;
    stride += delta * 10.7 * (.38 + .62 * gait);
    const swing = Math.sin(stride) * gait, breathing = Math.sin(clock * 3.2);
    const tilt = fall * fall * (3 - 2 * fall);
    body.rotation.x = tilt * 1.487;
    body.position.y = height * (tilt * .196 + (1 - tilt) *
      (.008 + .006 * breathing + Math.abs(swing) * (.039)));
    chest.rotation.x = -.057 * gait - .07 * aim;
    chest.rotation.z = swing * (.048);
    chest.rotation.y = -.083 * swing + (player ? -.16 * aim : 0);
    head.rotation.z = .019 * breathing;
    head.rotation.x = -.025 * breathing + .03 * aim;
    head.rotation.y = .062 * swing + .12 * aim;
    tuft.rotation.x = -.13 * gait + .054 * breathing;
    tuft.rotation.z = -.095 * swing;
    eyes.scale.y = clock % 3.95 < .119 ? .092 : 1;
    for (const {s, leg, arm, wrist} of limbs) {
      const beat = swing * s;
      leg.rotation.x = beat * .555;
      leg.rotation.z = 0;
      if (player) {
        const raised = Math.max(aim, attack * .72);
        arm.rotation.x = (s > 0 ? .49 : .02) - .41 * beat * (1 - raised)
          + (s > 0 ? .99 : 1.025) * raised + .075 * attack;
        arm.rotation.z = s * (.144 - .20 * raised);
        wrist.rotation.x = s > 0 ? .67 - .52 * raised : .16 + .49 * raised;
        wrist.rotation.z = s === -1 ? .24 * raised : 0;
        if (s===1) {
          // Raise the elbow, then counter-rotate the wrist. The arm lifts the
          // lantern into frame; only the small pitch/yaw correction steers it.
          const pitch=T.MathUtils.clamp(aimPitch,-.45,.4);
          const yaw=T.MathUtils.clamp(aimYaw,-.2,.2);
          arm.position.set(.218+.033*aim,.342+.084*aim,-.003);
          arm.rotation.x+=(.39+.215*pitch)*aim;
          arm.rotation.z+=.135*aim;
          wrist.rotation.x+=(-.39+.45*pitch)*aim;
          wrist.rotation.z-=(.208+yaw)*aim;
        }
      } else {
        arm.rotation.x = -.39 * beat + .16 + (s === 1 ? .38 + .084 * breathing : 0);
        arm.rotation.z = s * .164;
        wrist.rotation.x = s === 1 ? .81 : .23;
      }
    }
  }
  animate(0);
  const setDetail=detailSelector(root);
  return prop ? {root, animate, setDetail, equip: prop.equip, getFlashPosition: prop.getFlashPosition} : {root, animate, setDetail};
}
