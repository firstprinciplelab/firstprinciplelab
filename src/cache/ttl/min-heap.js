'use strict';

// src/cache/ttl/min-heap.js

/**
 * Binary Min-Heap implementation for efficient TTL management.
 * * In a Min-Heap, the parent is always smaller (earlier expiry) than its children.
 * - Parent Index: Math.floor((index - 1) / 2)
 * - Left Child: 2 * index + 1
 * - Right Child: 2 * index + 2
 */
export class MinHeap {
  constructor() {
    this.heap = [];
  }

  /**
   * Insert a new task into the heap.
   * @param {Object} node - { key, expiry }
   */
  push(node) {
    this.heap.push(node);
    this._bubbleUp(this.heap.length - 1);
  }

  /**
   * Returns the item with the earliest expiry without removing it.
   * @returns {Object|undefined}
   */
  peek() {
    return this.heap[0];
  }

  /**
   * Removes and returns the item with the earliest expiry.
   * @returns {Object|undefined}
   */
  pop() {
    if (this.heap.length === 0) return undefined;
    
    const root = this.heap[0];
    const last = this.heap.pop();

    if (this.heap.length > 0) {
      this.heap[0] = last;
      this._bubbleDown(0);
    }

    return root;
  }

  size() {
    return this.heap.length;
  }

  clear() {
    this.heap = [];
  }

    /**
   * Build a heap from an existing array in O(n).
   * Useful for compaction when many stale nodes accumulate.
   * @param {Array<{key:any, expiry:number}>} nodes
   */
  heapify(nodes) {
    this.heap = Array.isArray(nodes) ? nodes : [];
    // Bottom-up heapify
    for (let i = Math.floor((this.heap.length - 2) / 2); i >= 0; i--) {
      this._bubbleDown(i);
    }
  }


  // =========================================================================
  // Private: Rebalancing Logic
  // =========================================================================

  _bubbleUp(index) {
    while (index > 0) {
      const parentIndex = Math.floor((index - 1) / 2);
      
      if (this.heap[index].expiry >= this.heap[parentIndex].expiry) break;

      this._swap(index, parentIndex);
      index = parentIndex;
    }
  }

  _bubbleDown(index) {
    const length = this.heap.length;
    
    while (true) {
      let leftChildIdx = 2 * index + 1;
      let rightChildIdx = 2 * index + 2;
      let swapIdx = null;

      if (leftChildIdx < length) {
        if (this.heap[leftChildIdx].expiry < this.heap[index].expiry) {
          swapIdx = leftChildIdx;
        }
      }

      if (rightChildIdx < length) {
        if (
          (swapIdx === null && this.heap[rightChildIdx].expiry < this.heap[index].expiry) ||
          (swapIdx !== null && this.heap[rightChildIdx].expiry < this.heap[leftChildIdx].expiry)
        ) {
          swapIdx = rightChildIdx;
        }
      }

      if (swapIdx === null) break;

      this._swap(index, swapIdx);
      index = swapIdx;
    }
  }

  _swap(i, j) {
    const temp = this.heap[i];
    this.heap[i] = this.heap[j];
    this.heap[j] = temp;
  }
}
