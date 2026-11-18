import { describe, expect, it } from "vitest";
import { SnapshotBuffer } from "./SnapshotBuffer";

describe("SnapshotBuffer", () => {
  it("interpola entre os dois snapshots em volta do instante pedido", () => {
    const buf = new SnapshotBuffer();
    buf.push(0, 0, 0);
    buf.push(50, 100, 0);
    buf.push(100, 100, 50);
    expect(buf.sample(25)).toEqual({ x: 50, y: 0 });
    expect(buf.sample(75)).toEqual({ x: 100, y: 25 });
  });

  it("segura nas pontas em vez de extrapolar", () => {
    const buf = new SnapshotBuffer();
    buf.push(10, 5, 5);
    buf.push(20, 15, 5);
    expect(buf.sample(0)).toEqual({ x: 5, y: 5 });
    expect(buf.sample(999)).toEqual({ x: 15, y: 5 });
  });

  it("não interpola um teleporte", () => {
    const buf = new SnapshotBuffer();
    buf.push(0, 0, 0);
    buf.push(50, 1000, 0);
    expect(buf.sample(25)).toEqual({ x: 1000, y: 0 });
  });

  it("ignora snapshot fora de ordem", () => {
    const buf = new SnapshotBuffer();
    buf.push(50, 10, 0);
    buf.push(40, 99, 99);
    expect(buf.size).toBe(1);
  });

  it("vazio devolve null", () => {
    expect(new SnapshotBuffer().sample(0)).toBeNull();
  });
});
