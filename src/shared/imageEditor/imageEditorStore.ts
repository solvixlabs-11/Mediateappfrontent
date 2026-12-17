/**
 * `openImageEditor(...)` shows the full-screen photo editor (rendered by <ImageEditorHost/>, mounted once in
 * App.tsx) and resolves when the user finishes, asks to retake / choose another, or cancels.
 */
import { create } from "zustand";
import type { AspectKey } from "./cropMath";
import type { EditedImage } from "./processImage";

export type ImageEditorSource = "camera" | "gallery";

export interface ImageEditorOptions {
  uri: string;
  /** Where the photo came from: sets the "Retake" / "Choose another" label. */
  source: ImageEditorSource;
  /** Aspect preset selected when the editor opens. Default "original". */
  defaultAspect?: AspectKey;
  /** Presets offered (default: all). With a single preset the chooser is hidden. */
  aspects?: AspectKey[];
  /** Title shown in the header. */
  title?: string;
}

export type ImageEditorResult =
  | ({ status: "done" } & EditedImage)
  | { status: "retake" }
  | { status: "cancel" };

export interface ImageEditorRequest extends ImageEditorOptions {
  id: number;
  resolve: (result: ImageEditorResult) => void;
}

interface ImageEditorState {
  hostCount: number;
  request: ImageEditorRequest | null;
  registerHost: () => () => void;
  /** Resolves the open request (if `id` still matches) and closes the editor. */
  finish: (id: number, result: ImageEditorResult) => void;
}

export const useImageEditorStore = create<ImageEditorState>((set, get) => ({
  hostCount: 0,
  request: null,
  registerHost: () => {
    set((s) => ({ hostCount: s.hostCount + 1 }));
    return () => set((s) => ({ hostCount: Math.max(0, s.hostCount - 1) }));
  },
  finish: (id, result) => {
    const req = get().request;
    if (!req || req.id !== id) return;
    set({ request: null });
    req.resolve(result);
  },
}));

let nextId = 1;

export const hasImageEditorHost = () => useImageEditorStore.getState().hostCount > 0;

export function openImageEditor(options: ImageEditorOptions): Promise<ImageEditorResult> {
  return new Promise<ImageEditorResult>((resolve) => {
    const state = useImageEditorStore.getState();
    // Only one editor at a time: an older, still-open request is cancelled.
    if (state.request) state.finish(state.request.id, { status: "cancel" });
    useImageEditorStore.setState({ request: { ...options, id: nextId++, resolve } });
  });
}
