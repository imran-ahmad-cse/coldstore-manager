// Business errors carry an i18n key + params so they can be shown in the user's language.
class AppError extends Error {
  constructor(key, params = {}, status = 400) {
    super(key);
    this.key = key; this.params = params; this.status = status; this.isAppError = true;
  }
}
module.exports = { AppError };
