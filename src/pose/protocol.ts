export type Delegate = 'GPU' | 'CPU';

/** x and y are 0 to 1 within the camera image, before mirroring. */
export interface Joint {
  x: number;
  y: number;
  visibility: number;
}

export type Pose = Joint[];

/** `root` is the full address of the game's files. */
export type ToWorker =
  | { type: 'init'; delegate: Delegate; numPoses: number; root: string }
  | { type: 'people'; numPoses: number }
  | { type: 'frame'; bitmap: ImageBitmap; timestamp: number };

export type FromWorker =
  | { type: 'ready'; delegate: Delegate }
  | { type: 'result'; poses: Pose[]; timestamp: number; inferenceMs: number }
  | { type: 'error'; message: string };
