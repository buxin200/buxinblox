// Original supplied model. 1 unit = 50 mm. +Z is forward, +Y is up.
import { sensorBuilder, Kit } from "../sensor-kit.js";

export function createModel(T) {
  const k=Kit.make(T,'Rain sensor',['VCC','GND','DO','AO'],{origin:[-36,3,0]});
k.box(40,1.6,54,0x14663a,-36,1,0);for(let i=0;i<10;i++)k.box(1.8,.3,46,0xc4c8cc,-51+i*3.4,2,i%2?2:-2);[-25,25].forEach(z=>k.box(34,.3,2,0xc4c8cc,-36,2,z));
k.box(14,1.6,32,0x1557a6,0,3,0);k.box(7,5,7,0x2255cc,0,6.3,2);k.cyl(1.8,.6,0xc4c8cc,0,9,2);k.box(2,1,18,0xaa3322,-12,2,8);k.label('VCC GND DO AO',13,0,3.9,-11,true);const model = k.done(k.header(5,-17));
  // Rest the complete model on its mounting surface.
  const body = model.object.children[0];
  model.object.children[0].position.x = 24.5 / 50;
  model.object.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(body);
  body.position.y -= bounds.min.y;
  model.mount.sensorOrigin.position.add(body.position);
  for (const pin of model.pins) pin.position.add(body.position);
  model.controls.outline.update();
  return model;
}

export const build = sensorBuilder(createModel);
