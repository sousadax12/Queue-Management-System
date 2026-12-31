import { Alert, Box, Loader } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import { createQrDetector } from './detector';

const SCAN_INTERVAL_MS = 200;

/**
 * The rear camera with a QR reader on it. It owns the camera for as long as it is mounted:
 * the stream stops when the page leaves, hides or this component unmounts, because iPhone keeps
 * the camera lamp on, and asks again, when a stream outlives its route.
 *
 * `onText` gets the text of each QR code seen, at most once per second per text. `onUnavailable`
 * fires when the camera cannot be used: refused, absent or the decoder failing to load.
 */
export function Scanner({
  onText,
  onUnavailable,
}: {
  onText: (text: string) => void;
  onUnavailable: (reason: 'denied' | 'unavailable') => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [starting, setStarting] = useState(true);
  const callbacks = useRef({ onText, onUnavailable });
  useEffect(() => {
    callbacks.current = { onText, onUnavailable };
  });

  useEffect(() => {
    // One object, because these change across awaits and event handlers.
    const run: {
      stopped: boolean;
      unmounted: boolean;
      stream: MediaStream | null;
      timer: ReturnType<typeof setInterval> | undefined;
      /** Bumped by every start and stop, so a start that is still waiting for the camera can tell. */
      generation: number;
    } = { stopped: false, unmounted: false, stream: null, timer: undefined, generation: 0 };
    const lastSeen = new Map<string, number>();

    // A function, not `run.stopped`: TypeScript would keep the value it last saw assigned across awaits.
    const isStopped = () => run.stopped;

    const stop = () => {
      run.stopped = true;
      run.generation++;
      if (run.timer !== undefined) clearInterval(run.timer);
      run.stream?.getTracks().forEach((t) => {
        t.stop();
      });
      run.stream = null;
    };

    const start = async () => {
      run.stopped = false;
      const mine = ++run.generation;
      const isStale = () => run.stopped || mine !== run.generation;
      let media: MediaStream;
      try {
        media = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch (err) {
        if (isStale()) return;
        const name = (err as { name?: string }).name;
        callbacks.current.onUnavailable(
          name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable',
        );
        return;
      }
      if (isStale()) {
        media.getTracks().forEach((t) => {
          t.stop();
        });
        return;
      }
      run.stream = media;
      const el = video.current;
      if (!el) return;
      el.srcObject = media;
      try {
        await el.play();
        const detector = createQrDetector();
        setStarting(false);
        let busy = false;
        run.timer = setInterval(() => {
          if (busy || isStale() || el.readyState < 2) return;
          busy = true;
          detector
            .detect(el)
            .then((codes) => {
              const now = Date.now();
              for (const { rawValue } of codes) {
                if (now - (lastSeen.get(rawValue) ?? 0) < 1000) continue;
                lastSeen.set(rawValue, now);
                if (!isStale()) callbacks.current.onText(rawValue);
              }
            })
            .catch(() => {
              if (isStale()) return;
              stop();
              callbacks.current.onUnavailable('unavailable');
            })
            .finally(() => {
              busy = false;
            });
        }, SCAN_INTERVAL_MS);
      } catch {
        if (!isStale()) {
          stop();
          callbacks.current.onUnavailable('unavailable');
        }
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') stop();
      else if (isStopped() && !run.unmounted) void start();
    };
    document.addEventListener('visibilitychange', onVisibility);
    void start();
    return () => {
      run.unmounted = true;
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, []);

  return (
    <Box pos="relative" style={{ borderRadius: 'var(--mantine-radius-md)', overflow: 'hidden' }}>
      <video
        ref={video}
        muted
        playsInline
        aria-label="Camera"
        style={{ width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', background: '#000' }}
      />
      {starting && (
        <Alert pos="absolute" bottom={8} left={8} right={8} variant="light" color="gray">
          <Loader size="xs" mr="xs" /> Starting the camera…
        </Alert>
      )}
    </Box>
  );
}
