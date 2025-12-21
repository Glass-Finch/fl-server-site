/**
 * Tests for useClickOutside hook
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useClickOutside } from "./useClickOutside";

describe("useClickOutside", () => {
  let callback: ReturnType<typeof vi.fn>;
  let ref: { current: HTMLElement | null };

  beforeEach(() => {
    callback = vi.fn();
    ref = { current: document.createElement("div") };
    document.body.appendChild(ref.current!);
  });

  afterEach(() => {
    if (ref.current) {
      document.body.removeChild(ref.current);
    }
    vi.restoreAllMocks();
  });

  it("calls callback when clicking outside the element", () => {
    renderHook(() => useClickOutside(ref, callback, true));

    const outsideElement = document.createElement("div");
    document.body.appendChild(outsideElement);

    const event = new MouseEvent("mousedown", { bubbles: true });
    outsideElement.dispatchEvent(event);

    expect(callback).toHaveBeenCalledTimes(1);

    document.body.removeChild(outsideElement);
  });

  it("does not call callback when clicking inside the element", () => {
    renderHook(() => useClickOutside(ref, callback, true));

    const event = new MouseEvent("mousedown", { bubbles: true });
    ref.current!.dispatchEvent(event);

    expect(callback).not.toHaveBeenCalled();
  });

  it("does not call callback when disabled", () => {
    renderHook(() => useClickOutside(ref, callback, false));

    const outsideElement = document.createElement("div");
    document.body.appendChild(outsideElement);

    const event = new MouseEvent("mousedown", { bubbles: true });
    outsideElement.dispatchEvent(event);

    expect(callback).not.toHaveBeenCalled();

    document.body.removeChild(outsideElement);
  });

  it("removes event listener on unmount", () => {
    const removeEventListenerSpy = vi.spyOn(document, "removeEventListener");

    const { unmount } = renderHook(() => useClickOutside(ref, callback, true));
    unmount();

    expect(removeEventListenerSpy).toHaveBeenCalledWith("mousedown", expect.any(Function));
  });

  it("does not add event listener when ref.current is null", () => {
    const nullRef = { current: null };
    renderHook(() => useClickOutside(nullRef, callback, true));

    const event = new MouseEvent("mousedown", { bubbles: true });
    document.body.dispatchEvent(event);

    // Callback should not be called because ref.current is null
    expect(callback).not.toHaveBeenCalled();
  });
});
