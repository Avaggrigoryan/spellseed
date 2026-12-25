/** Stops the program for a moment. Files are read and written in one go here, so there is nothing else to do meanwhile. */
export const pause = (milliseconds: number): void => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
