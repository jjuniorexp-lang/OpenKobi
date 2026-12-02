/**
 * Janela escondida que grava a tela (conversão de src/recorder.html, 4.9.21). Manda o vídeo ao main em pedaços
 * de 1 s (o main grava em ordem), então uma gravação longa não enche a memória e, se o Kobi fechar no meio, o que
 * já foi gravado fica salvo. Sem Node aqui (T18.13): só `window.rec`, do preload do gravador.
 */
import type { RecGo } from '../../../shared/ipc';

interface RecBridge {
  onGo(cb: (c: RecGo) => void): void;
  onPause(cb: (on: boolean) => void): void;
  onMute(cb: (on: boolean) => void): void;
  onStop(cb: () => void): void;
  started(x: unknown): void;
  chunk(b: Uint8Array): void;
  stopped(x: unknown): void;
}
// APIs do Chromium que o lib.dom do TypeScript ainda não declara (insertable streams)
declare class MediaStreamTrackProcessor {
  constructor(o: { track: MediaStreamTrack });
  readable: ReadableStream<VideoFrame>;
}
declare class MediaStreamTrackGenerator extends MediaStreamTrack {
  constructor(o: { kind: 'video' });
  writable: WritableStream<VideoFrame>;
}

const rec0 = (window as unknown as { rec: RecBridge }).rec;
let rec: MediaRecorder | null = null;
let streams: MediaStream[] = [];
let actx: AudioContext | null = null;
let sending: Promise<void> = Promise.resolve();
let micTracks: MediaStreamTrack[] = [];
let compT: ReturnType<typeof setInterval> | null = null;
const even = (n: number): number => Math.max(2, Math.floor(n / 2) * 2);
const kill = (): void => {
  if (compT) clearInterval(compT);
  compT = null;
  for (const s of streams)
    for (const t of s.getTracks()) {
      try {
        t.stop();
      } catch {
        // trilha já parada
      }
    }
  streams = [];
  if (actx) {
    void actx.close().catch(() => undefined); // já fechado
    actx = null;
  }
};

function pickType(audio: boolean, fmt: string): string {
  const mp4 = audio
    ? ['video/mp4;codecs=avc1.640033,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2']
    : ['video/mp4;codecs=avc1.640033', 'video/mp4;codecs=avc1'];
  const webm = audio
    ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const L = fmt === 'webm' ? webm.concat(mp4) : mp4.concat(webm);
  return L.find((t) => MediaRecorder.isTypeSupported(t)) || '';
}

function screenStream(c: RecGo, withAudio: boolean): Promise<MediaStream> {
  const video = {
    mandatory: {
      chromeMediaSource: 'desktop',
      chromeMediaSourceId: c.sourceId,
      minWidth: c.w,
      maxWidth: c.w,
      minHeight: c.h,
      maxHeight: c.h,
      minFrameRate: Math.min(30, c.fps || 30),
      maxFrameRate: c.fps || 30,
    },
  };
  return navigator.mediaDevices.getUserMedia({
    video,
    audio: withAudio ? { mandatory: { chromeMediaSource: 'desktop' } } : false,
  } as unknown as MediaStreamConstraints);
}

/** Recorta só a área escolhida (sem desenhar em canvas: corta cada quadro direto). */
function crop(track: MediaStreamTrack, c: RecGo) {
  const a = c.area as NonNullable<RecGo['area']>;
  const vw = track.getSettings().width || c.w,
    vh = track.getSettings().height || c.h,
    k = vw / (c.w / c.sf); // pixels do vídeo por ponto da tela
  let x = Math.max(0, Math.round(a.x * k)),
    y = Math.max(0, Math.round(a.y * k));
  x -= x % 2;
  y -= y % 2;
  const width = even(Math.min(vw - x, Math.round(a.width * k))),
    height = even(Math.min(vh - y, Math.round(a.height * k)));
  const proc = new MediaStreamTrackProcessor({ track }),
    gen = new MediaStreamTrackGenerator({ kind: 'video' });
  proc.readable
    .pipeThrough(
      new TransformStream<VideoFrame, VideoFrame>({
        transform(frame, ctl) {
          try {
            ctl.enqueue(
              new VideoFrame(frame, {
                visibleRect: { x, y, width, height },
                displayWidth: width,
                displayHeight: height,
              }),
            );
          } catch {
            // quadro perdido
          }
          frame.close();
        },
      }),
    )
    .pipeTo(gen.writable)
    .catch(() => undefined); // a trilha acabou
  return { track: gen as MediaStreamTrack, width, height };
}

/**
 * Junta a tela (já recortada) + a webcam num canvas, e também reduz a resolução (720p, 1080p…) quando pedido.
 * Só é usado quando precisa (webcam ligada ou resolução menor): sem isso o vídeo vai direto, que gasta menos.
 */
async function compose(vtrack: MediaStreamTrack, w: number, h: number, c: RecGo) {
  let outH = c.res && c.res < h ? c.res : h;
  let outW = Math.round((w * outH) / h);
  outW -= outW % 2;
  outH -= outH % 2;
  const cv = document.createElement('canvas');
  cv.width = outW;
  cv.height = outH;
  const g = cv.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
  const sv = document.createElement('video');
  sv.muted = true;
  sv.srcObject = new MediaStream([vtrack]);
  await sv.play();
  let cv2: HTMLVideoElement | null = null,
    camErr = '';
  if (c.cam) {
    try {
      const cs = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
        audio: false,
      });
      streams.push(cs);
      cv2 = document.createElement('video');
      cv2.muted = true;
      cv2.srcObject = cs;
      await cv2.play();
    } catch {
      camErr = 'sem webcam';
    }
  }
  const sz = ({ s: 0.18, m: 0.25, l: 0.34 } as Record<string, number>)[c.cam?.size ?? ''] || 0.25;
  const shapePath = (x: number, y: number, cw: number, ch: number, shape: string): void => {
    g.beginPath();
    if (shape === 'circle') g.arc(x + cw / 2, y + ch / 2, ch / 2, 0, Math.PI * 2);
    else if (g.roundRect) g.roundRect(x, y, cw, ch, shape === 'round' ? ch * 0.16 : ch * 0.04);
    else g.rect(x, y, cw, ch);
  };
  const draw = (): void => {
    g.drawImage(sv, 0, 0, outW, outH);
    if (cv2 && cv2.videoWidth && c.cam) {
      const shape = c.cam.shape;
      const ch = Math.round(outH * sz);
      const cw = shape === 'circle' || shape === 'square' ? ch : Math.round((ch * 16) / 9);
      const m = Math.round(outH * 0.035);
      const x = /l$/.test(c.cam.pos) ? m : outW - cw - m;
      const y = /^t/.test(c.cam.pos) ? m : outH - ch - m;
      // recorta o meio da webcam no formato escolhido
      const vr = cv2.videoWidth / cv2.videoHeight,
        tr = cw / ch;
      let sw = cv2.videoWidth,
        sh = cv2.videoHeight,
        sx = 0,
        sy = 0;
      if (vr > tr) {
        sw = sh * tr;
        sx = (cv2.videoWidth - sw) / 2;
      } else {
        sh = sw / tr;
        sy = (cv2.videoHeight - sh) / 2;
      }
      g.save();
      shapePath(x, y, cw, ch, shape);
      g.closePath();
      g.shadowColor = 'rgba(0,0,0,.5)';
      g.shadowBlur = 18;
      g.fillStyle = '#000';
      g.fill();
      g.shadowBlur = 0;
      g.clip();
      g.translate(x + cw, y);
      g.scale(-1, 1);
      g.drawImage(cv2, sx, sy, sw, sh, 0, 0, cw, ch); // espelhado, como no espelho
      g.restore();
      g.save();
      shapePath(x, y, cw, ch, shape);
      g.lineWidth = Math.max(2, outH * 0.004);
      g.strokeStyle = 'rgba(255,255,255,.85)';
      g.stroke();
      g.restore();
    }
  };
  // a janela é escondida: requestAnimationFrame não roda, então usa um relógio próprio no FPS pedido
  compT = setInterval(draw, Math.round(1000 / (c.fps || 30)));
  const out = cv.captureStream(c.fps || 30).getVideoTracks()[0] as MediaStreamTrack;
  return { track: out, width: outW, height: outH, camErr };
}

rec0.onGo(async (c) => {
  try {
    let scr: MediaStream,
      audioNote = '';
    try {
      scr = await screenStream(c, c.sys);
    } catch (err) {
      if (!c.sys) throw err;
      scr = await screenStream(c, false);
      audioNote = 'sem som do PC';
    }
    streams.push(scr);
    let vtrack = scr.getVideoTracks()[0] as MediaStreamTrack,
      px = c.w * c.h,
      vh = c.h,
      vw = c.w;
    if (c.area) {
      const r = crop(vtrack, c);
      vtrack = r.track;
      px = r.width * r.height;
      vw = r.width;
      vh = r.height;
    }
    if (c.cam || (c.res && c.res < vh)) {
      const r = await compose(vtrack, vw, vh, c);
      vtrack = r.track;
      px = r.width * r.height;
      if (r.camErr) audioNote = audioNote ? audioNote + ', ' + r.camErr : r.camErr;
    }
    // áudio: som do PC e/ou microfone, misturados numa trilha só
    const auds = [...scr.getAudioTracks()];
    if (c.mic) {
      try {
        const m = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
        streams.push(m);
        micTracks = m.getAudioTracks();
        auds.push(...micTracks);
      } catch {
        audioNote = audioNote ? 'sem som' : 'sem microfone';
      }
    }
    let atrack: MediaStreamTrack | null = null;
    if (auds.length === 1) atrack = auds[0] as MediaStreamTrack;
    else if (auds.length > 1) {
      actx = new AudioContext();
      const dst = actx.createMediaStreamDestination();
      for (const t of auds) actx.createMediaStreamSource(new MediaStream([t])).connect(dst);
      atrack = dst.stream.getAudioTracks()[0] as MediaStreamTrack;
    }
    const mime = pickType(!!atrack, c.fmt);
    const ext = /mp4/.test(mime) ? '.mp4' : '.webm';
    const ms = new MediaStream(atrack ? [vtrack, atrack] : [vtrack]);
    const fps = c.fps || 30;
    const r = new MediaRecorder(ms, {
      mimeType: mime,
      videoBitsPerSecond: Math.round(Math.min(40e6, Math.max(3e6, px * fps * 0.11))),
      audioBitsPerSecond: 160000,
    });
    rec = r;
    r.ondataavailable = (ev) => {
      if (!ev.data || !ev.data.size) return;
      sending = sending.then(async () => rec0.chunk(new Uint8Array(await ev.data.arrayBuffer())));
    };
    r.onstop = async () => {
      await sending; // todos os pedaços já foram (o main grava na ordem em que chegam)
      kill();
      rec0.stopped({});
    };
    r.onerror = (ev) => {
      try {
        r.stop();
      } catch {
        // já tinha parado
      }
      const e = ev as unknown as { error?: { message?: string } };
      rec0.stopped({ error: String((e && e.error && e.error.message) || 'erro') });
    };
    (scr.getVideoTracks()[0] as MediaStreamTrack).addEventListener('ended', () => {
      if (rec && rec.state !== 'inactive') rec.stop();
    });
    r.start(1000);
    rec0.started({
      ok: true,
      ext,
      mic: micTracks.length > 0,
      audio: atrack ? audioNote || 'ok' : c.sys || c.mic ? 'sem som' : '',
    });
  } catch (err) {
    kill();
    rec0.started({
      ok: false,
      error: 'Não consegui gravar a tela: ' + ((err as Error | undefined)?.message || err),
    });
  }
});
// pausar/continuar e mutar o microfone (botões do entalho)
rec0.onPause((on) => {
  try {
    if (!rec) return;
    if (on && rec.state === 'recording') rec.pause();
    else if (!on && rec.state === 'paused') rec.resume();
  } catch {
    // o gravador mudou de estado no meio
  }
});
rec0.onMute((on) => {
  for (const t of micTracks) t.enabled = !on;
});
rec0.onStop(() => {
  if (rec && rec.state !== 'inactive') rec.stop();
  else rec0.stopped({});
});
