import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Queue } from "../src/queue";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe("Queue", () => {
    test("runs jobs one after another, in order", async () => {
        const queue = new Queue();
        const log: string[] = [];
        const job = (name: string, ms: number) => async (): Promise<string> => {
            log.push(`${name} start`);
            await sleep(ms);
            log.push(`${name} end`);
            return name;
        };
        const results = await Promise.all([queue.run(job("a", 20)), queue.run(job("b", 0))]);
        assert.deepEqual(log, ["a start", "a end", "b start", "b end"]);
        assert.deepEqual(results, ["a", "b"]);
    });

    test("a failed job does not stop the next", async () => {
        const queue = new Queue();
        const failed = queue.run(async () => {
            throw new Error("boom");
        });
        await assert.rejects(failed);
        assert.equal(await queue.run(async () => "next"), "next");
    });
});
