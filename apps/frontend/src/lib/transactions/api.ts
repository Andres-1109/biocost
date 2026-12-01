import { httpClient, type ApiSuccess } from "@/lib/http-client";
import type {
  Transaction,
  TransactionFilters,
  TransactionInput,
  TransactionPage,
} from "./types";

const unwrap = <T>(promise: Promise<{ data: ApiSuccess<T> }>) =>
  promise.then(({ data }) => data.data);

export const transactionsApi = {
  list: (filters: TransactionFilters) =>
    unwrap<TransactionPage>(
      httpClient.get("/transactions", {
        params: Object.fromEntries(
          Object.entries(filters).filter(
            ([, v]) => v !== undefined && v !== "",
          ),
        ),
      }),
    ),
  create: (body: TransactionInput) =>
    unwrap<Transaction>(httpClient.post("/transactions", body)),
  update: (id: string, body: TransactionInput) =>
    unwrap<Transaction>(httpClient.patch(`/transactions/${id}`, body)),
  remove: (id: string) => httpClient.delete(`/transactions/${id}`),
};

export const TRANSACTIONS_QUERY_KEY = ["transactions"];
