import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { TouchGestures, type TouchPoint } from '../../src/app/TouchGestures';
import { CameraRig } from '../../src/engine/CameraRig';

function pointer(type: string, init: Partial<PointerEvent> & { clientX?: number; clientY?: number; timeStamp?: number } = {}): Event {
  const event = new Event(type, { cancelable: true }) as unknown as Record<string, unknown>;
  event.pointerType = init.pointerType ?? 'touch';
  event.pointerId = init.pointerId ?? 1;
  event.isPrimary = init.isPrimary ?? true;
  event.clientX = init.clientX ?? 100;
  event.clientY = init.clientY ?? 120;
  if (init.timeStamp !== undefined) {
    Object.defineProperty(event, 'timeStamp', { value: init.timeStamp, configurable: true });
  }
  return event as unknown as Event;
}

describe('TouchGestures', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('fires doubleTap on two quick nearby touch taps and ignores slow or distant taps', () => {
    const target = new EventTarget();
    const doubleTaps: TouchPoint[] = [];
    const longPresses: TouchPoint[] = [];
    const gestures = new TouchGestures(target, {
      enabled: () => true,
      doubleTap: (place) => doubleTaps.push(place),
      longPress: (place) => longPresses.push(place)
    });

    // Two quick nearby taps -> triggers doubleTap
    target.dispatchEvent(pointer('pointerdown', { clientX: 120, clientY: 200, timeStamp: 100 }));
    target.dispatchEvent(pointer('pointerup', { clientX: 122, clientY: 201, timeStamp: 160 }));
    target.dispatchEvent(pointer('pointerdown', { clientX: 126, clientY: 204, timeStamp: 280 }));
    target.dispatchEvent(pointer('pointerup', { clientX: 127, clientY: 205, timeStamp: 330 }));

    expect(doubleTaps).toEqual([{ clientX: 127, clientY: 205 }]);
    expect(longPresses).toHaveLength(0);

    // Distant second tap -> ignored
    target.dispatchEvent(pointer('pointerdown', { clientX: 100, clientY: 100, timeStamp: 1000 }));
    target.dispatchEvent(pointer('pointerup', { clientX: 100, clientY: 100, timeStamp: 1050 }));
    target.dispatchEvent(pointer('pointerdown', { clientX: 220, clientY: 100, timeStamp: 1180 }));
    target.dispatchEvent(pointer('pointerup', { clientX: 220, clientY: 100, timeStamp: 1220 }));
    expect(doubleTaps).toHaveLength(1);

    // Mouse clicks -> ignored
    target.dispatchEvent(pointer('pointerdown', { pointerType: 'mouse', clientX: 50, clientY: 50, timeStamp: 2000 }));
    target.dispatchEvent(pointer('pointerup', { pointerType: 'mouse', clientX: 50, clientY: 50, timeStamp: 2040 }));
    target.dispatchEvent(pointer('pointerdown', { pointerType: 'mouse', clientX: 50, clientY: 50, timeStamp: 2120 }));
    target.dispatchEvent(pointer('pointerup', { pointerType: 'mouse', clientX: 50, clientY: 50, timeStamp: 2160 }));
    expect(doubleTaps).toHaveLength(1);

    gestures.dispose();
  });

  it('fires longPress on stationary hold and cancels on drag or multi-touch pinch', () => {
    vi.useFakeTimers();
    const target = new EventTarget();
    const doubleTaps: TouchPoint[] = [];
    const longPresses: TouchPoint[] = [];
    const gestures = new TouchGestures(target, {
      enabled: () => true,
      doubleTap: (place) => doubleTaps.push(place),
      longPress: (place) => longPresses.push(place)
    });

    // Stationary hold -> fires longPress and suppresses trailing tap
    target.dispatchEvent(pointer('pointerdown', { clientX: 150, clientY: 180, timeStamp: 10 }));
    vi.advanceTimersByTime(500);
    expect(longPresses).toEqual([{ clientX: 150, clientY: 180 }]);
    target.dispatchEvent(pointer('pointerup', { clientX: 150, clientY: 180, timeStamp: 510 }));
    expect(doubleTaps).toHaveLength(0);

    // Drag cancels hold
    target.dispatchEvent(pointer('pointerdown', { clientX: 150, clientY: 180, timeStamp: 1000 }));
    target.dispatchEvent(pointer('pointermove', { clientX: 180, clientY: 180, timeStamp: 1100 }));
    vi.advanceTimersByTime(500);
    target.dispatchEvent(pointer('pointerup', { clientX: 180, clientY: 180, timeStamp: 1550 }));
    expect(longPresses).toHaveLength(1);

    // Second finger (pinch/pan) cancels hold
    target.dispatchEvent(pointer('pointerdown', { pointerId: 1, isPrimary: true, clientX: 150, clientY: 180, timeStamp: 2000 }));
    target.dispatchEvent(pointer('pointerdown', { pointerId: 2, isPrimary: false, clientX: 250, clientY: 180, timeStamp: 2050 }));
    vi.advanceTimersByTime(500);
    target.dispatchEvent(pointer('pointerup', { pointerId: 2, isPrimary: false, clientX: 250, clientY: 180, timeStamp: 2550 }));
    target.dispatchEvent(pointer('pointerup', { pointerId: 1, isPrimary: true, clientX: 150, clientY: 180, timeStamp: 2580 }));
    expect(longPresses).toHaveLength(1);

    gestures.dispose();
  });
});

describe('CameraRig.focus', () => {
  it('moves target to the focused world point with lift and clamps distance', () => {
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 500);
    camera.position.set(0, 20, 40);
    const controls = {
      target: new THREE.Vector3(0, 0, 0),
      addEventListener: vi.fn(),
      update: vi.fn()
    };
    const rig = new CameraRig(camera, controls as never, vi.fn());
    const fly = vi.spyOn(rig, 'fly').mockImplementation(() => {});

    rig.focus(new THREE.Vector3(10, 2, -6), { lift: 1.1, minDistance: 5, maxDistance: 20 });

    expect(fly).toHaveBeenCalledTimes(1);
    const [{ position, target }] = fly.mock.calls[0]!;
    expect(target[0]).toBeCloseTo(10, 5);
    expect(target[1]).toBeCloseTo(3.1, 5);
    expect(target[2]).toBeCloseTo(-6, 5);
    const dist = new THREE.Vector3(...position).distanceTo(new THREE.Vector3(...target));
    expect(dist).toBeCloseTo(20, 3);
  });
});
