// Types for the parts of pdf.mjs used by the app server. Node only.
export type Box = [left: number, top: number, right: number, bottom: number];
/** Degrees clockwise needed to make a page readable. */
export type Turn = 0 | 90 | 180 | 270;
export type Part = [page: number, box: Box, turn?: Turn];
export interface PdfTextItem { str: string; transform: number[]; width: number; height: number }
export interface PdfPage {
  view: number[];
  getTextContent(): Promise<{ items: PdfTextItem[] }>;
  cleanup(): void;
}
export interface PdfDocument { numPages: number; getPage(n: number): Promise<PdfPage> }
export interface PdfJob { promise: Promise<PdfDocument>; destroy(): Promise<void> }
export function openDocument(file: string): Promise<PdfJob>;
export function renderParts(doc: PdfDocument, parts: Part[], scale: number): Promise<Buffer>;
export function createCanvas(width: number, height: number): {
  width: number; height: number; getContext(type: "2d"): { drawImage(image: unknown, x: number, y: number): void };
  encode(format: "webp", quality: number): Promise<Buffer>;
};
