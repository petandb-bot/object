import { type Box3, Vector3 } from 'three'

export const fieldOfView = 38

// 表示カメラと投影の余白を揃え、固定投影には画面の縦横比を持ち込まない。
export function fitDistance({ min, max }: Box3, direction: Vector3, aspect: number) {
  const right = new Vector3(0, 1, 0).cross(direction).normalize()
  const up = new Vector3().crossVectors(direction, right).normalize()
  const tangent = Math.tan((fieldOfView * Math.PI) / 360)
  const corner = new Vector3()
  let distance = 1
  for (const x of [min.x, max.x])
    for (const y of [min.y, max.y])
      for (const z of [min.z, max.z]) {
        corner.set(x, y, z)
        const horizontal = Math.abs(corner.dot(right)) / (tangent * aspect * 0.86)
        const vertical = Math.abs(corner.dot(up)) / (tangent * 0.79)
        distance = Math.max(distance, Math.max(horizontal, vertical) + corner.dot(direction))
      }
  return distance
}
