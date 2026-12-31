// An open PDF closes once nobody uses it, and never while someone does.
import { afterEach, beforeEach, expect, jest, mock, test } from "bun:test";

let opened = 0;
let closed = 0;
mock.module("pdfjs-dist", () => ({
  GlobalWorkerOptions: {},
  getDocument: () => (opened++, { promise: Promise.resolve({ n: opened }), destroy: async () => void closed++ }),
}));
mock.module("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));
const ipc = await import("../src/lib/ipc");
ipc.api.docFile = async () => new ArrayBuffer(1);
const { forgetDoc, loadDoc, releaseDoc } = await import("../src/lib/pdf");

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
beforeEach(() => {
  jest.useFakeTimers();
  opened = closed = 0;
});
afterEach(() => jest.useRealTimers());

test("closes a while after its last user leaves", async () => {
  const pdf = await loadDoc("a");
  expect(await loadDoc("a")).toBe(pdf);
  releaseDoc("a");
  jest.advanceTimersByTime(120_000);
  await settle();
  expect(closed).toBe(0);
  releaseDoc("a");
  jest.advanceTimersByTime(120_000);
  await settle();
  expect([opened, closed]).toEqual([1, 1]);
});

test("opening it again in time keeps it", async () => {
  const pdf = await loadDoc("b");
  releaseDoc("b");
  jest.advanceTimersByTime(30_000);
  expect(await loadDoc("b")).toBe(pdf);
  jest.advanceTimersByTime(120_000);
  await settle();
  expect([opened, closed]).toEqual([1, 0]);
  forgetDoc("b");
  await settle();
  expect(closed).toBe(1);
});
