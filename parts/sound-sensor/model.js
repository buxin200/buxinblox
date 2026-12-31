// Original supplied model. 1 unit = 50 mm. +Z is forward, +Y is up.
import { sensorBuilder, Kit } from "../sensor-kit.js";

export function createModel(T) {
  const k=Kit.make(T,'Sound sensor',['AO','G','+','DO'],{origin:[0,8,21]});
k.box(16,1.6,36,0xaa2222,0,3,0);k.cyl(4.85,6.7,0xc4c8cc,0,8.6,18).rotation.x=Math.PI/2;k.cyl(3.5,.4,0x151515,0,8.6,21.5).rotation.x=Math.PI/2;k.box(7,5,7,0x2255cc,0,6.3,0);k.cyl(1.8,.6,0xc4c8cc,0,9,0);k.label('AO  G  +  DO',14,0,3.9,-11,true);const model = k.done(k.header(5,-17));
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
