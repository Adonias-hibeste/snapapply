export class Collector<T> {
  private readonly groups = new Map<string, { items: T[]; timer: NodeJS.Timeout }>();

  constructor(
    private readonly delayMs: number,
    private readonly onComplete: (items: T[]) => void,
  ) {}

  add(key: string, item: T): void {
    const group = this.groups.get(key);
    if (group) clearTimeout(group.timer);
    const items = group ? [...group.items, item] : [item];
    const timer = setTimeout(() => {
      this.flush(key);
    }, this.delayMs);
    this.groups.set(key, { items, timer });
  }

  flush(key: string): void {
    const group = this.groups.get(key);
    if (!group) return;
    clearTimeout(group.timer);
    this.groups.delete(key);
    this.onComplete(group.items);
  }

  flushAll(): void {
    for (const key of [...this.groups.keys()]) this.flush(key);
  }
}
