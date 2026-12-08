/** Runs jobs one after another, in the order they were added. A failed job does not stop the next. */
export class Queue {
    private tail: Promise<unknown> = Promise.resolve();

    run<T>(job: () => Promise<T>): Promise<T>
    {
        const result = this.tail.then(job);
        this.tail = result.catch(() => undefined);
        return result;
    }
}
