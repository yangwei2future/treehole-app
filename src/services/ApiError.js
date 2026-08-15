export default class ApiError extends Error {
  constructor({ status = 0, code = 'NETWORK_ERROR', message = '没有连上服务。内容还在，稍后再试。', fieldErrors = {}, retryable = false } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
    this.retryable = retryable;
  }
}
