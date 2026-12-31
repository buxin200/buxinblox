# BuxinBlox

A robotics learning website for children. Build a program with drag-and-drop blocks, test it on a 3D model, and upload it to an Arduino or ESP32 board.

## Run locally

From this folder, start the local helper:

```
python helper/server.py
```

Then open http://localhost:8000. Stop it with Ctrl+C.

The upload helper stays on port 8000. Payments still use the Render backend. Accounts use Neon from the browser and do not wait for Render.

## Accounts, plans and payments

The first screen asks School, Individual or Guest. Guests can use Breadboard Lab, Pedestrian Crossing, Blinking LED and Night Light. Traffic Light and the other projects, Create a Robot and Build a Drone need a paid account. Paid project files are stored in Neon and open only with an active plan.

See `backend/DEPLOY.md` for Neon, Render, GitHub Pages and the values that still need to be pasted in.

The helper uses `arduino-cli` from your PATH. If it is not there, it looks for `arduino-cli` in `helper/` and then in the folder that contains `buxinblox/`.

Blockly 11.2.2 and Three.js 0.128.0 load from a CDN, so you need an internet connection.

## Folders

- `index.html`: the page markup.
- `css/`: styles, split by area of the page. `css/screens.css` is last and adjusts every page for tablets, laptops and big monitors. Phones (up to 699 px wide, or a phone held sideways) have their rules in the other files.
- `js/app.js`: opens the right page and loads only what that page needs.
- `js/workspace.js`: the programming page.
- `js/ui/`: buttons, panels, dialogs and messages.
- `js/blocks/`: the shared blocks, the toolbox and the Blockly workspace.
- `js/core/`: reads the block program, turns it into Arduino code, runs it on screen, and loads projects.
- `js/sim/`: the 3D views. They share one renderer (`view3d.js`), which draws only when something changes.
- `js/lab/`: the Breadboard Lab. `part-map.js` joins each lab part to its component and pins, and every lab view uses it. `circuit.js` joins the breadboard to the shared blocks, code generator and Arduino simulator. `convert.js` changes programs from the first lab to the shared format.
- `js/hardware/`: board checks and uploading. The rest of the app only uses `uploader.js`.
- `parts/`: one folder per component. Each has `part.js` and may have `model.js` and `models/<id>.glb`.
- `robots/`: a robot is a list of parts and connections.
- `worlds/`: an environment, separate from the robot.
- `projects/registry.js`: one line per project card.
- `projects/<name>/project.js`: combines a robot, a world, blocks and a goal.
- `assets/`: images and icons. `assets/images/models/` holds the saved pictures of robots, parts and objects.
- `helper/server.py`: the local helper. It serves the site and runs `arduino-cli`.

## Pages

Open http://localhost:8000 for Home. Choose **Breadboard Lab**, **Pick a Project**, **Create a Robot** or **Build a Drone**. On those pages, **My robots** in the top bar reopens your saved robots. The parts library is at `index.html?page=parts`.

The **Apps** box on Home opens other websites in a new tab. Its names, icons and links are in `js/ui/home-apps.js`. An app with an empty `url` shows a coming soon message.

**Pick a Project** offers Pedestrian Crossing, Traffic Light, Line Follower and Robot Arm, ten **Robot car projects** and the electronics lessons, each with its environment, robot, example blocks and Arduino code. Changes save automatically in this browser. **Settings → Reset to original** restores the example program. **Edit robot** makes an editable copy and keeps the original project.

**Breadboard Lab** is for free wiring. Add parts, drag from hole to hole to make wires, and see the circuit as a breadboard, symbols, a PCB map or 3D. It uses the same programming page as every other project (`js/workspace.js`), so a change to the blocks, the Code tab or the upload panel applies in the lab too. The wires decide which pins the blocks use, and the program drives the simulated circuit through those pins. The lab keeps your circuit and program in this browser, and **Save** and **Load** keep one more copy. To add a lab part, add its component to `js/lab/part-map.js`, its drawing and electrical model to `js/lab/parts.js`, and its blocks to `PROGRAMMED` in `js/lab/circuit.js`.

To use your own part model, put the file in `parts/<id>/models/` and set `glb: "models/<id>.glb"` in `part.js`. For a whole robot, put the file in `robots/models/` and set `glb: "models/<id>.glb"` in the robot's file. The website asks only for files that are listed. If a listed file is missing, the built-in shape is used. If the file cannot load, a simple shape is shown.

On the programming page, **Full screen** above the 3D view shows it on the whole screen, with the Run buttons still in reach. The Breadboard Lab has the same button beside **Fit**. The mouse wheel zooms towards the spot under the cursor (`js/sim/cursor-zoom.js`), and **Reset view** shows the whole world again.

If 3D is slow, tick **Low graphics** in the top bar. It uses simpler materials, fewer curves and a lower resolution, and this browser remembers it.

Cards show saved pictures. When you add a part, robot or object, also add its picture to `assets/images/models/`.

To add a part, create `parts/<id>/part.js` and add its id to `parts/registry.js`. In `part.js`, `explain`, `pins`, `power`, `safety` and `blocks` describe the part.

## Create a Robot

Every robot made here is based on the four-wheel robot car.

1. **Environment:** choose Blank, a line track, Maze, Road, Soccer field, or the world of any robot car project.
2. **Assemble the car:** click a part beside the car, or drag it onto the car, and it snaps to its mounting point. Click **−** to remove it. Use the **Environment** tab to add line tracks and obstacles, and drag them to move them. Safe pins are assigned automatically and appear in the pin blocks and the code. If a part needs more pins than the board has left, or needs an ESP32, the page explains why.
3. **Create:** opens the programming page with your car in the chosen environment.

A new world listed in `registry` in `worlds/registry.js` with `editor` data appears in step 1 by itself; add its picture as `assets/images/models/environments/<id>.png`. Set `forBase` in the world to keep it for another kind of robot. Line tracks use `track-<id>.png`.

Traffic lights and robot arms are in **Pick a Project**. Ones made here earlier stay in **My robots** and can still be edited.

On the programming page, choose **Blocks** or **Arduino code**. You can switch between them on the programming page, and both programs are saved separately. Arduino code can run in the 3D simulation and be uploaded to the board. The ready-made Traffic Light and Line Follower projects also offer Arduino code mode. Named pins such as `RED_LIGHT` control the matching 3D parts, even when the robot uses different pin numbers. The simulator supports common Arduino commands; code that uses additional libraries can still be uploaded. The toolbox shows blocks for the parts on the robot. **Edit robot** returns to step 2 and keeps your blocks. If you remove a part, its blocks are disabled until you add the part back. The robot, its environment, its name and its program save automatically in this browser.

A new part can fit existing mounting points by declaring `fits` with the mount's `type`, or by belonging to a category listed in the mount's `acceptsCategories`. A base can also list the part id in a mount's `accepts`. The optional `builder` field in `part.js` describes its role, signals and native base. Digital inputs and outputs create blocks automatically. A part without a model is drawn as a simple shape.

## Build a Drone

The drone flies in the BuxinBlox simulation only. Its page has no upload, and its program cannot fly a real drone.

1. **Environment:** choose Training hangar, Green park, Farm, Warehouse, Race track, City rooftops, Harbour or Mountain valley. Each has places to land on. A drone that comes down in water must be Reset. The harbour and the valley start with light wind.
2. **Assemble:** add and remove parts beside a 3D preview. **Create** opens when every part that is needed to fly is on the drone.
3. **Program:** use the **Fly** and **Drone sensors** blocks, or the same commands in **Code**: `takeOff(1)`, `land()`, `hover(2)`, `flyForward(1)`, `flyBack`, `flyLeft`, `flyRight`, `flyUp`, `flyDown`, `turnLeft(90)`, `turnRight(90)`, `readHeight()`, `readDistance()` and `readHeading()`. Distances are in metres, times in seconds and turns in degrees.

**Stop** ends the program and the drone lands by itself. **Emergency stop** switches the motors off, so the drone falls. **Reset** puts it back on the pad. The height block needs the ultrasonic sensor, and the distance and direction blocks need the GPS. GPS also holds the drone in place in wind, and propeller guards let it bounce off a wall.

- `parts/drone/`: the drone model, 1 unit = 50 mm. Two files differ from the original so its colours match this site: `shared/kit.js` and `top-cover/model.js`.
- `js/drone/`: `design.js` lists the parts, `flight.js` is the physics, `commands.js` holds the commands, `blocks.js` the blocks and `model.js` the 3D view.
- `worlds/drone/`: one file per environment, 1 unit = 1 m. Only the chosen one is drawn, and its memory is released when you leave the page.

To add an environment, create `worlds/drone/<id>.js` like `training-hangar.js` from the pieces in `worlds/drone/kit.js` (boxes, posts, trees, water, hoops and pads), add its id to `worlds/drone/registry.js`, and save its card picture as `assets/images/models/drone-worlds/<id>.jpg`.

## Boards and ultrasonic sensor

Arduino Uno, Arduino Nano and classic ESP32 can be chosen as the controller in **Create a Robot**. The **Board** category contains the built-in board light block: pin 13 on Uno and Nano, pin 2 on ESP32.

The HC-SR04 ultrasonic sensor fits the front and rear of the car, and the distance sensor mounts on the traffic light and robot arm. The **Environment** tab can also place a fixed ultrasonic sensor in the world. Its blocks are in **Sensors**. **Settings** on the programming page shows its wiring, test values, sensor range and Arduino example.

The TCRT5000 line sensor, IR obstacle sensor, RPLIDAR A1, ESP32-CAM and RCWL-0516 radar can be added to the robot car, traffic light and robot arm, or placed in a world. Their blocks are in **Sensors**, and **Settings** shows their wiring, simulation controls and Arduino code. The RPLIDAR A1 needs a classic ESP32. The ESP32-CAM runs its own program, which can be downloaded from its Settings panel.

New front sensors use Uno/Nano pins 7 (Trig) and 4 (Echo), or ESP32 pins 16 (Trig) and 17 (Echo), when those pins are free. Power the HC-SR04 from 5 V. On ESP32, connect Echo through a voltage divider: 1 kΩ from Echo to the ESP32 pin and 2 kΩ from that pin to GND.

The LDR, DHT11, HC-SR501 PIR, capacitive soil moisture, rain, MQ-2 gas, sound, flame, TTP223 touch and MPU6050 sensors can also be added to the robot car, traffic light, robot arm or a world. In **Settings**, choose **Use test values** to try different readings. The MQ-2 and flame sensors are learning tools only; do not use them as safety, gas, smoke or fire alarms.

## Electronics components

The breadboard, push button, buzzer, 16x2 I2C LCD, LED, potentiometer, relay, resistor, SG90 servo and toggle switch can be added to the robot car, traffic light and robot arm. Their blocks are under **Electronics**. The workspace shows their wiring and lets you test inputs in the simulation. Uploading an LCD program requires the **LiquidCrystal I2C** Arduino library.

## Line Follower Robot

Click the Line Follower Robot card. Choose a track and a camera view at the top of the preview, and drag the robot while it is stopped to set a new start position. The sensor invert option is under Settings.

## Robot car projects

Ten projects use the four-wheel car: Gas Detector, Light Seeker, Clap and Go, Obstacle Avoider, Maze Solver, Fire Finder, Guard Robot, Balance Guard, Camera Explorer and LiDAR Mapper. Each is one file in `projects/lessons/` with its parts, pins, program, challenge, needed hardware, simulation-only features, safety notes and build steps. `projects/registry.js` lists it with `lesson: true, car: true`, and its card picture is `assets/images/lessons/<id>.jpg`.

Their worlds are listed in `PROJECT_WORLDS` in `worlds/registry.js` and load only when opened. `js/core/world-signals.js` works out the gas, light, sound, flame, movement and slope at the car, so the car reacts only to its program and sensors. Lamps, flames, leaks and the walking person can be moved or switched under the 3D view while a program runs.

- **Camera Explorer** shows a small live window from the car's camera. The real ESP32-CAM runs its own program and shows its picture on a web page. Reading signs automatically is not included.
- **LiDAR Mapper** draws a live 2D map with the car's path. The map uses the exact position from the simulation. A real car needs wheel encoders or another way to measure its position to draw one. The RPLIDAR A1 needs an ESP32.
- Gas Detector and Fire Finder are for learning. Use certified alarms to protect people.
## Robot Car

All car projects use the four-wheel car in `parts/robot-car/`. For a new car project, set the robot's chassis to `robot-car` and draw it with `buildCar()` from `parts/robot-car/assembly.js`. Use the car's `drive` settings with `createRobot()` from `projects/line-follower/physics.js`.

The two motors on each side are connected in parallel: left motors to L298N OUT1 and OUT2, right motors to OUT3 and OUT4. In **Settings → Motor direction and speed trim**, reverse either side or reduce its speed to correct a real car. These settings are included in the Arduino code generated from blocks. Saved cars from the previous two-wheel model are converted automatically.

## Robot Arm

Open **Pick a Project → Robot Arm**. **Edit robot** makes a copy whose parts you can change. The arm has five servos: base, shoulder, elbow, wrist and gripper. The servos move gradually in the 3D simulation and in the Arduino code generated from blocks.

Open **Settings** on the programming page to set the speed, calibrate each servo's centre, limits and direction, and see the wiring. The **set arm speed** block changes the speed during a program. Speed and calibration save automatically. Upload the program again after changing calibration.

| Servo | 3D range | Arduino Uno / Nano | Classic ESP32 |
| --- | --- | --- | --- |
| Base | -90° to 90° | 3 | 25 |
| Shoulder | -45° to 45° | 5 | 26 |
| Elbow | -30° to 110° | 6 | 27 |
| Wrist | -90° to 90° | 9 | 32 |
| Gripper | 0–100% open | 10 | 33 |
| Power light | on / off | 13 | 4 |

ESP32 pins are for the classic ESP32 only. Do not use these pins for ESP32-C3. Uno and Nano use the Servo library; ESP32 uses ESP32Servo.

Power the servos from a separate 5–6 V supply rated at least 5 A. Connect the supply ground to the board ground. Do not power the servos from the board.

In Arduino code mode, use `Servo` with `attach()`, `write()` and `read()`. Handwritten `write()` values are servo angles. The simulator limits these values to the calibration range; when writing your own code for the real arm, keep its values within those limits too.

## Pins and lights

Choose each part's pins in the **Pins** blocks connected under **when Arduino starts**. Each board starts with safe default pins. The editor warns about missing, clashing and unsafe pins. Lights can be turned on or off or toggled, and lights on PWM pins can change brightness.

Use **Step** to run one block at a time. The Arduino code appears beside the blocks and can be hidden with **Hide code**.

To use your own robot model, add `projects/line-follower/models/robot.glb` facing +Z and set `model: { file: "models/robot.glb", length: 16 }` in `projects/line-follower/project.js`. Parts named like `left_wheel`, `right_wheel`, `left_led` and `right_led` are animated. If those parts are missing, the built-in wheels and LEDs stay visible.
