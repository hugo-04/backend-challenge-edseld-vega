import { ErrorResponse } from '../contract/api-types';

export interface ErrorReply {
  status: number;
  body: ErrorResponse;
}
