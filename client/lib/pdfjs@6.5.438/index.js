// pdf.js with its worker set: a `blob:` worker is refused by an app page's policy, so the worker is the file served
// beside this one.
import { GlobalWorkerOptions } from 'pdfjs-dist';

GlobalWorkerOptions.workerSrc = new URL('./worker.js', import.meta.url).href;

export * from 'pdfjs-dist';
