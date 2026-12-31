// Original supplied model. 1 unit = 50 mm. +Z is forward, +Y is up.
import { sensorBuilder, Kit } from "../sensor-kit.js";

export function createModel(T) {
  const k=Kit.make(T,'MQ-2',['VCC','GND','DO','AO'],{origin:[0,22,6]});
k.box(22,1.6,32,0x1557a6,0,3,0);k.cyl(10,5,0x3a3f45,0,6,6);k.cyl(9,12,0xc4c8cc,0,14,6);k.cyl(7.5,.6,0x777777,0,20.3,6);for(let i=-2;i<=2;i++){k.box(12,.2,.4,0x333333,0,20.7,6+i*2.6);k.box(.4,.2,12,0x333333,i*2.6,20.7,6)}k.box(7,5,7,0x2255cc,0,6.3,-9);k.label('MQ-2',9,0,3.9,-2.5,true);k.label('VCC GND DO AO',18,0,3.9,-14,true);const model = k.done(k.header(5,-17));
  // Rest the complete model on its mounting surface.
  const body = model.object.children[0];
  model.object.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(body);
  body.position.y -= bounds.min.y;
  model.mount.sensorOrigin.position.add(body.position);
  for (const pin of model.pins) pin.position.add(body.position);
  model.controls.outline.update();
  return model;
}

export const build = sensorBuilder(createModel);
