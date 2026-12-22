import type { AsyncEvent } from '@forge/events';
import { contractReader } from '../services/llmClient';
import { readContract, type ReadContractBody } from '../services/reading';
import { sqlStore } from '../storage/sqlStore';

export async function readContractHandler(event: AsyncEvent<ReadContractBody>): Promise<void> {
  await readContract({ store: sqlStore, reader: contractReader, body: event.body });
}
