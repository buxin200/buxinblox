// Original supplied model. 1 unit = 50 mm. +Z is forward, +Y is up.
import { sensorBuilder, Kit } from "../sensor-kit.js";

export function createModel(T) {
  const k=Kit.make(T,'LDR module',['VCC','GND','DO','AO'],{origin:[0,8,13]});
k.box(14,1.6,32,0x1557a6,0,3,0);k.cyl(2.6,2,0xd9b38c,0,7,13);[-1,0,1].forEach(i=>k.box(3.6,.2,.5,0xaa3322,0,8.1,13+i*1.3));k.box(7,5,7,0x2255cc,0,6.3,0);k.cyl(1.8,.6,0xc4c8cc,0,9,0);k.box(5,1.6,4,0x151515,0,4.6,-8);k.label('LDR  VCC GND DO AO',13,0,3.9,-12,true);const model = k.done(k.header(5,-17));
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
