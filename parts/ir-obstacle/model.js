// 1 unit = 50 mm. +Z is forward, +Y is up.
import { Kit, sensorBuilder } from "../sensor-kit.js";

export function createModel(T){const k=Kit.make(T,'IR obstacle',['VCC','GND','OUT'],{origin:[0,4,19]});
k.box(14,1.6,32,0x1557a6,0,0,-4);[[-3.5,0xddeeff],[3.5,0x151515]].forEach(([x,c])=>{k.cyl(2.5,8,c,x,4,13).rotation.x=Math.PI/2});k.box(7,5,7,0x2255cc,0,3.3,-4);k.cyl(1.8,.6,0xc4c8cc,0,6,-4);k.label('IR OBSTACLE',13,0,.9,3,true);return k.done(k.header(2,-18))}

export const build = sensorBuilder(createModel);
