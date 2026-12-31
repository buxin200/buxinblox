// 1 unit = 50 mm. +Z is forward, +Y is up.
import { Kit, sensorBuilder } from "../sensor-kit.js";

export function createModel(T){const k=Kit.make(T,'RCWL-0516',['3V3','GND','OUT','VIN','CDS'],{origin:[0,11,2]});
k.box(36,17,1.6,0x14663a,0,11,0);k.box(9,7,1.5,0x151515,5,11,1.5);[[12,1,-10,16],[1,9,-15,12],[1,9,-5,12],[5,1,-13,8]].forEach(([w,h,x,y])=>k.box(w,h,.3,0xd4af37,x,y,1));k.label('RCWL-0516',20,6,17,1);return k.done(k.header(3,-2))}

export const build = sensorBuilder(createModel);
