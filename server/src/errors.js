class AppError extends Error {
  constructor(status, code, message, fieldErrors) {
    super(message);
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

const notFound = () => new AppError(404, 'NOT_FOUND', '内容不存在或你无权查看');
const conflict = (code, message) => new AppError(409, code, message);
const validation = (fieldErrors, message = '请检查输入') => new AppError(422, 'VALIDATION_ERROR', message, fieldErrors);

module.exports = { AppError, notFound, conflict, validation };
