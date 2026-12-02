/**
 * pdfjs-dist 的 worker 脚本没有类型声明。
 *
 * 它只在运行时被 import 进来挂到 globalThis.pdfjsWorker，
 * 用不到它的类型，所以声明成 any 就行。
 */
declare module 'pdfjs-dist/legacy/build/pdf.worker.mjs' {
  const worker: any
  export = worker
}
