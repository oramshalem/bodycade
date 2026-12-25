export type CameraProblem = 'denied' | 'busy' | 'missing' | 'other';

export class CameraError extends Error {
  constructor(readonly problem: CameraProblem, detail: string) {
    super(detail);
  }
}

export function problemOf(errorName: string): CameraProblem {
  switch (errorName) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'denied';
    case 'NotReadableError':
    case 'AbortError':
      return 'busy';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'missing';
    default:
      return 'other';
  }
}

/** Opens the chosen camera, or any other one when the chosen one is gone. */
export async function openCamera(deviceId: string | null): Promise<MediaStream> {
  if (!navigator.mediaDevices) {
    throw new CameraError('other', 'camera access needs localhost or https');
  }
  const base: MediaTrackConstraints = {
    width: { ideal: 1280 },
    height: { ideal: 720 },
    frameRate: { ideal: 30 },
  };
  const open = (video: MediaTrackConstraints) =>
    navigator.mediaDevices.getUserMedia({ video, audio: false });
  try {
    if (!deviceId) return await open(base);
    try {
      return await open({ ...base, deviceId: { exact: deviceId } });
    } catch (e) {
      if (problemOf((e as Error).name) !== 'missing') throw e;
      return await open(base);
    }
  } catch (e) {
    const error = e as Error;
    throw new CameraError(problemOf(error.name), error.message);
  }
}

export async function listCameras(): Promise<MediaDeviceInfo[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === 'videoinput');
}
