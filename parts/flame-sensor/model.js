// Original supplied model. 1 unit = 50 mm. +Z is forward, +Y is up.
import { sensorBuilder, Kit } from "../sensor-kit.js";

export function createModel(T) {
  const k=Kit.make(T,'Flame sensor',['VCC','GND','DO','AO'],{origin:[0,6,22]});
k.box(14,1.6,32,0x1557a6,0,3,0);k.cyl(2.5,8,0x0a0a0a,0,6,17).rotation.x=Math.PI/2;k.box(7,5,7,0x2255cc,0,6.3,0);k.cyl(1.8,.6,0xc4c8cc,0,9,0);k.label('FLAME',9,0,3.9,7,true);k.label('VCC GND DO AO',13,0,3.9,-11,true);const model = k.done(k.header(5,-17));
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
