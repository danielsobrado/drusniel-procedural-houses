export interface CameraView {
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
}

/** How much of the canvas bars and sheets cover, in CSS pixels. */
export interface ViewInsets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export interface StageStats {
  readonly fps: number;
  readonly drawCalls: number;
  readonly triangles: number;
}
