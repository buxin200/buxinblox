// Original supplied model. 1 unit = 50 mm. +Z is forward, +Y is up.
import { sensorBuilder, Kit } from "../sensor-kit.js";

export function createModel(T) {
  const k=Kit.make(T,'DHT11 module',['VCC','DATA','GND'],{origin:[0,8,5]});
k.box(13,1.6,28,0x17191c,0,3,0);k.box(12,5.5,15.5,0x2b7fd4,0,6.6,5);for(let i=-2;i<=2;i++)for(let j=-1;j<=1;j++)k.box(1.4,.2,1.8,0x0d2d50,j*3,9.4,5+i*2.6);k.box(3,1,1.6,0x151515,3,4.3,-7);k.label('DHT11 VCC DATA GND',12,0,3.9,-10,true);const model = k.done(k.header(5,-15));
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
