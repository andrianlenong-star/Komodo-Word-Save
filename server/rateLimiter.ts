interface Bucket {
  timestamps: number[];
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly windowMs: number;
  private readonly maxAttempts: number;

  constructor(maxAttempts: number, windowMs: number) {
    this.maxAttempts = maxAttempts;
    this.windowMs = windowMs;
  }

  private prune(key: string, now: number): number[] {
    const existing = this.buckets.get(key);
    if (!existing) return [];
    const cutoff = now - this.windowMs;
    const recent = existing.timestamps.filter((ts) => ts > cutoff);
    if (recent.length === 0) {
      this.buckets.delete(key);
    } else {
      existing.timestamps = recent;
    }
    return recent;
  }

  isLimited(key: string, now = Date.now()): boolean {
    const recent = this.prune(key, now);
    return recent.length >= this.maxAttempts;
  }

  consume(key: string, now = Date.now()): { allowed: boolean; remaining: number } {
    const recent = this.prune(key, now);
    if (recent.length >= this.maxAttempts) {
      return { allowed: false, remaining: 0 };
    }
    recent.push(now);
    this.buckets.set(key, { timestamps: recent });
    return { allowed: true, remaining: Math.max(0, this.maxAttempts - recent.length) };
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }
}
