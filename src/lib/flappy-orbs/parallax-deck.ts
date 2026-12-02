export interface WeightedDeckItem {
  readonly weight?: number;
}

/**
 * Non-repeating weighted shuffle deck for scenic parallax clusters.
 * Guarantees two consecutive draws never pick the same item whenever `items.length >= 2`.
 */
export class WeightedShuffleDeck<T extends WeightedDeckItem> {
  private readonly items: readonly T[];
  private bag: number[] = [];
  private lastIndex = -1;
  private rngState: number;

  constructor(items: readonly T[], seed = 13_371) {
    if (items.length === 0) {
      throw new Error('WeightedShuffleDeck requires at least one item.');
    }
    this.items = items;
    this.rngState = seed | 0 || 1;
    this.refillBag();
  }

  private nextFloat(): number {
    let t = (this.rngState = (this.rngState + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private refillBag(): void {
    const nextBag: number[] = [];
    for (let i = 0; i < this.items.length; i += 1) {
      const weight = Math.max(1, Math.min(8, Math.round(this.items[i]?.weight ?? 1)));
      for (let w = 0; w < weight; w += 1) {
        nextBag.push(i);
      }
    }

    // Fisher-Yates shuffle
    for (let i = nextBag.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.nextFloat() * (i + 1));
      const tmp = nextBag[i]!;
      nextBag[i] = nextBag[j]!;
      nextBag[j] = tmp;
    }

    this.bag = nextBag;
  }

  next(): T {
    if (this.items.length === 1) {
      return this.items[0]!;
    }

    if (this.bag.length === 0) {
      this.refillBag();
    }

    let pickedPos = this.bag.length - 1;
    if (this.bag[pickedPos] === this.lastIndex) {
      let swapPos = -1;
      for (let i = pickedPos - 1; i >= 0; i -= 1) {
        if (this.bag[i] !== this.lastIndex) {
          swapPos = i;
          break;
        }
      }

      if (swapPos !== -1) {
        const tmp = this.bag[pickedPos]!;
        this.bag[pickedPos] = this.bag[swapPos]!;
        this.bag[swapPos] = tmp;
      } else {
        // Remaining entries in bag all match lastIndex — refill fresh bag and find non-repeating item.
        this.refillBag();
        pickedPos = this.bag.length - 1;
        for (let i = pickedPos; i >= 0; i -= 1) {
          if (this.bag[i] !== this.lastIndex) {
            const tmp = this.bag[pickedPos]!;
            this.bag[pickedPos] = this.bag[i]!;
            this.bag[i] = tmp;
            break;
          }
        }
      }
    }

    const index = this.bag.pop()!;
    this.lastIndex = index;
    return this.items[index]!;
  }
}
