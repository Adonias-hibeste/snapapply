// Telegram can deliver the same update twice; a store remembers which ones were handled.
export interface UpdateStore {
  claim(updateId: number): Promise<boolean>;
}
