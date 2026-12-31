// 1 unit = 50 mm. +Z is forward, +Y is up.
import { Kit, sensorBuilder } from "../sensor-kit.js";

export function createModel(T){const k=Kit.make(T,'RPLIDAR A1',['VMOTO','MOTOCTL','GND_M','V5','TX','RX','GND'],{origin:[0,42,0]});
k.box(70,12,96,0x222428,0,8,0);[[-27,-38],[27,-38],[-27,38],[27,38]].forEach(([x,z])=>k.cyl(3,2,0xc4c8cc,x,1,z));k.cyl(13,6,0xc4c8cc,0,17,-30);
const head=new T.Group();k.body.add(head);k.cyl(33,28,0x151515,0,34,0,head);k.cyl(34,3,0x3a3f45,0,50,0,head);[-12,12].forEach(x=>k.box(13,13,3,x<0?0x992222:0x335577,x,40,32,head));k.label('RPLIDAR A1',48,0,14.3,42,true);return k.done(k.header(8,-48),{head})}

export const build = sensorBuilder(createModel);
