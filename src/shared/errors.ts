export type MemoraErrorCode =
  | 'PROVIDER_UNSUPPORTED'
  | 'PROVIDER_DOM_CHANGED'
  | 'CONVERSATION_NOT_FOUND'
  | 'CONVERSATION_EMPTY'
  | 'COMPOSER_NOT_FOUND'
  | 'INSERTION_FAILED'
  | 'DATABASE_ERROR'
  | 'QUOTA_EXCEEDED'
  | 'INVALID_IMPORT'
  | 'PERMISSION_DENIED'
  | 'UNKNOWN_ERROR';

export class MemoraError extends Error {
  public readonly code: MemoraErrorCode;
  public readonly recoverable: boolean;

  constructor(code: MemoraErrorCode, message: string, recoverable = true) {
    super(message);
    this.name = 'MemoraError';
    this.code = code;
    this.recoverable = recoverable;
  }
}

export function toUserFriendlyError(err: unknown): { code: MemoraErrorCode; message: string } {
  if (err instanceof MemoraError) {
    return { code: err.code, message: err.message };
  }
  if (err instanceof DOMException && err.name === 'QuotaExceededError') {
    return {
      code: 'QUOTA_EXCEEDED',
      message: 'Browser storage quota exceeded. Please export or clean up old conversations in Storage Manager.',
    };
  }
  if (err instanceof Error) {
    return { code: 'UNKNOWN_ERROR', message: err.message };
  }
  return { code: 'UNKNOWN_ERROR', message: 'An unexpected error occurred.' };
}
