import type { JsonObject } from '@caeher/knowledge-graph-graph-model';

import { writeNormalizedVector } from './vector-normalize.js';

export interface VectorSlotRecord {
  readonly id: string;
  readonly slot: number;
  readonly metadata: JsonObject;
}

/**
 * Vectores contiguos en {@link Float32Array} por colección, con reutilización de huecos.
 */
export class VectorSlotBuffer {
  private capacitySlots = 0;

  private nextSlot = 0;

  private readonly freeSlots: number[] = [];

  readonly records = new Map<string, VectorSlotRecord>();

  vectors: Float32Array;

  constructor(readonly dimensions: number) {
    this.vectors = new Float32Array(0);
  }

  get size(): number {
    return this.records.size;
  }

  upsert(
    id: string,
    vector: readonly number[],
    normalization: Parameters<typeof writeNormalizedVector>[0],
    metadata: JsonObject,
  ): void {
    const existing = this.records.get(id);
    const slot = existing?.slot ?? this.allocateSlot();
    this.records.set(id, { id, slot, metadata });
    writeNormalizedVector(
      normalization,
      vector,
      this.vectors,
      slot * this.dimensions,
    );
  }

  delete(id: string): void {
    const record = this.records.get(id);
    if (record === undefined) {
      return;
    }
    this.records.delete(id);
    this.freeSlots.push(record.slot);
  }

  readVector(slot: number): number[] {
    const start = slot * this.dimensions;
    return Array.from(this.vectors.subarray(start, start + this.dimensions));
  }

  viewVector(slot: number): Float32Array {
    const start = slot * this.dimensions;
    return this.vectors.subarray(start, start + this.dimensions);
  }

  private allocateSlot(): number {
    const recycled = this.freeSlots.pop();
    if (recycled !== undefined) {
      return recycled;
    }
    const slot = this.nextSlot;
    this.nextSlot += 1;
    this.ensureCapacity(slot + 1);
    return slot;
  }

  private ensureCapacity(requiredSlots: number): void {
    if (requiredSlots <= this.capacitySlots) {
      return;
    }
    const newCapacity = Math.max(
      requiredSlots,
      Math.max(4, this.capacitySlots * 2),
    );
    const nextVectors = new Float32Array(newCapacity * this.dimensions);
    if (this.vectors.length > 0) {
      nextVectors.set(this.vectors);
    }
    this.vectors = nextVectors;
    this.capacitySlots = newCapacity;
  }
}
