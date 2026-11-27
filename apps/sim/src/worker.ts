import { parentPort, workerData } from 'node:worker_threads';
import { runJobs, type Job, type JobConfig } from './runner.ts';

const { jobs, cfg } = workerData as { jobs: Job[]; cfg: JobConfig };
parentPort!.postMessage(runJobs(jobs, cfg));
