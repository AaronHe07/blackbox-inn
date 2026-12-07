// yaw describes the view heading, not the avatar's bearing. THREE looks down -Z,
// so a camera looking toward world +Z has its screen-right along world -X.
export function movementFromForward(x, z, forward, side) {
  const magnitude = Math.hypot(forward, side);
  const length = Math.hypot(x, z);
  if (!length || !magnitude) return { x: 0, z: 0 };
  return {
    x: (x * forward - z * side) / (length * magnitude),
    z: (z * forward + x * side) / (length * magnitude),
  };
}

export function movementFromYaw(yaw, forward, side) {
  return movementFromForward(Math.sin(yaw), Math.cos(yaw), forward, side);
}
