// Original supplied model. 1 unit = 50 mm. +Z is forward, +Y is up.
import { sensorBuilder, Kit } from "../sensor-kit.js";

export function createModel(T) {
  const k=Kit.make(T,'TTP223 touch',['SIG','VCC','GND'],{origin:[0,3,2]});
k.box(11,1.6,15,0xbb2222,0,2,0);k.cyl(4,.2,0xd4af37,0,2.9,2.5);k.box(3,1,3,0x151515,0,3.4,-3);k.label('TOUCH',8,0,3.1,2.5,true);k.label('SIG VCC GND',10,0,3,-1,true);const model = k.done(k.header(3,-7));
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
