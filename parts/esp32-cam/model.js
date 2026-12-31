// 1 unit = 50 mm. +Z is forward, +Y is up.
import { Kit, sensorBuilder } from "../sensor-kit.js";

export function createModel(T){const k=Kit.make(T,'ESP32-CAM',['5V','GND','U0T','U0R','IO0'],{origin:[0,26,9]});
k.box(27,40.5,1.6,0x17191c,0,22,0);k.box(9,9,5,0x222222,0,26,3);k.cyl(4,3,0x3a3f45,0,26,7).rotation.x=Math.PI/2;k.cyl(2,.5,0x3355aa,0,26,8.6).rotation.x=Math.PI/2;k.box(4,4,1.5,0xfff2a0,9,39,1.5);k.box(15,14,2,0xc4c8cc,0,11,1.8);k.label('ESP32-CAM OV2640',26,0,37,1);return k.done(k.header(2,-2))}

export const build = sensorBuilder(createModel);
