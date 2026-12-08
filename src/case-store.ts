import { SupportRequestError } from "./models";
import type { StackshiftSupportClient } from "./client";
import {
  confirmationExpired,
  type SupportCaseResponse,
  type SupportCaseConfirmation,
} from "./cases";
export class CaseStore {
  value?: SupportCaseResponse;
  loading = false;
  error = false;
  confirmed = false;
  pending?: string;
  private revision = 0;
  private scope = new AbortController();
  constructor(
    private client: StackshiftSupportClient,
    private id: () => string | undefined,
    private emit: () => void,
  ) {}
  reset() {
    this.scope.abort();
    this.scope = new AbortController();
    this.revision++;
    this.value = undefined;
    this.loading = this.error = this.confirmed = false;
    this.pending = undefined;
  }
  dispose() {
    this.scope.abort();
  }
  private current(epoch: number, id: string, revision: number) {
    return (
      !this.scope.signal.aborted &&
      epoch === this.client.generation &&
      this.id() === id &&
      this.revision === revision
    );
  }
  async refresh() {
    const id = this.id();
    if (
      !id ||
      !this.client.isAuthenticated ||
      this.pending ||
      this.scope.signal.aborted
    )
      return;
    const epoch = this.client.generation,
      revision = this.revision;
    this.loading = true;
    this.emit();
    try {
      const value = await this.client.caseStatus(id, this.scope.signal);
      if (!this.current(epoch, id, revision)) return;
      this.value = value;
      this.error = false;
    } catch (error) {
      if (this.current(epoch, id, revision)) {
        this.error = true;
        if (
          error instanceof SupportRequestError &&
          [403, 404].includes(error.status)
        )
          this.value = undefined;
      }
    } finally {
      if (this.current(epoch, id, revision)) {
        this.loading = false;
        this.emit();
      }
    }
  }
  async confirm(receipt: SupportCaseConfirmation) {
    const id = this.id();
    if (
      !id ||
      !this.client.isAuthenticated ||
      this.pending ||
      this.error ||
      this.scope.signal.aborted ||
      confirmationExpired(receipt) ||
      !this.value?.confirmations.some(
        (r) =>
          r.receipt_id === receipt.receipt_id &&
          r.revision === receipt.revision,
      )
    )
      return;
    const epoch = this.client.generation,
      revision = ++this.revision;
    this.pending = receipt.receipt_id;
    this.confirmed = false;
    this.emit();
    try {
      await this.client.confirmCaseAction(
        id,
        receipt.receipt_id,
        receipt.revision,
        this.scope.signal,
      );
      if (this.current(epoch, id, revision)) this.confirmed = true;
    } catch {
      if (this.current(epoch, id, revision)) this.error = true;
    } finally {
      if (this.current(epoch, id, revision)) {
        this.pending = undefined;
        this.loading = false;
        this.emit();
      }
    }
    if (this.current(epoch, id, revision) && !this.error) await this.refresh();
  }
}
