// Original supplied model. 1 unit = 50 mm. +Z is forward, +Y is up.
import { sensorBuilder, Kit } from "../sensor-kit.js";

export function createModel(T) {
  const k=Kit.make(T,'MPU6050 GY-521',['VCC','GND','SCL','SDA','XDA','XCL','AD0','INT'],{origin:[0,3,0]});
k.box(21,1.6,16,0x1557a6,0,2,0);k.box(4,.9,4,0x151515,0,3.3,1);[-8.5,8.5].forEach(x=>k.cyl(1.5,.3,0xc4c8cc,x,3,5.5));k.box(8,.2,.6,0xffffff,5,3,1);k.box(.6,.2,6,0xffffff,1.5,3,4);k.label('X',2.5,9.5,3.2,1,true);k.label('Y',2.5,1.5,3.2,7,true);k.label('GY-521',9,-5.5,3.2,1,true);k.label('VCC GND SCL SDA XDA XCL AD0 INT',20,0,3.2,-3.5,true);const model = k.done(k.header(3,-6));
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
