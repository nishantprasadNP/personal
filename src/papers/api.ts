import type { PapersStatus, ReferenceScan, SourcesView } from "../../shared/paperTypes.ts";
import type { BankCheck, BankPaper, BankQuestion } from "../../shared/bankTypes.ts";
import type { Choice } from "../../shared/quizTypes.ts";
import { call } from "../quiz/api.ts";

export const getPapers = () => call<PapersStatus>("/api/papers");
export const retryPapers = () => call<PapersStatus>("/api/papers/retry", {});
export const getReferences = () => call<ReferenceScan[]>("/api/papers/references");
export const getBank = () => call<BankPaper[]>("/api/bank");
export const getBankPaper = (id: string) => call<BankQuestion[]>(`/api/bank/${id}`);
export const checkBankAnswer = (paper: string, number: number, choice: Choice) => call<BankCheck>("/api/bank/check", { paper, number, choice });
export const bankScanUrl = (paper: string, page: number) => `/api/bank/${paper}/${page}`;
export const referenceUrl = (index: number) => `/api/papers/references/${index}`;

export type Register =
  | { kind: "prelims"; year: number; paper: "PRE_GS1"; series: string; file: string; confirmed?: boolean }
  | { kind: "mains"; year: number; paper: string; file: string }
  | { kind: "key"; year: number; paper: "PRE_GS1"; series: string; file: string };
export const getSources = () => call<SourcesView>("/api/papers/sources");
export const startReading = () => call<SourcesView>("/api/papers/read", {});
export const stopReading = () => call<SourcesView>("/api/papers/read/stop", {});
export const registerFile = (entry: Register) => call<SourcesView>("/api/papers/register", entry);
export const unregisterFile = (id: string) => call<SourcesView>("/api/papers/unregister", { id });
export const chooseBooklet = (year: number, series: string | null) => call<SourcesView>("/api/papers/booklet", { year, series });
export const paperPageUrl = (id: string, page: number) => `/api/papers/page?id=${encodeURIComponent(id)}&page=${page}`;
