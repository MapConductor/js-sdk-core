import type { MarkerAnimationOverlayEntry } from './MarkerAnimationOverlay';

/**
 * The marker animations running on one map, as the marker renderers start
 * them, driving the screen-space `MarkerAnimationLayer`. android-sdk-core's,
 * ios-sdk-core's and flatter-sdk-core's `MarkerAnimationStore`
 * (MapConductor/parity manifest).
 *
 * An animation leaves when its `onFinished` is called, by whoever shows it.
 * A new animation for a marker that is still animating finishes the old one
 * first, so its side effects (showing the native marker again) still happen,
 * and the old one finishing late does not take the new one off. Each entry
 * finishes once. The new entry has a larger `serial`, so a layer that keys
 * its views by id and serial starts the new animation over.
 * @internal
 */
export class MarkerAnimationStore {
  private readonly entries = new Map<string, MarkerAnimationOverlayEntry>();
  private readonly subs = new Set<(entries: MarkerAnimationOverlayEntry[]) => void>();
  private serial = 0;

  /** Used as a `MarkerAnimationOverlayHost`: start playing an animation entry. */
  start = (entry: MarkerAnimationOverlayEntry): void => {
    this.entries.get(entry.id)?.onFinished();
    const onFinished = entry.onFinished;
    let finished = false;
    const running: MarkerAnimationOverlayEntry = {
      ...entry,
      serial: ++this.serial,
      onFinished: () => {
        if (finished) return;
        finished = true;
        if (this.entries.get(entry.id) === running) {
          this.entries.delete(entry.id);
          this.notify();
        }
        onFinished();
      },
    };
    this.entries.set(entry.id, running);
    this.notify();
  };

  /** The running animations, in the order they started. */
  values(): MarkerAnimationOverlayEntry[] {
    return Array.from(this.entries.values());
  }

  subscribe(fn: (entries: MarkerAnimationOverlayEntry[]) => void): () => void {
    this.subs.add(fn);
    fn(this.values());
    return () => {
      this.subs.delete(fn);
    };
  }

  private notify(): void {
    const list = this.values();
    this.subs.forEach((fn) => fn(list));
  }
}
