// Shared helpers for detailed sensor models. 1 unit = 50 mm. +Z is forward.
import { addReflections } from "./component-light.js";
import { sensorModels } from "./model-registry.js";
import { mergeStill } from "./merge-meshes.js";

export const SENSOR_IDS = ["tcrt5000", "ir-obstacle", "rplidar-a1", "esp32-cam", "rcwl-0516",
  "ldr", "dht11", "hc-sr501", "soil-moisture", "rain-sensor", "mq2-gas", "sound-sensor", "flame-sensor", "ttp223-touch", "mpu6050"];

export const Kit = {
make(T,name,pinNames,o){const g=new T.Group(),body=new T.Group(),so=new T.Object3D(),junk=[],m=v=>v/50;g.add(body,so);g.userData.sensor=true;g.name=name;so.position.set(...o.origin.map(m));
const mats=new Map(),mat=c=>{if(mats.has(c))return mats.get(c);const x=new T.MeshStandardMaterial({color:c,roughness:.45,metalness:c===0xc4c8cc||c===0xd4af37?.8:.1});junk.push(x);mats.set(c,x);return x};
const add=(geo,c,x,y,z,p=body)=>{const n=new T.Mesh(geo,mat(c));junk.push(geo);n.position.set(m(x),m(y),m(z));p.add(n);return n};
const box=(w,h,d,c,x,y,z,p)=>add(new T.BoxGeometry(m(w),m(h),m(d)),c,x,y,z,p),cyl=(r,h,c,x,y,z,p)=>add(new T.CylinderGeometry(m(r),m(r),m(h),32),c,x,y,z,p);
const label=(t,w,x,y,z,flat)=>{if(typeof document==='undefined')return;const c=document.createElement('canvas');c.width=512;c.height=64;const q=c.getContext('2d');q.fillStyle='#fff';q.font='bold 44px sans-serif';q.textAlign='center';q.fillText(t,256,48,500);
const tx=new T.CanvasTexture(c),geo=new T.PlaneGeometry(m(w),m(w/8)),mt=new T.MeshBasicMaterial({map:tx,transparent:true}),n=new T.Mesh(geo,mt);junk.push(tx,geo,mt);n.position.set(m(x),m(y),m(z));if(flat)n.rotation.x=-Math.PI/2;body.add(n)};
const header=(y,z)=>pinNames.map((name,i)=>{const x=(i-(pinNames.length-1)/2)*2.54;box(2.4,2.5,2.4,0x151515,x,y,z);box(.64,.64,7,0xd4af37,x,y,z-4);return{name,position:new T.Vector3(m(x),m(y),m(z-7))}});
const outline=new T.BoxHelper(body,0xffc83d);outline.visible=false;
return{T,m,box,cyl,add,label,header,body,done:(pins,extra)=>Object.assign({object:g,pins,controls:{outline,setSelected(v){outline.update();outline.visible=v}},mount:{sensorOrigin:so},
dispose(){[g,outline].forEach(n=>n.parent&&n.parent.remove(n));junk.concat(outline.geometry,outline.material).forEach(x=>x.dispose())}},extra)}}
};

// Sensors have no moving pieces, so their body can be joined once it is complete.
export function joinSensor(T, model) {
  const joined = mergeStill(T, model.object, model.object.children);
  const dispose = model.dispose;
  model.dispose = () => { joined.forEach((g) => g.dispose()); dispose(); };
}

export function sensorBuilder(createModel) {
  return function build({ T }, instance, robot, host) {
    T = T || window.THREE;
    const model = createModel(T);
    addReflections(T, model.object);
    joinSensor(T, model);
    const wrapper = new T.Group();
    wrapper.name = model.object.name;
    model.object.scale.setScalar(5); // 50 mm units to centimetres
    wrapper.add(model.object);
    const mount = instance?.mountPoint;
    const p = mount?.position || [0, 0, 0];
    wrapper.position.set(...p);
    wrapper.rotation.y = { back: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 }[mount?.facing] || 0;
    (host?.root || robot?.root).add(wrapper);
    sensorModels.set(model.object, model);
    return { sensor: model };
  };
}
