const { validationResult } = require('express-validator');
const { asyncHandler } = require('../utils/helpers');
/**
 * formAction({ view, load, validators, run })
 *  - validators: express-validator chains (messages are i18n keys)
 *  - load(req): async -> extra locals for re-rendering the form (dropdown lists etc.)
 *  - run(req,res): performs the operation; may throw AppError (shown as a translated alert; typed values are preserved)
 */
function formAction({ view, load = async () => ({}), validators = [], run }) {
  return asyncHandler(async (req, res, next) => {
    const rerender = async (status, extra = {}) => {
      res.status(status);
      const loaded = await load(req);
      return res.render(view, { ...loaded, values: req.body, ...extra });
    };
    for (const v of validators) await v.run(req);
    const result = validationResult(req);
    if (!result.isEmpty()) {
      const errors = {}; result.array().forEach((e) => { if (!errors[e.path]) errors[e.path] = req.t(e.msg); });
      res.locals.flashNow = { type: 'danger', message: req.t('err.fix_form') };
      return rerender(422, { errors });
    }
    try { return await run(req, res, next); } catch (e) {
      if (!e.isAppError) {
        if (e.name === 'ValidationError' && e.errors) {
          const errors = {}; Object.values(e.errors).forEach((x) => { errors[x.path] = req.t('v.invalid'); });
          res.locals.flashNow = { type: 'danger', message: req.t('err.fix_form') }; return rerender(422, { errors });
        }
        throw e;
      }
      res.locals.flashNow = { type: e.duplicates ? 'warning' : 'danger', message: req.t(e.key, e.params) };
      return rerender(e.status || 400, { duplicate: e.duplicates || null });
    }
  });
}
module.exports = { formAction };
