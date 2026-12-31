// Differential-drive robot. Heading 0 faces +Z; the robot's left is +X at heading 0.

export const DRIVE = {
  forward: [1, 1],
  backward: [-1, -1],
  left: [-1, 1],
  right: [1, -1],
  stop: [0, 0],
};

export const clampSpeed = (v) => Math.max(0, Math.min(255, Math.round(Number(v) || 0)));

export function createRobot(spec) {
  const robot = {
    x: 0, z: 0, heading: 0,
    speed: spec.defaultSpeed,
    left: 0, right: 0,
    leftWheel: 0, rightWheel: 0,
    track: null,

    linearVelocity: 0,
    angularVelocity: 0,
    leftVelocity: 0,
    rightVelocity: 0,

    place(pose) {
      robot.x = pose.x;
      robot.z = pose.z;
      robot.heading = pose.heading;
    },
    pose: () => ({ x: robot.x, z: robot.z, heading: robot.heading, ...(spec.skid ? { fourWheel: true } : {}) }),

    setSpeed(v) { robot.speed = clampSpeed(v); },
    drive(mode) {
      const [l, r] = DRIVE[mode];
      robot.left = l * robot.speed;
      robot.right = r * robot.speed;
    },
    halt() {
      robot.left = robot.right = 0;
      robot.linearVelocity = robot.angularVelocity = 0;
      robot.leftVelocity = robot.rightVelocity = 0;
    },

    sensorPosition(side) {
      const fx = Math.sin(robot.heading), fz = Math.cos(robot.heading);
      const lx = Math.cos(robot.heading), lz = -Math.sin(robot.heading);
      const offset = (side === "left" ? 1 : -1) * spec.sensorSpacing / 2;
      return {
        x: robot.x + fx * spec.sensorForward + lx * offset,
        z: robot.z + fz * spec.sensorForward + lz * offset,
      };
    },
    seesBlack(side) {
      const p = robot.sensorPosition(side);
      return !!robot.track && robot.track.isBlack(p.x, p.z);
    },

    step(seconds) {
      let vl = (robot.left / 255) * spec.maxSpeed;
      let vr = (robot.right / 255) * spec.maxSpeed;
      let v = (vl + vr) / 2;
      let w = (vr - vl) / spec.wheelBase;
      if (spec.skid) {
        // Four fixed wheels scrub sideways when turning, so turning needs
        // enough difference in power and starts more slowly.
        const skid = spec.skid;
        const difference = Math.abs(robot.right - robot.left) / 2;
        const threshold = skid.turnThreshold;
        const effective = difference > threshold
          ? (difference - threshold) / (255 - threshold) * 255
          : 0;
        const targetW = Math.sign(robot.right - robot.left) * 2 * effective / 255
          * spec.maxSpeed / (spec.wheelBase * skid.turnFactor);
        const linear = 1 - Math.exp(-seconds / skid.linearResponse);
        const angular = 1 - Math.exp(-seconds / skid.response);
        robot.linearVelocity += (v - robot.linearVelocity) * linear;
        robot.angularVelocity += (targetW - robot.angularVelocity) * angular;
        robot.leftVelocity += (vl - robot.leftVelocity) * linear;
        robot.rightVelocity += (vr - robot.rightVelocity) * linear;
        v = robot.linearVelocity;
        w = robot.angularVelocity;
        vl = robot.leftVelocity;
        vr = robot.rightVelocity;
      }
      const mid = robot.heading + (w * seconds) / 2;
      robot.x += Math.sin(mid) * v * seconds;
      robot.z += Math.cos(mid) * v * seconds;
      robot.heading += w * seconds;
      robot.leftWheel += (vl * seconds) / spec.wheelRadius;
      robot.rightWheel += (vr * seconds) / spec.wheelRadius;
    },
  };
  return robot;
}
