export type Pose = { name: string; how: string; breaths: number };

/** Time to get into the next position before breaths count. */
export const SETTLE_US = 6_000_000;

/** Seated and facing the camera, because the breathing signal needs a still chest in view. */
export const DESK_BREAK: Pose[] = [
  { name: "Neck, right", how: "Tip your right ear toward your right shoulder.", breaths: 4 },
  { name: "Neck, left", how: "Tip your left ear toward your left shoulder.", breaths: 4 },
  { name: "Open chest", how: "Hold your hands behind your back and lift your chest.", breaths: 5 },
  { name: "Tall seat", how: "Rest your hands on your legs and sit tall.", breaths: 5 },
];

export class Routine {
  readonly poses: readonly Pose[];
  index = 0;
  counted = 0;
  #countFromUs = 0;

  constructor(poses: readonly Pose[]) {
    this.poses = poses;
  }

  get pose(): Pose | undefined {
    return this.poses[this.index];
  }

  settling(nowUs: number): boolean {
    return nowUs < this.#countFromUs;
  }

  /** Returns true when the breath counted toward the current hold. */
  breath(nowUs: number): boolean {
    if (!this.pose || this.settling(nowUs)) return false;
    this.counted++;
    if (this.counted === this.pose.breaths) this.skip(nowUs);
    return true;
  }

  skip(nowUs: number): void {
    if (!this.pose) return;
    this.index++;
    this.counted = 0;
    this.#countFromUs = nowUs + SETTLE_US;
  }
}
