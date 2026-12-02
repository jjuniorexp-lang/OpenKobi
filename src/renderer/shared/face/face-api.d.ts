/** Tipos mínimos do `face-api.js` (biblioteca de terceiros, carregada por <script> clássico; ver resources/face/). */
interface FaceApiNet {
  loadFromUri(uri: string): Promise<void>;
}
interface FaceApiDetection {
  descriptor: Float32Array;
  detection: { score: number; box: { x: number; y: number; width: number; height: number } };
}
interface FaceApiTask {
  withFaceLandmarks(): { withFaceDescriptor(): Promise<FaceApiDetection | undefined> };
}
declare const faceapi: {
  tf: { setBackend(name: string): Promise<boolean>; ready(): Promise<void> };
  nets: {
    tinyFaceDetector: FaceApiNet;
    faceLandmark68Net: FaceApiNet;
    faceRecognitionNet: FaceApiNet;
  };
  TinyFaceDetectorOptions: new (o: { inputSize: number; scoreThreshold: number }) => unknown;
  detectSingleFace(input: HTMLVideoElement, opts: unknown): FaceApiTask;
};
