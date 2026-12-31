// 1 unit = 50 mm. +Z is forward, +Y is up.
import { Kit, sensorBuilder } from "../sensor-kit.js";

export function createModel(T){const k=Kit.make(T,'TCRT5000',['VCC','GND','DO','AO'],{origin:[0,-3,6]});
k.box(14,1.6,32,0x1557a6,0,4,-4);k.box(10,7,5.8,0x151515,0,.5,6);k.cyl(1.6,.5,0x6aa8d8,-2.4,-3,6);k.cyl(1.6,.5,0x222244,2.4,-3,6);k.box(7,5,7,0x2255cc,0,7.3,-5);k.cyl(1.8,.6,0xc4c8cc,0,10,-5);k.label('TCRT5000',13,0,4.9,2,true);return k.done(k.header(6,-18))}

export const build = sensorBuilder(createModel);
