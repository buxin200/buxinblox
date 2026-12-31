// Original supplied model. 1 unit = 50 mm. +Z is forward, +Y is up.
import { sensorBuilder, Kit } from "../sensor-kit.js";

export function createModel(T) {
  const k=Kit.make(T,'Soil moisture v1.2',['GND','VCC','AOUT'],{origin:[0,30,0]});
k.box(23,78,1.6,0x17191c,0,53,0);k.box(16.2,16.2,1.6,0x17191c,0,14,0).rotation.z=Math.PI/4;k.box(19,.8,.4,0xeeeeee,0,68,1);k.box(5,4,1.2,0x333333,-4,78,1.3);k.box(4,3,1.2,0x333333,5,75,1.3);k.box(10,7,6,0xf2f2ee,0,89,3);k.label('SOIL v1.2',20,0,83,1);k.label('GND VCC AOUT',20,0,72,1);const model = k.done(k.header(94,3));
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
