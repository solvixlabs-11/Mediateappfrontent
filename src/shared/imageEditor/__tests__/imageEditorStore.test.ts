import { hasImageEditorHost, openImageEditor, useImageEditorStore } from "../imageEditorStore";

describe("openImageEditor", () => {
  beforeEach(() => useImageEditorStore.setState({ request: null, hostCount: 0 }));

  it("tracks the mounted host", () => {
    expect(hasImageEditorHost()).toBe(false);
    const unregister = useImageEditorStore.getState().registerHost();
    expect(hasImageEditorHost()).toBe(true);
    unregister();
    expect(hasImageEditorHost()).toBe(false);
  });

  it("shows the request and resolves with what the editor finishes with", async () => {
    const pending = openImageEditor({ uri: "file:///a.jpg", source: "camera", defaultAspect: "4:3" });
    const req = useImageEditorStore.getState().request!;
    expect(req).toMatchObject({ uri: "file:///a.jpg", source: "camera", defaultAspect: "4:3" });
    useImageEditorStore.getState().finish(req.id, { status: "done", uri: "file:///out.jpg", width: 10, height: 10, sizeBytes: 99 });
    await expect(pending).resolves.toEqual({ status: "done", uri: "file:///out.jpg", width: 10, height: 10, sizeBytes: 99 });
    expect(useImageEditorStore.getState().request).toBeNull();
  });

  it("cancels an older open request when a new one starts, and ignores stale finishes", async () => {
    const first = openImageEditor({ uri: "file:///1.jpg", source: "gallery" });
    const firstId = useImageEditorStore.getState().request!.id;
    const second = openImageEditor({ uri: "file:///2.jpg", source: "gallery" });
    await expect(first).resolves.toEqual({ status: "cancel" });

    useImageEditorStore.getState().finish(firstId, { status: "retake" }); // stale: no effect
    expect(useImageEditorStore.getState().request?.uri).toBe("file:///2.jpg");

    useImageEditorStore.getState().finish(useImageEditorStore.getState().request!.id, { status: "retake" });
    await expect(second).resolves.toEqual({ status: "retake" });
  });
});
