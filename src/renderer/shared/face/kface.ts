/** Reconhecimento de rosto do Kobi (offline, pela webcam; conversão de face/kface.js). Usa o face-api (modelos dentro do app). */
import { api } from '../api-client';

export interface FaceSample {
  d: number[];
  score: number;
  box: { x: number; y: number; w: number; h: number };
}

let ready: Promise<boolean> | null = null;
async function load(): Promise<boolean> {
  if (!ready)
    ready = (async () => {
      try {
        await faceapi.tf.setBackend('webgl');
      } catch {
        // sem WebGL: usa o padrão do face-api
      }
      await faceapi.tf.ready();
      const port = await api.voicePort();
      const u = `http://127.0.0.1:${port}/face/`;
      await faceapi.nets.tinyFaceDetector.loadFromUri(u);
      await faceapi.nets.faceLandmark68Net.loadFromUri(u);
      await faceapi.nets.faceRecognitionNet.loadFromUri(u);
      return true;
    })().catch((e: unknown) => {
      ready = null;
      throw e;
    });
  return ready;
}
async function camera(video: HTMLVideoElement, deviceId?: string): Promise<MediaStream> {
  const v: MediaTrackConstraints = { width: { ideal: 640 }, height: { ideal: 480 } };
  if (deviceId) v.deviceId = { exact: deviceId };
  const s = await navigator.mediaDevices.getUserMedia({ video: v, audio: false });
  video.srcObject = s;
  video.muted = true;
  await video.play();
  return s;
}
const opts = (): unknown =>
  new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.5 });
/** Um rosto na câmera: descritor (128 números) + onde está. */
async function describe(video: HTMLVideoElement): Promise<FaceSample | null> {
  const r = await faceapi.detectSingleFace(video, opts()).withFaceLandmarks().withFaceDescriptor();
  if (!r) return null;
  const b = r.detection.box,
    vw = video.videoWidth || 640,
    vh = video.videoHeight || 480;
  return {
    d: Array.from(r.descriptor),
    score: r.detection.score,
    box: { x: b.x / vw, y: b.y / vh, w: b.width / vw, h: b.height / vh },
  };
}
function dist(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const x = (a[i] as number) - (b[i] as number);
    s += x * x;
  }
  return Math.sqrt(s);
}
/** Menor distância até os rostos cadastrados (quanto menor, mais parecido; abaixo de ~0,45 = mesma pessoa). */
function match(d: number[], list: number[][] | null | undefined): number {
  return list && list.length ? Math.min(...list.map((x) => dist(d, x))) : 9;
}
function stop(s: MediaStream | null | undefined): void {
  try {
    if (s) s.getTracks().forEach((t) => t.stop());
  } catch {
    // câmera já desligada
  }
}

export const KFace = { load, camera, describe, match, stop, THRESHOLD: 0.45 };
