import { describe, expect, test } from "bun:test";
import { cameraErrorMessage, cameraVideoConstraints, stopMediaStream, type CameraChoice } from "./camera";

describe("camera helpers", () => {
  test("uses the requested front or rear facing camera", () => {
    expect(cameraVideoConstraints("environment")).toMatchObject({ facingMode: { ideal: "environment" } });
    expect(cameraVideoConstraints("user")).toMatchObject({ facingMode: { ideal: "user" } });
  });

  test("selects a named camera device exactly", () => {
    const choice: CameraChoice = "device:camera-2";
    expect(cameraVideoConstraints(choice)).toMatchObject({ deviceId: { exact: "camera-2" } });
  });

  test("gives clear permission and availability guidance", () => {
    expect(cameraErrorMessage({ name: "NotAllowedError" })).toContain("Allow camera access");
    expect(cameraErrorMessage({ name: "NotFoundError" })).toContain("No camera");
    expect(cameraErrorMessage({ name: "NotReadableError" })).toContain("other app");
  });

  test("stops every media track", () => {
    const stopped: string[] = [];
    const stream = { getTracks: () => [{ stop: () => stopped.push("video") }, { stop: () => stopped.push("audio") }] };
    stopMediaStream(stream as unknown as MediaStream);
    expect(stopped).toEqual(["video", "audio"]);
    expect(() => stopMediaStream(null)).not.toThrow();
  });
});
