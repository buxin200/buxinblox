// Original supplied model. 1 unit = 50 mm. +Z is forward, +Y is up.
import { sensorBuilder, Kit } from "../sensor-kit.js";

export function createModel(T) {
  const k=Kit.make(T,'HC-SR501',['VCC','OUT','GND'],{origin:[0,12,13]});
k.box(32,24,1.6,0x14663a,0,12,0);k.box(23,23,4,0xf2f2ee,0,12,3);const d=k.cyl(1,1,0xf2f2ee,0,12,5);d.geometry.dispose();d.geometry=new T.SphereGeometry(k.m(11.5),32,16,0,6.3,0,Math.PI/2);d.scale.set(1,1,1);d.rotation.x=Math.PI/2;
[-8,8].forEach(x=>k.box(6,6,5,0xd9822b,x,4,-3.5));k.label('HC-SR501',14,0,23,1);k.label('VCC OUT GND',14,0,1.5,1);const model = k.done(k.header(1,-3));
  // Rest the complete model on its mounting surface.
  const body = model.object.children[0];
  model.object.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(body);
  body.position.y -= bounds.min.y;
  model.mount.sensorOrigin.position.add(body.position);
  for (const pin of model.pins) pin.position.add(body.position);
  model.controls.outline.update();
  // The dome replaces the initial cylinder, so dispose of the new geometry too.
  const dome = body.children.find((o) => o.geometry?.type === "SphereGeometry");
  const dispose = model.dispose;
  model.dispose = () => { dispose(); dome?.geometry.dispose(); };
  return model;
}

export const build = sensorBuilder(createModel);
